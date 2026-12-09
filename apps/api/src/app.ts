import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env, isTest } from './config/env';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errors';
import { auditRouter } from './modules/audit/audit.routes';
import { authRouter } from './modules/auth/auth.routes';
import { labsRouter } from './modules/labs/labs.routes';
import { referenceRouter } from './modules/reference/reference.routes';
import { departmentsRouter } from './modules/departments/departments.routes';
import { medicalAidsRouter } from './modules/medicalAids/medicalAids.routes';
import {
  assignmentsRouter,
  rosterRouter,
  rotationsRouter,
} from './modules/rotations/rotations.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { testsRouter } from './modules/tests/tests.routes';
import { doctorPortalRouter } from './modules/doctors/doctorPortal.routes';
import { doctorsRouter } from './modules/doctors/doctors.routes';
import { filesRouter } from './modules/files/files.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { requestsRouter } from './modules/requests/requests.routes';
import { patientsRouter } from './modules/patients/patients.routes';
import { samplesRouter } from './modules/samples/samples.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(cors({ origin: env.APP_URL, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (!isTest) app.use(pinoHttp({ logger }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRouter);
  app.use('/api/labs', labsRouter);
  app.use('/api/reference', referenceRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/tests', testsRouter);
  app.use('/api/medical-aids', medicalAidsRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/rotations', rotationsRouter);
  app.use('/api/assignments', assignmentsRouter);
  app.use('/api/roster', rosterRouter);
  app.use('/api/doctors', doctorsRouter);
  app.use('/api/doctor', doctorPortalRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/patients', patientsRouter);
  app.use('/api/samples', samplesRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/notifications', notificationsRouter);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
