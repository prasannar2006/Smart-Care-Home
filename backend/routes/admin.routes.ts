import { Router, type Response } from "express";
import { AccountStatus, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database";
import { adminAccess, asyncRoute, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import { deliverWelcome, temporaryPassword } from "../services/account-security";

const router = Router();
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

router.get("/dashboard", ...adminAccess, asyncRoute(async (_req, res) => {
  const [activeResidents, users, activeStaff, rooms, audit, needingRoom, recentActivity] = await Promise.all([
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

router.get("/residents", ...adminAccess, asyncRoute(async (req, res) => {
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

router.post("/residents", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = residentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the resident details.");
  const email = parsed.data.email?.toLowerCase();
  if (!email) return fail(res, 400, "An email address is required to create the resident login.");
  const password = temporaryPassword();
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const resident = await prisma.$transaction(async tx => {
      const user = await tx.user.create({ data: {
        name: parsed.data.firstName + " " + parsed.data.lastName, email, passwordHash, role: Role.RESIDENT,
        mustChangePassword: true, status: parsed.data.status === ResidentStatus.INACTIVE ? AccountStatus.INACTIVE : AccountStatus.ACTIVE,
      } });
      const record = await tx.resident.create({ data: { ...residentData(parsed.data), email, userId: user.id }, include: { room: true } });
      await tx.auditLog.create({ data: { actorId: req.user!.sub, action: "RESIDENT_CREATED", entity: "Resident", entityId: record.id, summary: `Added ${record.firstName} ${record.lastName}.` } });
      return record;
    });
    const emailDelivered = await deliverWelcome(email, password, "RESIDENT");
    return res.status(201).json({ resident, emailDelivered });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists.");
    throw error;
  }
}));

router.put("/residents/:id", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = residentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the resident details.");
  try {
    const resident = await prisma.$transaction(async tx => {
      const current = await tx.resident.findUniqueOrThrow({ where: { id: String(req.params.id) } });
      if (current.userId) {
        if (!parsed.data.email) throw new Error("Linked residents require an email address.");
        await tx.user.update({ where: { id: current.userId }, data: {
          email: parsed.data.email.toLowerCase(), name: parsed.data.firstName + " " + parsed.data.lastName,
          status: parsed.data.status === ResidentStatus.INACTIVE ? AccountStatus.INACTIVE : AccountStatus.ACTIVE,
          sessionVersion: { increment: 1 },
        } });
        await tx.passwordResetToken.updateMany({ where: { userId: current.userId, usedAt: null }, data: { usedAt: new Date() } });
      }
      return tx.resident.update({ where: { id: current.id }, data: { ...residentData(parsed.data), email: parsed.data.email?.toLowerCase() || null }, include: { room: true } });
    });
    await writeAudit(req.user!.sub, "RESIDENT_UPDATED", "Resident", resident.id, `Updated ${resident.firstName} ${resident.lastName}.`);
    return res.json({ resident });
  } catch (error) {
    if (error instanceof Error && error.message === "Linked residents require an email address.") return fail(res, 400, error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists.");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Resident not found.");
    throw error;
  }
}));

router.delete("/residents/:id", ...adminAccess, asyncRoute(async (req, res) => {
  try {
    const resident = await prisma.$transaction(async tx => {
      const record = await tx.resident.update({ where: { id: String(req.params.id) }, data: { status: ResidentStatus.INACTIVE, roomId: null } });
      if (record.userId) await tx.user.update({ where: { id: record.userId }, data: { status: AccountStatus.INACTIVE, sessionVersion: { increment: 1 } } });
      return record;
    });
    await writeAudit(req.user!.sub, "RESIDENT_ARCHIVED", "Resident", resident.id, `Archived ${resident.firstName} ${resident.lastName}.`);
    return res.json({ message: "Resident archived." });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Resident not found."); throw error; }
}));

router.get("/users", ...adminAccess, asyncRoute(async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const users = await prisma.user.findMany({
    where: { role: { notIn: [Role.ADMIN, Role.RESIDENT] }, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } : {}) },
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true }, orderBy: { name: "asc" },
  });
  return res.json({ users });
}));

const userInput = z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email().max(180), role: z.enum([Role.DOCTOR, Role.NURSE, Role.FAMILY]), status: z.nativeEnum(AccountStatus).optional(), password: z.string().min(8).optional() });
router.post("/users", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = userInput.omit({ password: true }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the account details.");
  const password = temporaryPassword();
  const data = parsed.data;
  try {
    const user = await prisma.user.create({ data: { ...data, email: data.email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true }, select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } });
    await writeAudit(req.user!.sub, "USER_CREATED", "User", user.id, `Created ${user.role.toLowerCase()} account for ${user.name}.`);
    const emailDelivered = await deliverWelcome(user.email, password, user.role);
    return res.status(201).json({ user, emailDelivered });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists."); throw error; }
}));

