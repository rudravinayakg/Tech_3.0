import { Router } from 'express';
import {
  addContact,
  listContacts,
  removeContact,
  sendContactVerification,
  updateContact,
  verifyContact
} from '../controllers/contactController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, listContacts);
router.post('/', requireAuth, addContact);
router.patch('/:id', requireAuth, updateContact);
router.put('/:id', requireAuth, updateContact);
router.post('/:id/verify/send', requireAuth, sendContactVerification);
router.post('/:id/verify', requireAuth, verifyContact);
router.delete('/:id', requireAuth, removeContact);

export default router;
