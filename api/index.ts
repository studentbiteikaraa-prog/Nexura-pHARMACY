import type { IncomingMessage, ServerResponse } from 'node:http';

let cachedApp: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!cachedApp) {
    const mod = await import('../apps/api/dist/app.js');
    cachedApp = mod.createApp();
  }
  return cachedApp(req, res);
}
