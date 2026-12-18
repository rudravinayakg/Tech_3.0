import jwt from 'jsonwebtoken';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (
    process.env.NODE_ENV === 'production' &&
    (!secret || secret === 'replace-with-strong-secret-in-production' || secret.length < 16)
  ) {
    throw new Error('Production startup requires a strong JWT_SECRET environment variable (16+ characters).');
  }
  return secret || 'dev-hackathon-coercion-shield-secret';
}

export function signToken(user) {
  return jwt.sign(
    { id: String(user.id || user._id), email: user.email, name: user.name },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }
  const token = header.slice(7).trim();
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}
