import { Router, type Response } from "express";
import { AccountStatus, AssistanceStatus, Prisma, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";

const router = Router();
const nurseOnly = [authenticate, requireRole(Role.NURSE)];
const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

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

export default router;
