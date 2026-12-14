'use client'

import { useParams } from 'next/navigation'
import CourseHome from '@/components/self-study/CourseHome'
import LessonPlayer from '@/components/self-study/LessonPlayer'
import { useStudy } from '@/components/self-study/StudyContext'

export default function Page() {
  const { course } = useStudy()
  const { lesson: n } = useParams<{ lesson: string }>()
  const lesson = course.lessons.find((l) => String(l.n) === n)
  // a lesson number that doesn't exist: show the list instead
  return lesson ? <LessonPlayer key={lesson.n} lesson={lesson} /> : <CourseHome />
}
