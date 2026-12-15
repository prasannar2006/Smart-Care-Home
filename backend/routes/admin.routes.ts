import { Router, type Response } from "express";
import { AccountStatus, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database";
import { adminAccess, asyncRoute, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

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
  const resident = await prisma.resident.create({ data: residentData(parsed.data), include: { room: true } });
  await writeAudit(req.user!.sub, "RESIDENT_CREATED", "Resident", resident.id, `Added ${resident.firstName} ${resident.lastName}.`);
  return res.status(201).json({ resident });
}));

router.put("/residents/:id", ...adminAccess, asyncRoute(async (req, res) => {
  const parsed = residentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the resident details.");
  try {
    const resident = await prisma.resident.update({ where: { id: String(req.params.id) }, data: residentData(parsed.data), include: { room: true } });
    await writeAudit(req.user!.sub, "RESIDENT_UPDATED", "Resident", resident.id, `Updated ${resident.firstName} ${resident.lastName}.`);
    return res.json({ resident });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "Resident not found."); throw error; }
}));

router.delete("/residents/:id", ...adminAccess, asyncRoute(async (req, res) => {
  try {
    const resident = await prisma.resident.update({ where: { id: String(req.params.id) }, data: { status: ResidentStatus.INACTIVE, roomId: null } });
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
  const parsed = userInput.extend({ password: z.string().min(8) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the account details.");
  const { password, ...data } = parsed.data;
  try {
    const user = await prisma.user.create({ data: { ...data, email: data.email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12) }, select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } });
    await writeAudit(req.user!.sub, "USER_CREATED", "User", user.id, `Created ${user.role.toLowerCase()} account for ${user.name}.`);
    return res.status(201).json({ user });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail(res, 409, "An account with this email already exists."); throw error; }
}));

router.put("/users/:id", ...adminAccess, asyncRoute(async (req, res) => {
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
