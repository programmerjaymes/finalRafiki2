CREATE TABLE "rafiki_statuses" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TZS',
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "rafiki_statuses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rafiki_statuses_expiresAt_createdAt_idx" ON "rafiki_statuses"("expiresAt", "createdAt");
CREATE INDEX "rafiki_statuses_businessId_createdAt_idx" ON "rafiki_statuses"("businessId", "createdAt");
CREATE INDEX "rafiki_statuses_authorId_idx" ON "rafiki_statuses"("authorId");

ALTER TABLE "rafiki_statuses" ADD CONSTRAINT "rafiki_statuses_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rafiki_statuses" ADD CONSTRAINT "rafiki_statuses_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
