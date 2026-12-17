import { Router } from 'express';
import { notifyEmergencyContacts, triggerEmergencySOS } from '../controllers/emergencyController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.post('/notify', requireAuth, notifyEmergencyContacts);
router.post('/sos', requireAuth, triggerEmergencySOS);

export default router;
