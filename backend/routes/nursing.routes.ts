import { nurseCareObservations } from "./care-observations.routes";
import { Router, type Response } from "express";
import { AccountStatus, AssistanceStatus, CareTaskStatus, CareTaskType, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const nurseOnly = [authenticate, requireRole(Role.NURSE)];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });
const residentCard = { select: { id: true, firstName: true, lastName: true, careNote: true, room: { select: { id: true, number: true, wing: true } } } } as const;
const assignmentInclude = {
  resident: residentCard,
  assignedTo: { select: { id: true, name: true } },
} as const;
const assignmentInput = z.object({
  nurseId: z.string().min(1),
  residentId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  details: z.string().trim().max(2000).optional(),
  shift: z.enum(["Day", "Evening", "Night"]),
  dueAt: z.string().datetime({ offset: true }).transform(value => new Date(value)),
});

// The existing nursing workspace manages the care duty schedule.
router.get("/assignments", ...nurseOnly, asyncRoute(async (_req, res) => {
  const [nurses, residents, duties] = await Promise.all([
    prisma.user.findMany({
      where: { role: Role.NURSE, status: AccountStatus.ACTIVE },
      select: { id: true, name: true }, orderBy: { name: "asc" },
    }),
    prisma.resident.findMany({
      where: { status: ResidentStatus.ACTIVE },
      select: { id: true, firstName: true, lastName: true, room: { select: { number: true } } },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    prisma.careTask.findMany({
      where: { type: CareTaskType.CARE_TASK, assignedTo: { role: Role.NURSE } },
      include: assignmentInclude, orderBy: { createdAt: "desc" }, take: 300,
    }),
  ]);
  return res.json({ nurses, residents, duties });
}));

router.post("/assignments", ...nurseOnly, asyncRoute(async (req, res) => {
  const parsed = assignmentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the duty details.");
  const { nurseId, residentId, title, details, shift, dueAt } = parsed.data;
  const [nurse, resident] = await Promise.all([
    prisma.user.findFirst({ where: { id: nurseId, role: Role.NURSE, status: AccountStatus.ACTIVE }, select: { id: true } }),
    prisma.resident.findFirst({ where: { id: residentId, status: ResidentStatus.ACTIVE }, select: { id: true } }),
  ]);
  if (!nurse || !resident) return fail(res, 404, "Choose an active nurse and resident.");
  const duty = await prisma.careTask.create({
    data: { type: CareTaskType.CARE_TASK, title, details, shift, dueAt, residentId, assignedToId: nurseId },
    include: assignmentInclude,
  });
  await writeAudit((req as AuthRequest).user!.sub, "NURSING_DUTY_ASSIGNED", "CareTask", duty.id, "Nursing duty assigned.");
  return res.status(201).json({ duty });
}));

router.patch("/assignments/:id", ...nurseOnly, asyncRoute(async (req, res) => {
  const parsed = assignmentInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check the duty details.");
  const { nurseId, residentId, title, details, shift, dueAt } = parsed.data;
  const [nurse, resident, existing] = await Promise.all([
    prisma.user.findFirst({ where: { id: nurseId, role: Role.NURSE, status: AccountStatus.ACTIVE }, select: { id: true } }),
    prisma.resident.findFirst({ where: { id: residentId, status: ResidentStatus.ACTIVE }, select: { id: true } }),
    prisma.careTask.findFirst({ where: { id: String(req.params.id), type: CareTaskType.CARE_TASK, status: CareTaskStatus.UPCOMING, assignedTo: { role: Role.NURSE } }, select: { id: true } }),
  ]);
  if (!nurse || !resident || !existing) return fail(res, 404, "Choose an upcoming duty, active nurse and resident.");
  const duty = await prisma.careTask.update({
    where: { id: existing.id, status: CareTaskStatus.UPCOMING },
    data: { title, details: details || null, shift, dueAt, residentId, assignedToId: nurseId },
    include: assignmentInclude,
  });
  await writeAudit((req as AuthRequest).user!.sub, "NURSING_DUTY_UPDATED", "CareTask", duty.id, "Nursing duty assignment updated.");
  return res.json({ duty });
}));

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

router.get("/assistance-requests", ...nurseOnly, asyncRoute(async (req, res) => {
  const nurse = await prisma.user.findFirst({ where: { id: (req as AuthRequest).user!.sub, role: Role.NURSE, status: AccountStatus.ACTIVE }, select: { id: true } });
  if (!nurse) return fail(res, 401, "This account is no longer active.");
  const requests = await prisma.assistanceRequest.findMany({
    where: { status: { in: [AssistanceStatus.OPEN, AssistanceStatus.ACKNOWLEDGED] } },
    include: { resident: { select: { firstName: true, lastName: true, room: { select: { number: true, wing: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  return res.json({ requests });
}));

router.patch("/assistance-requests/:id", ...nurseOnly, asyncRoute(async (req, res) => {
  const parsed = z.object({ status: z.enum([AssistanceStatus.ACKNOWLEDGED, AssistanceStatus.RESOLVED]) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Choose acknowledged or resolved.");
  const nurseId = (req as AuthRequest).user!.sub;
  const nurse = await prisma.user.findFirst({ where: { id: nurseId, role: Role.NURSE, status: AccountStatus.ACTIVE }, select: { id: true } });
  if (!nurse) return fail(res, 401, "This account is no longer active.");
  try {
    const request = await prisma.assistanceRequest.update({
      where: { id: String(req.params.id), status: { in: [AssistanceStatus.OPEN, AssistanceStatus.ACKNOWLEDGED] } },
      data: { status: parsed.data.status },
      include: { resident: { select: { firstName: true, lastName: true } } },
    });
    const residentName = `${request.resident.firstName} ${request.resident.lastName}`;
    await writeAudit(nurseId, "ASSISTANCE_REQUEST_UPDATED", "AssistanceRequest", request.id, `${residentName}'s assistance request marked ${request.status.toLowerCase()}.`);
    return res.json({ request });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "This open request was not found.");
    throw error;
  }
}));

router.use(nurseCareObservations);

export default router;
