import { NextRequest, NextResponse } from 'next/server'
import { studyAccess } from '@/lib/self-study/server'

const whole = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null)

/**
 * PUT { lesson, slide?, finished?, score? } → saves where the student is in a lesson, or that
 * they finished it (score: quiz questions right, left out if the quiz wasn't answered this time).
 * Lessons done in a live lesson are marked from the teacher's page (teacher.set_lesson_done).
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const access = await studyAccess(request, (await params).slug)
  if (!access.ok) return access.response
  const { course, supabase, user } = access
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const lesson = course.lessons.find((l) => l.n === body?.lesson)
  if (!lesson) return NextResponse.json({ error: 'Lesson not found' }, { status: 400 })

  const slide = whole(body?.slide, lesson.slides.length - 1)
  const finished = body?.finished === true
  if (!finished && slide === null) return NextResponse.json({ error: 'slide or finished required' }, { status: 400 })
  const total = lesson.slides.reduce((n, s) => n + (s.type === 'quiz' ? s.questions.length : 0), 0)
  const score = finished ? whole(body?.score, total) : null
  const now = new Date().toISOString()

  // only the columns given here change, so a lesson already marked as done stays done
  const { error } = await supabase.from('course_progress').upsert({
    user_id: user.id,
    course_id: course.saveAs,
    lesson: lesson.n,
    slide,
    updated_at: now,
    ...(finished ? { self_done_at: now } : {}),
    ...(score !== null && total > 0 ? { score, total } : {}),
  }, { onConflict: 'user_id,course_id,lesson' })
  if (error) {
    console.error('self-study: save progress failed:', error)
    return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
