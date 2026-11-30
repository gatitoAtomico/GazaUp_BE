import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import type { AuthUser } from '../middleware/auth.middleware.js';

let io: Server | undefined;

// Called once in server.ts, attaches Socket.IO to the same port as Express
export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: '*' } });

  // Like isAuthenticated, but for sockets.
  // Frontend connects with: io(API_URL, { auth: { token: jwt } })
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      return next(new Error('badRequest'));
    }

    try {
      const payload = jwt.verify(token, env.SECRET) as jwt.JwtPayload & AuthUser;
      if (!isValidObjectId(payload.id)) {
        return next(new Error('invalidToken'));
      }
      socket.data.user = { id: payload.id, username: payload.username };
      next();
    } catch (error) {
      // the frontend should refresh the jwt and connect again
      next(new Error(error instanceof jwt.TokenExpiredError ? 'tokenExpired' : 'invalidToken'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.data.user.username} (${socket.id})`);
    socket.on('disconnect', () => console.log(`Socket disconnected: ${socket.id}`));
  });

  return io;
}

// Sends an event to every connected user (everyone is admin for now)
export function emitToAll(event: string, data: unknown) {
  io?.emit(event, data);
}
