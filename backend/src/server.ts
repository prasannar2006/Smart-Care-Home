import "dotenv/config";
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Prisma, PrismaClient, Role, AccountStatus, ResidentStatus } from "@prisma/client";
import { z } from "zod";

const prisma = new PrismaClient();
const app = express();
const port = Number(process.env.PORT ?? 4000);
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) throw new Error("JWT_SECRET must be set to at least 32 characters in backend/.env");

app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

type Claims = { sub: string; role: Role; name: string; email: string };
type AuthRequest = Request & { user?: Claims };
const asyncRoute = (fn: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req as AuthRequest, res)).catch(next);

const signToken = (claims: Claims) => jwt.sign(claims, jwtSecret, { expiresIn: "8h" });
const authenticate: RequestHandler = (req, res, next) => {
  const raw = req.headers.authorization;
  if (!raw?.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to continue." });
  try {
    (req as AuthRequest).user = jwt.verify(raw.slice(7), jwtSecret) as Claims;
    next();
  } catch {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
};
const adminOnly: RequestHandler = (req, res, next) => {
  if ((req as AuthRequest).user?.role !== Role.ADMIN) return res.status(403).json({ error: "Administrator access is required." });
  next();
};
const admin: RequestHandler[] = [authenticate, adminOnly];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const writeAudit = (actorId: string, action: string, entity: string, entityId: string | null, summary: string) =>
  prisma.auditLog.create({ data: { actorId, action, entity, entityId, summary } });

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "smart-care-home-api" }));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const input = z.object({ email: z.string().email(), password: z.string().min(1), role: z.nativeEnum(Role).optional() }).safeParse(req.body);
  if (!input.success) return fail(res, 400, "Enter a valid email and password.");
  const user = await prisma.user.findUnique({ where: { email: input.data.email.toLowerCase() } });
  if (!user || user.status !== AccountStatus.ACTIVE || !(await bcrypt.compare(input.data.password, user.passwordHash))) {
    return fail(res, 401, "Email or password is incorrect.");
  }
  if (input.data.role && input.data.role !== user.role) return fail(res, 403, "This account does not have that role.");
  if (user.role !== Role.ADMIN) return fail(res, 403, "This sign-in is for administrators. Use your role's workspace.");
  const claims: Claims = { sub: user.id, role: user.role, name: user.name, email: user.email };
  await writeAudit(user.id, "LOGIN", "Session", null, `${user.name} signed in.`);
  return res.json({ token: signToken(claims), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.get("/api/auth/me", authenticate, asyncRoute(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.sub }, select: { id: true, name: true, email: true, role: true, status: true } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  return res.json({ user });
}));

app.post("/api/auth/change-password", authenticate, asyncRoute(async (req, res) => {
  const parsed = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(128) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Enter your current password and a new password of at least 8 characters.");
  const user = await prisma.user.findUnique({ where: { id: req.user!.sub } });
  if (!user || user.status !== AccountStatus.ACTIVE) return fail(res, 401, "This account is no longer active.");
  if (!(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) return fail(res, 400, "Your current password is incorrect.");
  if (await bcrypt.compare(parsed.data.newPassword, user.passwordHash)) return fail(res, 400, "Choose a password different from your current one.");
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await writeAudit(user.id, "PASSWORD_CHANGED", "User", user.id, `${user.name} changed their password.`);
  return res.json({ message: "Password changed successfully." });
}));

app.get("/api/admin/dashboard", ...admin, asyncRoute(async (_req, res) => {
  const [residents, activeResidents, users, activeStaff, rooms, audit, needingRoom, recentActivity] = await Promise.all([
    prisma.resident.count(),
    prisma.resident.count({ where: { status: ResidentStatus.ACTIVE } }),
    prisma.user.count(),
    prisma.user.count({ where: { status: AccountStatus.ACTIVE, role: { in: [Role.DOCTOR, Role.NURSE] } } }),
    prisma.room.findMany({ include: { _count: { select: { residents: true } } }, orderBy: { number: "asc" } }),
    prisma.auditLog.count(),
    prisma.resident.findMany({ where: { status: ResidentStatus.ACTIVE, roomId: null }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.auditLog.findMany({ take: 6, orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true } } } }),
  ]);
  const occupied = rooms.filter(room => room._count.residents >= room.capacity).length;
  const residentsNeedingAttention = await prisma.resident.findMany({
    where: { status: ResidentStatus.ACTIVE, careNote: { not: null } },
    select: { id: true, firstName: true, lastName: true, careNote: true, room: { select: { number: true } } },
    take: 4, orderBy: { updatedAt: "desc" },
  });
  return res.json({
    metrics: { residents: activeResidents, staff: activeStaff, rooms: rooms.length, occupiedRooms: occupied, accounts: users, auditEvents: audit },
    residentsNeedingAttention: residentsNeedingAttention.map((resident, index) => ({ ...resident, priority: index === 0 ? "Review" : index === 1 ? "Follow up" : "Monitor" })),
    unassignedResidents: needingRoom,
    recentActivity,
    rooms: rooms.map(({ _count, ...room }) => ({ ...room, occupied: _count.residents })),
  });
}));

