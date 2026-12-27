import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AccountStatus, Role } from "@prisma/client";
import { z } from "zod";
import { jwtSecret } from "../config/env";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, authenticateForPasswordChange, type AuthRequest, type Claims } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import { hashCode, limited, newPassword, resetCode, sendAccountEmail } from "../services/account-security";

const router = Router();
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const signToken = (claims: Claims) => jwt.sign(claims, jwtSecret, { expiresIn: claims.purpose ? "15m" : "8h" });

router.post("/login", asyncRoute(async (req, res) => {
  if (limited("login:" + req.ip, 30)) return fail(res, 429, "Too many attempts. Try again later.");
  const input = z.object({ email: z.string().email(), password: z.string().min(1).max(256), role: z.nativeEnum(Role).optional() }).safeParse(req.body);
  if (!input.success) return fail(res, 400, "Enter a valid email and password.");
  const user = await prisma.user.findUnique({ where: { email: input.data.email.toLowerCase() } });
  if (!user || user.status !== AccountStatus.ACTIVE || !(await bcrypt.compare(input.data.password, user.passwordHash))) {
    return fail(res, 401, "Email or password is incorrect.");
  }
  if (input.data.role && input.data.role !== user.role) return fail(res, 403, "This account does not have that role.");
  if (user.role !== Role.ADMIN && user.role !== Role.RESIDENT && user.role !== Role.DOCTOR && user.role !== Role.NURSE && user.role !== Role.FAMILY) return fail(res, 403, "This account uses a different role workspace.");
  const claims: Claims = { sub: user.id, role: user.role, name: user.name, email: user.email, version: user.sessionVersion,
    ...(user.mustChangePassword ? { purpose: "password_change" as const } : {}) };
  await writeAudit(user.id, "LOGIN", "Session", null, `${user.name} signed in.`);
  return res.json({ token: signToken(claims), requiresPasswordChange: user.mustChangePassword, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

router.get("/me", authenticate, asyncRoute(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: (req as AuthRequest).user!.sub }, select: { id: true, name: true, email: true, role: true, status: true } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  return res.json({ user });
}));

router.post("/change-password", authenticateForPasswordChange, asyncRoute(async (req, res) => {
  const input = z.object({ currentPassword: z.string().min(1), newPassword }).safeParse(req.body);
  if (!input.success) return fail(res, 400, input.error.issues[0]?.message ?? "Enter your current password and a new password of at least 8 characters.");
  const user = await prisma.user.findUnique({ where: { id: (req as AuthRequest).user!.sub } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  if (!(await bcrypt.compare(input.data.currentPassword, user.passwordHash))) return fail(res, 400, "Your current password is incorrect.");
  if (await bcrypt.compare(input.data.newPassword, user.passwordHash)) return fail(res, 400, "Choose a password different from your current one.");
  const passwordHash = await bcrypt.hash(input.data.newPassword, 12);
  const updated = await prisma.$transaction(async tx => {
    const changed = await tx.user.updateMany({ where: { id: user.id, sessionVersion: user.sessionVersion, status: AccountStatus.ACTIVE }, data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } } });
    if (!changed.count) return null;
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "PASSWORD_CHANGED", entity: "User", entityId: user.id, summary: `${user.name} changed their password.` } });
    return tx.user.findUniqueOrThrow({ where: { id: user.id } });
  });
  if (!updated) return fail(res, 401, "Your session has expired. Please sign in again.");
  const claims: Claims = { sub: updated.id, role: updated.role, name: updated.name, email: updated.email, version: updated.sessionVersion };
  return res.json({ message: "Password changed successfully.", token: signToken(claims), user: { id: updated.id, name: updated.name, email: updated.email, role: updated.role } });
}));

router.post("/forgot-password", asyncRoute(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(180) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Enter a valid email address.");
  const email = parsed.data.email.toLowerCase();
  const response = { message: "If an active account exists, a reset code has been sent to its email." };
  if (limited("forgot-ip:" + req.ip, 10) || limited("forgot-email:" + hashCode(email), 3)) return res.json(response);
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
  if (user?.status === AccountStatus.ACTIVE) {
    const code = resetCode();
    await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashCode(code), expiresAt: new Date(Date.now() + 30 * 60_000) } });
    try {
      await sendAccountEmail(email, "Smart Care Home password reset", `Your password reset code is:\n${code}\nEnter this code in the app or website within 30 minutes. If you did not request this, ignore this email.`);
    } catch { console.error("Password reset email delivery failed."); }
  }
  return res.json(response);
}));

router.post("/reset-password", asyncRoute(async (req, res) => {
  if (limited("reset:" + req.ip, 20)) return fail(res, 429, "Too many attempts. Try again later.");
  const parsed = z.object({ code: z.string().trim().regex(/^[a-f0-9]{64}$/i), newPassword }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Enter a valid reset code and a password of at least 8 characters (maximum 72 bytes).");
  const tokenHash = hashCode(parsed.data.code);
  const token = await prisma.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: { select: { status: true } } } });
  if (!token || token.usedAt || token.expiresAt <= new Date() || token.user.status !== AccountStatus.ACTIVE) return fail(res, 400, "This reset code is invalid or expired.");
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  const success = await prisma.$transaction(async tx => {
    const used = await tx.passwordResetToken.updateMany({ where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (!used.count) return false;
    await tx.passwordResetToken.updateMany({ where: { userId: token.userId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: token.userId }, data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } } });
    await tx.auditLog.create({ data: { actorId: token.userId, action: "PASSWORD_RESET", entity: "User", entityId: token.userId, summary: "Account password reset." } });
    return true;
  });
  if (!success) return fail(res, 400, "This reset code is invalid or expired.");
  return res.json({ message: "Password reset. You can now sign in." });
}));

export default router;
