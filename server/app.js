import express from 'express';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupContext, idempotency } from './auth.js';
import { HttpError } from './validate.js';
import { publicGroupRoutes, memberGroupRoutes } from './routes/groups.js';
import { roundRoutes } from './routes/rounds.js';
import { questRoutes } from './routes/quests.js';
import { socialRoutes } from './routes/social.js';

const here = dirname(fileURLToPath(import.meta.url));

export function createApp(db, { serveClient = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.get('/health', (req, res) => {
    try { db.get('SELECT 1 AS ok'); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); }
  });
  api.use(idempotency(db));
  api.use(publicGroupRoutes(db));

  const grp = express.Router({ mergeParams: true });
  grp.use(groupContext(db));
  grp.use(memberGroupRoutes(db));
  grp.use(roundRoutes(db));
  grp.use(questRoutes(db));
  grp.use(socialRoutes(db));
  api.use('/groups/:groupId', grp);

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  if (serveClient) {
    const dist = join(here, '..', 'client', 'dist');
    if (existsSync(dist)) {
      app.use(express.static(dist, {
        index: false,
        setHeaders: (res, file) => {
          // Hashed assets are immutable; the service worker, manifest and shell must revalidate.
          if (/[\\/]assets[\\/]/.test(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
          else res.set('Cache-Control', 'no-cache');
        },
      }));
      app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(join(dist, 'index.html')); });
    }
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That is too much text to save at once.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Your changes were not saved. Please try again.' });
  });

  return app;
}
