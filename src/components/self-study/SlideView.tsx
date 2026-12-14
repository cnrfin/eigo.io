'use client'

/** Draws one slide. The course text is in English; only the controls follow the site language. */
import { useState, type ReactNode } from 'react'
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
    case 'questions':
      return (
        <>
          <Lines items={s.items} say />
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
            {s.pairs.flat().slice(0, step + 1).map((line, i) => (
              <motion.li key={i} {...opens(i === 0)}><span>{i % 2 ? 'Plain' : 'Legal'}</span><p><Rich>{line}</Rich></p></motion.li>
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
      <div lang="en" role="status">{answer && <motion.p className="why" {...opens(false)}><Rich>{q.why}</Rich></motion.p>}</div>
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
