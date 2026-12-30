const express = require('express');
const { handlePaymentWebhook } = require('../controllers/webhookController');
const { webhookRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/payment', webhookRateLimiter, handlePaymentWebhook);

module.exports = router;
