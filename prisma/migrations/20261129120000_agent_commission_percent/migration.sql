-- Agent commission is now a % of the customer's paid bundle price (set by admins).
ALTER TABLE "system_settings"
ADD COLUMN IF NOT EXISTS "agentCommissionPercent" DOUBLE PRECISION NOT NULL DEFAULT 0;
