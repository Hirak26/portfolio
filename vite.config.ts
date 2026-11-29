import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Lets a page decide when a headless screenshot is taken.
 *
 * A headless browser photographs a page when its `load` event fires, and the
 * load event waits for every image still downloading. So a page that wants to
 * be captured later (after the GPU has initialised, after an animation has
 * reached a given moment) requests `/__hold/<id>` as an image, and calls
 * `/__release/<id>` when it is ready. The held request then completes, `load`
 * fires, and the picture is taken at exactly that moment, in real time.
 *
 * Dev and preview servers only; nothing here reaches the built site.
 */
function shutterHold(): Plugin {
  const waiting = new Map<string, ServerResponse>();
  const released = new Set<string>();
  // A 1x1 transparent GIF: the smallest thing that counts as a loaded image.
  const pixel = Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64');
  const finish = (res: ServerResponse) => {
    res.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' });
    res.end(pixel);
  };

  const middleware: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next) => {
    const match = /^\/__(hold|release)\/([\w-]+)/.exec(req.url ?? '');
    if (!match) return next();
    const [, action, id] = match as unknown as [string, 'hold' | 'release', string];

    if (action === 'hold') {
      if (released.delete(id)) return finish(res);
      waiting.set(id, res);
      // Never hold a browser hostage: let go on our own after a minute.
      setTimeout(() => {
        if (waiting.get(id) === res) {
          waiting.delete(id);
          finish(res);
        }
      }, 60_000).unref();
      return;
    }

    const held = waiting.get(id);
    if (held) {
      waiting.delete(id);
      finish(held);
    } else {
      released.add(id); // released before the hold arrived
    }
    res.writeHead(204).end();
  };

  return {
    name: 'house-modi:shutter-hold',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), shutterHold()],
  server: {
    // Listen on every interface so a browser on the Windows side of WSL can reach it.
    host: true,
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2023',
    sourcemap: true,
    // The 3D world (three.js and everything built on it) is one large chunk
    // by design: it is loaded on demand, and only by devices that will use it.
    chunkSizeWarningLimit: 1000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // A worker for every core starves the long simulations (the Watch, the White Book) of time on a laptop that has
    // throttled, and they time out though nothing is wrong. Measured hot, at 1.4 GHz: with eight workers some test
    // timed out in four runs of four; with three, in one run of four, and the whole took no longer.
    maxWorkers: 3,
  },
});
