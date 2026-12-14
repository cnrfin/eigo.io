'use client'

/** A self-study course's first page: its lessons, to take in any order. */
import { useEffect } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { useDashboardNav } from '@/context/DashboardNavContext'
import { useLanguage } from '@/context/LanguageContext'
import { useStudy } from './StudyContext'
import { EASE, Tick } from './ui'

export default function CourseHome() {
  const { course, progress } = useStudy()
  const { locale } = useLanguage()
  const ja = locale === 'ja'
  const title = ja ? course.title_ja : course.title
  const { setCrumbs } = useDashboardNav()
  useEffect(() => {
    setCrumbs([{ label: title }])
    return () => setCrumbs([])
  }, [title, setCrumbs])

  return (
    <motion.div className="study" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }}>
      <header className="flex flex-col gap-3">
        <h1 className={ja ? 'jp-display' : ''}>{title}</h1>
        <p className={`muted ${ja ? 'jp' : ''}`}>{ja ? course.description_ja : course.description}</p>
      </header>
      <ol className="st-list">
        {course.lessons.map((l) => {
          const finished = l.n in progress.done
          const result = progress.done[l.n]
          return (
            <li key={l.n}>
              <Link href={`/dashboard/courses/study/${course.slug}/${l.n}`}>
                <span className="n">{l.n}</span>
                <span className="min-w-0">
                  <span lang="en" className="block">{l.title}</span>
                  <span className={`about ${ja ? 'jp' : ''}`}>{ja ? l.about_ja : l.about}</span>
                </span>
                <span className="state">
                  {finished && result && <span aria-label={ja ? `クイズ ${result.total}問中${result.score}問正解` : `Quiz: ${result.score} of ${result.total}`}>{result.score}/{result.total}</span>}
                  {finished && <><Tick /><span className="sr-only">{ja ? '完了' : 'Done'}</span></>}
                  {!finished && !!progress.at[l.n] && (ja ? '学習中' : 'In progress')}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </motion.div>
  )
}
