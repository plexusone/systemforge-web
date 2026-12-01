import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useAppContext } from '@plexusone/host';
import { Button } from '@plexusone/ui';
import { ApiError, api } from '../api';
import { ErrorNote, Loading, PageHeader } from '../components/ui';
import { useLoad } from '../useLoad';
import type { BillingStatus, LimitRow, NextChange, PlanColumn, Price } from '../types';

/** Where the browser is sent for checkout and the portal; replaced in tests. */
export const browser = {
  go: (url: string): void => window.location.assign(url),
};

/** Billing shows the organization's plan and lets an owner or admin choose or change it. */
export function Billing(): ReactNode {
  const { organizationId: org } = useAppContext();
  const status = useLoad(() => api.billing(org), [org]);
  const [params] = useSearchParams();
  const returned = params.get('checkout');
  const waiting = returned === 'success' && status.data !== undefined && !holds(status.data);
  const confirm = useConfirmation(org, waiting);
  const data = confirm.data ?? status.data;
  const confirmed = data !== undefined && holds(data);
  const confirming = returned === 'success' && !confirmed && !confirm.late;

  const header = (
    <PageHeader
      title="Billing"
      subtitle="Your organization's plan. Every application in the organization follows it."
    >
      {data?.mode === 'test' && (
        <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          Test mode: no real charges
        </span>
      )}
    </PageHeader>
  );

  if (status.error) {
    return (
      <>
        {header}
        <ErrorNote>
          {status.error instanceof ApiError && status.error.status === 404
            ? 'Billing is not enabled on this deployment.'
            : `Could not load billing: ${status.error.message}`}
        </ErrorNote>
      </>
    );
  }
  if (!data) {
    return (
      <>
        {header}
        <Loading what="billing" />
      </>
    );
  }
  return (
    <>
      {header}
      {returned === 'success' && (
        <p
          role="status"
          className="mb-4 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm"
        >
          {confirmed ? (
            <>Thank you. You are on the {planName(data, data.plan)} plan.</>
          ) : confirm.late ? (
            <>
              Thank you. Your plan is taking longer than usual to change. There is no need to pay
              again.{' '}
              <button type="button" className="underline" onClick={confirm.again}>
                Check again
              </button>
            </>
          ) : (
            'Thank you. Confirming your plan with the payment provider…'
          )}
          {confirmed && data.app && <> {backLink(data.app)}</>}
        </p>
      )}
      {returned === 'canceled' && (
        <p
          role="status"
          className="mb-4 rounded-md border border-border bg-muted px-3 py-2 text-sm"
        >
          Checkout was canceled. Nothing was charged.
        </p>
      )}
      <BillingView org={org} status={data} confirming={confirming} />
      {data.app && (returned !== 'success' || confirm.late) && (
        <p className="mt-6 text-sm">{backLink(data.app)}</p>
      )}
    </>
  );
}

/** How often a return from checkout asks whether the plan changed, for how long, and how long one read may take. */
const CONFIRM_EVERY_MS = 2000;
const CONFIRM_FOR_MS = 60_000;
const CONFIRM_READ_MS = 10_000;

/**
 * useConfirmation reads the billing again while waiting for the payment
 * provider to confirm a checkout, which usually takes a few seconds. late is
 * whether it gave up; again starts over. A read that fails, or takes too long,
 * is tried again.
 */
function useConfirmation(
  org: string,
  waiting: boolean
): { data?: BillingStatus; late: boolean; again: () => void } {
  const [round, setRound] = useState(0);
  const [found, setFound] = useState<{ org: string; data: BillingStatus }>();
  const [lateRound, setLateRound] = useState(-1);
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    let read: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const stop = Date.now() + CONFIRM_FOR_MS;
    const ask = async (): Promise<void> => {
      const reading = new AbortController();
      read = reading;
      const deadline = setTimeout(() => reading.abort(), CONFIRM_READ_MS);
      const data = await api.billing(org, reading.signal).catch(() => undefined);
      clearTimeout(deadline);
      if (!live) return;
      if (data) setFound({ org, data });
      if (data && holds(data)) return;
      if (Date.now() >= stop) setLateRound(round);
      else timer = setTimeout(() => void ask(), CONFIRM_EVERY_MS);
    };
    timer = setTimeout(() => void ask(), CONFIRM_EVERY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      read?.abort();
    };
  }, [org, waiting, round]);
  return {
    data: found?.org === org ? found.data : undefined,
    late: lateRound === round,
    again: () => setRound((n) => n + 1),
  };
}

