import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AccountStatus, Role } from "@prisma/client";
import { z } from "zod";
import { jwtSecret } from "../config/env";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, type AuthRequest, type Claims } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const signToken = (claims: Claims) => jwt.sign(claims, jwtSecret, { expiresIn: "8h" });

router.post("/login", asyncRoute(async (req, res) => {
  const input = z.object({ email: z.string().email(), password: z.string().min(1), role: z.nativeEnum(Role).optional() }).safeParse(req.body);
  if (!input.success) return fail(res, 400, "Enter a valid email and password.");
  const user = await prisma.user.findUnique({ where: { email: input.data.email.toLowerCase() } });
  if (!user || user.status !== AccountStatus.ACTIVE || !(await bcrypt.compare(input.data.password, user.passwordHash))) {
    return fail(res, 401, "Email or password is incorrect.");
  }
  if (input.data.role && input.data.role !== user.role) return fail(res, 403, "This account does not have that role.");
  if (user.role !== Role.ADMIN && user.role !== Role.RESIDENT && user.role !== Role.DOCTOR && user.role !== Role.NURSE) return fail(res, 403, "This account uses a different role workspace.");
  const claims: Claims = { sub: user.id, role: user.role, name: user.name, email: user.email };
  await writeAudit(user.id, "LOGIN", "Session", null, `${user.name} signed in.`);
  return res.json({ token: signToken(claims), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

router.get("/me", authenticate, asyncRoute(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: (req as AuthRequest).user!.sub }, select: { id: true, name: true, email: true, role: true, status: true } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  return res.json({ user });
}));

router.post("/change-password", authenticate, asyncRoute(async (req, res) => {
  const input = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(128) }).safeParse(req.body);
  if (!input.success) return fail(res, 400, input.error.issues[0]?.message ?? "Enter your current password and a new password of at least 8 characters.");
  const user = await prisma.user.findUnique({ where: { id: (req as AuthRequest).user!.sub } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  if (!(await bcrypt.compare(input.data.currentPassword, user.passwordHash))) return fail(res, 400, "Your current password is incorrect.");
  if (await bcrypt.compare(input.data.newPassword, user.passwordHash)) return fail(res, 400, "Choose a password different from your current one.");
  const passwordHash = await bcrypt.hash(input.data.newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await writeAudit(user.id, "PASSWORD_CHANGED", "User", user.id, `${user.name} changed their password.`);
  return res.json({ message: "Password changed successfully." });
}));

export default router;
