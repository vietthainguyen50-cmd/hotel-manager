const { getStats, exportReportCsv } = require('./admin/statsController');
const {
  listAllBookings,
  createWalkInBooking,
  updateBookingStatus,
  modifyBooking,
} = require('./admin/adminBookingController');
const {
  listBookingPayments,
  recordBookingPayment,
  updateBookingPayment,
} = require('./admin/paymentController');
const {
  listBookingCharges,
  addBookingCharge,
  deleteBookingCharge,
} = require('./admin/chargeController');
const {
  listAllRooms,
  updateRoomStatus,
  createRoom,
  updateRoom,
  deleteRoom,
} = require('./admin/adminRoomController');
const {
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
} = require('./admin/userController');

module.exports = {
  getStats,
  exportReportCsv,
  listAllBookings,
  createWalkInBooking,
  updateBookingStatus,
  modifyBooking,
  listBookingPayments,
  recordBookingPayment,
  updateBookingPayment,
  listBookingCharges,
  addBookingCharge,
  deleteBookingCharge,
  listAllRooms,
  updateRoomStatus,
  createRoom,
  updateRoom,
  deleteRoom,
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
};
