const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const attempts = new Map();

const keyOf = (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase().trim()}`;

const recent = (key) => {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length) attempts.set(key, list); else attempts.delete(key);
  return list;
};

const loginLimiter = (req, res, next) => {
  const list = recent(keyOf(req));
  if (list.length >= MAX_FAILURES) {
    const retryAfter = Math.ceil((WINDOW_MS - (Date.now() - list[0])) / 1000);
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ error: `Demasiados intentos fallidos. Intenta de nuevo en ${Math.ceil(retryAfter / 60)} minuto(s).` });
  }
  next();
};

const registerFailure = (req) => {
  const key = keyOf(req);
  attempts.set(key, [...recent(key), Date.now()]);
};

const clearFailures = (req) => attempts.delete(keyOf(req));

const resetAll = () => attempts.clear();

module.exports = { loginLimiter, registerFailure, clearFailures, resetAll };
