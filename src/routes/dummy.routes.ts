import { Router } from 'express';
import { isAuthenticated } from '../middleware/auth.middleware.js';

const router = Router();

// GET /dummy — test route, only reachable with a valid JWT
router.get('/', isAuthenticated, (req, res) => {
  res.json({
    message: 'You are authenticated!',
    data: ['item 1', 'item 2', 'item 3'],
    user: req.user,
  });
});

export default router;
