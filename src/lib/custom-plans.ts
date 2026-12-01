/**
 * Payment links: a plan for one student, paid through eigo.io/pay/<token>. Either
 * a custom plan made for them, or one of the standard plans (Lite, Standard, Exam Pass).
 * Shared, client-safe helpers (labels and take-home maths). The Stripe and
 * database side lives in custom-plans-server.ts.
 */

import type { PlanName } from './stripe'

export type IntervalUnit = 'day' | 'week' | 'month' | 'year'

/**
 * A Stripe price the admin can offer: a standard plan's full price, or a custom
 * price (recurring JPY, on a product tagged eigo_custom=true).
 */
export interface CustomPrice {
  id: string
  label: string // the price's nickname in Stripe, else the product name
  priceJpy: number
  intervalUnit: IntervalUnit
  intervalCount: number
  /** Suggested minutes per payment (from eigo_minutes metadata, or "週N分" in the product name); null if unknown */
  minutes: number | null
  /** The standard plan this price is for, or null for a custom price. Standard plans have fixed minutes. */
  plan: PlanName | null
  /** The 48-hour trial price and its % off: a standard plan's own trial price, or the coupon on 3-month custom plans. null = no trial */
  trialJpy: number | null
  trialPercent: number | null
}

/**
 * Whether the sale can go on a link. Custom plans: always. Lite and Standard:
 * new students only. Exam Pass: never.
 */
export function saleAllowed(plan: PlanName | null, newStudent: boolean): boolean {
  if (plan === null) return true
  return plan !== 'test' && newStudent
}

export interface CustomOffer {
  id: string
  token: string
  stripePriceId: string
  /** e.g. "Student Standard"; null for a custom plan */
  planName: string | null
  priceJpy: number
  intervalUnit: IntervalUnit
  intervalCount: number
  minutesPerPeriod: number
  applySale: boolean
  /** The 48-hour trial price: the trial coupon for this length, and the link expires */
  applyTrial: boolean
  trialPercent: number | null
  /** When a trial link stops working (48 hours after it's made); null for other links */
  expiresAt: string | null
  status: 'open' | 'paid' | 'cancelled'
  createdAt: string
  paidAt: string | null
}

/** How long a trial-price link stays payable, matching the standard plans' 48-hour trial window. */
export const TRIAL_LINK_HOURS = 48

/** An open link past its expiry can't be paid. */
export function offerExpired(expiresAt: string | null, now = Date.now()): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() <= now
}

/** The sale coupon, if one is set up and still redeemable. */
export interface SaleInfo {
  percentOff: number
  endsAt: string | null
  /** The coupon's name in Stripe (shown to the student), e.g. 年末年始キャンペーン */
  name: string | null
  /** true when the discount stays for as long as they're subscribed */
  forever: boolean
}

/** How often a price charges: "3ヶ月ごと" / "every 3 months". */
export function intervalLabel(unit: IntervalUnit, count: number, ja: boolean): string {
  if (ja) {
    const u = { day: '日', week: '週間', month: 'ヶ月', year: '年' }[unit]
    if (count === 1) return { day: '毎日', week: '毎週', month: '毎月', year: '毎年' }[unit]
    return `${count}${u}ごと`
  }
  if (count === 1) return { day: 'every day', week: 'every week', month: 'every month', year: 'every year' }[unit]
  return `every ${count} ${unit}s`
}

/** Short form after a price: "/ 3ヶ月" / "/ 3 months". */
export function perIntervalLabel(unit: IntervalUnit, count: number, ja: boolean): string {
  if (ja) {
    const u = { day: '日', week: '週', month: '月', year: '年' }[unit]
    return count === 1 ? `/ ${u}` : `/ ${count}${{ day: '日', week: '週間', month: 'ヶ月', year: '年' }[unit]}`
  }
  return count === 1 ? `/ ${unit}` : `/ ${count} ${unit}s`
}

/** Roughly how many months a billing period is, for "120 a month" style hints. */
export function periodMonths(unit: IntervalUnit, count: number): number {
  return { day: count / 30.44, week: (count * 7) / 30.44, month: count, year: count * 12 }[unit]
}

/**
 * Minutes per payment for a "週N分" plan: N minutes a week. Whole years (1 year
 * or 12 months) cover all 52 weeks, like the standard yearly plans. Anything
 * shorter counts 4 weeks a month, like the monthly ones (30 min a week = 120 a month).
 */
export function minutesFromWeekly(weeklyMinutes: number, unit: IntervalUnit, count: number): number {
  const years = unit === 'year' ? count : unit === 'month' ? count / 12 : 0
  const weeks = years > 0 && Number.isInteger(years) ? years * 52 : 4 * periodMonths(unit, count)
  return Math.round(weeklyMinutes * weeks)
}

/** The price after a percent-off coupon (the sale or the trial), to the yen (as Stripe rounds a percent-off coupon on JPY). */
export function salePrice(priceJpy: number, percentOff: number): number {
  return Math.round((priceJpy * (100 - percentOff)) / 100)
}

// ---------- Take-home maths (admin only, a guide not an invoice) ----------

/** Stripe UK on a Japanese card: international card 3.25%, currency conversion 2%, Billing 0.7%, plus 20p. */
export const STRIPE_FEE_PCT = 0.0595
export const STRIPE_FEE_FIXED_GBP = 0.2
/** Yen per pound. Rough and moves; only used to warn when a price is near the floor. */
export const GBP_JPY = 208
/** The hourly take-home a custom plan should clear. */
export const HOURLY_FLOOR_GBP = 12.1

/** Pounds kept per teaching hour after Stripe fees, if every minute is used. */
export function takeHomePerHour(chargeJpy: number, minutes: number): number {
  if (minutes <= 0) return 0
  const net = (chargeJpy / GBP_JPY) * (1 - STRIPE_FEE_PCT) - STRIPE_FEE_FIXED_GBP
  return net / (minutes / 60)
}