app.get("/api/admin/residents", ...admin, asyncRoute(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const residents = await prisma.resident.findMany({
    where: q ? { OR: [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : undefined,
    include: { room: { select: { id: true, number: true, wing: true } } }, orderBy: [{ status: "asc" }, { lastName: "asc" }],
  });
  return res.json({ residents });
}));

const residentInput = z.object({
  firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80),
  email: z.union([z.string().trim().email().max(180), z.literal("")]).optional(), phone: z.string().trim().max(40).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(), gender: z.string().trim().max(40).optional().nullable(),
  roomId: z.string().optional().nullable(), status: z.nativeEnum(ResidentStatus).optional(), careNote: z.string().trim().max(500).optional().nullable(),
});
const residentData = (body: z.infer<typeof residentInput>) => ({
  firstName: body.firstName, lastName: body.lastName, email: body.email || null, phone: body.phone || null,
  dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null, gender: body.gender || null,
  roomId: body.roomId || null, status: body.status ?? ResidentStatus.ACTIVE, careNote: body.careNote || null,
});

app.post("/api/admin/residents", ...admin, asyncRoute(async (req, res) => {
  const parsed = residentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the resident details.");
  const resident = await prisma.resident.create({ data: residentData(parsed.data), include: { room: true } });
  await writeAudit(req.user!.sub, "RESIDENT_CREATED", "Resident", resident.id, `Added ${resident.firstName} ${resident.lastName}.`);
  return res.status(201).json({ resident });
}));

app.put("/api/admin/residents/:id", ...admin, asyncRoute(async (req, res) => {
  const parsed = residentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the resident details.");
  try {
    const resident = await prisma.resident.update({ where: { id: String(req.params.id) }, data: residentData(parsed.data), include: { room: true } });
    await writeAudit(req.user!.sub, "RESIDENT_UPDATED", "Resident", resident.id, `Updated ${resident.firstName} ${resident.lastName}.`);
    return res.json({ resident });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Resident not found."); throw error; }
}));

app.delete("/api/admin/residents/:id", ...admin, asyncRoute(async (req, res) => {
  try {
    const resident = await prisma.resident.update({ where: { id: String(req.params.id) }, data: { status: ResidentStatus.INACTIVE, roomId: null } });
    await writeAudit(req.user!.sub, "RESIDENT_ARCHIVED", "Resident", resident.id, `Archived ${resident.firstName} ${resident.lastName}.`);
    return res.json({ message: "Resident archived." });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Resident not found."); throw error; }
}));

app.get("/api/admin/users", ...admin, asyncRoute(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const users = await prisma.user.findMany({
    where: { role: { not: Role.ADMIN }, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}) },
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true }, orderBy: { name: "asc" },
  });
  return res.json({ users });
}));

