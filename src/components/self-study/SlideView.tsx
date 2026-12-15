'use client'

/** Draws one slide. The course text is in English; only the controls follow the site language. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/context/AuthContext'
import { motion } from 'framer-motion'
import type { Question, Slide, Word } from '@/lib/self-study/types'
import { useStudy } from './StudyContext'
import { Cross, EASE, Rich, Tick, shuffled, type useSounds } from './ui'

/** 'slide:question' → what they chose: an option, or the words in their order */
export type Answer = { ok: boolean; picked: number | number[] }
export type Answers = Record<string, Answer>
type Play = ReturnType<typeof useSounds>

/** A new line or question fades up as it opens; what was there when the slide came in doesn't. */
const opens = (first: boolean) => ({ initial: first ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: 'easeOut' as const } })
const SHAKE = { x: [0, -6, 6, -4, 3, 0] }
const shakes = (wrong: boolean) => ({ animate: wrong ? SHAKE : { x: 0 }, transition: { duration: 0.32 } })

export default function SlideView({ slide: s, lesson, index, step, answers, onAnswer, ja, play }: {
  slide: Slide; lesson: number; index: number; step: number; answers: Answers; onAnswer: (key: string, a: Answer) => void; ja: boolean; play: Play
}) {
  const note = s.note && <p lang="en" className="muted"><Rich>{s.note}</Rich></p>
  switch (s.type) {
    case 'text':
      return (
        <>
          {s.say && <p lang="en" className="say"><Rich>{s.say}</Rich></p>}
          {s.body && <p lang="en"><Rich>{s.body}</Rich></p>}
          {s.items && <Lines items={s.items} />}
          {note}
        </>
      )
    case 'compare':
      return (
        <>
          <p lang="en" className="say"><Rich>{s.q}</Rich></p>
          <ol lang="en" className="st-build st-compare">
            {s.pairs.map((p) => <li key={p.label}><span>{p.label}</span><p><Rich>{p.text}</Rich></p></li>)}
          </ol>
        </>
      )
    case 'cuecard':
      return <CueCard slide={s} ja={ja} />
    case 'rapid':
      return (
        <>
          {note}
          <p className="text-sm tabular-nums muted">{ja ? `${s.items.length}問中${step + 1}問目` : `Question ${step + 1} of ${s.items.length}`}</p>
          <div className="st-rapid">
            <motion.p key={step} lang="en" {...opens(false)}>{s.items[step]}</motion.p>
            <Timer key={`timer-${step}`} phases={[{ label: ja ? '話す' : 'Speak', secs: s.seconds, speak: true }]} small ja={ja} />
          </div>
        </>
      )
    case 'listen':
      return <>{note}<Listen items={s.items} ja={ja} /></>
    case 'brainstorm':
      return <>{note}<Ideas slide={s} lesson={lesson} ja={ja} /></>
    case 'letter':
      return <Letter slide={s} lesson={lesson} ja={ja} />
    case 'checklist':
      return <>{note}<Checklist slide={s} lesson={lesson} /></>
    case 'questions':
      return (
        <>
          {note}
          <Lines items={s.items} say />
          {s.spare && <ul lang="en" className="st-lines st-spare">{s.spare.map((q) => <li key={q}>{q}</li>)}</ul>}
          <p className={`muted ${ja ? 'jp' : ''}`}>{ja ? '声に出して答えてみましょう。うまく答えられなかった質問は、次のレッスンで講師に聞いてください。' : 'Say your answers out loud. If a question is difficult, ask your teacher about it in your next lesson.'}</p>
        </>
      )
    case 'reveal':
      return <>{note}<Lines items={s.items.slice(0, step + 1)} say /></>
    case 'build':
      return (
        <>
          {note}
          <ol lang="en" className="st-build">
            {s.steps.slice(0, step + 1).map((line, i) => (
              <motion.li key={i} {...opens(i === 0)}><span>{line.label}</span><p><Rich>{line.text}</Rich></p></motion.li>
            ))}
          </ol>
        </>
      )
    case 'columns':
      return (
        <>
          {note}
          <div lang="en" className="st-cols" style={{ '--n': s.columns.length } as React.CSSProperties}>
            {s.columns.map((c) => <div key={c.label}><p className="muted">{c.label}</p><Lines items={c.items} say /></div>)}
          </div>
        </>
      )
    case 'vocab':
      return <ul className="st-vocab">{s.items.map((w) => <WordRow key={w.word} word={w} lesson={lesson} ja={ja} />)}</ul>
    case 'match':
      return <>{note}<Match pairs={s.pairs} seed={`${lesson}:${index}`} play={play} ja={ja} /></>
    case 'quiz': {
      const key = `${index}:${step}`
      const given = s.questions.map((_, q) => answers[`${index}:${q}`])
      return (
        <>
          <div className="st-dots" role="img" aria-label={ja ? `${s.questions.length}問中${step + 1}問目` : `Question ${step + 1} of ${s.questions.length}`}>
            {given.map((a, q) => <i key={q} className={`${a ? (a.ok ? 'ok' : 'no') : ''} ${q === step ? 'now' : ''}`} />)}
            {given.every(Boolean) && <span>{ja ? `${given.length}問中${given.filter((a) => a.ok).length}問正解` : `${given.filter((a) => a.ok).length} of ${given.length}`}</span>}
          </div>
          <motion.div key={key} className="st-q" {...opens(step === 0)}>
            <QuizQuestion q={s.questions[step]} seed={`${lesson}:${key}`} answer={answers[key]} ja={ja} onAnswer={(a) => { play(a.ok ? 'correct' : 'wrong'); onAnswer(key, a) }} />
          </motion.div>
        </>
      )
    }
  }
}

