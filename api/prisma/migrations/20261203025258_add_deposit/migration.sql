-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "deposit" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'pending';