const userInput = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email().max(180), role: z.enum([Role.DOCTOR, Role.NURSE, Role.FAMILY]), status: z.nativeEnum(AccountStatus).optional(), password: z.string().min(8).optional() });
app.post("/api/admin/users", ...admin, asyncRoute(async (req, res) => {
  const parsed = userInput.extend({ password: z.string().min(8) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the account details.");
  const { password, ...data } = parsed.data;
  try {
    const user = await prisma.user.create({ data: { ...data, email: data.email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12) }, select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } });
    await writeAudit(req.user!.sub, "USER_CREATED", "User", user.id, `Created ${user.role.toLowerCase()} account for ${user.name}.`);
    return res.status(201).json({ user });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists."); throw error; }
}));

app.put("/api/admin/users/:id", ...admin, asyncRoute(async (req, res) => {
  const parsed = userInput.omit({ password: true }).extend({ status: z.nativeEnum(AccountStatus) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the account details.");
  try {
    const user = await prisma.user.update({ where: { id: String(req.params.id) }, data: { ...parsed.data, email: parsed.data.email.toLowerCase() }, select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } });
    await writeAudit(req.user!.sub, "USER_UPDATED", "User", user.id, `Updated account for ${user.name}.`);
    return res.json({ user });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Account not found.");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists.");
    throw error;
  }
}));

app.get("/api/admin/rooms", ...admin, asyncRoute(async (_req, res) => {
  const rooms = await prisma.room.findMany({ include: { residents: { select: { id: true, firstName: true, lastName: true, status: true } } }, orderBy: { number: "asc" } });
  return res.json({ rooms: rooms.map(room => ({ ...room, occupied: room.residents.filter(r => r.status === ResidentStatus.ACTIVE).length })) });
}));
const roomInput = z.object({ number: z.string().trim().min(1).max(20), wing: z.string().trim().min(1).max(80), capacity: z.coerce.number().int().min(1).max(8) });
app.post("/api/admin/rooms", ...admin, asyncRoute(async (req, res) => {
  const parsed = roomInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the room details.");
  try {
    const room = await prisma.room.create({ data: parsed.data });
    await writeAudit(req.user!.sub, "ROOM_CREATED", "Room", room.id, `Added room ${room.number}.`);
    return res.status(201).json({ room });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "That room number is already in use."); throw error; }
}));
app.put("/api/admin/rooms/:id", ...admin, asyncRoute(async (req, res) => {
  const parsed = roomInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the room details.");
  try {
    const roomId = String(req.params.id);
    const [current, assignedCount] = await Promise.all([
      prisma.room.findUnique({ where: { id: roomId } }),
      prisma.resident.count({ where: { roomId } }),
    ]);
    if (!current) return fail(res, 404, "Room not found.");
    if (parsed.data.capacity < assignedCount) return fail(res, 409, "Capacity cannot be lower than the number of assigned residents.");
    const room = await prisma.room.update({ where: { id: roomId }, data: parsed.data });
    await writeAudit(req.user!.sub, "ROOM_UPDATED", "Room", room.id, `Updated room ${room.number}.`);
    return res.json({ room });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "That room number is already in use."); throw error; }
}));
app.delete("/api/admin/rooms/:id", ...admin, asyncRoute(async (req, res) => {
  try {
    const roomId = String(req.params.id);
    const [room, activeResidents] = await Promise.all([
      prisma.room.findUnique({ where: { id: roomId } }),
      prisma.resident.count({ where: { roomId, status: ResidentStatus.ACTIVE } }),
    ]);
    if (!room) return fail(res, 404, "Room not found.");
    if (activeResidents) return fail(res, 409, "Move residents out of this room before removing it.");
    await prisma.room.delete({ where: { id: room.id } });
    await writeAudit(req.user!.sub, "ROOM_REMOVED", "Room", room.id, `Removed room ${room.number}.`);
    return res.json({ message: "Room removed." });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Room not found."); throw error; }
}));

app.get("/api/admin/audit", ...admin, asyncRoute(async (req, res) => {
  const take = Math.min(Math.max(Number(req.query.limit ?? 50), 1), 100);
  const logs = await prisma.auditLog.findMany({ take, orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true, email: true } } } });
  return res.json({ logs });
}));

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  if (error instanceof z.ZodError) return fail(res, 400, error.issues[0]?.message ?? "Invalid request.");
  return fail(res, 500, "Something went wrong. Please try again.");
});

app.listen(port, () => console.log(`Smart Care Home API listening on http://localhost:${port}`));