function Lines({ items, say }: { items: string[]; say?: boolean }) {
  return (
    <ul lang="en" className={`st-lines ${say ? 'say' : ''}`}>
      {items.map((t, i) => <motion.li key={i} {...opens(i === 0)}><Rich>{t}</Rich></motion.li>)}
    </ul>
  )
}

function WordRow({ word: w, lesson, ja }: { word: Word; lesson: number; ja: boolean }) {
  const { isSaved, saveWord } = useStudy()
  const [failed, setFailed] = useState(false)
  const saved = isSaved(lesson, w.word)
  const label = saved ? (ja ? `「${w.word}」は保存済みです` : `“${w.word}” is in your phrases`) : (ja ? `「${w.word}」をフレーズに保存` : `Save “${w.word}” to your phrases`)
  return (
    <li>
      <div lang="en" className="min-w-0">
        <h2>{w.word}</h2>
        <p className="def">{w.def}</p>
        <p className="ex"><Rich>{w.example}</Rich></p>
        {failed && <p lang={ja ? 'ja' : 'en'} role="alert" className="failed">{ja ? '保存できませんでした。もう一度お試しください。' : 'That didn’t save. Please try again.'}</p>}
      </div>
      <button type="button" className={`st-icon ${saved ? 'on' : ''}`} onClick={async () => { setFailed(false); setFailed(!(await saveWord(lesson, w))) }} disabled={saved} aria-label={label} title={label}>
        {saved ? <Tick /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
      </button>
    </li>
  )
}

function Match({ pairs, seed, play, ja }: { pairs: [string, string][]; seed: string; play: Play; ja: boolean }) {
  const [done, setDone] = useState<number[]>([])
  const [pick, setPick] = useState<{ side: 0 | 1; i: number } | null>(null)
  const [wrong, setWrong] = useState<[number, number] | null>(null)
  const order = shuffled(pairs.length, seed)

  const choose = (side: 0 | 1, i: number) => {
    if (wrong) return
    if (!pick || pick.side === side) {
      setPick(pick?.side === side && pick.i === i ? null : { side, i })
      return
    }
    setPick(null)
    if (pick.i === i) { play('correct'); setDone((d) => [...d, i]); return }
    play('wrong')
    setWrong(side === 1 ? [pick.i, i] : [i, pick.i])
    setTimeout(() => setWrong(null), 450)
  }
  const cell = (side: 0 | 1, i: number) => {
    const right = done.includes(i)
    const bad = wrong?.[side] === i
    const picked = pick?.side === side && pick.i === i
    return (
      <motion.div key={i} {...shakes(bad)}>
        <button type="button" onClick={() => choose(side, i)} disabled={right} aria-pressed={picked} className={`st-opt ${right ? 'right' : bad ? 'wrong' : picked ? 'picked' : ''}`}>
          <span><Rich>{pairs[i][side]}</Rich></span>
          {right && <Tick />}
        </button>
      </motion.div>
    )
  }
  return (
    <div>
      <div lang="en" className="st-match">
        <div className="st-opts">{pairs.map((_, i) => cell(0, i))}</div>
        <div className="st-opts">{order.map((i) => cell(1, i))}</div>
      </div>
      <p role="status" className="sr-only">{ja ? `${pairs.length}組中${done.length}組` : `${done.length} of ${pairs.length} matched`}</p>
    </div>
  )
}

function QuizQuestion({ q, seed, answer, onAnswer, ja }: { q: Question; seed: string; answer?: Answer; onAnswer: (a: Answer) => void; ja: boolean }) {
  if (q.kind === 'order') return <PutInOrder target={q.answer} seed={seed} answer={answer} onAnswer={onAnswer} ja={ja} />
  const picked = answer?.picked as number | undefined
  let prompt: ReactNode
  if (q.kind === 'choice') prompt = <Rich>{q.q}</Rich>
  else {
    const [before, after] = q.text.split('___')
    prompt = (
      <>
        <Rich>{before}</Rich>
        <span className={`st-gap ${answer ? (answer.ok ? 'right' : 'wrong') : ''}`}>{picked === undefined ? <>{' '}<span className="sr-only">blank</span></> : q.options[picked]}</span>
        <Rich>{after}</Rich>
      </>
    )
  }
  return (
    <>
      <p lang="en" className="say">{prompt}</p>
      <div lang="en" className="st-opts">
        {shuffled(q.options.length, seed).map((i) => {
          const state = picked === undefined ? '' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'rest'
          return (
            <motion.div key={i} {...shakes(state === 'wrong')}>
              <button type="button" onClick={() => onAnswer({ ok: i === q.answer, picked: i })} disabled={picked !== undefined} className={`st-opt ${state}`}>
                <span><Rich>{q.options[i]}</Rich></span>
                {state === 'right' && <Tick size={20} />}
                {state === 'wrong' && <Cross size={20} />}
              </button>
            </motion.div>
          )
        })}
      </div>
      <div lang="en" role="status">{answer && q.why && <motion.p className="why" {...opens(false)}><Rich>{q.why}</Rich></motion.p>}</div>
    </>
  )
}

function PutInOrder({ target, seed, answer, onAnswer, ja }: { target: string; seed: string; answer?: Answer; onAnswer: (a: Answer) => void; ja: boolean }) {
  const words = target.split(' ')
  const [line, setLine] = useState<number[]>((answer?.picked as number[] | undefined) ?? [])
  const bank = shuffled(words.length, seed).filter((i) => !line.includes(i))
  const tap = (i: number) => {
    if (answer) return
    const next = line.includes(i) ? line.filter((x) => x !== i) : [...line, i]
    setLine(next)
    if (next.length === words.length) onAnswer({ ok: next.map((x) => words[x]).join(' ') === target, picked: next })
  }
  const chip = (i: number) => (
    <motion.button type="button" layout key={i} onClick={() => tap(i)} disabled={!!answer} whileTap={{ scale: 0.95 }} transition={{ duration: 0.25, ease: EASE }} className="st-chip">{words[i]}</motion.button>
  )
  return (
    <>
      <p className={`muted ${ja ? 'jp' : ''}`}>{ja ? '単語を正しい順に並べてください。' : 'Put the words in order.'}</p>
      <motion.div lang="en" className={`st-line ${answer ? (answer.ok ? 'right' : 'wrong') : ''}`} {...shakes(!!answer && !answer.ok)}>{line.map(chip)}</motion.div>
      <div lang="en" className="st-bank">{bank.map(chip)}</div>
      <div role="status">{answer && !answer.ok && <p lang="en" className="why">{target}</p>}</div>
    </>
  )
}

/** What the student writes on a slide, kept in this browser for this student and lesson. */
function useKept<T>(lesson: number, key: string, start: T): [T, (v: T) => void] {
  const { user } = useAuth()
  const { course } = useStudy()
  const id = `eigo-study-writing:${user?.id}:${course.slug}:${lesson}:${key}`
  const [value, setValue] = useState<T>(() => {
    try { const v = localStorage.getItem(id); return v === null ? start : JSON.parse(v) as T } catch { return start }
  })
  const keep = (v: T) => {
    setValue(v)
    try { localStorage.setItem(id, JSON.stringify(v)) } catch { /* private mode */ }
  }
  return [value, keep]
}

function Ideas({ slide: s, lesson, ja }: { slide: Extract<Slide, { type: 'brainstorm' }>; lesson: number; ja: boolean }) {
  const [ideas, setIdeas] = useKept<string[]>(lesson, s.key, Array(8).fill(''))
  const box = (i: number, label: string) => (
    <input
      key={i} value={ideas[i] ?? ''} lang="en" autoComplete="off" aria-label={label}
      onChange={(e) => { const next = [...ideas]; next[i] = e.target.value; setIdeas(next) }}
      className="st-idea"
    />
  )
  // with labels: two columns of four, each under its heading; without: eight boxes
  const groups = s.labels ? s.labels.map((l, g) => ({ label: l, at: [0, 1, 2, 3].map((n) => g * 4 + n) })) : [{ label: '', at: [0, 1, 2, 3, 4, 5, 6, 7] }]
  return (
    <div className="flex flex-col gap-3">
      <div className={`st-ideas ${s.labels ? 'two' : ''}`}>
        {groups.map((g) => (
          <div key={g.label || 'ideas'} className="st-ideas-group">
            {g.label && <p lang="en" className="muted">{g.label}</p>}
            {g.at.map((i, n) => box(i, `${g.label || (ja ? 'アイデア' : 'Idea')} ${n + 1}`))}
          </div>
        ))}
      </div>
      <p className={`muted st-ideas-note ${ja ? 'jp' : ''}`}>{ja ? 'このブラウザに保存されます。' : 'Saved in this browser.'}</p>
    </div>
  )
}

function Letter({ slide: s, lesson, ja }: { slide: Extract<Slide, { type: 'letter' }>; lesson: number; ja: boolean }) {
  const [text, setText] = useKept<string>(lesson, s.key, s.start ? `${s.start}\n\n` : '')
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(el.scrollHeight, 220)}px`
  }, [text])
  return (
    <>
      <div lang="en" className="flex flex-col gap-1.5">{s.task.map((t) => <p key={t} className="say"><Rich>{t}</Rich></p>)}</div>
      {s.bullets.length > 0 && (
        <div lang="en">
          <p className="muted">{s.start ? 'In your letter:' : 'Include:'}</p>
          <ul className="st-lines st-bullets">{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      <div className="st-write">
        <textarea ref={area} lang="en" value={text} onChange={(e) => setText(e.target.value)} spellCheck aria-label={ja ? '文章を書く' : 'Your writing'} />
        <p className={`muted tabular-nums ${words >= s.words ? 'met' : ''}`}>
          {ja ? `${words}語（目安 ${s.words}語）` : `${words} of ${s.words} words`}{' · '}{ja ? 'このブラウザに保存されます' : 'Saved in this browser'}
        </p>
      </div>
    </>
  )
}

function Checklist({ slide: s, lesson }: { slide: Extract<Slide, { type: 'checklist' }>; lesson: number }) {
  const [done, setDone] = useKept<number[]>(lesson, s.key, [])
  return (
    <ul lang="en" className="st-checks">
      {s.items.map((item, i) => {
        const on = done.includes(i)
        return (
          <li key={item}>
            <button type="button" role="checkbox" aria-checked={on} onClick={() => setDone(on ? done.filter((x) => x !== i) : [...done, i])}>
              <span className={`box ${on ? 'on' : ''}`}>{on && <Tick size={16} />}</span><span>{item}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Sentences read aloud by the browser's English voice. */
function Listen({ items, ja }: { items: string[]; ja: boolean }) {
  const [playing, setPlaying] = useState<number | null>(null)
  const voice = typeof window !== 'undefined' && 'speechSynthesis' in window
  useEffect(() => () => { if (voice) window.speechSynthesis.cancel() }, [voice])
  const say = (i: number) => {
    const synth = window.speechSynthesis
    synth.cancel()
    if (playing === i) { setPlaying(null); return }
    const u = new SpeechSynthesisUtterance(items[i].replace(/\*\*/g, '').replace(/,?\s\/\s/g, ', '))
    const voices = synth.getVoices()
    u.voice = voices.find((v) => v.lang === 'en-GB') ?? voices.find((v) => v.lang.startsWith('en')) ?? null
    u.lang = 'en-GB'
    u.rate = 0.9
    u.onend = u.onerror = () => setPlaying((p) => (p === i ? null : p))
    setPlaying(i)
    synth.speak(u)
  }
  return (
    <ul lang="en" className="st-listen">
      {items.map((t, i) => (
        <li key={t}>
          {voice && (
            <button type="button" className={`st-icon ${playing === i ? 'on' : ''}`} onClick={() => say(i)} aria-label={ja ? '聞く' : 'Listen'}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>
            </button>
          )}
          <p className="say">{t.split(' / ').map((part, k) => <span key={k}>{k > 0 && <span className="pause"> / </span>}<Rich>{part}</Rich></span>)}</p>
        </li>
      ))}
    </ul>
  )
}

function CueCard({ slide: s, ja }: { slide: Extract<Slide, { type: 'cuecard' }>; ja: boolean }) {
  return (
    <div className="st-cue">
      <div lang="en" className="st-card">
        <p className="prompt">{s.card.prompt}</p>
        <p className="muted">You should say:</p>
        <ul>{s.card.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        <p>{s.card.last}</p>
      </div>
      <Timer phases={[{ label: ja ? '準備' : 'Prepare', secs: s.prep }, { label: ja ? '話す' : 'Speak', secs: s.speak, speak: true }]} ja={ja} />
    </div>
  )
}

type Phase = { label: string; secs: number; speak?: boolean }
/** A ring that counts down. Several phases run one after another, with a short beep between them. */
function Timer({ phases, small, ja }: { phases: Phase[]; small?: boolean; ja: boolean }) {
  const [at, setAt] = useState(0)
  const [left, setLeft] = useState(phases[0].secs)
  const [running, setRunning] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const beep = (n: number) => {
    try {
      audio.current ??= new AudioContext()
      const c = audio.current
      for (let i = 0; i < n; i++) {
        const o = c.createOscillator(), g = c.createGain()
        o.frequency.value = 880
        g.gain.setValueAtTime(0.15, c.currentTime + i * 0.25)
        g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + i * 0.25 + 0.2)
        o.connect(g).connect(c.destination)
        o.start(c.currentTime + i * 0.25)
        o.stop(c.currentTime + i * 0.25 + 0.2)
      }
    } catch { /* no sound */ }
  }
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLeft((l) => l - 1), 1000)
    return () => clearInterval(t)
  }, [running])
  useEffect(() => {
    if (left > 0 || !running) return
    if (at < phases.length - 1) { beep(1); setAt(at + 1); setLeft(phases[at + 1].secs) }
    else { beep(2); setRunning(false) }
  }, [left, running, at, phases])
  useEffect(() => () => { void audio.current?.close().catch(() => {}) }, [])
  const phase = phases[at]
  const size = small ? 96 : 132
  const r = size / 2 - 8, C = 2 * Math.PI * r
  const ended = left <= 0 && at === phases.length - 1
  const reset = () => { setRunning(false); setAt(0); setLeft(phases[0].secs) }
  const t = Math.max(0, left)
  return (
    <div className="st-timer">
      <div className="ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="8" className="track" />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - t / phase.secs)}
            className={`bar ${ended ? 'end' : phase.speak ? 'speak' : ''}`} />
        </svg>
        <span className="time" role="timer">{Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}</span>
      </div>
      <p className="muted">{phase.label}</p>
      <div className="flex gap-2">
        <button type="button" className="st-icon" onClick={() => { if (ended) reset(); else setRunning(!running) }} aria-label={running ? (ja ? '一時停止' : 'Pause') : (ja ? 'スタート' : 'Start')}>
          {running
            ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
            : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>}
        </button>
        <button type="button" className="st-icon" onClick={reset} aria-label={ja ? 'リセット' : 'Reset'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
        </button>
      </div>
    </div>
  )
}
