import { Router } from 'express';
import { authenticate, canReview } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/response';
import {
  addReviewComment,
  approveSubmission,
  listReviewHki,
  listReviewPenelitian,
  listReviewPublikasi,
  rejectSubmission,
} from './review.controller';

const router = Router();

router.use(authenticate, canReview);

router.get('/penelitian', asyncHandler(listReviewPenelitian));
router.get('/publikasi-karya', asyncHandler(listReviewPublikasi));
router.get('/hki', asyncHandler(listReviewHki));

router.post('/:modul/:targetId/comment', asyncHandler(addReviewComment));
router.patch('/:modul/:targetId/approve', asyncHandler(approveSubmission));
router.patch('/:modul/:targetId/reject', asyncHandler(rejectSubmission));

export default router;
