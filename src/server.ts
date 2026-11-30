import { env } from './config/env.js';
import { app } from './app.js';
import connectDB, { closeDB } from './utils/db.js';
import { initSocket } from './utils/socket.js';

async function start() {
  await connectDB();

  const server = app.listen(env.PORT, () => {
    console.log(`Server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const io = initSocket(server);

  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    // closes the sockets and the http server
    io.close(async () => {
      await closeDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
