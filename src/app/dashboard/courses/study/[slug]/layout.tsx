'use client'

import { Open_Sans } from 'next/font/google'
import { useParams } from 'next/navigation'
import { StudyProvider } from '@/components/self-study/StudyContext'
import '@/components/self-study/study.css'

// the lesson courses' font
const openSans = Open_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-study' })

/** Self-study courses: loaded once, then shared by the lesson list and the lessons. */
export default function StudyLayout({ children }: { children: React.ReactNode }) {
  const { slug } = useParams<{ slug: string }>()
  return <div className={openSans.variable}><StudyProvider slug={slug}>{children}</StudyProvider></div>
}
