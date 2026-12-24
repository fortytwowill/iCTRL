import "dotenv/config";
import compression from "compression";
import { startTracing } from "./lib/tracing.js";
import { recordRequestDuration, startDurationLogging } from "./lib/request-metrics.js";
import path from "node:path";
import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth, authTrustedOrigins } from "./src/auth/index.js";
import { blockReimplementedAuthRoutes } from "./lib/auth-surface-guard.js";
import { limitAuthBody } from "./lib/auth-body-limit.js";
import { clientIp, trustProxySetting } from "./lib/client-ip.js";
import { createOriginGuard } from "./lib/origin-guard.js";
import { rejectNulBytes } from "./lib/nul-byte-guard.js";
import { resolveCorsOrigins } from "./lib/trusted-origins.js";
import authRouter from "./routes/auth.js";
import inventoryRouter from "./routes/inventory.js";
import categoriesRouter from "./routes/categories.js";
import locationsRouter from "./routes/locations.js";
import vendorsRouter from "./routes/vendors.js";
import projectsRouter from "./routes/projects.js";
import settingsRouter from "./routes/settings.js";
import usersRouter from "./routes/users.js";
import invitationsRouter from "./routes/invitations.js";
import bugReportsRouter from "./routes/bug-reports.js";
import aiRouter from "./routes/ai.js";
import { handleUncaughtError } from "./lib/error-handler.js";
import { assertEncryptionKeyUsable } from "./lib/secret-box.js";
import { assertRuntimeRole } from "./db/index.js";

const app = express();
const PORT = process.env.PORT || 3101;

app.set("trust proxy", trustProxySetting());
assertEncryptionKeyUsable();

// Tracing first, so the http instrumentation wraps the listen call below.
startTracing();
startDurationLogging();

/**
 * The browser talks to this API through the Vite dev proxy (and, in
 * production, the same origin that serves the SPA), so requests are
 * same-origin and no cross-origin credentials are involved. The allow-list is
 * therefore limited to the auth server's trusted origins rather than `*`:
 * `cors()` with no options reflects any origin, which combined with session
 * cookies would let any site drive this API as the signed-in user.
 *
 * This previously fell back to `origin: true` — the reflect-anything case the
 * paragraph above rejects — whenever BETTER_AUTH_TRUSTED_ORIGINS was unset,
 * which is the shipped Compose configuration. It now fails closed:
 * resolveCorsOrigins only ever returns a list. An empty list in production
 * refuses cross-origin callers and leaves the same-origin SPA unaffected,
 * because same-origin requests never consult CORS.
 */
const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = resolveCorsOrigins({
  trustedOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS,
  isProduction,
});

if (isProduction && allowedOrigins.length === 0) {
  console.warn(
    "BETTER_AUTH_TRUSTED_ORIGINS is not set: cross-origin browser requests " +
      "will be refused. Set it if the SPA is served from a different origin " +
      "than this API.",
  );
}

// gzip/br for every text response, API included: the logs and items payloads
// are JSON-heavy and compress several-fold, and applying it before the routes
// means every handler inherits it. Cookies and already-compressed binaries are
// left alone by the filter.
app.use(compression());

// Every response reports how long the whole handler chain took — routes,
// database work and external calls alike. This is what the 60 s P95/P99 log
// line summarises, and how a slow dependency gets noticed at all.
app.use((_req, res, next) => {
  const startedAt = Date.now();
  res.on("finish", () => recordRequestDuration(Date.now() - startedAt));
  next();
});

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

app.use(clientIp);

// CORS governs reading; this governs writing. Better Auth checks Origin on
// its own mount, this checks the application's routes (including the custom
// /api/auth ones) with the same allow-list.
app.use(createOriginGuard(authTrustedOrigins()));

/**
 * Order matters twice over on /api/auth.
 *
 * The custom routes go FIRST because Better Auth's handler answers 404 for any
 * path it does not recognise instead of calling next(), so mounting it first
 * made /api/auth/me unreachable — it never reached this router at all.
 *
 * Neither mount sits behind the global express.json() below, because Better
 * Auth reads the raw request stream; parsing first leaves it consumed and
 * sign-in fails. authRouter attaches a JSON parser to the individual routes
 * that need one.
 *
 * The guard sits between them: it must run before Better Auth's handler to
 * refuse the organization-plugin endpoints this app reimplements with stricter
 * rules, and after authRouter so it cannot shadow /api/auth/invitations/accept.
 * It reads no body, so it does not disturb the raw stream either.
 *
 * limitAuthBody goes ahead of all three because the express.json() below never
 * reaches this surface, which left the only anonymous-reachable endpoints in
 * the product with no body cap at all. It reads headers only, so it leaves the
 * raw stream intact as well. See lib/auth-body-limit.ts.
 */
app.use("/api/auth", limitAuthBody);
app.use("/api/auth", authRouter);
app.use("/api/auth", blockReimplementedAuthRoutes);
app.use("/api/auth", toNodeHandler(auth));

app.use(express.json({ limit: "1mb" }));
app.use(rejectNulBytes);

app.use("/api/inventory", inventoryRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/locations", locationsRouter);
app.use("/api/vendors", vendorsRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/users", usersRouter);
app.use("/api/invitations", invitationsRouter);
app.use("/api/bug-reports", bugReportsRouter);
app.use("/api/ai", aiRouter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Any other /api path is a missing endpoint, not the SPA. Without this the
// catch-all below would answer with index.html and the client would try to
// parse HTML as JSON.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

if (process.env.NODE_ENV === "production") {
  // Absolute, so the server does not depend on the directory it was started
  // from. Express 5 dropped the bare '*' route pattern — it throws at startup
  // — so the SPA fallback is a middleware rather than a wildcard GET.
  const distDir = path.resolve(process.cwd(), "dist");
  // Vite fingerprints everything under /assets, so their names change with
  // their content: they can be cached forever, and repeat visits skip the
  // revalidation round-trip entirely.
  app.use("/assets", express.static(path.join(distDir, "assets"), { immutable: true, maxAge: "1y" }));
  // A fingerprinted file that is not on disk was deleted by a newer release. Answer 404 so the
  // old tab's import fails cleanly; falling through would hand it index.html as a script.
  app.use("/assets", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(404).type("text/plain").send("Not found");
  });
  // index.html and anything else in dist must revalidate on every load, or a
  // deploy would hand out HTML that references already-gone chunk names.
  app.use(
    express.static(distDir, {
      setHeaders: (res) => res.setHeader("Cache-Control", "no-cache"),
    }),
  );
  app.use((_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(distDir, "index.html"));
  });
}

// Last: an error handler only sees errors from what is mounted above it.
app.use(handleUncaughtError);

// A superuser login would ignore row-level security, so refuse to serve with one.
try {
  await assertRuntimeRole();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`iCTRL server running on http://localhost:${PORT}`);
});
