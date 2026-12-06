import Stripe from 'npm:stripe@17.7.0';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { planSeatLimit } from '../../shared/plans.ts';
import { requirePlatformOwner } from '../../shared/platformOwner.ts';

const SETTLED = new Set(['paid', 'no_payment_required']);

function planFromPriceId(priceId: unknown): string | null {
  const id = String(priceId || '');
  if (id === Deno.env.get('STRIPE_STARTER_PRICE_ID')) return 'starter';
  if (id === Deno.env.get('STRIPE_PRO_PRICE_ID')) return 'pro';
  return null;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email || !user?.organization_id) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const denied = requirePlatformOwner(user);
    if (denied) return denied;

    const org: any = await base44.asServiceRole.entities.Organization.get(user.organization_id);
    if (!org) return Response.json({ error: 'Workspace not found' }, { status: 404 });

    const { sessionId } = await req.json().catch(() => ({}));
    const secret = Deno.env.get('STRIPE_SECRET_KEY');
    if (!secret || !sessionId) {
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    }

    const stripe = new Stripe(secret);
    const session: any = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['subscription', 'subscription.items.data.price'],
    });

    if (
      session.metadata?.organization_id !== org.id
      || !SETTLED.has(String(session.payment_status))
    ) {
      return Response.json({ error: 'Subscription is not active for this organization' }, { status: 409 });
    }

    const subscription: any = typeof session.subscription === 'string'
      ? await stripe.subscriptions.retrieve(session.subscription, { expand: ['items.data.price'] })
      : session.subscription;
    const subscriptionStatus = String(subscription?.status || '');
    if (!['active', 'trialing'].includes(subscriptionStatus)) {
      return Response.json({ error: 'The subscription is not active yet' }, { status: 409 });
    }

    // Reconcile using Stripe-owned data only. This closes the gap when Checkout
    // succeeds but webhook delivery is delayed or temporarily misconfigured.
    const priceId = subscription?.items?.data?.[0]?.price?.id;
    const plan = planFromPriceId(priceId);
    if (!plan) {
      return Response.json({ error: 'The subscription price is not recognized' }, { status: 409 });
    }

    await base44.asServiceRole.entities.Organization.update(org.id, {
      plan,
      plan_status: 'active',
      seat_limit: planSeatLimit(plan) ?? org.seat_limit,
      cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
      trial_ends_at: null,
      stripe_customer_id: String(session.customer),
      stripe_subscription_id: String(subscription.id),
      current_period_end: subscription.current_period_end
        ? new Date(subscription.current_period_end * 1000).toISOString()
        : org.current_period_end,
    });

    return Response.json({ verified: true, plan });
  } catch (error: any) {
    console.error('confirmSubscription failed:', error?.message);
    return Response.json({ error: error?.message || 'Unable to verify checkout' }, { status: 500 });
  }
}
