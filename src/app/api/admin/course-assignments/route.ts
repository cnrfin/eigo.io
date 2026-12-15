import { NextRequest, NextResponse } from 'next/server'
import { getAdminSupabase, verifyAdmin } from '@/lib/admin'
import { courseList } from '@/lib/self-study/server'

/**
 * Self-study courses per student (admin Permissions tab).
 * GET ?userId= → { courses: [{ slug, title, title_ja, assigned }] }
 * PUT { userId, slug, assigned } → shows the course to that student, or hides it again.
 * Hiding keeps their progress and saved words, so assigning it again picks up where they left off.
 */
export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId) return NextResponse.json({ error: 'userId required' }, { status: 400 })
  const { data, error } = await getAdminSupabase().from('course_assignments').select('course_slug').eq('user_id', userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const mine = new Set((data ?? []).map((r) => r.course_slug as string))
  return NextResponse.json({ courses: courseList().map((c) => ({ ...c, assigned: mine.has(c.slug) })) })
}

export async function PUT(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  const body = await request.json().catch(() => null) as { userId?: unknown; slug?: unknown; assigned?: unknown } | null
  const userId = typeof body?.userId === 'string' ? body.userId : ''
  const course = courseList().find((c) => c.slug === body?.slug)
  if (!userId || !course || typeof body?.assigned !== 'boolean') {
    return NextResponse.json({ error: 'userId, a course slug and assigned are required' }, { status: 400 })
  }
  const db = getAdminSupabase().from('course_assignments')
  const { error } = body.assigned
    ? await db.upsert({ user_id: userId, course_slug: course.slug, assigned_by: admin.email ?? null }, { onConflict: 'user_id,course_slug', ignoreDuplicates: true })
    : await db.delete().eq('user_id', userId).eq('course_slug', course.slug)
  if (error) {
    console.error('course assignment failed:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
