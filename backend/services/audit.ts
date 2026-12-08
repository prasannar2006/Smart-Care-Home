import { prisma } from "../config/database";

export function writeAudit(actorId: string, action: string, entity: string, entityId: string | null, summary: string) {
  return prisma.auditLog.create({ data: { actorId, action, entity, entityId, summary } });
}
