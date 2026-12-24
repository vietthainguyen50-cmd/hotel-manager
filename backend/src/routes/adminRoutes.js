const express = require('express');
const {
  getStats,
  exportReportCsv,
  listAllBookings,
  createWalkInBooking,
  updateBookingStatus,
  listBookingPayments,
  recordBookingPayment,
  updateBookingPayment,
  listBookingCharges,
  addBookingCharge,
  deleteBookingCharge,
  modifyBooking,
  listAllRooms,
  updateRoomStatus,
  createRoom,
  updateRoom,
  deleteRoom,
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
} = require('../controllers/adminController');
const {
  createRoomType,
  updateRoomType,
  deleteRoomType,
} = require('../controllers/roomController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

router.use(authenticateToken);

// Tong quan & Quan ly don dat phong + Trang thai phong (admin & staff)
router.get('/stats', authorizeRoles('admin'), getStats);
router.get('/reports/export', authorizeRoles('admin'), exportReportCsv);
router.get('/bookings', authorizeRoles('admin', 'staff'), listAllBookings);
router.post('/bookings/walk-in', authorizeRoles('admin', 'staff'), createWalkInBooking);
router.patch('/bookings/:id/status', authorizeRoles('admin', 'staff'), updateBookingStatus);
router.patch('/bookings/:id/payment', authorizeRoles('admin', 'staff'), updateBookingPayment);
router.get('/bookings/:id/payments', authorizeRoles('admin', 'staff'), listBookingPayments);
router.post('/bookings/:id/payments', authorizeRoles('admin', 'staff'), recordBookingPayment);
router.get('/bookings/:id/charges', authorizeRoles('admin', 'staff'), listBookingCharges);
router.post('/bookings/:id/charges', authorizeRoles('admin', 'staff'), addBookingCharge);
router.delete('/bookings/:id/charges/:chargeId', authorizeRoles('admin', 'staff'), deleteBookingCharge);
router.patch('/bookings/:id/modify', authorizeRoles('admin', 'staff'), modifyBooking);

router.get('/rooms', authorizeRoles('admin', 'staff'), listAllRooms);
router.patch('/rooms/:id/status', authorizeRoles('admin', 'staff'), updateRoomStatus);

// Them / Sua / Xoa Phong & Loai phong (chi admin)
router.post('/rooms', authorizeRoles('admin'), createRoom);
router.put('/rooms/:id', authorizeRoles('admin'), updateRoom);
router.delete('/rooms/:id', authorizeRoles('admin'), deleteRoom);

router.post('/room-types', authorizeRoles('admin'), createRoomType);
router.put('/room-types/:id', authorizeRoles('admin'), updateRoomType);
router.delete('/room-types/:id', authorizeRoles('admin'), deleteRoomType);

// Quan ly nguoi dung (chi admin)
router.get('/users', authorizeRoles('admin'), listUsers);
router.post('/users', authorizeRoles('admin'), createUser);
router.patch('/users/:id/role', authorizeRoles('admin'), updateUserRole);
router.patch('/users/:id/status', authorizeRoles('admin'), updateUserStatus);

module.exports = router;
