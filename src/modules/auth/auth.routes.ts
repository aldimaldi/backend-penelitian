import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/response';
import { loginController, logoutController, meController } from './auth.controller';

const router = Router();

router.post('/login', asyncHandler(loginController));
router.post('/logout', authenticate, asyncHandler(logoutController));
router.get('/me', authenticate, asyncHandler(meController));

export default router;
