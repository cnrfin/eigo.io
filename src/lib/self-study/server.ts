import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authenticate, isAdminTestUser } from '@/lib/test-auth'
import { getUserPermissions } from '@/lib/user-permissions'
import type { JwtUser } from '@/lib/supabase-jwt'
import type { Lesson, StudyCourse } from './types'
import singaporeContractLaw from './singapore-contract-law.json'
import ielts101 from './ielts-101.json'

/**
 * The courses. A student sees one in their Courses tab, and can open it at
 * /dashboard/courses/study/<slug>, only once an admin assigns it to them
 * (course_assignments, set in the admin Permissions tab). Admins can open them all.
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
  {
    slug: 'ielts-101',
    title: 'IELTS 101',
    title_ja: 'IELTS 101',
    description: 'Speak for longer and more clearly about everyday topics. Then practise each part of the speaking test, and write short letters and essays.',
    description_ja: '身近な話題について、より長く、わかりやすく話す練習から始めます。その後、スピーキングテストの各パートの練習や、短い手紙とエッセイの書き方を学びます。',
    saveAs: 'ielts-gt',
    about: 'everyday spoken English and the IELTS General Training speaking and writing tests, for a learner around B1 who wants to host tourists in rural Japan. Keep any rewrite natural and spoken, around IELTS band 6',
    lessons: ielts101 as unknown as Lesson[],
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
  if (!isAdminTestUser(user)) {
    if (!(await getUserPermissions(supabase, user.id)).courses_enabled) return deny(403, 'Courses are off for this account')
    // not assigned looks the same as no such course
    const { data } = await supabase.from('course_assignments').select('user_id')
      .eq('user_id', user.id).eq('course_slug', course.slug).maybeSingle()
    if (!data) return deny(404, 'Course not found')
  }
  return { ok: true, user, supabase, course }
}

/** The same id teacher.save_phrase gives a word saved in a lesson. */
export const wordItemId = (lesson: number, word: string) =>
  `lesson-${lesson}:${createHash('md5').update(word.trim().toLowerCase()).digest('hex')}`

export const findWord = (course: StudyCourse, lesson: unknown, word: unknown) => {
  const slides = course.lessons.find((l) => l.n === lesson)?.slides ?? []
  return slides.flatMap((s) => (s.type === 'vocab' ? s.items : [])).find((w) => w.word === word)
}

/** Every course, for the admin's list of switches. */
export const courseList = () => COURSES.map(({ slug, title, title_ja }) => ({ slug, title, title_ja }))

/** The courses a student can see in their Courses tab, with how many lessons they have finished. */
export async function coursesFor(supabase: SupabaseClient, user: JwtUser) {
  const admin = isAdminTestUser(user)
  if (user.isAnonymous) return []
  if (!admin && !(await getUserPermissions(supabase, user.id)).courses_enabled) return []
  const { data: rows } = await supabase.from('course_assignments').select('course_slug').eq('user_id', user.id)
  const mine = new Set((rows ?? []).map((r) => r.course_slug as string))
  const shown = COURSES.filter((c) => admin || mine.has(c.slug))
  if (!shown.length) return []
  const { data: done } = await supabase.from('course_progress').select('course_id, self_done_at, lesson_done_at')
    .eq('user_id', user.id).in('course_id', shown.map((c) => c.saveAs))
  return shown.map((c) => ({
    slug: c.slug, title: c.title, title_ja: c.title_ja, description: c.description, description_ja: c.description_ja,
    lessons: c.lessons.length,
    done: (done ?? []).filter((d) => d.course_id === c.saveAs && (d.self_done_at || d.lesson_done_at)).length,
    assigned: mine.has(c.slug),
  }))
}
