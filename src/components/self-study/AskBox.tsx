'use client'

/** Question, Synonyms or Translate, answered for the slide on screen. */
import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/context/LanguageContext'
import { ASK_MAX, ASK_MODES, REGISTERS, type AskMode, type Register } from '@/lib/self-study/types'
import { useStudy } from './StudyContext'
import { Tick, useMenu } from './ui'

const MODE: Record<AskMode, { en: string; ja: string; hint_en: string; hint_ja: string; wait_en: string; wait_ja: string }> = {
  question: { en: 'Question', ja: '質問', hint_en: 'Ask a question', hint_ja: '質問を入力', wait_en: 'Thinking it through', wait_ja: '考えています' },
  synonyms: { en: 'Synonyms', ja: '言い換え', hint_en: 'A word or phrase', hint_ja: '単語やフレーズを入力', wait_en: 'Finding other ways to say it', wait_ja: '別の言い方を探しています' },
  translate: { en: 'Translate', ja: '翻訳', hint_en: 'Text to translate', hint_ja: '翻訳する文を入力', wait_en: 'Translating', wait_ja: '翻訳しています' },
}
const REGISTER: Record<Register, { en: string; ja: string }> = {
  casual: { en: 'Casual', ja: 'カジュアル' }, normal: { en: 'Normal', ja: '標準' }, formal: { en: 'Formal', ja: 'フォーマル' },
}

export default function AskBox({ lesson, slide }: { lesson: number; slide: number }) {
  const { course, token } = useStudy()
  const { locale } = useLanguage()
  const menu = useMenu()
  const input = useRef<HTMLInputElement>(null)
  const ja = locale === 'ja'
  const [mode, setMode] = useState<AskMode>('question')
  const [register, setRegister] = useState<Register>('normal')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ mode: AskMode; answer: string } | null>(null)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const ask = async () => {
    const q = text.trim()
    if (!q || busy) return
    const ctl = new AbortController()
    request.current = ctl
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const r = await fetch(`/api/self-study/${course.slug}/ask`, {
        method: 'POST', signal: ctl.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, register, text: q, lesson, slide, locale }),
      })
      if (r.status === 429) setError(ja ? '本日の利用回数の上限に達しました。明日またお試しください。' : 'You’ve reached today’s limit. Please try again tomorrow.')
      else if (!r.ok) throw new Error(String(r.status))
      else setResult({ mode, answer: (await r.json()).answer })
    } catch {
      if (ctl.signal.aborted) return
      setError(ja ? '回答を表示できませんでした。もう一度お試しください。' : 'That didn’t work. Please try again.')
    }
    setBusy(false)
  }
  const switchTo = (m: AskMode) => {
    menu.setOpen(false)
    input.current?.focus()
    if (m === mode) return
    request.current?.abort()
    setBusy(false)
    setMode(m)
    setResult(null)
    setError('')
  }

  const m = MODE[mode]
  const hint = ja ? m.hint_ja : m.hint_en
  return (
    <div className="st-ask">
      <form className="st-field" onSubmit={(e) => { e.preventDefault(); void ask() }}>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={ASK_MAX} enterKeyHint="send" autoComplete="off" placeholder={hint} aria-label={hint} />
        <button type="submit" className="st-icon" disabled={!text.trim() || busy} aria-label={ja ? '送信' : 'Send'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      <div ref={menu.box} className="st-mode">
        <button type="button" aria-haspopup="menu" aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}>
          <span>{m[ja ? 'ja' : 'en']}</span>
          {mode !== 'question' && <span className="lvl">{REGISTER[register][ja ? 'ja' : 'en']}</span>}
        </button>
        {menu.open && (
          <div role="menu" className="st-menu modal-card">
            {ASK_MODES.map((k) => (
              <button type="button" key={k} role="menuitemradio" aria-checked={k === mode} onClick={() => switchTo(k)}>
                <span>{MODE[k][ja ? 'ja' : 'en']}</span>{k === mode && <i className="tick"><Tick size={16} /></i>}
              </button>
            ))}
            {mode !== 'question' && (
              <>
                <div className="sep" />
                {REGISTERS.map((k) => (
                  <button type="button" key={k} role="menuitemradio" aria-checked={k === register} onClick={() => { setRegister(k); menu.setOpen(false); input.current?.focus() }}>
                    <span>{REGISTER[k][ja ? 'ja' : 'en']}</span>{k === register && <i className="tick"><Tick size={16} /></i>}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
      <div aria-live="polite">
        {busy && <p className="st-answer wait">{ja ? m.wait_ja : m.wait_en}</p>}
        {error && <p className="st-answer" style={{ color: 'var(--rose)' }}>{error}</p>}
        {result && (
          <div className="st-answer modal-card">
            {result.mode === 'synonyms' ? (
              <ul>
                {result.answer.split('\n').filter((l) => l.trim()).map((line, i) => {
                  const [en, ...rest] = line.split('|')
                  return <li key={i}><p lang="en" className="en">{en.trim()}</p>{rest.length > 0 && <p className="ja">{rest.join('|').trim()}</p>}</li>
                })}
              </ul>
            ) : result.answer}
          </div>
        )}
      </div>
    </div>
  )
}
