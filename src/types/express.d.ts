import type { AuthUser } from '../middleware/auth.middleware.js';

// Adds `req.user` to Express's Request type (set by isAuthenticated)
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
