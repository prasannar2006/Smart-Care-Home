-- AlterTable
ALTER TABLE "ResidentAppointment" ADD COLUMN     "doctorId" TEXT;

-- AddForeignKey
ALTER TABLE "ResidentAppointment" ADD CONSTRAINT "ResidentAppointment_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
