/**
 * Side work that must not hold an HTTP response open: a mail transport with
 * its own 10 s bound, or anything else the caller answers without. Failures
 * are logged with the task's name and never reach the response.
 */
export function runBackground(name: string, task: () => Promise<void>): void {
  task().catch((error: unknown) => {
    console.error(`background task "${name}" failed`, error);
  });
}
