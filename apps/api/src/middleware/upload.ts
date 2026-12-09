import multer from 'multer';
import { badRequest } from '../lib/errors';

/** In-memory CSV upload (max 5 MB), field name "file". */
export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok =
      /\.csv$/i.test(file.originalname) ||
      ['text/csv', 'application/vnd.ms-excel'].includes(file.mimetype);
    if (ok) cb(null, true);
    else cb(badRequest('Upload a .csv file'));
  },
}).single('file');
