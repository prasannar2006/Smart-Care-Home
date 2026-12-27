import { Router } from "express";
import { ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import { notifyResidentContacts } from "../services/care-notifications";

export const nurseCareObservations = Router();
export const residentCareObservations = Router();
export const familyCareObservations = Router();

const entryInput = z.object({
  residentId: z.string().min(1),
  activity: z.string().trim().min(1).max(120),
  note: z.string().trim().max(1000).optional(),
  systolic: z.number().int().positive().optional(),
  diastolic: z.number().int().positive().optional(),
  pulse: z.number().int().positive().optional(),
  temperature: z.number().positive().optional(),
  oxygen: z.number().int().min(1).max(100).optional(),
  shared: z.boolean().default(false),
}).refine(value => (value.systolic === undefined) === (value.diastolic === undefined), {
  message: "Enter both blood pressure values.",
});

nurseCareObservations.get("/care-observations", authenticate, requireRole(Role.NURSE), asyncRoute(async (req, res) => {
  const residentId = typeof req.query.residentId === "string" ? req.query.residentId : undefined;
  if (!residentId) return res.status(400).json({ error: "Choose a resident." });
  const entries = await prisma.careObservation.findMany({
    where: { residentId }, orderBy: { createdAt: "desc" }, take: 50,
  });
  return res.json({ entries });
}));

nurseCareObservations.post("/care-observations", authenticate, requireRole(Role.NURSE), asyncRoute(async (req, res) => {
  const parsed = entryInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the entry." });
  const resident = await prisma.resident.findFirst({ where: { id: parsed.data.residentId, status: ResidentStatus.ACTIVE }, select: { id: true } });
  if (!resident) return res.status(404).json({ error: "Active resident not found." });
  const authorId = (req as AuthRequest).user!.sub;
  const entry = await prisma.$transaction(async tx => {
    const saved = await tx.careObservation.create({ data: { ...parsed.data, authorId } });
    if (saved.shared) await notifyResidentContacts(tx, saved.residentId, "CARE_UPDATE", "Care update available", "A new shared care update is available in your care space.");
    return saved;
  });
  await writeAudit(authorId, "CARE_OBSERVATION_CREATED", "CareObservation", entry.id, "Daily care observation recorded.");
  return res.status(201).json({ entry });
}));

residentCareObservations.get("/care-observations", authenticate, requireRole(Role.RESIDENT), asyncRoute(async (req, res) => {
  const resident = await prisma.resident.findFirst({
    where: { userId: (req as AuthRequest).user!.sub, status: ResidentStatus.ACTIVE }, select: { id: true },
  });
  if (!resident) return res.status(404).json({ error: "Resident profile not found." });
  const entries = await prisma.careObservation.findMany({
    where: { residentId: resident.id, shared: true }, orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, activity: true, note: true, systolic: true, diastolic: true, pulse: true, temperature: true, oxygen: true, createdAt: true },
  });
  return res.json({ entries });
}));

familyCareObservations.get("/residents", authenticate, requireRole(Role.FAMILY), asyncRoute(async (req, res) => {
  const links = await prisma.residentAssignment.findMany({
    where: { userId: (req as AuthRequest).user!.sub, resident: { status: ResidentStatus.ACTIVE } },
    select: { resident: { select: { id: true, firstName: true, lastName: true } } },
  });
  return res.json({ residents: links.map(link => link.resident) });
}));

familyCareObservations.get("/residents/:id/updates", authenticate, requireRole(Role.FAMILY), asyncRoute(async (req, res) => {
  const link = await prisma.residentAssignment.findFirst({
    where: { userId: (req as AuthRequest).user!.sub, residentId: String(req.params.id), resident: { status: ResidentStatus.ACTIVE } },
    select: { residentId: true },
  });
  if (!link) return res.status(404).json({ error: "Linked resident not found." });
  const entries = await prisma.careObservation.findMany({
    where: { residentId: link.residentId, shared: true }, orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, activity: true, note: true, systolic: true, diastolic: true, pulse: true, temperature: true, oxygen: true, createdAt: true },
  });
  return res.json({ entries });
}));
