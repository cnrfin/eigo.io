import { NextRequest, NextResponse } from 'next/server'
import { studyAccess, wordItemId } from '@/lib/self-study/server'
import { wordKey, type LessonProgress } from '@/lib/self-study/types'

/** GET → { course, saved, progress }: the whole course, the words this student has saved and how far they are. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const access = await studyAccess(request, (await params).slug)
  if (!access.ok) return access.response
  const { course, supabase, user } = access
  const { slug, title, title_ja, description, description_ja, lessons } = course

  const [{ data }, done] = await Promise.all([
    supabase.from('vocabulary_phrases')
      .select('source_item_id').eq('user_id', user.id).eq('source_course_id', course.saveAs),
    supabase.from('course_progress')
      .select('lesson, slide, score, total, self_done_at, lesson_done_at').eq('user_id', user.id).eq('course_id', course.saveAs),
  ])
  if (done.error) {
    // better an error than a list that looks as if their progress has gone
    console.error('self-study: load progress failed:', done.error)
    return NextResponse.json({ error: 'Could not load' }, { status: 500 })
  }
  const progress: Record<number, LessonProgress> = Object.fromEntries(done.data.map((r) => [r.lesson, {
    slide: r.slide, score: r.score, total: r.total, selfDone: !!r.self_done_at, lessonDone: !!r.lesson_done_at,
  }]))
  const ids = new Set((data ?? []).map((r) => r.source_item_id as string))
  const saved = lessons.flatMap((l) => l.slides.flatMap((s) => (s.type === 'vocab' ? s.items : [])
    .filter((w) => ids.has(wordItemId(l.n, w.word))).map((w) => wordKey(l.n, w.word))))

  return NextResponse.json({ course: { slug, title, title_ja, description, description_ja, lessons }, saved, progress })
}
