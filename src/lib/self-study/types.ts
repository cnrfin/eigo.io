/** Self-study courses: made from the lesson courses, for students to do on their own. */

export type Word = { word: string; ja: string; def: string; example: string }
export type Question =
  | { kind: 'choice'; q: string; options: string[]; answer: number; why?: string }
  | { kind: 'gap'; text: string; options: string[]; answer: number; why?: string }
  | { kind: 'order'; answer: string }

/** Text fields may hold **bold**. */
export type Slide = { title: string; note?: string } & (
  | { type: 'text'; say?: string; body?: string; items?: string[] }
  | { type: 'vocab'; items: Word[] }
  | { type: 'build'; steps: { label: string; text: string }[] }
  | { type: 'compare'; q: string; pairs: { label: string; text: string }[] }
  | { type: 'columns'; columns: { label: string; items: string[] }[] }
  | { type: 'reveal'; items: string[] }
  | { type: 'match'; pairs: [string, string][] }
  | { type: 'quiz'; questions: Question[] }
  | { type: 'questions'; items: string[]; spare?: string[] }
  /** an exam-style card: a minute to prepare, then up to two minutes to talk */
  | { type: 'cuecard'; card: { prompt: string; bullets: string[]; last: string }; prep: number; speak: number }
  /** one question at a time, with a countdown */
  | { type: 'rapid'; items: string[]; seconds: number }
  /** read aloud with the browser's voice; " / " marks a pause */
  | { type: 'listen'; items: string[] }
  /** the student writes: ideas in boxes, a letter, or a checklist. Kept in their browser under `key`. */
  | { type: 'brainstorm'; key: string; labels?: [string, string] }
  | { type: 'letter'; key: string; task: string[]; bullets: string[]; start: string; words: number }
  | { type: 'checklist'; key: string; items: string[] }
)
/** `title` is the legal term, as in the chapter; `about` says what it means. */
export type Lesson = { n: number; title: string; about: string; about_ja: string; slides: Slide[] }

export type CourseInfo = {
  slug: string
  title: string
  title_ja: string
  description: string
  description_ja: string
}
export type StudyCourse = CourseInfo & { lessons: Lesson[] }

/** One lesson's progress, from course_progress. */
export type LessonProgress = {
  /** the slide they stopped on; null when they haven't started, or finished */
  slide: number | null
  /** finished on their own, with the latest quiz score */
  selfDone: boolean
  score: number | null
  total: number | null
  /** marked as done by the teacher in a live lesson */
  lessonDone: boolean
}
export const NOT_STARTED: LessonProgress = { slide: null, selfDone: false, score: null, total: null, lessonDone: false }

export const wordKey = (lesson: number, word: string) => `${lesson}:${word.trim().toLowerCase()}`

export const ASK_MODES = ['question', 'synonyms', 'translate'] as const
export type AskMode = (typeof ASK_MODES)[number]
export const REGISTERS = ['casual', 'normal', 'formal'] as const
export type Register = (typeof REGISTERS)[number]
export const ASK_MAX = 500
