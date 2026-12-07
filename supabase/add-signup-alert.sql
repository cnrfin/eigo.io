-- ============================================================
--  New sign-up alert: email the admin when an account is created
-- ============================================================
--  Every new account (website or iPhone app) gets its profiles row from
--  handle_new_user(). This trigger then asks the website to send the admin an
--  email (POST https://eigo.io/api/webhooks/new-signup { user_id }), through
--  pg_net, so it never slows down or blocks the sign-up itself.
--
--  The website trusts nothing in the call: it looks the user up itself, only
--  announces accounts created in the last 15 minutes, and each one at most once
--  (signup_alerts). Idempotent.

CREATE TABLE IF NOT EXISTS signup_alerts (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE signup_alerts ENABLE ROW LEVEL SECURITY; -- service role only

CREATE OR REPLACE FUNCTION public.notify_new_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://eigo.io/api/webhooks/new-signup',
    body := jsonb_build_object('user_id', NEW.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- an alert problem must never stop a sign-up
END;
$$;

DROP TRIGGER IF EXISTS on_profile_created_notify ON public.profiles;
CREATE TRIGGER on_profile_created_notify
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.notify_new_signup();