/** Subscription statuses the billing portal can act on; any other has ended or never started. */
const HELD = ['active', 'trialing', 'past_due', 'unpaid', 'paused'];

/** Whether a payment provider subscription stands behind the plan. */
function holds(s: BillingStatus): boolean {
  return (s.subscription?.paid ?? false) && HELD.includes(s.subscription?.status ?? '');
}

function planName(s: BillingStatus, id: string): string {
  return s.pricing.plans.find((p) => p.id === id)?.name ?? id;
}

function backLink(app: NonNullable<BillingStatus['app']>): ReactNode {
  return (
    <a className="underline" href={app.url}>
      Back to {app.name}
    </a>
  );
}

/**
 * The plan, the subscription and the plans to choose from. confirming is
 * whether a checkout waits to be confirmed, when no other plan is offered.
 */
export function BillingView({
  org,
  status: s,
  confirming = false,
}: {
  org: string;
  status: BillingStatus;
  confirming?: boolean;
}): ReactNode {
  const yearly = s.pricing.plans.some((p) => price(p, 'year'));
  const [interval, setPeriod] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const current = s.pricing.plans.find((p) => p.id === s.plan);
  const paid = holds(s);
  const next = s.subscription && subscriptionText(s.subscription, s.plan, s);

  async function go(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError(undefined);
    try {
      browser.go(await fn());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-label="Current plan" className="rounded-lg border border-border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Current plan</p>
            <p className="text-lg font-semibold">{current?.name ?? s.plan}</p>
            {next && <p className="mt-1 text-sm text-muted-foreground">{next}</p>}
          </div>
          {paid && s.canManage && (
            <Button
              variant="outline"
              disabled={busy !== undefined}
              onClick={() => void go('portal', () => api.portal(org))}
            >
              {busy === 'portal' ? 'Opening…' : 'Manage billing'}
            </Button>
          )}
        </div>
        {paid && s.canManage && (
          <p className="mt-3 text-xs text-muted-foreground">
            Change or cancel the plan, update the card and download invoices in the billing portal.
          </p>
        )}
      </section>

      {!s.configured && (
        <p className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          Payments are not set up on this deployment, so every organization is on{' '}
          {current?.name ?? 'the free plan'}.
        </p>
      )}
      {s.setByOperator && (
        <p className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          Your plan was set by the operator of this deployment, so it cannot be changed here.
          Contact them to change it.
        </p>
      )}
      {s.configured && !s.canManage && !s.setByOperator && (
        <p className="text-sm text-muted-foreground">An owner or admin can change the plan.</p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <section aria-label="Plans">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Plans</h2>
          {yearly && (
            <div
              role="group"
              aria-label="Billing interval"
              className="inline-flex rounded-md border border-border p-0.5 text-sm"
            >
              {(['month', 'year'] as const).map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={interval === i}
                  className={`rounded px-3 py-1 ${interval === i ? 'bg-foreground text-background' : ''}`}
                  onClick={() => setPeriod(i)}
                >
                  {i === 'month' ? 'Monthly' : 'Yearly'}
                </button>
              ))}
            </div>
          )}
        </div>
        {s.taxAdded && (
          <p className="mb-3 text-sm text-muted-foreground">
            Prices don't include tax. Any tax is added at checkout and to each renewal.
          </p>
        )}
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {s.pricing.plans.map((p, i) => {
            // A plan without a price for the chosen interval shows, and sells, the one it has.
            const pr = price(p, interval) ?? p.prices?.[0];
            const isCurrent = p.id === s.plan;
            const canBuy =
              s.configured &&
              s.canManage &&
              !s.setByOperator &&
              !paid &&
              !confirming &&
              p.selfServe &&
              !p.free &&
              pr !== undefined;
            return (
              <li key={p.id}>
                <article
                  aria-label={p.name}
                  className={`flex h-full flex-col rounded-lg border p-5 ${isCurrent ? 'border-foreground' : 'border-border'}`}
                >
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {p.free ? 'Free' : pr ? money(pr.amountCents, s.pricing.currency) : 'Custom'}
                    {pr && !p.free && (
                      <span className="text-sm font-normal text-muted-foreground">
                        {' '}
                        / {pr.interval}
                        {s.taxAdded && ' plus tax'}
                      </span>
                    )}
                  </p>
                  {p.trialDays ? (
                    <p className="text-xs text-muted-foreground">{p.trialDays}-day free trial</p>
                  ) : null}
                  <ul className="mt-4 flex-1 space-y-1 text-sm">
                    {s.pricing.limits.map((l) => (
                      <li key={l.id}>{limitText(l, i)}</li>
                    ))}
                    {s.pricing.features.map((f) => {
                      const c = f.cells[i];
                      if (!c?.included) return null;
                      return <li key={f.id}>{c.level ? `${f.name}: ${c.level}` : f.name}</li>;
                    })}
                  </ul>
                  <div className="mt-4">
                    {isCurrent ? (
                      <p className="text-sm font-medium">Your plan</p>
                    ) : canBuy && pr ? (
                      <Button
                        className="w-full"
                        disabled={busy !== undefined}
                        onClick={() => void go(p.id, () => api.checkout(org, p.id, pr.interval))}
                      >
                        {busy === p.id ? 'Opening checkout…' : `Choose ${p.name}`}
                      </Button>
                    ) : !p.selfServe ? (
                      <p className="text-sm text-muted-foreground">Talk to us</p>
                    ) : paid && s.canManage && !p.free && !s.setByOperator ? (
                      <p className="text-sm text-muted-foreground">Change in the billing portal</p>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function price(p: PlanColumn, interval: Price['interval']): Price | undefined {
  return p.prices?.find((x) => x.interval === interval);
}

/**
 * money formats an amount in the currency's smallest unit (cents for USD,
 * yen for JPY), without a fraction when there is none.
 */
export function money(amount: number, currency: string): string {
  const code = currency.toUpperCase();
  const digits =
    new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const scale = 10 ** digits;
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: amount % scale === 0 ? 0 : digits,
  }).format(amount / scale);
}

const PER: Record<LimitRow['period'], string> = {
  none: '',
  day: ' a day',
  month: ' a month',
  year: ' a year',
};

function limitText(l: LimitRow, i: number): string {
  const c = l.cells[i];
  if (!c) return l.name;
  if (c.unlimited) return `${l.name}: unlimited`;
  return `${l.name}: ${c.max.toLocaleString()}${PER[l.period]}${c.fairUse ? ' (fair use)' : ''}`;
}

const date = (at: string): string =>
  new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });

/**
 * subscriptionText says what happens next to a subscription. status names the
 * plans and their prices; without it a plan is named by its ID.
 */
export function subscriptionText(
  sub: NonNullable<BillingStatus['subscription']>,
  plan: string,
  status?: BillingStatus
): string {
  const end = date(sub.currentPeriodEnd);
  switch (sub.status) {
    case 'past_due':
      return 'The last payment failed. Update the card in the billing portal to keep the plan.';
    case 'unpaid':
      return 'The last payments failed. Update the card in the billing portal to get the plan back.';
    case 'paused':
      return 'The subscription is paused. Open the billing portal to resume it.';
    case 'incomplete':
      return sub.paid ? 'The payment was not completed. Choose a plan to try again.' : '';
    case 'trialing':
    case 'active': {
      const trial = sub.status === 'trialing';
      if (!trial && (!sub.paid || sub.plan !== plan)) return '';
      if (sub.next?.kind === 'ends' || (!sub.next && sub.cancelAtPeriodEnd)) {
        const at = sub.next?.at ? date(sub.next.at) : end;
        return `Canceled; the ${trial ? 'trial' : 'plan'} ends on ${at}.`;
      }
      if (sub.next?.kind === 'changes') return changeText(sub.next, status);
      return trial ? `Free trial until ${end}.` : `Renews on ${end}${cost(sub, status)}.`;
    }
    default:
      return sub.paid ? 'The subscription has ended.' : '';
  }
}

function changeText(next: NextChange, status?: BillingStatus): string {
  const when = next.at ? ` on ${date(next.at)}` : '';
  if (!next.plan) return `The subscription changes${when}.`;
  const name = status ? planName(status, next.plan) : next.plan;
  return `Changes to ${name}${when}${cost({ plan: next.plan, interval: next.interval }, status)}.`;
}

/** The price of a plan in a sentence, or nothing when it is not known. */
function cost(of: { plan: string; interval?: Price['interval'] }, status?: BillingStatus): string {
  const p = status?.pricing.plans.find((x) => x.id === of.plan);
  const pr = p && of.interval && price(p, of.interval);
  if (!status || !pr) return '';
  return `, ${money(pr.amountCents, status.pricing.currency)} a ${pr.interval}${status.taxAdded ? ' plus tax' : ''}`;
}
