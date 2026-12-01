import { NextRequest, NextResponse } from 'next/server'
import { verifyAdmin, getAdminSupabase } from '@/lib/admin'
import { getStripe, planForPriceId } from '@/lib/stripe'
import {
  getActiveSale, getCustomPrice, getStandardPrice, getTrialCoupon, listCustomPrices, listStandardPrices,
  newOfferToken, toOffer, type OfferRow,
} from '@/lib/custom-plans-server'
import { saleAllowed, TRIAL_LINK_HOURS } from '@/lib/custom-plans'

/**
 * Admin: payment links for one student (a standard plan or a custom plan).
 *
 * GET    /api/admin/custom-plans?userId=…
 *   The standard plans and custom prices, the running sale (if any), the
 *   student's payment links, whether they already have an active
 *   subscription, and whether they're new (never subscribed).
 * POST   /api/admin/custom-plans   { userId, priceId, minutes, applySale, applyTrial }
 *   Create a payment link (an open offer) for the student. applyTrial gives
 *   the 48-hour trial price (a standard plan's own trial price, or the trial
 *   coupon on a custom price) and makes the link expire after 48 hours; it
 *   never stacks with the sale. Standard plans ignore `minutes`: theirs are fixed.
 * DELETE /api/admin/custom-plans?offerId=…
 *   Turn off an unpaid link.
 */
export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

  const userId = new URL(request.url).searchParams.get('userId')
  if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

  const supabase = getAdminSupabase()
  const stripe = getStripe()
  try {
    const [standard, custom, sale, offersRes, subRes] = await Promise.all([
      listStandardPrices(stripe),
      listCustomPrices(stripe),
      getActiveSale(stripe),
      supabase.from('custom_plan_offers').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('plan, status, payment_source').eq('user_id', userId).maybeSingle(),
    ])
    if (offersRes.error) throw offersRes.error
    if (subRes.error) throw subRes.error
    const sub = subRes.data
    const active = sub && ['active', 'trialing', 'past_due'].includes(sub.status) ? sub : null
    return NextResponse.json({
      prices: [...standard, ...custom],
      newStudent: !sub,
      sale: sale ? { percentOff: sale.percentOff, endsAt: sale.endsAt, name: sale.name, forever: sale.forever } : null,
      offers: (offersRes.data as OfferRow[]).map(toOffer),
      activeSubscription: active ? { plan: active.plan, status: active.status, paymentSource: active.payment_source || 'stripe' } : null,
    })
  } catch (err) {
    console.error('Custom plans GET error:', err)
    return NextResponse.json({ error: 'Could not load custom plans' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

  let body: { userId?: string; priceId?: string; minutes?: number; applySale?: boolean; applyTrial?: boolean }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const { userId, priceId, applyTrial } = body
  const applySale = body.applySale && !applyTrial // the trial and the sale never stack
  if (!userId || !priceId) return NextResponse.json({ error: 'userId and priceId are required' }, { status: 400 })

  const stripe = getStripe()
  const std = planForPriceId(priceId)
  const price = std ? await getStandardPrice(stripe, std.plan, std.interval) : await getCustomPrice(stripe, priceId)
  // a standard plan is only ever picked by its full price; the trial is the switch
  if (!price || price.id !== priceId) return NextResponse.json({ error: 'That price isn’t an active plan in Stripe' }, { status: 400 })
  const minutes = std ? price.minutes ?? 0 : Math.round(Number(body.minutes))
  if (!std && !(minutes > 0)) return NextResponse.json({ error: 'A positive number of minutes is required' }, { status: 400 })

  const supabase = getAdminSupabase()
  if (applySale && std) {
    const { data: sub, error: subError } = await supabase.from('subscriptions').select('id').eq('user_id', userId).maybeSingle()
    if (subError) return NextResponse.json({ error: 'Could not check the student’s past plans' }, { status: 500 })
    if (!saleAllowed(std.plan, !sub)) {
      return NextResponse.json({ error: std.plan === 'test' ? 'The sale doesn’t apply to Exam Pass' : 'On standard plans, the sale is for new students only' }, { status: 400 })
    }
  }
  const sale = applySale ? await getActiveSale(stripe) : null
  if (applySale && !sale) return NextResponse.json({ error: 'There’s no sale running right now' }, { status: 400 })
  const trialPercent = !applyTrial ? null
    : std ? price.trialPercent
    : (await getTrialCoupon(stripe, price.intervalUnit, price.intervalCount))?.percentOff ?? null
  if (applyTrial && trialPercent == null) return NextResponse.json({ error: 'There’s no trial price for this plan' }, { status: 400 })

  // One open link per student: creating a new one turns off the old.
  await supabase.from('custom_plan_offers').update({ status: 'cancelled' }).eq('user_id', userId).eq('status', 'open')

  const { data, error } = await supabase
    .from('custom_plan_offers')
    .insert({
      token: newOfferToken(),
      user_id: userId,
      stripe_price_id: price.id,
      price_jpy: price.priceJpy,
      interval_unit: price.intervalUnit,
      interval_count: price.intervalCount,
      minutes_per_period: minutes,
      apply_sale: !!sale,
      apply_trial: trialPercent != null,
      trial_percent: trialPercent,
      expires_at: trialPercent != null ? new Date(Date.now() + TRIAL_LINK_HOURS * 3600_000).toISOString() : null,
    })
    .select('*')
    .single()
  if (error || !data) {
    console.error('Custom plans POST error:', error)
    return NextResponse.json({ error: 'Could not create the link' }, { status: 500 })
  }
  return NextResponse.json({ offer: toOffer(data as OfferRow) })
}

export async function DELETE(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

  const offerId = new URL(request.url).searchParams.get('offerId')
  if (!offerId) return NextResponse.json({ error: 'offerId is required' }, { status: 400 })

  const { data, error } = await getAdminSupabase()
    .from('custom_plan_offers')
    .update({ status: 'cancelled' })
    .eq('id', offerId)
    .eq('status', 'open')
    .select('*')
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not turn off the link' }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'That link is already paid or turned off' }, { status: 409 })
  return NextResponse.json({ offer: toOffer(data as OfferRow) })
}
