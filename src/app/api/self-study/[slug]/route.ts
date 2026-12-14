import { NextRequest, NextResponse } from 'next/server'
import { studyAccess, wordItemId } from '@/lib/self-study/server'
import { wordKey } from '@/lib/self-study/types'

/** GET → { course, saved }: the whole course, and the words this student has already saved. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const access = await studyAccess(request, (await params).slug)
  if (!access.ok) return access.response
  const { course, supabase, user } = access
  const { slug, title, title_ja, description, description_ja, lessons } = course

  const { data } = await supabase.from('vocabulary_phrases')
    .select('source_item_id').eq('user_id', user.id).eq('source_course_id', course.saveAs)
  const ids = new Set((data ?? []).map((r) => r.source_item_id as string))
  const saved = lessons.flatMap((l) => l.slides.flatMap((s) => (s.type === 'vocab' ? s.items : [])
    .filter((w) => ids.has(wordItemId(l.n, w.word))).map((w) => wordKey(l.n, w.word))))

  return NextResponse.json({ course: { slug, title, title_ja, description, description_ja, lessons }, saved })
}
