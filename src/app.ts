import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import dummyRoutes from './routes/dummy.routes.js';
import deviceRoutes from './routes/device.routes.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';

export const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use('/health', healthRoutes);
app.use('/auth', authRoutes);
app.use('/dummy', dummyRoutes);
app.use('/devices', deviceRoutes);

app.use(notFound);
app.use(errorHandler);
