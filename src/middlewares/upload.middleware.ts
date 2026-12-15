import multer from 'multer';
import path from 'path';
import fs from 'fs-extra';
import crypto from 'crypto';
import { env } from '../config/env';
import { UploadFolder } from '../utils/file.helper';

/**
 * Multer multi-file upload middleware (.any(), maks 20 file @ 20MB)
 */
export function createUploadMiddleware(folder: UploadFolder) {
  const destinationDir = path.join(env.PUBLIC_ROOT, folder);
  fs.ensureDirSync(destinationDir);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.ensureDirSync(destinationDir);
      cb(null, destinationDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').slice(0, 15);
      const baseRaw = path.basename(file.originalname || 'dokumen', ext);
      const safeBase = baseRaw
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .slice(0, 60);
      const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      cb(null, `${uniqueSuffix}-${safeBase || 'file'}${ext}`);
    },
  });

  return multer({
    storage,
    limits: {
      files: env.MAX_FILES_COUNT,
      fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
    },
  }).any();
}
