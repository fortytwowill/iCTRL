import { expect, test, type APIResponse } from "@playwright/test";
import postgres from "postgres";
import { bootstrapAccount } from "./helpers";

/**
 * Two concurrent screenshot uploads both fit before either insert. The route
 * takes a per-user Postgres advisory lock around sum+insert so only one can
 * spend the remaining quota. This runs against the real visual database:
 * the unit test stubs the transaction and cannot prove the lock serializes
 * two actual requests.
 */

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const MAX_SCREENSHOT_BYTES_PER_USER = 50 * 1024 * 1024;

/** In-memory 1x1 transparent PNG; only its byte length and magic bytes matter. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

type SettledUploads = [
  PromiseSettledResult<APIResponse>,
  PromiseSettledResult<APIResponse>,
];

test("concurrent screenshot uploads cannot exceed the per-user quota", async ({ page }) => {
  const account = await bootstrapAccount(page, "screenshot-quota", { signUpOnly: true });
  const sql = postgres(process.env.VISUAL_DATABASE_URL!, { max: 1 });
  const origin = new URL(page.url()).origin;
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  let reporterId: string | undefined;
  let settled: Promise<SettledUploads> | undefined;

  try {
    const [userRow] = await sql`select id from "user" where email = ${account.email}`;
    expect(userRow?.id, `no user row for ${account.email}`).toBeTruthy();
    reporterId = userRow.id as string;

    // Ten rows just under the cap: nine full-size, one short by exactly one
    // PNG upload. Metadata only; no image bytes are stored here.
    await sql.begin(async (tx) => {
      for (let index = 0; index < 10; index++) {
        const size =
          index < 9 ? MAX_SCREENSHOT_BYTES : MAX_SCREENSHOT_BYTES - PNG.length;
        await tx`
          insert into bug_reports
            (id, user_id, organization_id, title, description, screenshot_mime, screenshot_size)
          values
            (${`quota-seed-${runId}-${index}`}, ${reporterId}, null,
             ${`Quota seed ${index}`}, ${`Seed row ${index}`}, 'image/png', ${size})
        `;
      }
    });

    const upload = (description: string) =>
      page.request.post("/api/bug-reports", {
        multipart: {
          title: "Concurrent screenshot",
          description,
          screenshot: { name: "screenshot.png", mimeType: "image/png", buffer: PNG },
        },
        headers: { Origin: origin },
        timeout: 15_000,
      });

    // Start both uploads before awaiting either, then hold the reporter's
    // quota lock so neither can proceed past the advisory lock until we see
    // both waiting in pg_locks. That proves they actually overlap.
    settled = Promise.allSettled([
      upload("first concurrent upload"),
      upload("second concurrent upload"),
    ]);

    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${reporterId}))`;
      await expect
        .poll(
          async () => {
            const [row] = await tx`
              select count(*)::int as waiters
              from pg_locks w
              join pg_locks h
                on w.locktype = h.locktype
               and w.database = h.database
               and w.classid = h.classid
               and w.objid = h.objid
               and w.objsubid = h.objsubid
              where w.locktype = 'advisory'
                and not w.granted
                and h.pid = pg_backend_pid()
                and h.granted
            `;
            return row.waiters as number;
          },
          { timeout: 10_000 },
        )
        .toBe(2);
    });

    const results = await settled;
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    const responses = results.map(
      (result) => (result as PromiseFulfilledResult<APIResponse>).value,
    );
    expect(responses.map((response) => response.status()).sort((a, b) => a - b)).toEqual([
      201, 429,
    ]);

    const accepted = responses.find((response) => response.status() === 201)!;
    const refused = responses.find((response) => response.status() === 429)!;
    expect(await accepted.json()).toMatchObject({ success: true });
    expect(await refused.json()).toEqual({ error: "Screenshot storage quota exceeded" });

    const [persisted] = await sql`
      select count(*)::int as count, coalesce(sum(screenshot_size), 0)::int as total
      from bug_reports
      where user_id = ${reporterId}
    `;
    expect(persisted.count, "expected ten seeded rows and one accepted upload").toBe(11);
    expect(persisted.total, "stored screenshot bytes should equal the cap").toBe(
      MAX_SCREENSHOT_BYTES_PER_USER,
    );
  } catch (error) {
    await settled?.catch(() => {});
    throw error;
  } finally {
    try {
      if (reporterId) {
        await sql`delete from bug_reports where user_id = ${reporterId}`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
});
