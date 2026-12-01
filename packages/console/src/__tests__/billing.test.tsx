import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { devSession } from '@plexusone/host';
import { renderApp } from '@plexusone/host/testing';
import { createConsoleApp } from '../app';
import { browser, money, subscriptionText } from '../pages/Billing';
import type { BillingStatus, Subscription } from '../types';

const app = createConsoleApp({ billing: true });

const status = (over: Partial<BillingStatus> = {}): BillingStatus => ({
  configured: true,
  mode: 'test',
  plan: 'free',
  canManage: true,
  pricing: {
    app: 'example',
    currency: 'usd',
    plans: [
      {
        id: 'free',
        name: 'Free',
        tier: 'free',
        tierName: 'Free',
        tierRank: 1,
        selfServe: true,
        free: true,
        default: true,
      },
      {
        id: 'builder',
        name: 'Builder',
        tier: 'builder',
        tierName: 'Builder',
        tierRank: 2,
        selfServe: true,
        free: false,
        default: false,
        trialDays: 14,
        prices: [
          { interval: 'month', amountCents: 1900 },
          { interval: 'year', amountCents: 19000 },
        ],
      },
      {
        id: 'enterprise',
        name: 'Enterprise',
        tier: 'enterprise',
        tierName: 'Enterprise',
        tierRank: 3,
        selfServe: false,
        free: false,
        default: false,
      },
    ],
    features: [
      {
        id: 'refresh',
        name: 'Measurement refresh',
        levels: ['daily', 'hourly'],
        cells: [
          { plan: 'free', included: true, level: 'daily' },
          { plan: 'builder', included: true, level: 'hourly' },
          { plan: 'enterprise', included: true, level: 'hourly' },
        ],
      },
    ],
    limits: [
      {
        id: 'sites',
        name: 'Sites',
        unit: 'site',
        period: 'none',
        cells: [
          { plan: 'free', max: 2 },
          { plan: 'builder', max: 10 },
          { plan: 'enterprise', max: 0, unlimited: true },
        ],
      },
    ],
  },
  ...over,
});

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

const held = (over: Partial<Subscription> = {}): Subscription => ({
  plan: 'builder',
  interval: 'month',
  status: 'active',
  currentPeriodEnd: '2026-12-09T12:00:00Z',
  cancelAtPeriodEnd: false,
  paid: true,
  ...over,
});
const home = { name: 'Example', url: 'https://app.example.com/' };

let calls: Call[];
let fail: boolean;
let current: BillingStatus;

