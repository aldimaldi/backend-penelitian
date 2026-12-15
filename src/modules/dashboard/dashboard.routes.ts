import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/response';
import { getDashboardSummary } from './dashboard.controller';

const router = Router();

router.get('/', authenticate, asyncHandler(getDashboardSummary));

export default router;
