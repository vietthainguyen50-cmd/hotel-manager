const express = require('express');
const {
  register,
  login,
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
} = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/register', registerRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.get('/google-config', getGoogleConfig);
router.post('/google', loginRateLimiter, googleLogin);
router.post('/forgot-password', forgotPasswordRateLimiter, forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/verify-email', verifyEmail);
router.post('/send-verification', authenticateToken, emailVerificationRateLimiter, sendVerificationEmail);
router.get('/me', authenticateToken, getMe);
router.put('/profile', authenticateToken, updateProfile);
router.put('/change-password', authenticateToken, changePassword);

module.exports = router;
