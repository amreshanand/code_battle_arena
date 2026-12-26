-- DropForeignKey
ALTER TABLE "Match" DROP CONSTRAINT "Match_problemId_fkey";

-- AlterTable
ALTER TABLE "Match" ALTER COLUMN "problemId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
