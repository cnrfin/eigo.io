'use client'

/** One lesson: a slide at a time, with Back and Next, and the Ask box under it. */
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { useDashboardNav } from '@/context/DashboardNavContext'
import { useLanguage } from '@/context/LanguageContext'
import type { Lesson, Slide } from '@/lib/self-study/types'
import AskBox from './AskBox'
import SlideView, { type Answers } from './SlideView'
import { useStudy } from './StudyContext'
import { EASE, Tick, useMenu, useSounds } from './ui'

/** Slides that open one line or question at a time. */
const stepsIn = (s: Slide) =>
  s.type === 'reveal' ? s.items.length : s.type === 'build' ? s.pairs.length * 2 : s.type === 'quiz' ? s.questions.length : 1

export default function LessonPlayer({ lesson }: { lesson: Lesson }) {
  const { course, progress, setProgress } = useStudy()
  const { locale } = useLanguage()
  const ja = locale === 'ja'
  const router = useRouter()
  const reduce = useReducedMotion()
  const play = useSounds()
  const home = `/dashboard/courses/study/${course.slug}`
  const title = ja ? course.title_ja : course.title
  const { setCrumbs } = useDashboardNav()
  useEffect(() => {
    setCrumbs([{ label: title, onClick: () => router.push(home) }, { label: ja ? `レッスン${lesson.n}` : `Lesson ${lesson.n}` }])
    return () => setCrumbs([])
  }, [title, lesson.n, ja, home, router, setCrumbs])

  const { slides } = lesson
  const [index, setIndex] = useState(() => Math.min(progress.at[lesson.n] ?? 0, slides.length - 1))
  const [steps, setSteps] = useState<Record<number, number>>({})
  const [answers, setAnswers] = useState<Answers>({})
  const [finished, setFinished] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  const slide = slides[index]
  const step = steps[index] ?? 0
  const more = step < stepsIn(slide) - 1
  // a quiz question is answered before moving on, so the score at the end means something
  const waiting = slide.type === 'quiz' && answers[`${index}:${step}`] === undefined

  const quizKeys = slides.flatMap((s, i) => (s.type === 'quiz' ? s.questions.map((_, q) => `${i}:${q}`) : []))
  const score = quizKeys.filter((k) => answers[k]?.ok).length

  const go = useCallback((to: number) => {
    setIndex(to)
    setProgress((p) => ({ ...p, at: { ...p.at, [lesson.n]: to } }))
    top.current?.scrollIntoView({ block: 'start' })
  }, [lesson.n, setProgress])

  const next = () => {
    if (waiting) return
    if (more) return setSteps((s) => ({ ...s, [index]: step + 1 }))
    if (index < slides.length - 1) return go(index + 1)
    play('lesson-finish')
    setFinished(true)
    top.current?.scrollIntoView({ block: 'start' })
    // came back part-way through, after the quiz: keep the score from before, if there is one
    const answered = quizKeys.every((k) => answers[k] !== undefined)
    setProgress((p) => {
      const at = { ...p.at }
      delete at[lesson.n]
      const result = answered ? { score, total: quizKeys.length } : p.done[lesson.n] ?? null
      return { done: { ...p.done, [lesson.n]: result }, at }
    })
  }
  const back = () => {
    if (slide.type === 'quiz' && step > 0) return setSteps((s) => ({ ...s, [index]: step - 1 }))
    if (index > 0) go(index - 1)
  }

  // arrow keys, unless they're typing
  const keys = useRef({ next, back })
  useEffect(() => { keys.current = { next, back } })
  useEffect(() => {
    if (finished) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, [role=dialog]')) return
      if (e.key === 'ArrowRight') keys.current.next()
      if (e.key === 'ArrowLeft') keys.current.back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finished])

  const result = progress.done[lesson.n]
  const following = course.lessons.find((l) => l.n === lesson.n + 1)
  const atEnd = index === slides.length - 1 && !more
  return (
    <div ref={top} className="study scroll-mt-14">
      <LessonMenu current={lesson.n} home={home} ja={ja} />

      {finished ? (
        <motion.section className="st-slide" initial={reduce ? false : { opacity: 0, scale: 0.98, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} transition={{ duration: 0.3, ease: 'easeOut' }}>
          <h1 className={ja ? 'jp-display' : ''}>{ja ? 'レッスンを完了しました' : 'Lesson complete'}</h1>
          {result && (
            <p className={`say ${ja ? 'jp' : ''}`}>
              {ja ? `クイズは${result.total}問中${result.score}問正解でした。` : `You got ${result.score} of ${result.total} quiz questions right.`}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2.5">
            {following && <Link className="st-pill main" href={`${home}/${following.n}`}>{ja ? '次のレッスン' : 'Next lesson'}</Link>}
            <Link className="st-pill" href={home}>{ja ? 'レッスン一覧' : 'All lessons'}</Link>
          </div>
        </motion.section>
      ) : (
        <>
          <motion.section key={index} className="st-slide" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
            <h1 lang="en">{slide.title}</h1>
            <SlideView
              slide={slide} lesson={lesson.n} index={index} step={step} answers={answers} ja={ja} play={play}
              onAnswer={(k, a) => setAnswers((all) => ({ ...all, [k]: a }))}
            />
          </motion.section>
          <nav className="st-nav" aria-label={ja ? 'スライド' : 'Slides'}>
            <button type="button" className="st-icon" onClick={back} disabled={index === 0 && !(slide.type === 'quiz' && step > 0)} aria-label={ja ? '前へ' : 'Back'}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <button type="button" className={`st-icon ${atEnd ? 'on' : ''}`} onClick={next} disabled={waiting} aria-label={atEnd ? (ja ? '終了する' : 'Finish') : (ja ? '次へ' : 'Next')}>
              {atEnd ? <Tick size={20} /> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
            </button>
            <p>{index + 1} / {slides.length}</p>
          </nav>
          <AskBox lesson={lesson.n} slide={index} />
        </>
      )}
    </div>
  )
}

/** The lesson's name, which opens the list of lessons. */
function LessonMenu({ current, home, ja }: { current: number; home: string; ja: boolean }) {
  const { course, progress } = useStudy()
  const { open, setOpen, box } = useMenu()
  return (
    <div ref={box} className="st-top">
      <button type="button" className="st-title" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span lang="en">{course.lessons.find((l) => l.n === current)!.title}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div role="menu" className="st-menu st-lessons modal-card">
          <Link role="menuitem" href={home}><span className="n" aria-hidden="true">←</span>{ja ? 'レッスン一覧' : 'All lessons'}</Link>
          <div className="sep" />
          {course.lessons.map((l) => (
            <Link key={l.n} role="menuitem" href={`${home}/${l.n}`} onClick={() => setOpen(false)} aria-current={l.n === current ? 'page' : undefined}>
              <span className="n">{l.n}</span><span lang="en" className="flex-1">{l.title}</span>
              {l.n in progress.done && <span className="tick"><Tick size={16} /></span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
