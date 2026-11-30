/**
 * Counts page views through PostHog's EU cloud in its cookieless mode.
 *
 * - Nothing is stored in the browser: no cookies, no local storage.
 * - Only page views are sent: no autocapture, session recording or surveys.
 * - It runs only on the live host with a project key, so local and preview
 *   builds send nothing.
 * - A browser that asks not to be tracked (Do Not Track or Global Privacy
 *   Control) sends nothing, and does not load the client.
 *
 * @packageDocumentation
 */
import { start, type AnalyticsOptions } from './start';

export type { AnalyticsOptions } from './start';

/** Starts analytics on the live site and records the page view. */
export function startAnalytics(options: AnalyticsOptions): void {
  void start(options, async () => (await import('posthog-js')).default);
}
