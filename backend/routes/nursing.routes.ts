import { Router, type Response } from "express";
import { AccountStatus, CareTaskStatus, CareTaskType, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const nurseOnly = [authenticate, requireRole(Role.NURSE)];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const residentCard = { select: { id: true, firstName: true, lastName: true, careNote: true, room: { select: { id: true, number: true, wing: true } } } } as const;

router.get("/dashboard", ...nurseOnly, asyncRoute(async (req, res) => {
  const managerId = (req as AuthRequest).user!.sub;
  const [residentCount, staff, tasks, residents, handovers] = await Promise.all([
    prisma.resident.count({ where: { status: ResidentStatus.ACTIVE } }),
    prisma.user.findMany({ where: { status: AccountStatus.ACTIVE, role: { in: [Role.NURSE, Role.DOCTOR] } }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" } }),
    prisma.careTask.findMany({ where: { assignedToId: managerId, status: { not: CareTaskStatus.COMPLETED } }, include: { resident: residentCard }, orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }] }),
    prisma.resident.findMany({ where: { status: ResidentStatus.ACTIVE }, include: { room: { select: { id: true, number: true, wing: true } } }, orderBy: [{ room: { number: "asc" } }, { lastName: "asc" }] }),
    prisma.careTask.findMany({ where: { type: CareTaskType.HANDOVER, status: { not: CareTaskStatus.COMPLETED } }, include: { assignedTo: { select: { name: true } } }, orderBy: { dueAt: "asc" }, take: 4 }),
  ]);
  const activeNurses = staff.filter(person => person.role === Role.NURSE).length;
  const nextHandover = handovers[0] ?? null;
  return res.json({
    metrics: { residentsInCare: residentCount, teamOnShift: activeNurses, tasksRemaining: tasks.filter(task => task.type === CareTaskType.CARE_TASK).length, nextHandoverAt: nextHandover?.dueAt ?? null },
    residents,
    tasks,
    team: staff,
    handovers,
  });
}));

router.patch("/tasks/:id/status", ...nurseOnly, asyncRoute(async (req, res) => {
  const parsed = z.object({ status: z.nativeEnum(CareTaskStatus) }).safeParse(req.body);
  if (!parsed.success || parsed.data.status === CareTaskStatus.UPCOMING) return fail(res, 400, "Choose in progress or completed.");
  const managerId = (req as AuthRequest).user!.sub;
  try {
    const task = await prisma.careTask.update({
      where: { id: String(req.params.id), assignedToId: managerId, type: CareTaskType.CARE_TASK },
      data: { status: parsed.data.status }, include: { resident: residentCard },
    });
    await writeAudit(managerId, "NURSING_TASK_UPDATED", "CareTask", task.id, `${task.title} marked ${task.status.toLowerCase()}.`);
    return res.json({ task });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "This task is not assigned to your account.");
    throw error;
  }
}));

export default router;
