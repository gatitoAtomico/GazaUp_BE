import { Router } from 'express';
import { getReadings, receiveReading, registerDevice } from '../controllers/device.controller.js';
import { isAuthenticated } from '../middleware/auth.middleware.js';

const router = Router();

// Logged-in user registers a board
router.post('/', isAuthenticated, registerDevice);

// The board (D1 Mini) sends its readings. No JWT: boards can't log in.
// TODO: protect with a per-device key (x-device-key header).
router.post('/readings', receiveReading);

// Logged-in user (UI) gets the readings
router.get('/readings', isAuthenticated, getReadings);

export default router;
