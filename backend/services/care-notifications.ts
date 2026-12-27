import { Role, type Prisma } from "@prisma/client";

export async function notifyResidentContacts(
  tx: Prisma.TransactionClient, residentId: string, type: string, title: string, message: string,
) {
  const resident = await tx.resident.findUnique({ where: { id: residentId }, select: { userId: true } });
  const family = await tx.residentAssignment.findMany({
    where: { residentId, user: { role: Role.FAMILY } }, select: { userId: true },
  });
  const recipients = [...new Set([resident?.userId, ...family.map(link => link.userId)].filter((id): id is string => Boolean(id)))];
  if (recipients.length) await tx.careNotification.createMany({
    data: recipients.map(userId => ({ userId, type, title, message })),
  });
}
