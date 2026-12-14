import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authenticate, isAdminTestUser } from '@/lib/test-auth'
import { getUserPermissions } from '@/lib/user-permissions'
import type { JwtUser } from '@/lib/supabase-jwt'
import type { Lesson, StudyCourse } from './types'
import singaporeContractLaw from './singapore-contract-law.json'

/**
 * The courses. They aren't listed anywhere on the site: a student opens one from
 * the link their teacher sends, /dashboard/courses/study/<slug>.
 *
 * `saveAs` is vocabulary_phrases.source_course_id. The lesson version of this
 * course already saves words under it, so a word saved in a lesson shows as
 * saved here too.
 */
type Entry = StudyCourse & { saveAs: string; about: string }
const COURSES: Entry[] = [
  {
    slug: 'singapore-contract-law',
    title: 'English for Singapore Contract Law',
    title_ja: 'シンガポール契約法を読むための英語',
    description: 'Learn to read Chapter 8, The Law of Contract, published by the Singapore Academy of Law. Each lesson explains its key words and legal sentences in plain English.',
    description_ja: 'シンガポール法律アカデミーが公開している「The Law of Contract」（第8章）を、英語で読めるようになるためのコースです。重要な用語や法律の文章を、やさしい英語で学びます。',
    saveAs: 'sg-contract',
    about: 'the English used in Singapore contract law, for a learner who is not a lawyer',
    lessons: singaporeContractLaw as unknown as Lesson[],
  },
]

type Access =
  | { ok: true; user: JwtUser; supabase: SupabaseClient; course: Entry }
  | { ok: false; response: NextResponse }

/** Signed-in students only (not landing-page guests), unless courses are switched off for them. */
export async function studyAccess(request: NextRequest, slug: string): Promise<Access> {
  const auth = await authenticate(request)
  if (!auth.ok) return auth
  const { user, supabase } = auth
  const deny = (status: number, error: string) => ({ ok: false as const, response: NextResponse.json({ error }, { status }) })
  if (user.isAnonymous) return deny(401, 'Sign in first')
  const course = COURSES.find((c) => c.slug === slug)
  if (!course) return deny(404, 'Course not found')
  if (!isAdminTestUser(user) && !(await getUserPermissions(supabase, user.id)).courses_enabled) return deny(403, 'Courses are off for this account')
  return { ok: true, user, supabase, course }
}

/** The same id teacher.save_phrase gives a word saved in a lesson. */
export const wordItemId = (lesson: number, word: string) =>
  `lesson-${lesson}:${createHash('md5').update(word.trim().toLowerCase()).digest('hex')}`

export const findWord = (course: StudyCourse, lesson: unknown, word: unknown) => {
  const slides = course.lessons.find((l) => l.n === lesson)?.slides ?? []
  return slides.flatMap((s) => (s.type === 'vocab' ? s.items : [])).find((w) => w.word === word)
}
