import type { RequestHandler } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import UserModel from '../models/user.model.js';
import RefreshTokenModel from '../models/refreshToken.model.js';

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
    res.status(400).json({ message: 'username and password are required' });
    return;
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
      res.status(409).json({ message: 'Username already exists' });
      return;
    }
    throw error; // anything else goes to the error middleware (500)
  }
};

// POST /auth/login
export const login: RequestHandler = async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ message: 'username and password are required' });
    return;
  }

  // Same response whether the user is missing or the password is wrong,
  // so callers can't find out which usernames exist.
  const user = await UserModel.findOne({ username });
  const match = user ? await bcrypt.compare(password, user.password) : false;

  if (!user || !match) {
    res.status(401).json({ message: 'Invalid credentials' });
    return;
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
    res.status(400).json({ message: 'refreshToken is required' });
    return;
  }

  const rfToken = await RefreshTokenModel.findOne({ token: refreshToken });
  if (!rfToken) {
    res.status(403).json({ message: 'Invalid credentials' });
    return;
  }

  if (Date.now() - rfToken.createdAt.getTime() >= REFRESH_TOKEN_MAX_AGE_MS) {
    await rfToken.deleteOne(); // expired tokens are useless, remove them
    res.status(401).json({ message: 'Your session has expired' });
    return;
  }

  const user = await UserModel.findById(rfToken.user);
  if (!user) {
    // the user was deleted after logging in
    await rfToken.deleteOne();
    res.status(403).json({ message: 'Invalid credentials' });
    return;
  }

  res.status(200).json({ message: 'New jwt token created', jwtToken: signAccessToken(user) });
};
