const express = require('express');
const { chatWithAssistant } = require('../controllers/chatController');
const { chatRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/', chatRateLimiter, chatWithAssistant);

module.exports = router;
