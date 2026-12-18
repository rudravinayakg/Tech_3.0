import { Router } from 'express';
import {
  createReport,
  downloadIncidentPdf,
  getIncidentDetail,
  listIncidents,
  updateIncidentStatus
} from '../controllers/reportController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, listIncidents);
router.post('/', requireAuth, createReport);
router.get('/:id', requireAuth, getIncidentDetail);
router.patch('/:id', requireAuth, updateIncidentStatus);
router.get('/:id/pdf', requireAuth, downloadIncidentPdf);

export default router;
