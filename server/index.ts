import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './src/auth/index.js';
import authRouter from './routes/auth.js';
import inventoryRouter from './routes/inventory.js';
import categoriesRouter from './routes/categories.js';
import locationsRouter from './routes/locations.js';
import vendorsRouter from './routes/vendors.js';
import projectsRouter from './routes/projects.js';
import settingsRouter from './routes/settings.js';
import usersRouter from './routes/users.js';
import invitationsRouter from './routes/invitations.js';
import bugReportsRouter from './routes/bug-reports.js';

const app = express();
const PORT = process.env.PORT || 3101;

/**
 * The browser talks to this API through the Vite dev proxy (and, in
 * production, the same origin that serves the SPA), so requests are
 * same-origin and no cross-origin credentials are involved. The allow-list is
 * therefore limited to the auth server's trusted origins rather than `*`:
 * `cors()` with no options reflects any origin, which combined with session
 * cookies would let any site drive this API as the signed-in user.
 */
const allowedOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  }),
);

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
 */
app.use('/api/auth', authRouter);
app.use('/api/auth', toNodeHandler(auth));

app.use(express.json({ limit: '1mb' }));

app.use('/api/inventory', inventoryRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/vendors', vendorsRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/users', usersRouter);
app.use('/api/invitations', invitationsRouter);
app.use('/api/bug-reports', bugReportsRouter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Any other /api path is a missing endpoint, not the SPA. Without this the
// catch-all below would answer with index.html and the client would try to
// parse HTML as JSON.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

if (process.env.NODE_ENV === 'production') {
  // Absolute, so the server does not depend on the directory it was started
  // from. Express 5 dropped the bare '*' route pattern — it throws at startup
  // — so the SPA fallback is a middleware rather than a wildcard GET.
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`iCTRL server running on http://localhost:${PORT}`);
});