const json = (code: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  calls = [];
  fail = false;
  current = status();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = {
      method: init?.method ?? 'GET',
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    if (fail) return json(500, { error: 'unavailable' });
    if (c.url.endsWith('/billing') && c.method === 'GET') return json(200, current);
    if (c.url.endsWith('/billing/checkout'))
      return json(200, { url: 'https://checkout.stripe.com/c/1' });
    if (c.url.endsWith('/billing/portal'))
      return json(200, { url: 'https://billing.stripe.com/p/1' });
    return json(404, { error: 'not found' });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const session = (role: string) =>
  devSession(app, { organizations: [{ id: 'org-1', name: 'Acme', role }] });

describe('Billing', () => {
  it('shows the plan and the plans, and buys one through checkout', async () => {
    const go = vi.spyOn(browser, 'go').mockImplementation(() => undefined);
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    const builder = await screen.findByRole('article', { name: 'Builder' });
    expect(
      within(screen.getByRole('region', { name: 'Current plan' })).getByText('Free')
    ).toBeInTheDocument();
    expect(screen.getByText('Test mode: no real charges')).toBeInTheDocument();
    expect(within(builder).getByText('14-day free trial')).toBeInTheDocument();
    expect(within(builder).getByText('Sites: 10')).toBeInTheDocument();
    expect(within(builder).getByText('Measurement refresh: hourly')).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'Enterprise' })).getByText('Talk to us')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(within(builder).getByText(/\/ year/)).toBeInTheDocument();
    fireEvent.click(within(builder).getByRole('button', { name: 'Choose Builder' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://checkout.stripe.com/c/1'));
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.url).toBe('/console/api/v1/organizations/org-1/billing/checkout');
    expect(post?.body).toEqual({ plan: 'builder', interval: 'year' });
  });

  it('shows and sells the yearly price of a plan with no monthly one', async () => {
    current = status();
    const builder = current.pricing.plans[1]!;
    builder.prices = [{ interval: 'year', amountCents: 19000 }];
    const go = vi.spyOn(browser, 'go').mockImplementation(() => undefined);
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    const card = await screen.findByRole('article', { name: 'Builder' });
    expect(within(card).getByText(/\/ year/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Choose Builder' }));
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      plan: 'builder',
      interval: 'year',
    });
  });

  it('sends a paying organization to the billing portal', async () => {
    const go = vi.spyOn(browser, 'go').mockImplementation(() => undefined);
    current = status({
      plan: 'builder',
      subscription: {
        plan: 'builder',
        status: 'active',
        currentPeriodEnd: '2026-12-09T00:00:00Z',
        cancelAtPeriodEnd: false,
        paid: true,
      },
    });
    renderApp(app, { session: session('admin'), path: '/orgs/org-1/billing' });
    fireEvent.click(await screen.findByRole('button', { name: 'Manage billing' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://billing.stripe.com/p/1'));
    expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
    expect(
      within(screen.getByRole('article', { name: 'Builder' })).getByText('Your plan')
    ).toBeInTheDocument();
  });

  it('lets a member see the plan but not change it', async () => {
    current = status({ canManage: false });
    renderApp(app, { session: session('member'), path: '/orgs/org-1/billing' });
    expect(await screen.findByText('An owner or admin can change the plan.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
  });

  it('offers no plan when the operator set it', async () => {
    current = status({ plan: 'builder', setByOperator: true });
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    await screen.findByText(/set by the operator of this deployment/);
    expect(screen.queryByRole('button', { name: /^Choose / })).not.toBeInTheDocument();
    expect(screen.queryByText('Change in the billing portal')).not.toBeInTheDocument();
    expect(screen.queryByText('An owner or admin can change the plan.')).not.toBeInTheDocument();
  });

  it('says when the deployment takes no payments', async () => {
    current = status({ configured: false, mode: undefined });
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    expect(await screen.findByText(/Payments are not set up on this deployment/)).toHaveTextContent(
      'Free'
    );
    expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
    expect(screen.queryByText('Test mode: no real charges')).toBeNull();
  });

  describe('on return from checkout', () => {
    const path = '/orgs/org-1/billing?checkout=success&session_id=cs_1';
    const reads = () => calls.filter((c) => c.url.endsWith('/billing')).length;
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const open = async () => {
      renderApp(app, { session: session('owner'), path });
      await pass(0);
    };

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      cleanup();
      vi.useRealTimers();
    });

    it('waits for the plan to be confirmed, offers no plan meanwhile, then says it', async () => {
      await open();
      expect(screen.getByRole('status')).toHaveTextContent('Confirming your plan');
      expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
      await pass(2000);
      expect(reads()).toBe(2);
      expect(screen.getByRole('status')).toHaveTextContent('Confirming your plan');
      current = status({ plan: 'builder', subscription: held(), app: home });
      await pass(2000);
      expect(screen.getByRole('status')).toHaveTextContent('You are on the Builder plan.');
      expect(screen.getAllByRole('link', { name: 'Back to Example' })).toHaveLength(1);
      expect(
        within(screen.getByRole('region', { name: 'Current plan' })).getByText('Builder')
      ).toBeInTheDocument();
      const n = reads();
      await pass(60000);
      expect(reads()).toBe(n);
    });

    it('does not wait when the plan is already confirmed', async () => {
      current = status({ plan: 'builder', subscription: held() });
      await open();
      expect(screen.getByRole('status')).toHaveTextContent('You are on the Builder plan.');
      await pass(60000);
      expect(reads()).toBe(1);
    });

    it('reads again after a read that fails', async () => {
      await open();
      fail = true;
      await pass(2000);
      expect(screen.getByRole('status')).toHaveTextContent('Confirming your plan');
      fail = false;
      current = status({ plan: 'builder', subscription: held() });
      await pass(2000);
      expect(screen.getByRole('status')).toHaveTextContent('You are on the Builder plan.');
    });

    it('stops waiting after a minute, says not to pay again, and can check again', async () => {
      await open();
      await pass(60000);
      expect(screen.getByRole('status')).toHaveTextContent('There is no need to pay again.');
      expect(reads()).toBe(31);
      await pass(60000);
      expect(reads()).toBe(31);
      expect(screen.getByRole('button', { name: 'Choose Builder' })).toBeInTheDocument();
      current = status({ plan: 'builder', subscription: held() });
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      await pass(0);
      expect(screen.getByRole('status')).toHaveTextContent('Confirming your plan');
      await pass(2000);
      expect(screen.getByRole('status')).toHaveTextContent('You are on the Builder plan.');
    });

    it('asks no more when the page is left while a read is under way', async () => {
      await open();
      let answer: (r: Response) => void = () => undefined;
      let asked = 0;
      vi.stubGlobal('fetch', () => {
        asked++;
        return new Promise<Response>((done) => (answer = done));
      });
      await pass(2000);
      expect(asked).toBe(1);
      cleanup();
      answer(json(200, status()));
      await pass(60000);
      expect(asked).toBe(1);
    });

    it('gives up on a read that never ends, and still gets to the late state', async () => {
      await open();
      const asks: (AbortSignal | null | undefined)[] = [];
      vi.stubGlobal(
        'fetch',
        (_: unknown, init?: RequestInit) =>
          new Promise<Response>((_done, refuse) => {
            asks.push(init?.signal);
            init?.signal?.addEventListener('abort', () => refuse(new Error('aborted')));
          })
      );
      await pass(2000 + 9999);
      expect(asks).toHaveLength(1);
      expect(asks[0]?.aborted).toBe(false);
      await pass(1);
      expect(asks[0]?.aborted).toBe(true);
      await pass(2000);
      expect(asks).toHaveLength(2);
      await pass(48000);
      expect(screen.getByRole('status')).toHaveTextContent('There is no need to pay again.');
      expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    });

    it('ends a read under way when the page is left', async () => {
      await open();
      let signal: AbortSignal | null | undefined;
      vi.stubGlobal('fetch', (_: unknown, init?: RequestInit) => {
        signal = init?.signal;
        return new Promise<Response>(() => undefined);
      });
      await pass(2000);
      expect(signal?.aborted).toBe(false);
      cleanup();
      expect(signal?.aborted).toBe(true);
    });

    it('leads back once the plan is confirmed or late, and not while it waits', async () => {
      current = status({ app: home });
      await open();
      expect(screen.queryByRole('link', { name: /^Back to/ })).toBeNull();
      await pass(60000);
      expect(screen.getAllByRole('link', { name: 'Back to Example' })).toHaveLength(1);
      cleanup();
      current = status({ plan: 'builder', subscription: held(), app: home });
      await open();
      expect(screen.getAllByRole('link', { name: 'Back to Example' })).toHaveLength(1);
    });

    it('stops asking when the page is left', async () => {
      await open();
      cleanup();
      await pass(60000);
      expect(reads()).toBe(1);
    });
  });

  it('says that tax is added only when it is', async () => {
    current = status({ taxAdded: true });
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    expect(
      within(await screen.findByRole('article', { name: 'Builder' })).getByText(/\/ month plus tax/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Prices don't include tax/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'Free' })).queryByText(/tax/)
    ).not.toBeInTheDocument();
    cleanup();
    current = status();
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    await screen.findByRole('article', { name: 'Builder' });
    expect(screen.queryByText(/tax/)).toBeNull();
  });

  it('leads back to the application when there is one', async () => {
    current = status({ app: home });
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    expect(await screen.findByRole('link', { name: 'Back to Example' })).toHaveAttribute(
      'href',
      'https://app.example.com/'
    );
    cleanup();
    current = status();
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    await screen.findByRole('article', { name: 'Builder' });
    expect(screen.queryByRole('link', { name: /^Back to/ })).toBeNull();
  });

  it.each(['active', 'trialing', 'past_due', 'unpaid', 'paused'])(
    'manages a subscription that is %s, and sells no second one',
    async (state) => {
      current = status({ subscription: held({ status: state }) });
      renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
      expect(await screen.findByRole('button', { name: 'Manage billing' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
    }
  );

  it('sells a plan to an organization whose record has no provider subscription', async () => {
    current = status({ subscription: held({ plan: 'free', paid: false }) });
    renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
    expect(await screen.findByRole('button', { name: 'Choose Builder' })).toBeInTheDocument();
  });

  it.each(['incomplete', 'incomplete_expired', 'canceled'])(
    'sells a plan after a subscription that is %s',
    async (state) => {
      current = status({ subscription: held({ status: state }) });
      renderApp(app, { session: session('owner'), path: '/orgs/org-1/billing' });
      expect(await screen.findByRole('button', { name: 'Choose Builder' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Manage billing' })).toBeNull();
    }
  );

  it('lists Billing in the navigation only when asked to', () => {
    const nav = (a: typeof app) =>
      a.navigation?.({ organizationId: 'org-1' } as never)?.[0]?.items.map((i) => i.id);
    expect(nav(app)).toContain('billing');
    expect(nav(createConsoleApp())).not.toContain('billing');
  });
});

describe('formatting', () => {
  it('formats prices without empty cents', () => {
    expect(money(1900, 'usd')).toMatch(/19(?!\.)/);
    expect(money(499, 'usd')).toMatch(/4\.99/);
    expect(money(1900, 'jpy')).toMatch(/1,900(?!\.)/);
  });

  it('says what happens next to a subscription', () => {
    const sub = {
      plan: 'builder',
      status: 'active',
      currentPeriodEnd: '2026-12-09T12:00:00Z',
      cancelAtPeriodEnd: false,
      paid: true,
    };
    expect(subscriptionText(sub, 'builder')).toMatch(/^Renews on /);
    expect(subscriptionText({ ...sub, cancelAtPeriodEnd: true }, 'builder')).toMatch(
      /^Canceled; the plan ends on /
    );
    expect(subscriptionText({ ...sub, status: 'past_due' }, 'builder')).toMatch(/payment failed/);
  });

  it.each<[string, Partial<Subscription>, RegExp]>([
    ['renewing', {}, /^Renews on Dec 9, 2026, \$19 a month plus tax\.$/],
    ['renewing, interval unknown', { interval: undefined }, /^Renews on Dec 9, 2026\.$/],
    [
      'ending',
      { next: { kind: 'ends', at: '2027-01-01T12:00:00Z', plan: 'free' } },
      /^Canceled; the plan ends on Jan 1, 2027\.$/,
    ],
    ['ending, no date', { next: { kind: 'ends' } }, /^Canceled; the plan ends on Dec 9, 2026\.$/],
    [
      'changing',
      { next: { kind: 'changes', at: '2027-01-01T12:00:00Z', plan: 'builder', interval: 'year' } },
      /^Changes to Builder on Jan 1, 2027, \$190 a year plus tax\.$/,
    ],
    [
      'changing, no date or price',
      { next: { kind: 'changes', plan: 'builder' } },
      /^Changes to Builder\.$/,
    ],
    [
      'changing to something unknown',
      { next: { kind: 'changes', at: '2027-01-01T12:00:00Z' } },
      /^The subscription changes on Jan 1, 2027\.$/,
    ],
    ['trying', { status: 'trialing' }, /^Free trial until Dec 9, 2026\.$/],
    [
      'trying, canceled',
      { status: 'trialing', next: { kind: 'ends' } },
      /^Canceled; the trial ends on Dec 9, 2026\.$/,
    ],
    ['unpaid', { status: 'unpaid' }, /last payments failed/],
    ['paused', { status: 'paused' }, /paused/],
    ['incomplete', { status: 'incomplete' }, /not completed/],
    ['canceled', { status: 'canceled' }, /has ended/],
    ['past due', { status: 'past_due', next: { kind: 'ends' } }, /payment failed/],
    ['on another plan than the one granted', { plan: 'other' }, /^$/],
  ])('says it of a subscription that is %s', (_, over, want) => {
    expect(subscriptionText(held(over), 'builder', status({ taxAdded: true }))).toMatch(want);
  });

  it('names a plan by its ID without the plans, and says no tax when none is added', () => {
    const next = { kind: 'changes' as const, plan: 'builder' };
    expect(subscriptionText(held({ next }), 'builder')).toBe('Changes to builder.');
    expect(subscriptionText(held(), 'builder', status())).toMatch(/\$19 a month\.$/);
  });
});
