import { afterEach, describe, expect, it, vi } from 'vitest';
import { start, type AnalyticsOptions } from '../start';

const options: AnalyticsOptions = { site: 'example', host: location.hostname, key: 'phc_test' };

function setup() {
  const calls: string[] = [];
  const client = {
    init: vi.fn((_key: string, _config: object) => calls.push('init')),
    register: vi.fn((_properties: object) => calls.push('register')),
    capture: vi.fn((_event: string) => calls.push('capture')),
  };
  return { calls, client, load: vi.fn(async () => client) };
}

function setNavigator(name: 'doNotTrack' | 'globalPrivacyControl', value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true });
}

describe('start', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'doNotTrack');
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  });

  it('sends one page view, after registering the site', async () => {
    const { calls, client, load } = setup();
    await start(options, load);
    expect(calls).toEqual(['init', 'register', 'capture']);
    expect(client.init.mock.calls[0][0]).toBe('phc_test');
    expect(client.register).toHaveBeenCalledWith({ site: 'example', surface: 'marketing' });
    expect(client.capture).toHaveBeenCalledWith('$pageview');
  });

  it('keeps the privacy settings, whatever the caller passes', async () => {
    const { client, load } = setup();
    const loosened = {
      ...options,
      api_host: 'https://elsewhere.example',
      persistence: 'localStorage',
      cookieless_mode: undefined,
      autocapture: true,
    };
    await start(loosened, load);
    expect(client.init.mock.calls[0][1]).toEqual({
      api_host: 'https://eu.i.posthog.com',
      ui_host: 'https://eu.posthog.com',
      cookieless_mode: 'always',
      persistence: 'memory',
      person_profiles: 'never',
      autocapture: false,
      disable_session_recording: true,
      disable_surveys: true,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_performance: false,
      disable_external_dependency_loading: true,
      capture_pageview: false,
      capture_pageleave: false,
    });
  });

  it.each([
    ['another host', { ...options, host: 'www.example.com' }],
    ['no key', { ...options, key: undefined }],
    ['an empty key', { ...options, key: '' }],
  ])('loads nothing with %s', async (_, opts) => {
    const { load } = setup();
    await start(opts, load);
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    ['doNotTrack', '1'],
    ['globalPrivacyControl', true],
  ] as const)('loads nothing when %s is on', async (name, value) => {
    setNavigator(name, value);
    const { load } = setup();
    await start(options, load);
    expect(load).not.toHaveBeenCalled();
  });

  it('does not reject when the client cannot load or start', async () => {
    const failed = () => Promise.reject(new Error('blocked'));
    await expect(start(options, failed)).resolves.toBeUndefined();
    const { client, load } = setup();
    client.init.mockImplementation(() => {
      throw new Error('broken');
    });
    await expect(start(options, load)).resolves.toBeUndefined();
    expect(client.capture).not.toHaveBeenCalled();
  });
});
