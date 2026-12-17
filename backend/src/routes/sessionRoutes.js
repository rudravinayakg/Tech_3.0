import { Router } from 'express';
import {
  getSessionById,
  listSessions,
  startSession,
  stopSession
} from '../controllers/sessionController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, listSessions);
router.get('/:id', requireAuth, getSessionById);
router.post('/start', requireAuth, startSession);
router.post('/stop', requireAuth, stopSession);

export default router;
