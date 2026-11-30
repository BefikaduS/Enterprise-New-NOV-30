import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedDatabase } from './server/db.ts';
import { apiRouter } from './server/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  seedDatabase(false);

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (preserving iframe preview compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  // Simple in-memory rate limiting on auth login / password reset routes
  const authHits = new Map<string, { count: number; resetAt: number }>();
  app.use('/api/auth', (req, res, next) => {
    if (req.path === '/demo-switch' || req.path === '/demo-accounts' || req.path === '/me') {
      next();
      return;
    }
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const record = authHits.get(key);
    if (!record || record.resetAt < now) {
      authHits.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (record.count >= 30) {
      res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute before trying again.' });
      return;
    }
    record.count += 1;
    next();
  });

  app.use('/api', apiRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Global error handler (no stack trace leaks)
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Meridian Server Error]', err.message);
    res.status(500).json({ error: 'An unexpected server error occurred. Please retry.' });
  });

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Enterprise server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
