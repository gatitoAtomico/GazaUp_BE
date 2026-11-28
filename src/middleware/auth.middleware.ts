import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// What we put in the token in signAccessToken (auth.controller.ts)
export interface AuthUser {
  id: string;
  username: string;
}

// Protects a route: requires "Authorization: Bearer <jwt>"
export const isAuthenticated: RequestHandler = (req, res, next) => {
  const header = req.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    res.status(400).json({ message: 'badRequest' });
    return;
  }

  const token = header.slice('Bearer '.length);

  try {
    const payload = jwt.verify(token, env.SECRET) as jwt.JwtPayload & AuthUser;
    req.user = { id: payload.id, username: payload.username };
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      // the frontend should call POST /auth/refresh and retry
      res.status(403).json({ message: 'tokenExpired' });
      return;
    }
    res.status(401).json({ message: 'invalidToken' });
  }
};

export default isAuthenticated;
