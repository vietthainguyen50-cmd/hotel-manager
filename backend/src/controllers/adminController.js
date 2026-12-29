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
  updateRoomHousekeeping,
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
const { listAuditLogs } = require('./admin/auditController');
const {
  listVouchers,
  createVoucher,
  updateVoucher,
  deleteVoucher,
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
} = require('./admin/pricingController');
const { simulateBookingWebhook } = require('./webhookController');
const { getEmailStatus, sendAdminTestEmail } = require('./admin/emailAdminController');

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
};
