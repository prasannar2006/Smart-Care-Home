import { CareTaskStatus, CareTaskType, PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("ChangeMe123!", 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@smartcarehome.local" },
    update: {},
    create: {
      name: "Site Administrator",
      email: "admin@smartcarehome.local",
      passwordHash,
      mustChangePassword: true,
      role: Role.ADMIN,
    },
  });

  const staff = [
    { name: "Sita Gurung", email: "sita.gurung@smartcarehome.local", role: Role.NURSE },
    { name: "Dr. Arun Shrestha", email: "arun.shrestha@smartcarehome.local", role: Role.DOCTOR },
    { name: "Maya Thapa", email: "maya.thapa@smartcarehome.local", role: Role.NURSE },
  ];
  for (const person of staff) {
    await prisma.user.upsert({
      where: { email: person.email },
      update: {},
      create: { ...person, passwordHash, mustChangePassword: true, status: "ACTIVE" },
    });
  }

  const residentAccount = await prisma.user.upsert({
    where: { email: "kamala.sharma@resident.smartcarehome.local" },
    update: {},
    create: {
      name: "Kamala Sharma",
      email: "kamala.sharma@resident.smartcarehome.local",
      passwordHash,
      role: Role.RESIDENT,
      mustChangePassword: true,
    },
  });

  const rooms = [
    { number: "A-101", wing: "Garden wing", capacity: 2 },
    { number: "A-102", wing: "Garden wing", capacity: 2 },
    { number: "B-204", wing: "Riverside wing", capacity: 1 },
    { number: "B-205", wing: "Riverside wing", capacity: 2 },
  ];
  for (const room of rooms) await prisma.room.upsert({ where: { number: room.number }, update: {}, create: room });

  const roomA = await prisma.room.findUniqueOrThrow({ where: { number: "A-101" } });
  const roomB = await prisma.room.findUniqueOrThrow({ where: { number: "B-204" } });
  const residents = [
    { firstName: "Kamala", lastName: "Sharma", email: residentAccount.email, roomId: roomA.id, careNote: "Routine review due this week." },
    { firstName: "Hari Prasad", lastName: "Adhikari", roomId: roomB.id, careNote: "Family visit expected Friday." },
    { firstName: "Laxmi", lastName: "Karki", roomId: roomA.id, careNote: "Settling in well." },
    { firstName: "Bikash", lastName: "Kandel", roomId: null, careNote: "Room allocation required." },
  ];
  for (const resident of residents) {
    await prisma.resident.upsert({
      where: { id: `seed-${resident.firstName.toLowerCase().replaceAll(" ", "-")}` },
      update: {},
      create: { id: `seed-${resident.firstName.toLowerCase().replaceAll(" ", "-")}`, ...resident },
    });
  }

  const kamala = await prisma.resident.findUniqueOrThrow({ where: { id: "seed-kamala" } });
  await prisma.resident.update({ where: { id: kamala.id }, data: { userId: residentAccount.id } });

  const appointmentAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await prisma.residentAppointment.upsert({
    where: { id: "seed-kamala-appointment" },
    update: {},
    create: {
      id: "seed-kamala-appointment",
      residentId: kamala.id,
      title: "Wellbeing check-in",
      details: "A member of your care team will meet with you.",
      location: "Care home",
      startsAt: appointmentAt,
    },
  });

  const doctor = await prisma.user.findUniqueOrThrow({ where: { email: "arun.shrestha@smartcarehome.local" } });
  const nurseManager = await prisma.user.findUniqueOrThrow({ where: { email: "sita.gurung@smartcarehome.local" } });
  const seededResidents = await prisma.resident.findMany({ where: { id: { startsWith: "seed-" } } });
  const hari = seededResidents.find(resident => resident.firstName === "Hari Prasad")!;
  const laxmi = seededResidents.find(resident => resident.firstName === "Laxmi")!;

  for (const resident of [kamala, hari, laxmi]) {
    await prisma.residentAssignment.upsert({
      where: { residentId_userId: { residentId: resident.id, userId: doctor.id } },
      update: {},
      create: { residentId: resident.id, userId: doctor.id },
    });
  }
  for (const resident of seededResidents) {
    await prisma.residentAssignment.upsert({
      where: { residentId_userId: { residentId: resident.id, userId: nurseManager.id } },
      update: {},
      create: { residentId: resident.id, userId: nurseManager.id },
    });
  }

  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  const atSevenPm = new Date();
  atSevenPm.setHours(19, 0, 0, 0);
  if (atSevenPm.getTime() < Date.now()) atSevenPm.setDate(atSevenPm.getDate() + 1);
  const tasks = [
    { id: "seed-appointment-kamala", type: CareTaskType.APPOINTMENT, title: "Morning wellbeing review", details: "Routine review and discuss this week’s care plan.", residentId: kamala.id, assignedToId: doctor.id, dueAt: inMinutes(45), shift: "Today" },
    { id: "seed-appointment-hari", type: CareTaskType.APPOINTMENT, title: "Follow-up consultation", details: "Review recent observations with the resident.", residentId: hari.id, assignedToId: doctor.id, dueAt: inMinutes(105), shift: "Today" },
    { id: "seed-appointment-laxmi", type: CareTaskType.APPOINTMENT, title: "Care plan check-in", details: "Confirm current goals and record any updates.", residentId: laxmi.id, assignedToId: doctor.id, dueAt: inMinutes(190), shift: "Today" },
    { id: "seed-review-hari", type: CareTaskType.CLINICAL_REVIEW, title: "Review recent observations", details: "Review the latest notes and observations for follow-up.", residentId: hari.id, assignedToId: doctor.id, dueAt: inMinutes(70), shift: "Today" },
    { id: "seed-care-plan-kamala", type: CareTaskType.CARE_PLAN_REVIEW, title: "Care plan review", details: "Review the current goals and update the plan if needed.", residentId: kamala.id, assignedToId: doctor.id, dueAt: inMinutes(240), shift: "Today" },
    { id: "seed-task-medication", type: CareTaskType.CARE_TASK, title: "Morning medication round", details: "Confirm and record scheduled medication administration.", residentId: kamala.id, assignedToId: nurseManager.id, dueAt: inMinutes(20), shift: "Day shift" },
    { id: "seed-task-vitals", type: CareTaskType.CARE_TASK, title: "Record morning observations", details: "Record the scheduled vital-sign observations.", residentId: hari.id, assignedToId: nurseManager.id, dueAt: inMinutes(55), shift: "Day shift" },
    { id: "seed-task-family", type: CareTaskType.CARE_TASK, title: "Prepare family update", details: "Check the approved update before it is shared.", residentId: laxmi.id, assignedToId: nurseManager.id, dueAt: inMinutes(140), shift: "Day shift" },
    { id: "seed-handover", type: CareTaskType.HANDOVER, title: "Evening handover", details: "Prepare key resident updates for the incoming team.", residentId: null, assignedToId: nurseManager.id, dueAt: atSevenPm, shift: "Day → evening" },
  ];
  for (const task of tasks) {
    await prisma.careTask.upsert({
      where: { id: task.id },
      update: {},
      create: { ...task, status: CareTaskStatus.UPCOMING },
    });
  }

  // Fictional examples for the resident Updates screen.
  for (const entry of [
    { id: "seed-care-kamala-breakfast", activity: "Breakfast support", note: "Breakfast was served in the dining room.", pulse: null, temperature: null },
    { id: "seed-care-kamala-checkin", activity: "Morning check in", note: "A routine care check in was recorded.", pulse: 72, temperature: 36.6 },
  ]) {
    await prisma.careObservation.upsert({
      where: { id: entry.id },
      update: {},
      create: { ...entry, residentId: kamala.id, authorId: nurseManager.id, shared: true },
    });
  }

  // Fictional Sprint 6 examples for local demonstrations.
  await prisma.medicalRecord.upsert({
    where: { id: "seed-medical-kamala" }, update: {},
    create: { id: "seed-medical-kamala", residentId: kamala.id, authorId: doctor.id,
      type: "CONSULTATION", findings: "Fictional routine consultation recorded for the demonstration.",
      plan: "Review the resident's care goals at the next scheduled visit." },
  });
  await prisma.carePlan.upsert({
    where: { id: "seed-plan-kamala" }, update: {},
    create: { id: "seed-plan-kamala", residentId: kamala.id, doctorId: doctor.id,
      title: "Daily wellbeing support", goals: "Support the resident's preferred daily routine.",
      actions: "Record daily wellbeing observations and review at the next visit.", reviewAt: inMinutes(10080) },
  });
  await prisma.medicationOrder.upsert({
    where: { id: "seed-order-kamala" }, update: {},
    create: { id: "seed-order-kamala", residentId: kamala.id, doctorId: doctor.id,
      name: "Fictional demonstration order", dose: "Example only", frequency: "One scheduled entry",
      startAt: inMinutes(10), scheduledTimes: [inMinutes(20)],
      instructions: "Demonstration data only. No clinical use." },
  });

  if (!(await prisma.auditLog.count())) {
    await prisma.auditLog.create({
      data: { actorId: admin.id, action: "SYSTEM_SEEDED", entity: "System", summary: "Admin workspace initialized with sample records." },
    });
  }
}

main().finally(() => prisma.$disconnect());
