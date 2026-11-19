/**
 * Side work that must not hold an HTTP response open: a mail transport with
 * its own 10 s bound, or anything else the caller answers without. Failures
 * are logged with the task's name and never reach the response.
 */
import { logError } from "./error-reporting.js";

export function runBackground(name: string, task: () => Promise<void>, organizationId?: string): void {
  task().catch((error: unknown) => {
    logError(`background task "${name}" failed`, error, organizationId);
  });
}
