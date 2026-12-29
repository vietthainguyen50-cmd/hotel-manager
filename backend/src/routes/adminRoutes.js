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
  updateRoomHousekeeping,
  createRoom,
  updateRoom,
  deleteRoom,
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
  listAuditLogs,
  listVouchers,
  createVoucher,
  updateVoucher,
  deleteVoucher,
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
  simulateBookingWebhook,
  getEmailStatus,
  sendAdminTestEmail,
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
router.post('/bookings/:id/simulate-webhook', authorizeRoles('admin', 'staff'), simulateBookingWebhook);

router.get('/rooms', authorizeRoles('admin', 'staff'), listAllRooms);
router.patch('/rooms/:id/status', authorizeRoles('admin', 'staff'), updateRoomStatus);
router.patch('/rooms/:id/housekeeping', authorizeRoles('admin', 'staff'), updateRoomHousekeeping);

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

// Nhat ky he thong (chi admin)
router.get('/audit-logs', authorizeRoles('admin'), listAuditLogs);

// Quan ly ma giam gia & quy tac gia dong (chi admin)
router.get('/vouchers', authorizeRoles('admin'), listVouchers);
router.post('/vouchers', authorizeRoles('admin'), createVoucher);
router.put('/vouchers/:id', authorizeRoles('admin'), updateVoucher);
router.delete('/vouchers/:id', authorizeRoles('admin'), deleteVoucher);

router.get('/pricing-rules', authorizeRoles('admin'), listPricingRules);
router.post('/pricing-rules', authorizeRoles('admin'), createPricingRule);
router.put('/pricing-rules/:id', authorizeRoles('admin'), updatePricingRule);
router.delete('/pricing-rules/:id', authorizeRoles('admin'), deletePricingRule);

// Cau hinh & kiem tra email SMTP (chi admin)
router.get('/email/status', authorizeRoles('admin'), getEmailStatus);
router.post('/email/test', authorizeRoles('admin'), sendAdminTestEmail);

module.exports = router;
