import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { sendAdminSignupNotification } from '@/lib/email'

/**
 * POST /api/webhooks/new-signup  { user_id }
 *
 * Called by the database (trigger on_profile_created_notify, see
 * supabase/add-signup-alert.sql) when a new account gets its profile row,
 * from the website or the iPhone app. Emails the admin about the new sign-up.
 *
 * Nothing in the request is trusted: the user is looked up server-side, only
 * accounts created in the last 15 minutes are announced, and each account at
 * most once (signup_alerts). So a stray or repeated call can't spam the inbox
 * or reveal anything, and no shared secret is needed.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FRESH_MS = 15 * 60 * 1000

export async function POST(req: NextRequest) {
  let userId: unknown
  try {
    userId = (await req.json())?.user_id
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }
  if (typeof userId !== 'string' || !UUID.test(userId)) {
    return NextResponse.json({ error: 'user_id required' }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  const { data: got, error: userErr } = await admin.auth.admin.getUserById(userId)
  const user = got?.user
  if (userErr || !user) return NextResponse.json({ ok: true, skipped: 'unknown user' })

  const created = new Date(user.created_at)
  if (Date.now() - created.getTime() > FRESH_MS) return NextResponse.json({ ok: true, skipped: 'not new' })

  // one alert per account: the insert only succeeds the first time
  const { error: dupErr } = await admin.from('signup_alerts').insert({ user_id: userId })
  if (dupErr) return NextResponse.json({ ok: true, skipped: 'already sent' })

  const { data: profile } = await admin.from('profiles').select('display_name, email, preferred_language').eq('id', userId).maybeSingle()
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const name = String(profile?.display_name || meta.full_name || meta.name || '')
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [user.app_metadata?.provider as string | undefined].filter(Boolean) as string[]

  try {
    await sendAdminSignupNotification({
      studentName: name,
      studentEmail: profile?.email || user.email || '—',
      method: providers.length ? providers.join(', ') : 'email',
      language: profile?.preferred_language ?? null,
      signedUpAt: created,
    })
  } catch (e) {
    // let a later call try again
    await admin.from('signup_alerts').delete().eq('user_id', userId)
    console.error('Sign-up alert failed:', e)
    return NextResponse.json({ error: 'Email failed' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
