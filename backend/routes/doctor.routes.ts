import { Router, type Response } from "express";
import { CareTaskStatus, CareTaskType, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const doctorOnly = [authenticate, requireRole(Role.DOCTOR)];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const residentCard = { select: { id: true, firstName: true, lastName: true, careNote: true, room: { select: { id: true, number: true, wing: true } } } } as const;

router.get("/dashboard", ...doctorOnly, asyncRoute(async (req, res) => {
  const doctorId = (req as AuthRequest).user!.sub;
  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
  const assignments = await prisma.residentAssignment.findMany({
    where: { userId: doctorId, resident: { status: ResidentStatus.ACTIVE } },
    include: { resident: residentCard }, orderBy: { assignedAt: "asc" },
  });
  const assignedResidents = assignments.map(assignment => assignment.resident);
  const tasks = await prisma.careTask.findMany({
    where: { assignedToId: doctorId, status: { not: CareTaskStatus.COMPLETED } },
    include: { resident: residentCard }, orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
  });
  const appointmentsToday = tasks.filter(task => task.type === CareTaskType.APPOINTMENT && task.dueAt && task.dueAt >= dayStart && task.dueAt < dayEnd);
  const clinicalReviews = tasks.filter(task => task.type === CareTaskType.CLINICAL_REVIEW);
  const carePlans = tasks.filter(task => task.type === CareTaskType.CARE_PLAN_REVIEW);
  return res.json({
    metrics: { residents: assignedResidents.length, appointmentsToday: appointmentsToday.length, clinicalReviews: clinicalReviews.length, carePlansDue: carePlans.length },
    assignedResidents,
    appointmentsToday,
    clinicalReviews,
    carePlans,
    alerts: clinicalReviews.slice(0, 3),
  });
}));

router.patch("/tasks/:id/status", ...doctorOnly, asyncRoute(async (req, res) => {
  const parsed = z.object({ status: z.nativeEnum(CareTaskStatus) }).safeParse(req.body);
  if (!parsed.success || parsed.data.status === CareTaskStatus.UPCOMING) return fail(res, 400, "Choose in progress or completed.");
  const doctorId = (req as AuthRequest).user!.sub;
  try {
    const task = await prisma.careTask.update({
      where: { id: String(req.params.id), assignedToId: doctorId, type: { in: [CareTaskType.APPOINTMENT, CareTaskType.CLINICAL_REVIEW, CareTaskType.CARE_PLAN_REVIEW] } },
      data: { status: parsed.data.status }, include: { resident: residentCard },
    });
    await writeAudit(doctorId, "DOCTOR_TASK_UPDATED", "CareTask", task.id, `${task.title} marked ${task.status.toLowerCase()}.`);
    return res.json({ task });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "This task is not assigned to your account.");
    throw error;
  }
}));

export default router;
