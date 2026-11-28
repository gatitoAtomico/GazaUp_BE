// Throw this from any route/middleware to send a specific status code.
// The errorHandler middleware turns it into the response.
//
//   throw new HTTPError('Invalid credentials', 401);
//   → 401 { "message": "Invalid credentials" }
//
//   throw new HTTPError('Validation failed', 400, { fields: ['username'] });
//   → 400 { "fields": ["username"] }   (responseBody replaces the default body)
export default class HTTPError extends Error {
  status: number;
  body?: unknown;

  constructor(message: string, status: number, responseBody?: unknown) {
    super(message);
    this.name = 'HTTPError';
    this.status = status;
    this.body = responseBody;
  }
}
