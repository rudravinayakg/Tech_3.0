import { Router } from 'express';
import { notifyEmergencyContacts } from '../controllers/emergencyController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.post('/notify', requireAuth, notifyEmergencyContacts);

export default router;
