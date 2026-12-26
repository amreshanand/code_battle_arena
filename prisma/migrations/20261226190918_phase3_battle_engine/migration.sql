-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "finalizingAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "clientRequestId" VARCHAR(64),
ADD COLUMN     "dispatchedAt" TIMESTAMP(3),
ADD COLUMN     "judgeAttempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "Submission_matchId_userId_clientRequestId_key" ON "Submission"("matchId", "userId", "clientRequestId");

