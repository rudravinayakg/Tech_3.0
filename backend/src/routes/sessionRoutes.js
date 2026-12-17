import { Router } from 'express';
import { startSession, stopSession } from '../controllers/sessionController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.post('/start', requireAuth, startSession);
router.post('/stop', requireAuth, stopSession);

export default router;
