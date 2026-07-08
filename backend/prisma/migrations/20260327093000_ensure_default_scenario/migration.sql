-- Ensure there is always exactly one default scenario.
-- If no Scenario rows exist, create a Baseline default.
-- If multiple defaults exist, keep the oldest (by createdAt) as the default.
DO $$
DECLARE
  keep_id TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Scenario") THEN
    INSERT INTO "Scenario" (
      "id",
      "name",
      "isDefault",
      "maintenanceSprintsPerQuarter",
      "projectPriorities",
      "createdAt",
      "updatedAt"
    ) VALUES (
      gen_random_uuid()::text,
      'Baseline',
      TRUE,
      0,
      '[]',
      CURRENT_TIMESTAMP(3),
      CURRENT_TIMESTAMP(3)
    );
    RETURN;
  END IF;

  -- Prefer an existing default (oldest wins).
  SELECT id INTO keep_id
  FROM "Scenario"
  WHERE "isDefault" = TRUE
  ORDER BY "createdAt" ASC
  LIMIT 1;

  -- If no defaults exist, prefer Baseline by name; otherwise pick oldest scenario.
  IF keep_id IS NULL THEN
    SELECT id INTO keep_id
    FROM "Scenario"
    WHERE lower(name) = 'baseline'
    ORDER BY "createdAt" ASC
    LIMIT 1;
  END IF;

  IF keep_id IS NULL THEN
    SELECT id INTO keep_id
    FROM "Scenario"
    ORDER BY "createdAt" ASC
    LIMIT 1;
  END IF;

  -- Enforce a single default.
  UPDATE "Scenario" SET "isDefault" = FALSE;
  IF keep_id IS NOT NULL THEN
    UPDATE "Scenario" SET "isDefault" = TRUE WHERE id = keep_id;
  END IF;
END $$;
