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
import { pathRouter } from './routes/path.js';
import { careerRouter } from './routes/career.js';
import { learnRouter } from './routes/learn.js';
import { togetherRouter } from './routes/together.js';
import { classesRouter } from './routes/classes.js';
import { placementRouter, publicPortfolioRouter } from './routes/placement.js';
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
  app.use('/api/path', pathRouter(store));
  app.use('/api/career', careerRouter(store));
  app.use('/api/learn', learnRouter(store));
  app.use('/api/together', togetherRouter(store));
  app.use('/api/classes', classesRouter(store));
  app.use('/api/placement', placementRouter(store));
  app.use('/api/public', publicPortfolioRouter(store));
  // Mounted below, once `io` exists — the super-admin surface needs it (force-
  // closing a room, disconnecting an already-connected suspended user), unlike
  // /api/auth and /api/rooms which only ever touch the store.

  // Reverse-proxies a room's live-hosted app through this same origin, so the
  // "live URL" needs no separately-exposed port (consistent with the client's
  // own same-origin dev proxy for /api and /socket.io). Access control here is
  // deliberately just the room id's own unguessability (opaque, not the
  // human-shareable short room code) — see appHost.js's security notes; this
  // is a documented trade-off, not presented as hardened.
  //
  // pathFilter is REQUIRED here, not cosmetic. With ws:true, http-proxy-
  // middleware subscribes its own raw `httpServer.on('upgrade', ...)`
  // listener on first request — and Node invokes every listener registered
  // for 'upgrade', not just the first match, so this proxy's handler always
  // runs alongside Socket.IO's own (registered below via createGateway).
  // Express's `app.use('/apps/:roomId', ...)` mount only scopes normal
  // routed requests; it does nothing for that raw listener. Without an
  // explicit pathFilter, the library's own default is '/' (matches every
  // path — see path-filter.js), so it doesn't self-filter either.
  // Concretely, that meant every /socket.io/ WebSocket handshake was ALSO
  // reaching this proxy, failing its room lookup, and writing its 502 error
  // text onto the socket Socket.IO had already claimed — corrupting the WS
  // frame stream for every real-time client (confirmed live: "Invalid
  // WebSocket frame: RSV2 and RSV3 must be clear").
  //
  // A plain string pathFilter ('/apps') is checked against req.url — which
  // is the WRONG field here and broke the feature outright (confirmed live:
  // "Cannot GET /apps/<roomId>/"). Express's `app.use('/apps/:roomId', ...)`
  // mount strips that matched prefix from req.url before this middleware
  // ever runs (req.url becomes just "/"), so a '/apps' string filter never
  // matches on the normal request path — only req.originalUrl still holds
  // the true full path there. The raw 'upgrade' listener is the opposite:
  // it bypasses Express's router entirely, so req.originalUrl doesn't exist
  // on that bare IncomingMessage — only req.url does, and it's already the
  // full unstripped path there. A function filter checking both covers both.
  const appHostProxy = createProxyMiddleware({
    target: 'http://localhost', // placeholder — router below supplies the real target per room
    changeOrigin: true,
    ws: true,
    pathFilter: (_pathname, req) => (req.originalUrl || req.url || '').startsWith('/apps'),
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
  });
  app.use('/apps/:roomId', appHostProxy);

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
