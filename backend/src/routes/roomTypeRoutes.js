const express = require('express');
const {
  listRoomTypes,
  createRoomType,
  updateRoomType,
  deleteRoomType,
} = require('../controllers/roomController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/', listRoomTypes);
router.post('/', authenticateToken, authorizeRoles('admin'), createRoomType);
router.put('/:id', authenticateToken, authorizeRoles('admin'), updateRoomType);
router.delete('/:id', authenticateToken, authorizeRoles('admin'), deleteRoomType);

module.exports = router;
