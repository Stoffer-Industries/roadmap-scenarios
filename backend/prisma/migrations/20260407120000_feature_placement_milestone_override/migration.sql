-- AlterTable (no FK: allows sentinel "__no_milestone__" for explicit per-scenario "no milestone" while NULL means inherit Feature.milestoneId)
-- IF NOT EXISTS: avoids failure when column already exists (e.g. prior db push or retried deploy).
ALTER TABLE "FeaturePlacement" ADD COLUMN IF NOT EXISTS "milestoneIdOverride" TEXT;
