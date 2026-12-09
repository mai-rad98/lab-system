import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from './logger';
import { verifyAccessToken } from './tokens';
import { UserModel } from '../modules/users/user.model';

let io: Server | null = null;

/**
 * Live notifications. Clients connect with their access token; each user joins the room
 * `user:<id>`, so the server can push to one person on any device.
 */
export function attachRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: env.APP_URL, credentials: true }, path: '/socket.io' });
  io.use(async (socket, next) => {
    try {
      const payload = verifyAccessToken(String(socket.handshake.auth?.token ?? ''));
      const user = await UserModel.findById(payload.sub).select('status').lean();
      if (!user || user.status !== 'active') return next(new Error('unauthorized'));
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
  io.on('connection', (socket) => {
    void socket.join(`user:${socket.data.userId}`);
    logger.debug({ userId: socket.data.userId }, 'socket connected');
  });
  return io;
}

export function emitToUsers(userIds: string[], event: string, payload: unknown) {
  if (!io || !userIds.length) return;
  io.to(userIds.map((id) => `user:${id}`)).emit(event, payload);
}
