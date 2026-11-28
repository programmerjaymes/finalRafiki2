CREATE TABLE "rafiki_status_images" (
    "id" TEXT NOT NULL,
    "statusId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rafiki_status_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rafiki_status_images_statusId_sortOrder_idx" ON "rafiki_status_images"("statusId", "sortOrder");
ALTER TABLE "rafiki_status_images" ADD CONSTRAINT "rafiki_status_images_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "rafiki_statuses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve the first photo from statuses created before multi-photo support.
INSERT INTO "rafiki_status_images" ("id", "statusId", "imageUrl", "sortOrder")
SELECT gen_random_uuid()::text, "id", "imageUrl", 0 FROM "rafiki_statuses";
