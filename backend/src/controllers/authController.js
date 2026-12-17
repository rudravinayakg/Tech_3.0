import bcrypt from 'bcryptjs';
import { dataStore } from '../services/dataStore.js';
import { signToken } from '../middleware/authMiddleware.js';

export async function register(req, res, next) {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await dataStore.findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await dataStore.createUser({ name, email, passwordHash, phone });
    const token = signToken(user);

    return res.status(201).json({
      token,
      user: {
        id: String(user.id || user._id),
        name: user.name,
        email: user.email,
        phone: user.phone || ''
      }
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required.' });
    }

    const user = await dataStore.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: {
        id: String(user.id || user._id),
        name: user.name,
        email: user.email,
        phone: user.phone || ''
      }
    });
  } catch (err) {
    return next(err);
  }
}
