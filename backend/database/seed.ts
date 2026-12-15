import { PrismaClient, Role } from "@prisma/client";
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
      create: { ...person, passwordHash, status: "ACTIVE" },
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

  if (!(await prisma.auditLog.count())) {
    await prisma.auditLog.create({
      data: { actorId: admin.id, action: "SYSTEM_SEEDED", entity: "System", summary: "Admin workspace initialized with sample records." },
    });
  }
}

main().finally(() => prisma.$disconnect());
