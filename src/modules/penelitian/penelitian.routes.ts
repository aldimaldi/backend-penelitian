import { Router } from 'express';
import { authenticate, guardPenelitianMutation } from '../../middlewares/auth.middleware';
import { createUploadMiddleware } from '../../middlewares/upload.middleware';
import { asyncHandler } from '../../utils/response';
import {
  addDokumenPenelitian,
  addPenelitian,
  deleteDokumenPenelitian,
  deletePenelitian,
  detailDokumenPenelitian,
  detailPenelitian,
  editDokumenPenelitian,
  editPenelitian,
  getDataPenelitian,
  opsiPenelitian,
} from './penelitian.controller';

const router = Router();
const uploadPenelitian = createUploadMiddleware('dokumen-penelitian');

router.use(authenticate);

// Read Endpoints (Dosen, Mahasiswa [read-only anggota], LPPM, Reviewer, Admin)
router.get('/getDataPenelitian', asyncHandler(getDataPenelitian));
router.get('/opsiPenelitian', asyncHandler(opsiPenelitian));
router.get('/detailPenelitian/:penelitianId', asyncHandler(detailPenelitian));
router.get('/detailDokumen/:dokumenId', asyncHandler(detailDokumenPenelitian));

// Mutating Endpoints (Mahasiswa WAJIB ditolak 403 di guardPenelitianMutation sebelum/sesudah upload)
router.post(
  '/addPenelitian',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(addPenelitian)
);
router.put(
  '/editPenelitian/:penelitianId',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(editPenelitian)
);
router.patch(
  '/editPenelitian/:penelitianId',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(editPenelitian)
);
router.delete(
  '/deletePenelitian/:penelitianId',
  guardPenelitianMutation,
  asyncHandler(deletePenelitian)
);

// CRUD Dokumen Penelitian
router.post(
  '/addDokumenPenelitian',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(addDokumenPenelitian)
);
router.put(
  '/editDokumen/:dokumenId',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(editDokumenPenelitian)
);
router.patch(
  '/editDokumen/:dokumenId',
  guardPenelitianMutation,
  uploadPenelitian,
  asyncHandler(editDokumenPenelitian)
);
router.delete(
  '/deleteDokumen/:dokumenId',
  guardPenelitianMutation,
  asyncHandler(deleteDokumenPenelitian)
);

export default router;
