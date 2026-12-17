import { Router } from 'express';
import { addContact, listContacts, removeContact } from '../controllers/contactController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.get('/', requireAuth, listContacts);
router.post('/', requireAuth, addContact);
router.delete('/:id', requireAuth, removeContact);

export default router;
