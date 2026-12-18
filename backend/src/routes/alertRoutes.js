import { Router } from 'express';
import { acknowledgeAlert, getAlerts } from '../controllers/alertController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, getAlerts);
router.patch('/:id/acknowledge', requireAuth, acknowledgeAlert);
router.post('/:id/acknowledge', requireAuth, acknowledgeAlert);

export default router;
