import type { ErrorRequestHandler, RequestHandler } from 'express';
import HTTPError from '../utils/HTTPError.js';

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({ error: 'Not Found', path: req.originalUrl });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Errors we threw on purpose: send their status and message/body
  if (err instanceof HTTPError) {
    res.status(err.status).json(err.body ?? { message: err.message });
    return;
  }

  // Errors from Express/libraries that carry a client status (e.g. invalid JSON body → 400)
  if (typeof err?.status === 'number' && err.status < 500) {
    res.status(err.status).json({ message: err.message });
    return;
  }

  // Anything else is a bug or an outage: log it, hide the details
  console.error(err);
  res.status(500).json({ error: 'Internal Server Error' });
};
