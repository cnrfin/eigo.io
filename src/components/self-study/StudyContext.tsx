'use client'

/**
 * Loads a self-study course for the signed-in student and shares it between the
 * lesson list and the lessons. Progress is saved to their account.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import AuthModal from '@/components/AuthModal'
import SquircleBox from '@/components/ui/SquircleBox'
import { useAuth } from '@/context/AuthContext'
import { useLanguage } from '@/context/LanguageContext'
import { savePayReturn } from '@/lib/pay-return'
import { supabase } from '@/lib/supabase'
import { NOT_STARTED, wordKey, type LessonProgress, type StudyCourse, type Word } from '@/lib/self-study/types'
import { Button, JA_TEXT } from './ui'

type Study = {
  course: StudyCourse
  token: string
  progressOf: (lesson: number) => LessonProgress
  saveSlide: (lesson: number, slide: number) => void
  /** score: null when the quiz wasn't answered this time, which keeps the one from before */
  saveFinished: (lesson: number, score: number | null, total: number) => void
  isSaved: (lesson: number, word: string) => boolean
  saveWord: (lesson: number, word: Word) => Promise<boolean>
}
const Ctx = createContext<Study | null>(null)
export const useStudy = () => useContext(Ctx)!

type Change = { slide?: number; finished?: true; score?: number }

export function StudyProvider({ slug, children }: { slug: string; children: ReactNode }) {
  const { user, session, loading } = useAuth()
  const { locale } = useLanguage()
  const ja = locale === 'ja'
  const token = session?.access_token
  const userId = user && !user.is_anonymous ? user.id : null
  const [data, setData] = useState<{ course: StudyCourse; for: string } | null>(null)
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<Record<number, LessonProgress>>({})
  const [error, setError] = useState<'missing' | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const router = useRouter()
  const key = userId ? `eigo-study:${userId}:${slug}` : null

  // the token refreshes about once an hour; only a new student or course needs a new load
  const hasToken = !!token
  useEffect(() => {
    if (!key || !token) return
    let live = true
    fetch(`/api/self-study/${slug}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!live) return
        if (r.status === 404 || r.status === 403) { setError('missing'); return }
        if (!r.ok) throw new Error(String(r.status))
        const d = await r.json() as { course: StudyCourse; saved: string[]; progress: Record<number, LessonProgress> }
        if (!live) return
        setProgress(d.progress)
        setSaved(new Set(d.saved))
        setData({ course: d.course, for: key })
        setError(null)
      })
      .catch(() => { if (live) setError('failed') })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hasToken, slug, attempt])

  // Saved one request at a time, newest state only: a quick run of Next can't end with an
  // older slide stored. A change that fails waits for the next one.
  const waiting = useRef(new Map<number, Change>())
  const sending = useRef(false)
  const latest = useRef({ token, slug })
  useEffect(() => { latest.current = { token, slug } })
  const send = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    for (let failed = 0; waiting.current.size && failed < 2;) {
      const [lesson, change] = waiting.current.entries().next().value!
      waiting.current.delete(lesson)
      const ok = await fetch(`/api/self-study/${latest.current.slug}/progress`, {
        method: 'PUT', keepalive: true,
        headers: { Authorization: `Bearer ${latest.current.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lesson, ...change }),
      }).then((r) => r.ok, () => false)
      if (ok) continue
      failed++
      waiting.current.set(lesson, { ...change, ...waiting.current.get(lesson) })
    }
    sending.current = false
  }, [])
  const progressOf = (lesson: number) => progress[lesson] ?? NOT_STARTED
  const update = useCallback((lesson: number, shown: Partial<LessonProgress>, change: Change) => {
    setProgress((p) => ({ ...p, [lesson]: { ...(p[lesson] ?? NOT_STARTED), ...shown } }))
    waiting.current.set(lesson, change)
    void send()
  }, [send])
  const saveSlide = useCallback((lesson: number, slide: number) =>
    update(lesson, { slide }, { ...waiting.current.get(lesson), slide }), [update])
  const saveFinished = useCallback((lesson: number, score: number | null, total: number) =>
    update(lesson, { slide: null, selfDone: true, ...(score === null ? {} : { score, total }) },
      { finished: true, ...(score === null ? {} : { score }) }), [update])

  const saveWord = async (lesson: number, word: Word) => {
    const k = wordKey(lesson, word.word)
    setSaved((s) => new Set(s).add(k))
    try {
      const r = await fetch(`/api/self-study/${slug}/words`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lesson, word: word.word }),
      })
      if (!r.ok) throw new Error(String(r.status))
      return true
    } catch {
      setSaved((s) => { const n = new Set(s); n.delete(k); return n })
      return false
    }
  }

  // opened from the link while signed out: the login box, then straight back here
  const signedOut = !loading && !userId
  useEffect(() => { if (signedOut) savePayReturn(window.location.pathname) }, [signedOut])
  const closeLogin = async () => {
    // it also closes itself after an email login
    const { data: { session: now } } = await supabase.auth.getSession()
    if (!now || now.user.is_anonymous) router.push('/')
  }

  if (error) {
    return (
      <Notice title={error === 'missing' ? (ja ? 'コースが見つかりませんでした' : 'We couldn’t find this course') : (ja ? 'コースを読み込めませんでした' : 'We couldn’t load the course')} ja={ja}>
        {error === 'failed' && <Button onClick={() => { setError(null); setAttempt((n) => n + 1) }}>{ja ? 'もう一度' : 'Try again'}</Button>}
      </Notice>
    )
  }
  if (!data || data.for !== key || !token) {
    return (
      <>
      {signedOut && <AuthModal onClose={closeLogin} />}
      <div className="w-full max-w-[620px] mx-auto pt-8 animate-pulse" role="status" aria-label={ja ? '読み込み中' : 'Loading'}>
        <div className="h-10 w-2/3 rounded-xl mb-6" style={{ background: 'var(--inset)' }} />
        <div className="h-[420px] rounded-[22px]" style={{ background: 'var(--inset)' }} />
      </div>
      </>
    )
  }
  return (
    <Ctx.Provider value={{ course: data.course, token, progressOf, saveSlide, saveFinished, isSaved: (l, w) => saved.has(wordKey(l, w)), saveWord }}>
      {children}
    </Ctx.Provider>
  )
}

function Notice({ title, ja, children }: { title: string; ja: boolean; children: ReactNode }) {
  return (
    <div className="w-full max-w-[620px] mx-auto pt-8">
      <SquircleBox cornerRadius={22} className="p-8 sm:p-10 flex flex-col items-center gap-6 text-center" style={{ background: 'var(--card)' }}>
        <h1 className={`text-xl font-semibold ${ja ? `jp-display ${JA_TEXT}` : ''}`} style={{ color: 'var(--text)' }}>{title}</h1>
        {children}
      </SquircleBox>
    </div>
  )
}
