import mongoose from 'mongoose';
import { env } from '../config/env.js';

let connection: Promise<typeof mongoose> | null = null;

// Connects to MongoDB Atlas once and reuses the same connection afterwards.
export default async function connectDB(): Promise<typeof mongoose> {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set in .env');
  }

  if (!connection) {
    connection = mongoose
      .connect(env.MONGODB_URI)
      .then((m) => {
        console.log('Database connected');
        return m;
      })
      .catch((err: Error) => {
        connection = null; // allow a retry on the next call
        console.error('Database error:', err.message);
        throw err;
      });
  }

  return connection;
}

// Called on server shutdown (see server.ts).
export async function closeDB(): Promise<void> {
  await mongoose.connection.close();
  connection = null;
}
