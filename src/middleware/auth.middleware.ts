import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';
import { env } from '../config/env.js';
import HTTPError from '../utils/HTTPError.js';

// What we put in the token in signAccessToken (auth.controller.ts)
export interface AuthUser {
  id: string;
  username: string;
}

// Protects a route: requires "Authorization: Bearer <jwt>"
export const isAuthenticated: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    throw new HTTPError('badRequest', 400);
  }

  const token = header.slice('Bearer '.length);

  let payload: jwt.JwtPayload & AuthUser;
  try {
    payload = jwt.verify(token, env.SECRET) as jwt.JwtPayload & AuthUser;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      // the frontend should call POST /auth/refresh and retry
      throw new HTTPError('tokenExpired', 403);
    }
    throw new HTTPError('invalidToken', 401);
  }

  if (!isValidObjectId(payload.id)) {
    throw new HTTPError('invalidToken', 401);
  }

  req.user = { id: payload.id, username: payload.username };
  next();
};

export default isAuthenticated;
