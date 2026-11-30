import type { PostHogConfig } from 'posthog-js';

/** Where page views are counted. There are no privacy options to set. */
export interface AnalyticsOptions {
  /** The site's name, sent with every event. */
  site: string;
  /** The live host. Any other host, such as a preview, sends nothing. */
  host: string;
  /**
   * The project's public key, which can send events but not read them.
   * Without one nothing is sent.
   */
  key: string | undefined;
}

/** The part of the PostHog client used here. */
export interface PageViewClient {
  init(key: string, config: Partial<PostHogConfig>): unknown;
  register(properties: Record<string, unknown>): unknown;
  capture(event: string): unknown;
}

/** PostHog's EU cloud, storing nothing in the browser and sending only page views. */
const privacyConfig = {
  api_host: 'https://eu.i.posthog.com',
  ui_host: 'https://eu.posthog.com',
  cookieless_mode: 'always',
  persistence: 'memory',
  person_profiles: 'never',
  autocapture: false,
  disable_session_recording: true,
  disable_surveys: true,
  // Project settings can switch on add-ons that load more scripts and send
  // more than page views; these keep them off.
  capture_dead_clicks: false,
  capture_heatmaps: false,
  capture_performance: false,
  disable_external_dependency_loading: true,
  // Sent once below, after the site is registered, so that it carries it.
  capture_pageview: false,
  capture_pageleave: false,
} satisfies Partial<PostHogConfig>;

/** Whether the visitor's browser asks not to be tracked. */
function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === '1' || nav.globalPrivacyControl === true;
}

/** Counts the page view with the client that load returns. Never rejects. */
export async function start(
  { site, host, key }: AnalyticsOptions,
  load: () => Promise<PageViewClient>
): Promise<void> {
  if (!key || location.hostname !== host || optedOut()) return;
  try {
    const client = await load();
    client.init(key, { ...privacyConfig });
    client.register({ site, surface: 'marketing' });
    client.capture('$pageview');
  } catch {
    // Analytics never breaks the page: a blocked or failed script is a
    // view that is not counted.
  }
}
