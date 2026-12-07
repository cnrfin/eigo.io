import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Per-user feature permissions (admin-managed, see supabase/add-user-permissions.sql).
 *
 * These layer ON TOP of the normal subscription/free gating: a feature is only
 * usable when the subscription/free rules allow it AND the admin hasn't turned
 * it off for this user. They let a custom (e.g. discounted) plan omit features.
 *
 * DEFAULT-ALLOW: a user with no row gets everything. A feature is restricted
 * only when an explicit row sets it false, so existing users are unaffected and
 * a missing/failed lookup never accidentally locks anyone out.
 *
 * bookings_enabled (default true): false stops the student booking or
 * rescheduling lessons, without banning the account (supabase/add-bookings-enabled.sql).
 *
 * EXCEPTIONS (OPT-IN, false unless a row sets them):
 *  - booking_test_mode: test accounts can book any duration at any time with
 *    no subscription or minutes (supabase/add-booking-test-mode.sql).
 *  - classroom_enabled is OPT-IN (pilot of the in-house classroom,
 * supabase/add-classroom.sql). No row, or a failed lookup, means false, so
 * everyone stays on the plain Whereby link until the admin switches them over.
 */
export type UserPermissions = {
  courses_enabled: boolean
  tests_enabled: boolean
  recordings_enabled: boolean
  transcription_enabled: boolean
  classroom_enabled: boolean
  booking_test_mode: boolean
  /** AI tutor lessons (pilot, opt-in; supabase/add-ai-tutor.sql) */
  ai_enabled: boolean
  /** can book and reschedule lessons (default true; supabase/add-bookings-enabled.sql) */
  bookings_enabled: boolean
}

export const DEFAULT_PERMISSIONS: UserPermissions = {
  courses_enabled: true,
  tests_enabled: true,
  recordings_enabled: true,
  transcription_enabled: true,
  classroom_enabled: false,
  booking_test_mode: false,
  ai_enabled: false,
  bookings_enabled: true,
}

/** Effective permissions for a user (defaults merged with any stored overrides). */
export async function getUserPermissions(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserPermissions> {
  const cols = 'courses_enabled, tests_enabled, recordings_enabled, transcription_enabled, classroom_enabled, booking_test_mode'
  const first = await supabase.from('user_permissions').select(`${cols}, ai_enabled, bookings_enabled`).eq('user_id', userId).maybeSingle()
  let data = first.data as Partial<UserPermissions> | null
  // A column not added yet (ai_enabled, bookings_enabled): fall back so nothing else breaks.
  if (first.error) data = (await supabase.from('user_permissions').select(cols).eq('user_id', userId).maybeSingle()).data as Partial<UserPermissions> | null
  if (!data) return { ...DEFAULT_PERMISSIONS }
  return {
    courses_enabled: data.courses_enabled ?? true,
    tests_enabled: data.tests_enabled ?? true,
    recordings_enabled: data.recordings_enabled ?? true,
    transcription_enabled: data.transcription_enabled ?? true,
    classroom_enabled: data.classroom_enabled ?? false,
    booking_test_mode: data.booking_test_mode ?? false,
    ai_enabled: data.ai_enabled ?? false,
    bookings_enabled: data.bookings_enabled ?? true,
  }
}

/** Convenience: is one feature enabled for this user? (default-allow, except the opt-in flags) */
export async function isFeatureEnabled(
  supabase: SupabaseClient,
  userId: string,
  feature: keyof UserPermissions,
): Promise<boolean> {
  const perms = await getUserPermissions(supabase, userId)
  return perms[feature]
}
