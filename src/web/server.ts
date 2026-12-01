/**
 * Servidor HTTP local protegido por token criptográfico de sessão para abrir
 * o grafo interativo do `@leosdc/mindio` no navegador (`127.0.0.1`).
 */

import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import type { ThemeName } from '@leosdc/termaid';
import type { CodebaseGraph } from '../graph/types.js';
import { exportContextMarkdown } from '../render/context.js';
import { buildMindioWebHtml } from './template.js';

export interface StartMindioWebServerOptions {
  readonly graph: CodebaseGraph;
  readonly theme?: ThemeName;
  readonly focusNodeId?: string;
  readonly openBrowser?: boolean;
  readonly port?: number;
}

export interface MindioWebServerHandle {
  readonly url: string;
  readonly port: number;
  readonly token: string;
  close(): Promise<void>;
}

function tokensMatch(expected: string, actual: string | null): boolean {
  if (!actual) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Abre uma URL no navegador padrão de forma segura e cross-platform (sem shell interpolation).
 */
export function openBrowserUrl(url: string): boolean {
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('rundll32', ['url.dll,FileProtocolHandler', url], {
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], {
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
    } else {
      child = spawn('xdg-open', [url], {
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
    }
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Inicia o servidor HTTP local em `127.0.0.1` com token criptográfico único.
 */
export async function startMindioWebServer(
  options: StartMindioWebServerOptions,
): Promise<MindioWebServerHandle> {
  const token = randomBytes(24).toString('hex');
  const theme = options.theme ?? 'midnight';

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const providedToken =
      reqUrl.searchParams.get('token') ??
      (typeof req.headers['x-mindio-token'] === 'string' ? req.headers['x-mindio-token'] : null);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
    );

    if (!tokensMatch(token, providedToken)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('403 Forbidden — token de sessão inválido.');
      return;
    }

    if (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html') {
      const focus = reqUrl.searchParams.get('focus') ?? options.focusNodeId;
      const html = buildMindioWebHtml({
        repoName: options.graph.repoName,
        token,
        initialTheme: theme,
        initialFocus: focus,
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(html);
      return;
    }

    if (reqUrl.pathname === '/api/graph') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(options.graph));
      return;
    }

    if (reqUrl.pathname === '/api/context') {
      const focus = reqUrl.searchParams.get('focus') ?? undefined;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.end(exportContextMarkdown(options.graph, focus, 1));
      return;
    }

    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('404 Not Found');
  });

  const activeSockets = new Set<Socket>();
  server.on('connection', (socket: Socket) => {
    activeSockets.add(socket);
    socket.once('close', () => {
      activeSockets.delete(socket);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const qs = new URLSearchParams({ token });
  if (options.focusNodeId) qs.set('focus', options.focusNodeId);
  const url = `http://127.0.0.1:${addr.port}/?${qs.toString()}`;

  if (options.openBrowser) {
    openBrowserUrl(url);
  }

  let closePromise: Promise<void> | null = null;

  return {
    url,
    port: addr.port,
    token,
    close: () => {
      if (closePromise) return closePromise;
      closePromise = new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };

        const timer = setTimeout(finish, 1000);
        timer.unref();

        server.close(() => finish());
        server.closeIdleConnections?.();
        server.closeAllConnections?.();
        for (const socket of activeSockets) {
          socket.destroy();
        }
        activeSockets.clear();
      });
      return closePromise;
    },
  };
}