router.put("/users/:id", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = userInput.omit({ password: true }).extend({ status: z.nativeEnum(AccountStatus) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the account details.");
  try {
    const user = await prisma.$transaction(async tx => {
      const id = String(req.params.id);
      const current = await tx.user.findFirst({ where: { id, role: { in: [Role.DOCTOR, Role.NURSE, Role.FAMILY] } } });
      if (!current) throw new Prisma.PrismaClientKnownRequestError("Account not found", { code: "P2025", clientVersion: "6.12.0" });
      const updated = await tx.user.update({ where: { id }, data: {
        ...parsed.data, email: parsed.data.email.toLowerCase(), sessionVersion: { increment: 1 },
      }, select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } });
      await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
      return updated;
    });
    await writeAudit(req.user!.sub, "USER_UPDATED", "User", user.id, `Updated account for ${user.name}.`);
    return res.json({ user });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Account not found.");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists.");
    throw error;
  }
}));

router.post("/residents/:id/send-login", ...adminAccess, asyncRoute(async (req, res) => {
  const resident = await prisma.resident.findUnique({ where: { id: String(req.params.id) } });
  if (!resident || resident.status !== ResidentStatus.ACTIVE) return fail(res, 404, "Active resident not found.");
  if (!resident.email) return fail(res, 400, "Add an email address first.");
  const password = temporaryPassword();
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await prisma.$transaction(async tx => {
      if (resident.userId) {
        await tx.user.update({ where: { id: resident.userId }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } });
        await tx.passwordResetToken.updateMany({ where: { userId: resident.userId, usedAt: null }, data: { usedAt: new Date() } });
      } else {
        const user = await tx.user.create({ data: { name: resident.firstName + " " + resident.lastName, email: resident.email!.toLowerCase(), role: Role.RESIDENT, passwordHash, mustChangePassword: true } });
        await tx.resident.update({ where: { id: resident.id }, data: { userId: user.id } });
      }
      await tx.auditLog.create({ data: { actorId: req.user!.sub, action: "RESIDENT_LOGIN_REISSUED", entity: "Resident", entityId: resident.id, summary: "Resident login reissued." } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists.");
    throw error;
  }
  return res.json({ emailDelivered: await deliverWelcome(resident.email, password, "RESIDENT") });
}));

router.post("/users/:id/send-login", ...adminAccess, asyncRoute(async (req, res) => {
  const user = await prisma.user.findFirst({ where: { id: String(req.params.id), role: { in: [Role.DOCTOR, Role.NURSE, Role.FAMILY] }, status: AccountStatus.ACTIVE } });
  if (!user) return fail(res, 404, "Active team account not found.");
  const password = temporaryPassword();
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } }),
    prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.auditLog.create({ data: { actorId: req.user!.sub, action: "USER_LOGIN_REISSUED", entity: "User", entityId: user.id, summary: "Team login reissued." } }),
  ]);
  return res.json({ emailDelivered: await deliverWelcome(user.email, password, user.role) });
}));

router.get("/rooms", ...adminAccess, asyncRoute(async (_req, res) => {
  const rooms = await prisma.room.findMany({ include: { residents: { select: { id: true, firstName: true, lastName: true, status: true } } }, orderBy: { number: "asc" } });
  return res.json({ rooms: rooms.map(room => ({ ...room, occupied: room.residents.filter(r => r.status === ResidentStatus.ACTIVE).length })) });
}));
const roomInput = z.object({ number: z.string().trim().min(1).max(20), wing: z.string().trim().min(1).max(80), capacity: z.coerce.number().int().min(1).max(8) });
router.post("/rooms", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = roomInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the room details.");
  try {
    const room = await prisma.room.create({ data: parsed.data });
    await writeAudit(req.user!.sub, "ROOM_CREATED", "Room", room.id, `Added room ${room.number}.`);
    return res.status(201).json({ room });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "That room number is already in use."); throw error; }
}));

router.put("/rooms/:id", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = roomInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the room details.");
  try {
    const roomId = String(req.params.id);
    const [current, assignedCount] = await Promise.all([prisma.room.findUnique({ where: { id: roomId } }), prisma.resident.count({ where: { roomId } })]);
    if (!current) return fail(res, 404, "Room not found.");
    if (parsed.data.capacity < assignedCount) return fail(res, 409, "Capacity cannot be lower than the number of assigned residents.");
    const room = await prisma.room.update({ where: { id: roomId }, data: parsed.data });
    await writeAudit(req.user!.sub, "ROOM_UPDATED", "Room", room.id, `Updated room ${room.number}.`);
    return res.json({ room });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "That room number is already in use."); throw error; }
}));

router.delete("/rooms/:id", ...adminAccess, asyncRoute(async (req, res) => {
  try {
    const roomId = String(req.params.id);
    const [room, activeResidents] = await Promise.all([prisma.room.findUnique({ where: { id: roomId } }), prisma.resident.count({ where: { roomId, status: ResidentStatus.ACTIVE } })]);
    if (!room) return fail(res, 404, "Room not found.");
    if (activeResidents) return fail(res, 409, "Move residents out of this room before removing it.");
    await prisma.room.delete({ where: { id: room.id } });
    await writeAudit(req.user!.sub, "ROOM_REMOVED", "Room", room.id, `Removed room ${room.number}.`);
    return res.json({ message: "Room removed." });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Room not found."); throw error; }
}));

router.get("/audit", ...adminAccess, asyncRoute(async (req, res) => {
  const take = Math.min(Math.max(Number(req.query.limit ?? 50), 1), 100);
  const logs = await prisma.auditLog.findMany({ take, orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true, email: true } } } });
  return res.json({ logs });
}));

export default router;
