export function getPaymentMethodLabel(method) {
  switch (method) {
    case 'cash':
      return 'Tiền mặt';
    case 'transfer':
      return 'Chuyển khoản';
    case 'card':
      return 'Thẻ ngân hàng';
    default:
      return method || 'Tiền mặt';
  }
}
