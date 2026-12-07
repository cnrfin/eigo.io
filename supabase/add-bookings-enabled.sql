-- ============================================================
--  Per-user: switch bookings off without banning the account
-- ============================================================
--  bookings_enabled (default true): false stops the student booking or
--  rescheduling lessons (/api/calendar/book and /reschedule answer 403
--  BOOKINGS_DISABLED before any calendar event or Whereby room is made).
--  They can still sign in and see their past lessons. Toggle it in
--  Admin → Permissions. Idempotent.

ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS bookings_enabled BOOLEAN NOT NULL DEFAULT true;

-- To switch bookings off for one student:
--   INSERT INTO user_permissions (user_id, bookings_enabled)
--   VALUES ('<user-id>', false)
--   ON CONFLICT (user_id) DO UPDATE SET bookings_enabled = false, updated_at = NOW();
