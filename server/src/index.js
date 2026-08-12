import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { config } from './config.js';
import { createStore } from './store/index.js';
import { authRouter } from './routes/auth.js';
import { roomsRouter } from './routes/rooms.js';
import { adminRouter } from './routes/admin.js';
import { createGateway } from './realtime/gateway.js';
import { aiConfigured } from './services/ai.js';
import { getHostedApp, bumpLastAccessed } from './services/appHost.js';

async function main() {
  const store = await createStore();

  const app = express();
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, aiConfigured: aiConfigured(), storage: config.mongoUri ? 'mongodb' : 'file' });
  });

  app.use('/api/auth', authRouter(store));
  app.use('/api/rooms', roomsRouter(store));
  // Mounted below, once `io` exists — the super-admin surface needs it (force-
  // closing a room, disconnecting an already-connected suspended user), unlike
  // /api/auth and /api/rooms which only ever touch the store.

  // Reverse-proxies a room's live-hosted app through this same origin, so the
  // "live URL" needs no separately-exposed port (consistent with the client's
  // own same-origin dev proxy for /api and /socket.io). Access control here is
  // deliberately just the room id's own unguessability (opaque, not the
  // human-shareable short room code) — see appHost.js's security notes; this
  // is a documented trade-off, not presented as hardened.
  app.use('/apps/:roomId', createProxyMiddleware({
    target: 'http://localhost', // placeholder — router below supplies the real target per room
    changeOrigin: true,
    ws: true,
    pathRewrite: { '^/apps/[^/]+': '' },
    router: (req) => {
      const hosted = getHostedApp(req.params.roomId);
      if (!hosted) return null;
      bumpLastAccessed(hosted);
      return `http://localhost:${hosted.port}`;
    },
    on: {
      error: (err, req, res) => {
        res.writeHead?.(502, { 'Content-Type': 'text/plain' });
        res.end?.('This room has no app currently hosted, or it is not reachable.');
      }
    }
  }));

  // Single-VM deployments serve the built client from the same origin as the
  // API/Socket.IO — no separate static host needed, and no CORS/proxy required
  // since it's genuinely same-origin. Local dev is unaffected: client/dist only
  // exists after `npm run build`, so this is a no-op when running `vite dev`.
  const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/apps') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
    console.log(`  → Serving built client from ${clientDist}`);
  }

  const httpServer = http.createServer(app);
  const io = createGateway(httpServer, store);
  app.use('/api/admin', adminRouter(store, io));

  // Registered last, deliberately — an Express error-handling middleware only
  // catches errors from routes registered *before* it in the stack.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error('[http] unhandled error:', err);
    res.status(500).json({ error: 'internal_error' });
  });

  httpServer.listen(config.port, () => {
    console.log(`\n  CodeOrbit server ready`);
    console.log(`  → API + realtime gateway: http://localhost:${config.port}`);
    console.log(`  → Storage:  ${config.mongoUri ? 'MongoDB' : 'file (server/data/db.json)'}`);
    console.log(`  → AI Copilot: ${aiConfigured() ? 'configured' : 'not configured (set ANTHROPIC_API_KEY)'}\n`);
  });
}

main().catch((err) => {
  console.error('[boot] fatal error starting server:', err);
  process.exit(1);
});
