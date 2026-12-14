'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

export const EASE = [0.22, 1, 0.36, 1] as const
export const JA_TEXT = '[word-break:auto-phrase] [line-break:strict]'

/** **bold** in course text. */
export function Rich({ children }: { children: string }) {
  return <>{children.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}</>
}

export function Button({ children, onClick, kind = 'accent', disabled, type = 'button', className = '' }: {
  children: ReactNode; onClick?: () => void; kind?: 'accent' | 'quiet'; disabled?: boolean; type?: 'button' | 'submit'; className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`h-11 px-5 rounded-xl text-[15px] font-medium whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all duration-[120ms] ease-out hover:scale-[1.02] active:scale-[0.95] disabled:opacity-50 disabled:hover:scale-100 disabled:active:scale-100 ${className}`}
      style={kind === 'accent' ? { background: 'var(--accent)', color: 'var(--selected-text)' } : { background: 'var(--surface)', color: 'var(--text)' }}
    >
      {children}
    </button>
  )
}

export const Tick = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
export const Cross = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
)

type Sound = 'correct' | 'wrong' | 'select' | 'lesson-finish'
/** The lesson player's sounds, decoded up front so they play without a delay. */
export function useSounds() {
  const ctx = useRef<AudioContext | null>(null)
  const buffers = useRef<Partial<Record<Sound, AudioBuffer>>>({})
  useEffect(() => {
    if (!window.AudioContext) return
    const c = new AudioContext()
    ctx.current = c
    for (const name of ['correct', 'wrong', 'select', 'lesson-finish'] as const) {
      fetch(`/sounds/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b))
        .then((buf) => { buffers.current[name] = buf }).catch(() => { /* silence is fine */ })
    }
    return () => { void c.close().catch(() => {}) }
  }, [])
  return useCallback((name: Sound) => {
    const c = ctx.current
    const buffer = buffers.current[name]
    if (!c || !buffer) return
    if (c.state === 'suspended') void c.resume()
    const src = c.createBufferSource()
    src.buffer = buffer
    src.connect(c.destination)
    src.start()
  }, [])
}

/** The same mixed order every time, so going back doesn't move the answers. */
export function shuffled(length: number, seed: string): number[] {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const order = Array.from({ length }, (_, i) => i)
  for (let i = length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5 | 0
    const j = ((h ^ (h >>> 13)) >>> 0) % (i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  // never the original order: that would give the answer away
  if (length > 1 && order.every((v, i) => v === i)) order.push(order.shift()!)
  return order
}

/** A small menu: closes on a click outside, Escape or a choice. */
export function useMenu() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      box.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])
  return { open, setOpen, box }
}
