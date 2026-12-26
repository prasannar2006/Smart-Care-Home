CREATE TABLE "CareObservation" (
  "id" TEXT NOT NULL,
  "residentId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "activity" TEXT NOT NULL,
  "note" TEXT,
  "systolic" INTEGER,
  "diastolic" INTEGER,
  "pulse" INTEGER,
  "temperature" DOUBLE PRECISION,
  "oxygen" INTEGER,
  "shared" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CareObservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CareObservation_residentId_createdAt_idx" ON "CareObservation"("residentId", "createdAt");
ALTER TABLE "CareObservation" ADD CONSTRAINT "CareObservation_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CareObservation" ADD CONSTRAINT "CareObservation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
