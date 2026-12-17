export function errorHandler(err, _req, res, _next) {
  console.error('[Error]', err.message || err);
  const isDbDown =
    err?.name?.includes('Mongo') ||
    err?.name === 'MongooseError' ||
    /buffering timed out|topology is closed|ECONNREFUSED/i.test(String(err?.message || ''));

  if (isDbDown) {
    return res.status(503).json({
      error: 'Database service is temporarily unavailable. Please ensure MongoDB is running and try again.'
    });
  }

  const status = err.status || 500;
  return res.status(status).json({
    error: status >= 500 && !err.status ? 'Internal server error' : err.message || 'Request failed'
  });
}
