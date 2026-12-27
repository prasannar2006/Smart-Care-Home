import { Router } from "express";
import { AdministrationOutcome, AppointmentStatus, CarePlanStatus, IncidentStatus, MedicationOrderStatus, Prisma, ResidentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, requireRole, type AuthRequest } from "../middleware/auth";
import { writeAudit } from "../services/audit";
import { detectTrends, trendMetrics } from "../services/trend-rules";
import { vitalEntry } from "../services/vital-entry";
import { notifyResidentContacts } from "../services/care-notifications";

const router = Router();
router.use(authenticate, requireRole(Role.DOCTOR, Role.NURSE));
const doctor = requireRole(Role.DOCTOR);
const nurse = requireRole(Role.NURSE);
const actor = (req: AuthRequest) => req.user!;
const scope = (req: AuthRequest): Prisma.ResidentWhereInput => ({
  status: ResidentStatus.ACTIVE,
  OR: [
    { careTeam: { some: { userId: actor(req).sub } } },
    ...(actor(req).role === Role.NURSE ? [{ careTasks: { some: { assignedToId: actor(req).sub } } }] : []),
  ],
});
const residentId = z.string().min(1);
const text = z.string().trim().min(1).max(4000);
const date = z.string().datetime({ offset: true }).transform(value => new Date(value));
const author = { select: { id: true, name: true } } as const;
const activeResident = async (req: AuthRequest, id: string) => prisma.resident.findFirst({
  where: { ...scope(req), id }, select: { id: true },
});
const missing = (res: import("express").Response) => res.status(404).json({ error: "Assigned resident or record not found." });

