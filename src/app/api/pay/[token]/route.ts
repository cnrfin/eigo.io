import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe, PLAN_MINUTES, planForPriceId } from '@/lib/stripe'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { getActiveSale, getStandardTrial, getTrialCoupon, offerPlanName, type OfferRow } from '@/lib/custom-plans-server'
import { offerExpired, salePrice } from '@/lib/custom-plans'

/**
 * A payment link (eigo.io/pay/<token>) for a custom plan or a standard one.
 *
 * GET  → the plan, for the pay page. Works signed out (no name shown) so the
 *        student sees what it is before signing in. Signed in, `forYou` says
 *        whether the link belongs to this account.
 * POST → (signed in as the link's student) a Stripe Checkout session URL. A
 *        new session is made each time, so the link itself never expires —
 *        except trial-price links, which stop working 48 hours after they're made.
 */

interface Discount {
  kind: 'trial' | 'sale'
  payJpy: number
  percentOff: number
  name: string | null
  forever: boolean
  /** How checkout applies it: a coupon on the full price, or (standard plans' trial) a different price */
  couponId?: string
  priceId?: string
}

/** What the student is offered: the trial price on a trial link, else the sale if it's on and still running. */
async function discountFor(offer: OfferRow): Promise<Discount | null> {
  const stripe = getStripe()
  if (offer.apply_trial) {
    const std = planForPriceId(offer.stripe_price_id)
    if (std) {
      const trial = await getStandardTrial(stripe, std.plan, std.interval)
      if (!trial || trial.priceJpy >= offer.price_jpy) return null
      return {
        kind: 'trial', payJpy: trial.priceJpy, priceId: trial.priceId, name: null, forever: true,
        percentOff: Math.round(((offer.price_jpy - trial.priceJpy) * 100) / offer.price_jpy),
      }
    }
    const trial = await getTrialCoupon(stripe, offer.interval_unit, offer.interval_count)
    return trial ? { kind: 'trial', payJpy: salePrice(offer.price_jpy, trial.percentOff), couponId: trial.couponId, percentOff: trial.percentOff, name: null, forever: true } : null
  }
  if (offer.apply_sale) {
    const sale = await getActiveSale(stripe)
    return sale ? { kind: 'sale', payJpy: salePrice(offer.price_jpy, sale.percentOff), couponId: sale.couponId, percentOff: sale.percentOff, name: sale.name, forever: sale.forever } : null
  }
  return null
}

/** 'expired' for an open trial link past its 48 hours. */
function statusOf(offer: OfferRow) {
  return offer.status === 'open' && offerExpired(offer.expires_at) ? 'expired' : offer.status
}

async function userFrom(request: NextRequest) {
  const auth = request.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return null
  const token = auth.slice(7)
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: { user } } = await supabase.auth.getUser(token)
  return user ?? null
}

async function loadOffer(token: string) {
  const { data } = await getSupabaseAdmin().from('custom_plan_offers').select('*').eq('token', token).maybeSingle()
  return (data as OfferRow | null) ?? null
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const offer = await loadOffer(token)
  if (!offer) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const user = await userFrom(request)
  const forYou = user ? user.id === offer.user_id : null

  const status = statusOf(offer)
  // The sale only counts while its coupon can still be redeemed.
  const discount = status === 'open' ? await discountFor(offer) : null

  let name: string | null = null
  if (forYou) {
    const { data: profile } = await getSupabaseAdmin().from('profiles').select('display_name').eq('id', offer.user_id).maybeSingle()
    name = profile?.display_name ?? null
  }

  const std = planForPriceId(offer.stripe_price_id)

  return NextResponse.json({
    status,
    forYou,
    name,
    priceJpy: offer.price_jpy,
    planName: offerPlanName(offer.stripe_price_id),
    payJpy: discount?.payJpy ?? offer.price_jpy,
    salePercent: discount?.percentOff ?? null,
    saleName: discount?.name ?? null,
    saleForever: discount?.forever ?? false,
    trial: discount?.kind === 'trial',
    expiresAt: offer.expires_at,
    intervalUnit: offer.interval_unit,
    intervalCount: offer.interval_count,
    minutes: offer.minutes_per_period,
    // the standard plans' pace: a month's minutes over 4 weeks (30 or 60 a week)
    weeklyMinutes: std ? PLAN_MINUTES[std.plan] / 4 : null,
  })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const user = await userFrom(request)
  if (!user) return NextResponse.json({ error: 'signed_out' }, { status: 401 })

  const offer = await loadOffer(token)
  if (!offer) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (offer.user_id !== user.id) return NextResponse.json({ error: 'wrong_account' }, { status: 403 })
  const status = statusOf(offer)
  if (status !== 'open') return NextResponse.json({ error: status }, { status: 409 })

  const admin = getSupabaseAdmin()
  const { data: existingSub } = await admin
    .from('subscriptions')
    .select('stripe_customer_id, status')
    .eq('user_id', user.id)
    .maybeSingle()
  // A second subscription would overwrite the first one's row while Stripe kept charging both.
  if (existingSub && ['active', 'trialing', 'past_due'].includes(existingSub.status)) {
    return NextResponse.json({ error: 'already_subscribed' }, { status: 409 })
  }

  const stripe = getStripe()
  const discount = await discountFor(offer)
  // a trial link must never fall back to full price without the student seeing it
  if (offer.apply_trial && !discount) return NextResponse.json({ error: 'trial_unavailable' }, { status: 409 })

  try {
    let customerId = existingSub?.stripe_customer_id
    if (!customerId) {
      const customer = await stripe.customers.create({ email: user.email, metadata: { supabase_user_id: user.id } })
      customerId = customer.id
    }

    // A standard plan gets the same metadata as the plans page's checkout, so the
    // webhook sets up the real plan (a custom one otherwise).
    const std = planForPriceId(offer.stripe_price_id)
    const meta = {
      supabase_user_id: user.id,
      plan: std?.plan ?? 'custom',
      interval: std?.interval ?? 'custom',
      tier: std && discount?.kind === 'trial' ? 'trial' : 'full',
      minutes_per_month: String(offer.minutes_per_period),
      custom_offer_id: offer.id,
    }
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://eigo.io'
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      currency: 'jpy',
      line_items: [{ price: discount?.priceId ?? offer.stripe_price_id, quantity: 1 }],
      ...(discount?.couponId ? { discounts: [{ coupon: discount.couponId }] } : {}),
      // a trial checkout can't outlive the link (Stripe needs 30 minutes to 24 hours from now)
      ...(offer.expires_at ? { expires_at: Math.floor(Math.min(Math.max(new Date(offer.expires_at).getTime(), Date.now() + 31 * 60_000), Date.now() + 23.5 * 3600_000) / 1000) } : {}),
      success_url: `${baseUrl}/dashboard?subscribed=true`,
      cancel_url: `${baseUrl}/pay/${offer.token}`,
      metadata: meta,
      subscription_data: { metadata: meta },
    })
    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error('Custom plan checkout error:', err)
    return NextResponse.json({ error: 'checkout_failed' }, { status: 500 })
  }
}
