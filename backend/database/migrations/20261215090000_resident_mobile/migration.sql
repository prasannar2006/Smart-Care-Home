ALTER TYPE "Role" ADD VALUE 'RESIDENT';

CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "AssistanceStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'CANCELLED');

ALTER TABLE "Resident" ADD COLUMN "userId" TEXT;
CREATE UNIQUE INDEX "Resident_userId_key" ON "Resident"("userId");
ALTER TABLE "Resident" ADD CONSTRAINT "Resident_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ResidentAppointment" (
  "id" TEXT NOT NULL,
  "residentId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "details" TEXT,
  "location" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ResidentAppointment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ResidentAppointment_residentId_startsAt_idx" ON "ResidentAppointment"("residentId", "startsAt");
ALTER TABLE "ResidentAppointment" ADD CONSTRAINT "ResidentAppointment_residentId_fkey"
  FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AssistanceRequest" (
  "id" TEXT NOT NULL,
  "residentId" TEXT NOT NULL,
  "message" TEXT,
  "status" "AssistanceStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssistanceRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AssistanceRequest_residentId_status_idx" ON "AssistanceRequest"("residentId", "status");
ALTER TABLE "AssistanceRequest" ADD CONSTRAINT "AssistanceRequest_residentId_fkey"
  FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
