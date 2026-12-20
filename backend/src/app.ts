import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'node:path';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { openApiSpec } from './config/openapi.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import {
  allocationRoutes,
  bedRoutes,
  categoryRoutes,
  checkInRoutes,
  checkOutRoutes,
  hostelRoutes,
  roomRoutes,
} from './routes/hostelAndStayRoutes.js';
import {
  correctionRoutes,
  materialRoutes,
  materialTxRoutes,
} from './routes/materialAndCorrectionRoutes.js';
import {
  auditLogRoutes,
  dashboardRoutes,
  healthRoutes,
  reportRoutes,
  settingsRoutes,
  syncRoutes,
} from './routes/opsAndReportRoutes.js';
import participantRoutes from './routes/participantRoutes.js';
import { supervisorRoutes, universityRoutes } from './routes/universityAndSupervisorRoutes.js';

function notFound(_req: express.Request, res: express.Response): void {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
  });
}

export function createApp(frontendDir?: string): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.allowedOrigins.includes(origin) || config.nodeEnv === 'test') {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token', 'x-sync-secret'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(csrfProtection);

  if (config.nodeEnv !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 10000 : 1200,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 10000 : 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts, try again later' },
    },
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);

  // API documentation
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Mount REST API groups
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/universities', universityRoutes);
  app.use('/api/supervisors', supervisorRoutes);
  app.use('/api/participants', participantRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/hostels', hostelRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/beds', bedRoutes);
  app.use('/api/allocations', allocationRoutes);
  app.use('/api/check-in', checkInRoutes);
  app.use('/api/check-out', checkOutRoutes);
  app.use('/api/materials', materialRoutes);
  app.use('/api/material-transactions', materialTxRoutes);
  app.use('/api/corrections', correctionRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/audit-logs', auditLogRoutes);
  app.use('/api/sync', syncRoutes);
  app.use('/api/settings', settingsRoutes);

  if (frontendDir) {
    app.use('/api', notFound);
    app.use(express.static(frontendDir, { index: false, redirect: false }));
    app.get('*', (req, res, next) => {
      if (path.extname(req.path) || !req.accepts('html')) return next();
      res.sendFile(path.join(frontendDir, 'index.html'));
    });
  }

  app.use(notFound);

  app.use(errorHandler);
  return app;
}
