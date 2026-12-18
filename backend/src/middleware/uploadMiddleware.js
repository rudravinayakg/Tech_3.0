import fs from 'fs';
import path from 'path';
import multer from 'multer';

const uploadDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = (file.originalname || 'audio.webm').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  }
});

const ALLOWED_AUDIO_EXTS = new Set(['.wav', '.mp3', '.webm', '.m4a', '.ogg', '.flac', '.aac', '.opus']);

function audioFileFilter(_req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (mime.startsWith('audio/') || mime === 'video/webm' || ALLOWED_AUDIO_EXTS.has(ext)) {
    return cb(null, true);
  }
  const err = new Error('Unsupported file format. Please upload an audio recording (.wav, .mp3, .webm, .m4a, .ogg).');
  err.status = 400;
  return cb(err);
}

export const uploadAudio = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: audioFileFilter
});
