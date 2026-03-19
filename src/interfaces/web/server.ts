import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCors from '@fastify/cors';
import fastifyWebsocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import type { AppContext } from '../../app/bootstrap.js';
import { CommandRouter } from '../../modules/commands/index.js';
import { CommandHandler } from '../../modules/commands/handler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface WebServerOptions {
  port: number;
  host: string;
}

// Broadcast voice state to all connected WebSocket clients
const wsClients = new Set<WebSocket>();

export function broadcastVoiceState(state: string, text?: string): void {
  const msg = JSON.stringify({ type: 'voiceState', state, text });
  for (const ws of wsClients) {
    if (ws.readyState === 1) {
      ws.send(msg);
    }
  }
}

export async function createWebServer(
  ctx: AppContext,
  handler: CommandHandler,
  options: WebServerOptions = { port: 3120, host: '127.0.0.1' },
) {
  const app = Fastify({ logger: false });
  const router = new CommandRouter();

  await app.register(fastifyCors, { origin: true });
  await app.register(fastifyWebsocket);
  await app.register(fastifyStatic, {
    root: path.join(__dirname, 'public'),
    prefix: '/',
  });

  app.get('/ws', { websocket: true }, (socket) => {
    wsClients.add(socket);
    socket.on('close', () => wsClients.delete(socket));
  });

  app.get('/api/briefing', async () => {
    const intent = router.route('что у меня сегодня');
    const result = await handler.handle(intent);
    return { ok: true, text: result.text, speechText: result.speechText };
  });

  app.post<{ Body: { text: string } }>('/api/ask', async (req) => {
    const { text } = req.body;
    if (!text || typeof text !== 'string') {
      return { ok: false, error: 'Missing "text" field' };
    }
    const intent = router.route(text);
    ctx.logger.info({ intent: intent.type, entities: intent.entities }, 'Web: intent resolved');
    const result = await handler.handle(intent);
    return { ok: true, intent: intent.type, text: result.text, speechText: result.speechText };
  });

  app.get('/api/status', async () => {
    return {
      ok: true,
      state: ctx.lifecycle.getState(),
      language: ctx.config.language,
      providers: Object.keys(ctx.config.providers).filter(
        (k) => ctx.config.providers[k as keyof typeof ctx.config.providers] !== undefined,
      ),
    };
  });

  await app.listen({ port: options.port, host: options.host });
  ctx.logger.info({ port: options.port }, 'Web server started');

  ctx.lifecycle.onShutdown(async () => {
    for (const ws of wsClients) ws.close();
    wsClients.clear();
    await app.close();
    ctx.logger.info('Web server stopped');
  });

  return app;
}
