/**
 * Request-duration metrics, always on. A rolling window of the last 500
 * finished requests feeds a 60 s summary log of P50/P95/P99, which is how a
 * slow endpoint or a slow external dependency shows up without any collector
 * being configured.
 *
 * The percentile computation runs over at most 500 samples once a minute —
 * microseconds against minutes of traffic.
 */

const WINDOW_MAX = 500;
const durations: number[] = [];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

export function recordRequestDuration(ms: number): void {
  durations.push(ms);
  if (durations.length > WINDOW_MAX) durations.shift();
}

/** p50/p95/p99 over the current window, in whole milliseconds. */
export function requestDurationSummary(): { p50: number; p95: number; p99: number; samples: number } {
  const sorted = [...durations].sort((a, b) => a - b);
  return {
    p50: Math.round(percentile(sorted, 50)),
    p95: Math.round(percentile(sorted, 95)),
    p99: Math.round(percentile(sorted, 99)),
    samples: sorted.length,
  };
}

/** Logs the summary once a minute while traffic exists. Never holds the process open. */
export function startDurationLogging(intervalMs = 60_000): void {
  const timer = setInterval(() => {
    if (durations.length === 0) return;
    const { p50, p95, p99, samples } = requestDurationSummary();
    console.log(`http request durations (last ${samples}): p50=${p50}ms p95=${p95}ms p99=${p99}ms`);
  }, intervalMs);
  timer.unref();
}
