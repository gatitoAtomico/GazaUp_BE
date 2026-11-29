import type { RequestHandler } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import UserModel from '../models/user.model.js';
import RefreshTokenModel from '../models/refreshToken.model.js';
import HTTPError from '../utils/HTTPError.js';

const REFRESH_TOKEN_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000; // 2 days

// Only non-sensitive data goes in the token (never the password hash)
function signAccessToken(user: { _id: { toString(): string }; username: string }) {
  return jwt.sign({ id: user._id.toString(), username: user.username }, env.SECRET, {
    expiresIn: '30s',
  });
}

// POST /auth/register
export const register: RequestHandler = async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    throw new HTTPError('username and password are required', 400);
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  try {
    const newUser = await UserModel.create({ username, password: hashedPassword });

    // Never send the password hash back
    res.status(201).json({
      _id: newUser._id,
      username: newUser.username,
      createdAt: newUser.createdAt,
    });
  } catch (error) {
    // 11000 = MongoDB duplicate key (username already taken)
    if ((error as { code?: number }).code === 11000) {
      throw new HTTPError('Username already exists', 409);
    }
    throw error; // anything else goes to the error middleware (500)
  }
};

// POST /auth/login
export const login: RequestHandler = async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    throw new HTTPError('username and password are required', 400);
  }

  // Same response whether the user is missing or the password is wrong,
  // so callers can't find out which usernames exist.
  const user = await UserModel.findOne({ username });
  const match = user ? await bcrypt.compare(password, user.password) : false;

  if (!user || !match) {
    throw new HTTPError('Invalid credentials', 401);
  }

  const jwtToken = signAccessToken(user);

  // One refresh token per user: remove any old ones, then create a new one
  await RefreshTokenModel.deleteMany({ user: user._id });

  const refreshToken = crypto.randomBytes(32).toString('hex');
  await RefreshTokenModel.create({ token: refreshToken, user: user._id });

  res.status(200).json({
    message: 'User successfully logged in',
    response: { jwt: jwtToken, refreshToken },
  });
};

// POST /auth/refresh
export const refresh: RequestHandler = async (req, res) => {
  const { refreshToken } = req.body ?? {};

  if (typeof refreshToken !== 'string') {
    throw new HTTPError('refreshToken is required', 400);
  }

  const rfToken = await RefreshTokenModel.findOne({ token: refreshToken });
  if (!rfToken) {
    throw new HTTPError('Invalid credentials', 403);
  }

  if (Date.now() - rfToken.createdAt.getTime() >= REFRESH_TOKEN_MAX_AGE_MS) {
    await rfToken.deleteOne(); // expired tokens are useless, remove them
    throw new HTTPError('Your session has expired', 401);
  }

  const user = await UserModel.findById(rfToken.user);
  if (!user) {
    // the user was deleted after logging in
    await rfToken.deleteOne();
    throw new HTTPError('Invalid credentials', 403);
  }

  res.status(200).json({ message: 'New jwt token created', jwtToken: signAccessToken(user) });
};

// GET /auth/me — requires isAuthenticated (sets req.user)
export const me: RequestHandler = async (req, res) => {
  const user = await UserModel.findById(req.user!.id).select('-password');

  if (!user) {
    // token is valid but the user was deleted
    throw new HTTPError('User not found', 404);
  }

  res.status(200).json({
    _id: user._id,
    username: user.username,
    createdAt: user.createdAt,
  });
};
