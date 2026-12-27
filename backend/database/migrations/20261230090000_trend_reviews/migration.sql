-- CreateTable
CREATE TABLE "TrendReview" (
    "id" TEXT NOT NULL,
    "residentId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "latestObservationId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrendReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrendReview_residentId_metric_latestObservationId_key" ON "TrendReview"("residentId", "metric", "latestObservationId");

-- AddForeignKey
ALTER TABLE "TrendReview" ADD CONSTRAINT "TrendReview_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrendReview" ADD CONSTRAINT "TrendReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
