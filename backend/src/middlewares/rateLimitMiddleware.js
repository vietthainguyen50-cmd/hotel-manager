function createRateLimiter({ windowMs, maxRequests, message }) {
  const attempts = new Map();

  return function rateLimitMiddleware(req, res, next) {
    if (process.env.NODE_ENV === 'test') {
      return next();
    }

    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const entry = attempts.get(ip);

    if (!entry || now > entry.resetAt) {
      if (attempts.size > 1000) {
        for (const [key, val] of attempts) {
          if (now > val.resetAt) attempts.delete(key);
        }
      }
      attempts.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({ message });
    }

    return next();
  };
}

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

const registerRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 10,
  message: 'Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ.',
});

const chatRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 20,
  message: 'Bạn đã gửi quá nhiều tin nhắn liên tiếp. Vui lòng chờ vài phút rồi thử lại nhé.',
});

const forgotPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  message: 'Bạn đã yêu cầu đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

const emailVerificationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  message: 'Bạn đã yêu cầu gửi email xác minh quá nhiều lần. Vui lòng thử lại sau 15 phút.',
});

module.exports = {
  createRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  chatRateLimiter,
  forgotPasswordRateLimiter,
  emailVerificationRateLimiter,
};
