-- Payment links for Exam Pass: it's tests only, so it has 0 lesson minutes.
ALTER TABLE custom_plan_offers DROP CONSTRAINT IF EXISTS custom_plan_offers_minutes_per_period_check;
ALTER TABLE custom_plan_offers ADD CONSTRAINT custom_plan_offers_minutes_per_period_check
  CHECK (minutes_per_period >= 0);
