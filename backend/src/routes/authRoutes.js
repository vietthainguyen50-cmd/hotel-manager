const express = require('express');
const {
  register,
  login,
  logout,
  getGoogleConfig,
  googleLogin,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  sendVerificationEmail,
  verifyEmail,
} = require('../controllers/authController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const {
  loginRateLimiter,
  registerRateLimiter,
  forgotPasswordRateLimiter,
  emailVerificationRateLimiter,
  resetPasswordRateLimiter,
  verifyEmailRateLimiter,
} = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/register', registerRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.post('/logout', authenticateToken, logout);
router.get('/google-config', getGoogleConfig);
router.post('/google', loginRateLimiter, googleLogin);
router.post('/forgot-password', forgotPasswordRateLimiter, forgotPassword);
router.post('/reset-password', resetPasswordRateLimiter, resetPassword);
router.post('/verify-email', verifyEmailRateLimiter, verifyEmail);
router.post('/send-verification', authenticateToken, emailVerificationRateLimiter, sendVerificationEmail);
router.get('/me', authenticateToken, getMe);
router.put('/profile', authenticateToken, updateProfile);
router.put('/change-password', authenticateToken, changePassword);

module.exports = router;
