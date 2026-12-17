import { Router } from 'express';
import { analyzeAudio, analyzeText, analyzeVoice } from '../controllers/analysisController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadAudio } from '../middleware/uploadMiddleware.js';

const router = Router();
router.post('/text', requireAuth, analyzeText);
router.post('/audio', requireAuth, uploadAudio.single('audio'), analyzeAudio);
router.post('/voice', requireAuth, uploadAudio.single('audio'), analyzeVoice);

export default router;
