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

/** In-memory scan upload (PDF/JPEG/PNG, max 10 MB), field name "file". Content is re-checked by sniffMime. */
export const scanUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (/\.(pdf|jpe?g|png)$/i.test(file.originalname)) cb(null, true);
    else cb(badRequest('Upload a PDF, JPEG or PNG file'));
  },
}).single('file');
