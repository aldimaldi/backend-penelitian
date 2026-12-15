import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { globalErrorHandler, notFoundHandler } from './middlewares/error.middleware';

// Routers
import authRoutes from './modules/auth/auth.routes';
import { adminUsersRouter, usersRouter } from './modules/users/users.routes';
import {
  kategoriRouter,
  kolaboratorExternalRouter,
  masterRouter,
} from './modules/master/master.routes';
import penelitianRoutes from './modules/penelitian/penelitian.routes';
import publikasiRoutes from './modules/publikasi-karya/publikasi.routes';
import hkiRoutes from './modules/hki/hki.routes';
import reviewRoutes from './modules/review-validasi/review.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';

const app = express();

// Security & Parsing Middlewares
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static Document Serving
app.use('/public', express.static(env.PUBLIC_ROOT));

// Health Check
app.get('/', (_req, res) => {
  res.json({
    success: true,
    status: true,
    message:
      'Backend REST API Sistem Pencatatan Penelitian, Publikasi Karya, dan HKI berjalan normal.',
    version: '1.0.0',
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    status: true,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// API Routes (/api/*)
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRouter);
app.use('/api/admin/users', adminUsersRouter);
app.use('/api/master', masterRouter);
app.use('/api/kategori', kategoriRouter);
app.use('/api/kolaborator-external', kolaboratorExternalRouter);
app.use('/api/penelitian', penelitianRoutes);
app.use('/api/publikasi-karya', publikasiRoutes);
app.use('/api/hki', hkiRoutes);
app.use('/api/review', reviewRoutes);
app.use('/api/dashboard', dashboardRoutes);

// 404 & Global Error Handlers
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
