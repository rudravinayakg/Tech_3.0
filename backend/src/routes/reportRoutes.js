import { Router } from 'express';
import { createReport, listIncidents } from '../controllers/reportController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, listIncidents);
router.post('/', requireAuth, createReport);

export default router;
