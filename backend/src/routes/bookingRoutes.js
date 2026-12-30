const express = require('express');
const {
  createBooking,
  getMyBookings,
  cancelBooking,
} = require('../controllers/bookingController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { bookingCreateRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.use(authenticateToken);

router.post('/', bookingCreateRateLimiter, createBooking);
router.get('/my', getMyBookings);
router.patch('/:id/cancel', cancelBooking);

module.exports = router;
