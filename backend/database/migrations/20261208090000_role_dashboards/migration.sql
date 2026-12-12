CREATE TYPE "CareTaskType" AS ENUM (
  'APPOINTMENT',
  'CLINICAL_REVIEW',
  'CARE_PLAN_REVIEW',
  'CARE_TASK',
  'HANDOVER'
);

CREATE TYPE "CareTaskStatus" AS ENUM ('UPCOMING', 'IN_PROGRESS', 'COMPLETED');

CREATE TABLE "ResidentAssignment" (
  "id" TEXT NOT NULL,
  "residentId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ResidentAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CareTask" (
  "id" TEXT NOT NULL,
  "type" "CareTaskType" NOT NULL,
  "title" TEXT NOT NULL,
  "details" TEXT,
  "status" "CareTaskStatus" NOT NULL DEFAULT 'UPCOMING',
  "dueAt" TIMESTAMP(3),
  "shift" TEXT,
  "residentId" TEXT,
  "assignedToId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CareTask_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ResidentAssignment_residentId_userId_key" ON "ResidentAssignment"("residentId", "userId");
CREATE INDEX "ResidentAssignment_userId_idx" ON "ResidentAssignment"("userId");
CREATE INDEX "CareTask_type_status_dueAt_idx" ON "CareTask"("type", "status", "dueAt");
CREATE INDEX "CareTask_assignedToId_idx" ON "CareTask"("assignedToId");
CREATE INDEX "CareTask_residentId_idx" ON "CareTask"("residentId");

ALTER TABLE "ResidentAssignment" ADD CONSTRAINT "ResidentAssignment_residentId_fkey"
  FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResidentAssignment" ADD CONSTRAINT "ResidentAssignment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CareTask" ADD CONSTRAINT "CareTask_residentId_fkey"
  FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CareTask" ADD CONSTRAINT "CareTask_assignedToId_fkey"
  FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
