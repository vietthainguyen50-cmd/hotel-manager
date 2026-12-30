const express = require('express');
const {
  quotePricing,
  validateVoucherPublic,
} = require('../controllers/admin/pricingController');
const { getVietQrConfig } = require('../controllers/webhookController');
const { optionalAuthenticateToken } = require('../middlewares/authMiddleware');
const { voucherValidateRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/pricing/quote', optionalAuthenticateToken, quotePricing);
router.post('/vouchers/validate', voucherValidateRateLimiter, optionalAuthenticateToken, validateVoucherPublic);
router.get('/payments/vietqr-config', getVietQrConfig);

module.exports = router;
