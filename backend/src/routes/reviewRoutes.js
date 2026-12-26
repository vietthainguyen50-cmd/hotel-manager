const express = require('express');
const {
  listReviews,
  createReview,
  deleteReview,
} = require('../controllers/reviewController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/', listReviews);
router.post('/', authenticateToken, createReview);
router.delete('/:id', authenticateToken, authorizeRoles('admin'), deleteReview);

module.exports = router;
