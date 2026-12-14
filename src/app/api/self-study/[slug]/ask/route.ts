import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'
import { guestRateLimit } from '@/lib/guest-rate-limit'
import { studyAccess } from '@/lib/self-study/server'
import { ASK_MAX, ASK_MODES, REGISTERS, type AskMode, type Register } from '@/lib/self-study/types'

/** OpenAI's cheapest current model: about $0.0001 an answer (checked December 2026). */
const MODEL = 'gpt-6-luna'
const DAY = 86_400

const STYLE: Record<Register, { en: string; ja: string }> = {
  casual: { en: 'casual, relaxed spoken English, as between friends', ja: 'casual Japanese (plain form, as between friends)' },
  normal: { en: 'neutral, everyday English that suits most situations', ja: 'polite everyday Japanese (です・ます)' },
  formal: { en: 'formal, polite English for business, writing or official situations', ja: 'formal Japanese (敬語)' },
}

function instructions(mode: AskMode, style: Register, notesIn: 'ja' | 'en') {
  const notes = notesIn === 'ja' ? 'natural, easy Japanese (です・ます)' : 'simple English (CEFR B1)'
  if (mode === 'synonyms') {
    return `Give 3 to 5 other ways to say the learner's word or phrase, in ${STYLE[style].en}. If it is Japanese, give English ways to say it. If it has a special meaning on the slide, keep that meaning.
Put each one on its own line in exactly this form: the English phrase, then " | ", then a short note in ${notes} on its nuance or when to use it. Nothing else: no numbering, no heading, no markdown.`
  }
  if (mode === 'translate') {
    return `Translate the learner's text. If it is Japanese, translate it into ${STYLE[style].en}. If it is mostly English, translate it into ${STYLE[style].ja}.
Make it sound like a person wrote it. Return only the translation.`
  }
  return `Answer the learner's question in ${notes}, in 2 to 4 short sentences. Keep English words and example sentences in English.
You help with the language, not with legal problems: if they ask for advice about a real case, say kindly that they need a lawyer. If the question has nothing to do with English or this course, say you can only help with those. Plain text only: no markdown, lists or headings.`
}

let client: OpenAI | null = null

/** POST { mode, register, text, lesson, slide, locale } → { answer } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const access = await studyAccess(request, (await params).slug)
  if (!access.ok) return access.response
  const { course, user } = access

  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const text = typeof body?.text === 'string' ? body.text.trim().slice(0, ASK_MAX) : ''
  const mode = ASK_MODES.find((m) => m === body?.mode)
  const register = REGISTERS.find((r) => r === body?.register) ?? 'normal'
  if (!text || !mode) return NextResponse.json({ error: 'text and mode required' }, { status: 400 })

  const limited = await guestRateLimit(request, user.id, 'study_ask', { perUser: [100, DAY], perIp: [300, DAY] })
  if (limited) return limited

  const lesson = course.lessons.find((l) => l.n === body?.lesson)
  const slide = lesson?.slides[Number(body?.slide)]
  try {
    client ??= new OpenAI()
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: `You help a Japanese adult who is studying on their own. The course: ${course.about}.${lesson ? ` The lesson: "${lesson.title}".` : ''}
${instructions(mode, register, body?.locale === 'en' ? 'en' : 'ja')}${slide ? `\n\nThe slide they are looking at (for context only):\n${JSON.stringify(slide).slice(0, 4000)}` : ''}`,
        },
        { role: 'user', content: text },
      ],
      // this model takes no temperature, and thinks from the same token budget as the answer
      reasoning_effort: 'low',
      max_completion_tokens: 2000,
    }, { timeout: 20_000, maxRetries: 1 })
    const answer = completion.choices[0]?.message?.content?.trim()
    if (!answer) throw new Error('empty answer')
    return NextResponse.json({ answer })
  } catch (e) {
    console.error('self-study ask failed:', e)
    return NextResponse.json({ error: 'Could not answer' }, { status: 502 })
  }
}
