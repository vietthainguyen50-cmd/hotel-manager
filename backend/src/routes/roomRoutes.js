const express = require('express');
const {
  listRoomTypes,
  listRooms,
  getRoomById,
} = require('../controllers/roomController');

const router = express.Router();

router.get('/types', listRoomTypes);
router.get('/', listRooms);
router.get('/:id', getRoomById);

module.exports = router;
