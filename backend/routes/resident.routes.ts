import { residentCareObservations } from "./care-observations.routes";
import { Router, type Response } from "express";
import { AccountStatus, AssistanceStatus, AppointmentStatus, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const residentOnly = [authenticate, requireRole(Role.RESIDENT)];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

async function activeResidentForUser(userId: string) {
  const account = await prisma.user.findFirst({
    where: { id: userId, role: Role.RESIDENT, status: AccountStatus.ACTIVE },
    select: { id: true },
  });
  if (!account) return null;
  return prisma.resident.findFirst({
    where: { userId, status: ResidentStatus.ACTIVE },
    select: { id: true, firstName: true, lastName: true, room: { select: { number: true, wing: true } } },
  });
}

router.get("/dashboard", ...residentOnly, asyncRoute(async (req, res) => {
  const resident = await activeResidentForUser((req as AuthRequest).user!.sub);
  if (!resident) return fail(res, 404, "Your resident profile is not linked yet. Please contact the care home team.");

  const [appointments, assistanceRequests] = await Promise.all([
    prisma.residentAppointment.findMany({
      where: { residentId: resident.id, status: AppointmentStatus.SCHEDULED, startsAt: { gte: new Date() } },
      orderBy: { startsAt: "asc" }, take: 8,
    }),
    prisma.assistanceRequest.findMany({
      where: { residentId: resident.id, status: { in: [AssistanceStatus.OPEN, AssistanceStatus.ACKNOWLEDGED] } },
      orderBy: { createdAt: "desc" }, take: 3,
    }),
  ]);
  return res.json({ resident, appointments, assistanceRequests });
}));

router.post("/assistance-requests", ...residentOnly, asyncRoute(async (req, res) => {
  const parsed = z.object({ message: z.string().trim().max(300).optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return fail(res, 400, "The note must be 300 characters or fewer.");
  const userId = (req as AuthRequest).user!.sub;
  const resident = await activeResidentForUser(userId);
  if (!resident) return fail(res, 404, "Your resident profile is not linked yet. Please contact the care home team.");

  const openRequest = await prisma.assistanceRequest.findFirst({
    where: { residentId: resident.id, status: { in: [AssistanceStatus.OPEN, AssistanceStatus.ACKNOWLEDGED] } },
    orderBy: { createdAt: "desc" },
  });
  if (openRequest) return res.status(409).json({ error: "Your care team already has an open help request.", request: openRequest });

  const assistanceRequest = await prisma.assistanceRequest.create({
    data: { residentId: resident.id, message: parsed.data.message || null },
  });
  await writeAudit(userId, "RESIDENT_ASSISTANCE_REQUESTED", "AssistanceRequest", assistanceRequest.id, `${resident.firstName} ${resident.lastName} requested assistance.`);
  return res.status(201).json({ request: assistanceRequest });
}));

router.patch("/assistance-requests/:id/cancel", ...residentOnly, asyncRoute(async (req, res) => {
  const userId = (req as AuthRequest).user!.sub;
  const resident = await activeResidentForUser(userId);
  if (!resident) return fail(res, 404, "Your resident profile is not linked yet. Please contact the care home team.");
  try {
    const request = await prisma.assistanceRequest.update({
      where: { id: String(req.params.id), residentId: resident.id, status: AssistanceStatus.OPEN },
      data: { status: AssistanceStatus.CANCELLED },
    });
    await writeAudit(userId, "RESIDENT_ASSISTANCE_CANCELLED", "AssistanceRequest", request.id, `${resident.firstName} ${resident.lastName} cancelled an assistance request.`);
    return res.json({ request });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return fail(res, 404, "This open request was not found.");
    throw error;
  }
}));

router.use(residentCareObservations);

export default router;
