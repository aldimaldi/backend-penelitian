import { Router } from 'express';
import { authenticate, guardKaryaMutation } from '../../middlewares/auth.middleware';
import { createUploadMiddleware } from '../../middlewares/upload.middleware';
import { asyncHandler } from '../../utils/response';
import {
  addDokumenHki,
  addHki,
  deleteDokumenHki,
  deleteHki,
  detailDokumenHki,
  detailHki,
  editDokumenHki,
  editHki,
  getDataHki,
  opsiJenisHki,
} from './hki.controller';

const router = Router();
const uploadHki = createUploadMiddleware('dokumen-hki');

router.use(authenticate);

// Read Endpoints
router.get('/opsiJenisHki', asyncHandler(opsiJenisHki));
router.get('/getDataHki', asyncHandler(getDataHki));
router.get('/detailHki/:hkiId', asyncHandler(detailHki));
router.get('/detailDokumen/:dokumenId', asyncHandler(detailDokumenHki));

// Mutating Endpoints (Dosen, Mahasiswa, Admin)
router.post('/addHki', guardKaryaMutation, uploadHki, asyncHandler(addHki));
router.put('/editHki/:hkiId', guardKaryaMutation, uploadHki, asyncHandler(editHki));
router.patch('/editHki/:hkiId', guardKaryaMutation, uploadHki, asyncHandler(editHki));
router.delete('/deleteHki/:hkiId', guardKaryaMutation, asyncHandler(deleteHki));

// CRUD Dokumen HKI
router.post('/addDokumen', guardKaryaMutation, uploadHki, asyncHandler(addDokumenHki));
router.put('/editDokumen/:dokumenId', guardKaryaMutation, uploadHki, asyncHandler(editDokumenHki));
router.patch(
  '/editDokumen/:dokumenId',
  guardKaryaMutation,
  uploadHki,
  asyncHandler(editDokumenHki)
);
router.delete('/deleteDokumen/:dokumenId', guardKaryaMutation, asyncHandler(deleteDokumenHki));

export default router;
