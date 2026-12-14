import { NextRequest, NextResponse } from 'next/server'
import { findWord, studyAccess, wordItemId } from '@/lib/self-study/server'

/**
 * POST { lesson, word } → saves one of the course's words to the student's Phrases,
 * with a review card that's due now. The text comes from the course, not the request.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const access = await studyAccess(request, (await params).slug)
  if (!access.ok) return access.response
  const { course, supabase, user } = access
  const body = await request.json().catch(() => null) as { lesson?: unknown; word?: unknown } | null
  const word = findWord(course, body?.lesson, body?.word)
  if (!word) return NextResponse.json({ error: 'Word not found' }, { status: 400 })
  const itemId = wordItemId(body!.lesson as number, word.word)

  const find = () => supabase.from('vocabulary_phrases').select('id')
    .eq('user_id', user.id).eq('source_course_id', course.saveAs).eq('source_item_id', itemId).maybeSingle()

  // the unique index is partial, so look first; a double click loses the race to itself and finds the row
  let phraseId = (await find()).data?.id as string | undefined
  if (!phraseId) {
    const { data, error } = await supabase.from('vocabulary_phrases').insert({
      user_id: user.id,
      source: 'course',
      source_course_id: course.saveAs,
      source_item_id: itemId,
      phrase_en: word.word,
      translation_ja: word.ja,
      explanation_en: word.def,
      explanation_ja: '',
      example_en: word.example.replace(/\*\*(.+?)\*\*/g, '$1'),
      category: 'general',
    }).select('id').single()
    phraseId = data?.id ?? (await find()).data?.id
    if (!phraseId) {
      console.error('self-study: save word failed:', error)
      return NextResponse.json({ error: 'Could not save' }, { status: 500 })
    }
  }
  const { error } = await supabase.from('vocabulary_cards').upsert({
    user_id: user.id,
    phrase_id: phraseId,
    comfort_level: 'learning',
    interval_days: 1,
    ease_factor: 2.5,
    next_review_at: new Date().toISOString(),
  }, { onConflict: 'user_id,phrase_id', ignoreDuplicates: true })
  if (error) {
    console.error('self-study: save card failed:', error)
    return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