router.get("/residents", asyncRoute(async (req, res) => {
  const residents = await prisma.resident.findMany({
    where: scope(req as AuthRequest),
    select: { id: true, firstName: true, lastName: true, room: { select: { number: true, wing: true } } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  return res.json({ residents });
}));

router.get("/residents/:id", asyncRoute(async (req, res) => {
  const id = String(req.params.id);
  if (!await activeResident(req as AuthRequest, id)) return missing(res);
  const [records, observations, medications, plans, incidents, reviews] = await Promise.all([
    prisma.medicalRecord.findMany({ where: { residentId: id }, include: { author }, orderBy: { recordedAt: "desc" }, take: 100 }),
    prisma.careObservation.findMany({
      where: { residentId: id, OR: [{ systolic: { not: null } }, { pulse: { not: null } }, { temperature: { not: null } }, { oxygen: { not: null } }] },
      include: { author }, orderBy: { createdAt: "desc" }, take: 100,
    }),
    prisma.medicationOrder.findMany({
      where: { residentId: id }, include: { doctor: author, administrations: { include: { author }, orderBy: { scheduledAt: "desc" } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.carePlan.findMany({
      where: { residentId: id }, include: { doctor: author, notes: { include: { author }, orderBy: { createdAt: "desc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.incident.findMany({ where: { residentId: id }, include: { reporter: author, reviewer: author }, orderBy: { occurredAt: "desc" } }),
    prisma.trendReview.findMany({ where: { residentId: id }, select: { metric: true, latestObservationId: true, note: true } }),
  ]);
  const trends = detectTrends(observations).map(flag => ({
    ...flag, review: reviews.find(r => r.metric === flag.metric && r.latestObservationId === flag.latestObservationId)?.note ?? null,
  }));
  return res.json({ records, observations, medications, plans, incidents, trends });
}));

router.post("/records", doctor, asyncRoute(async (req, res) => {
  const data = z.object({ residentId, type: z.enum(["CONSULTATION", "HISTORY", "REVIEW"]), findings: text,
    assessment: text.optional(), plan: text.optional(), recordedAt: date.optional() }).parse(req.body);
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const record = await prisma.medicalRecord.create({ data: { ...data, authorId: actor(req as AuthRequest).sub }, include: { author } });
  await writeAudit(actor(req as AuthRequest).sub, "MEDICAL_RECORD_CREATED", "MedicalRecord", record.id, "Medical record added.");
  return res.status(201).json({ record });
}));

router.post("/vitals", asyncRoute(async (req, res) => {
  const data = vitalEntry.parse(req.body);
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const entry = await prisma.careObservation.create({
    data: { ...data, activity: "Vital signs", authorId: actor(req as AuthRequest).sub }, include: { author },
  });
  await writeAudit(actor(req as AuthRequest).sub, "VITALS_RECORDED", "CareObservation", entry.id, "Vital signs recorded.");
  return res.status(201).json({ entry });
}));

router.post("/medications", doctor, asyncRoute(async (req, res) => {
  const data = z.object({ residentId, name: text, dose: text, frequency: text, instructions: text.optional(),
    startAt: date, endAt: date.optional(), scheduledTimes: z.array(date).min(1).max(500),
  }).parse(req.body);
  if (data.endAt && data.endAt < data.startAt) return res.status(400).json({ error: "End must follow start." });
  if (data.scheduledTimes.some(time => time < data.startAt || (data.endAt && time > data.endAt))) return res.status(400).json({ error: "Scheduled times must fall within the order dates." });
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const order = await prisma.medicationOrder.create({ data: { ...data, scheduledTimes: [...new Set(data.scheduledTimes.map(d => d.toISOString()))].map(d => new Date(d)), doctorId: actor(req as AuthRequest).sub }, include: { doctor: author, administrations: true } });
  await writeAudit(actor(req as AuthRequest).sub, "MEDICATION_ORDER_CREATED", "MedicationOrder", order.id, "Medication order recorded.");
  return res.status(201).json({ order });
}));

router.patch("/medications/:id/end", doctor, asyncRoute(async (req, res) => {
  const order = await prisma.medicationOrder.findFirst({ where: { id: String(req.params.id), resident: scope(req as AuthRequest) } });
  if (!order) return missing(res);
  const updated = await prisma.medicationOrder.update({ where: { id: order.id }, data: { status: MedicationOrderStatus.ENDED } });
  await writeAudit(actor(req as AuthRequest).sub, "MEDICATION_ORDER_ENDED", "MedicationOrder", order.id, "Medication order ended.");
  return res.json({ order: updated });
}));

router.post("/medications/:id/administrations", nurse, asyncRoute(async (req, res) => {
  const data = z.object({ scheduledAt: date, outcome: z.nativeEnum(AdministrationOutcome), note: text.optional() }).parse(req.body);
  const order = await prisma.medicationOrder.findFirst({ where: { id: String(req.params.id), status: MedicationOrderStatus.ACTIVE, resident: scope(req as AuthRequest) } });
  if (!order) return missing(res);
  if (!order.scheduledTimes.some(time => time.getTime() === data.scheduledAt.getTime())) return res.status(400).json({ error: "Choose a scheduled dose." });
  try {
    const administration = await prisma.medicationAdministration.create({ data: { ...data, orderId: order.id, authorId: actor(req as AuthRequest).sub }, include: { author } });
    await writeAudit(actor(req as AuthRequest).sub, "MEDICATION_OUTCOME_RECORDED", "MedicationAdministration", administration.id, "Medication outcome recorded.");
    return res.status(201).json({ administration });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "This scheduled dose already has an outcome." });
    throw error;
  }
}));

const planInput = z.object({ title: text, goals: text, actions: text, reviewAt: date.optional() });
router.post("/plans", doctor, asyncRoute(async (req, res) => {
  const data = planInput.extend({ residentId }).parse(req.body);
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const plan = await prisma.carePlan.create({ data: { ...data, doctorId: actor(req as AuthRequest).sub }, include: { doctor: author, notes: true } });
  await writeAudit(actor(req as AuthRequest).sub, "CARE_PLAN_CREATED", "CarePlan", plan.id, "Care plan created.");
  return res.status(201).json({ plan });
}));

router.patch("/plans/:id", doctor, asyncRoute(async (req, res) => {
  const data = planInput.extend({ status: z.nativeEnum(CarePlanStatus), reviewAt: date.nullable().optional() }).parse(req.body);
  const plan = await prisma.carePlan.findFirst({ where: { id: String(req.params.id), resident: scope(req as AuthRequest) } });
  if (!plan) return missing(res);
  const updated = await prisma.carePlan.update({ where: { id: plan.id }, data });
  await writeAudit(actor(req as AuthRequest).sub, "CARE_PLAN_UPDATED", "CarePlan", plan.id, "Care plan updated.");
  return res.json({ plan: updated });
}));

router.post("/plans/:id/notes", asyncRoute(async (req, res) => {
  const data = z.object({ note: text }).parse(req.body);
  const plan = await prisma.carePlan.findFirst({ where: { id: String(req.params.id), resident: scope(req as AuthRequest) } });
  if (!plan) return missing(res);
  const note = await prisma.carePlanNote.create({ data: { ...data, planId: plan.id, authorId: actor(req as AuthRequest).sub }, include: { author } });
  await writeAudit(actor(req as AuthRequest).sub, "CARE_PLAN_NOTE_CREATED", "CarePlanNote", note.id, "Care plan progress recorded.");
  return res.status(201).json({ note });
}));

router.post("/incidents", nurse, asyncRoute(async (req, res) => {
  const data = z.object({ residentId, category: z.string().trim().min(1).max(120), description: text, occurredAt: date }).parse(req.body);
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const incident = await prisma.incident.create({ data: { ...data, reporterId: actor(req as AuthRequest).sub }, include: { reporter: author, reviewer: author } });
  await writeAudit(actor(req as AuthRequest).sub, "INCIDENT_REPORTED", "Incident", incident.id, "Care incident reported.");
  return res.status(201).json({ incident });
}));

router.patch("/incidents/:id/review", doctor, asyncRoute(async (req, res) => {
  const data = z.object({ reviewNote: text }).parse(req.body);
  const incident = await prisma.incident.findFirst({ where: { id: String(req.params.id), resident: scope(req as AuthRequest), status: IncidentStatus.OPEN } });
  if (!incident) return missing(res);
  const updated = await prisma.incident.update({ where: { id: incident.id }, data: {
    ...data, status: IncidentStatus.REVIEWED, reviewerId: actor(req as AuthRequest).sub, reviewedAt: new Date(),
  } });
  await writeAudit(actor(req as AuthRequest).sub, "INCIDENT_REVIEWED", "Incident", incident.id, "Care incident reviewed.");
  return res.json({ incident: updated });
}));

router.post("/residents/:id/trends/:metric/review", asyncRoute(async (req, res) => {
  const id = String(req.params.id);
  const metric = z.enum(trendMetrics).parse(req.params.metric);
  const data = z.object({ latestObservationId: z.string().min(1), note: text }).parse(req.body);
  if (!await activeResident(req as AuthRequest, id)) return missing(res);
  const readings = await prisma.careObservation.findMany({
    where: { residentId: id, OR: [{ systolic: { not: null } }, { diastolic: { not: null } }, { pulse: { not: null } }, { temperature: { not: null } }, { oxygen: { not: null } }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
  });
  const flag = detectTrends(readings).find(f => f.metric === metric && f.latestObservationId === data.latestObservationId);
  if (!flag) return res.status(409).json({ error: "The readings changed. Refresh the trend before reviewing." });
  const review = await prisma.trendReview.upsert({
    where: { residentId_metric_latestObservationId: { residentId: id, metric, latestObservationId: data.latestObservationId } },
    create: { residentId: id, metric, ...data, reviewerId: actor(req as AuthRequest).sub },
    update: { note: data.note, reviewerId: actor(req as AuthRequest).sub, reviewedAt: new Date() },
  });
  await writeAudit(actor(req as AuthRequest).sub, "TREND_REVIEWED", "TrendReview", review.id, "Vital-sign trend review recorded.");
  return res.status(201).json({ review });
}));

router.get("/appointments", doctor, asyncRoute(async (req, res) => {
  const appointments = await prisma.residentAppointment.findMany({
    where: { resident: scope(req as AuthRequest) },
    include: { resident: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: { startsAt: "desc" }, take: 200,
  });
  return res.json({ appointments });
}));

router.post("/appointments", doctor, asyncRoute(async (req, res) => {
  const data = z.object({ residentId, title: z.string().trim().min(1).max(120), startsAt: date,
    details: text.optional(), location: z.string().trim().max(120).optional() }).parse(req.body);
  if (!await activeResident(req as AuthRequest, data.residentId)) return missing(res);
  const appointment = await prisma.$transaction(async tx => {
    const saved = await tx.residentAppointment.create({ data: { ...data, doctorId: actor(req as AuthRequest).sub } });
    await notifyResidentContacts(tx, saved.residentId, "APPOINTMENT", "Appointment scheduled", "A new appointment is available in your care space.");
    return saved;
  });
  await writeAudit(actor(req as AuthRequest).sub, "APPOINTMENT_CREATED", "ResidentAppointment", appointment.id, "Resident appointment scheduled.");
  return res.status(201).json({ appointment });
}));

router.patch("/appointments/:id", doctor, asyncRoute(async (req, res) => {
  const data = z.object({ status: z.enum([AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED]) }).parse(req.body);
  const appointment = await prisma.residentAppointment.findFirst({
    where: { id: String(req.params.id), resident: scope(req as AuthRequest), status: AppointmentStatus.SCHEDULED },
  });
  if (!appointment) return missing(res);
  const updated = await prisma.residentAppointment.update({ where: { id: appointment.id }, data });
  await writeAudit(actor(req as AuthRequest).sub, "APPOINTMENT_UPDATED", "ResidentAppointment", appointment.id, "Appointment status updated.");
  return res.json({ appointment: updated });
}));

export default router;
