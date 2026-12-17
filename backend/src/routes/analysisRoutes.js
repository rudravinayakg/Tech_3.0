import { Router } from 'express';
import { analyzeAudio, analyzeText } from '../controllers/analysisController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadAudio } from '../middleware/uploadMiddleware.js';

const router = Router();
router.post('/text', requireAuth, analyzeText);
router.post('/audio', requireAuth, uploadAudio.single('audio'), analyzeAudio);

export default router;
