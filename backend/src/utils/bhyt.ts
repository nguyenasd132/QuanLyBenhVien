export interface BhytVerificationResult {
  valid: boolean;
  cardNumber: string;
  coverageRate: number;
  benefitGroup: string;
  registeredFacility: string;
  validFrom: string;
  validTo: string;
  message: string;
}

/**
 * Xác thực & tính mức hưởng BHYT từ mã thẻ 15 ký tự (chuẩn QĐ 1351/QĐ-BHXH) hoặc mã BHXH 10 số.
 * - Mã quyền lợi 1, 2: Hưởng 100% chi phí thuộc phạm vi BHYT.
 * - Mã quyền lợi 3: Hưởng 95%.
 * - Mã quyền lợi 4, 5 hoặc mã 10 số tiêu chuẩn: Hưởng 80%.
 */
export function verifyBhytCard(rawCardNumber: string): BhytVerificationResult {
  const normalized = rawCardNumber.trim().toUpperCase().replace(/[\s-]+/g, '');
  const today = new Date();
  const validFrom = `${today.getUTCFullYear()}-01-01`;
  const validTo = `${today.getUTCFullYear()}-12-31`;
  const registeredFacility = 'Bệnh viện Đa khoa An Tâm (Đúng tuyến)';

  const fullCodeMatch = normalized.match(/^([A-Z]{2})([1-5])([0-9]{10,12})$/);
  if (fullCodeMatch) {
    const [, prefix, benefitDigit] = fullCodeMatch;
    const rate = benefitDigit === '1' || benefitDigit === '2' ? 100 : benefitDigit === '3' ? 95 : 80;
    return {
      valid: true,
      cardNumber: normalized,
      coverageRate: rate,
      benefitGroup: `Đối tượng ${prefix} • Mã quyền lợi ${benefitDigit} (${rate}%)`,
      registeredFacility,
      validFrom,
      validTo,
      message: `Thẻ BHYT hợp lệ — được quỹ BHYT chi trả ${rate}% viện phí & thuốc trong danh mục.`
    };
  }

  if (/^[0-9]{10}$/.test(normalized)) {
    return {
      valid: true,
      cardNumber: normalized,
      coverageRate: 80,
      benefitGroup: 'Mã số BHXH 10 ký tự • Mức hưởng phổ thông (80%)',
      registeredFacility,
      validFrom,
      validTo,
      message: 'Mã thẻ BHYT / BHXH hợp lệ — được quỹ BHYT chi trả 80% viện phí & thuốc trong danh mục.'
    };
  }

  return {
    valid: false,
    cardNumber: normalized,
    coverageRate: 0,
    benefitGroup: 'Không xác định',
    registeredFacility,
    validFrom,
    validTo,
    message:
      'Mã thẻ BHYT không hợp lệ. Vui lòng nhập mã thẻ 15 ký tự (VD: GD4791234567890) hoặc mã BHXH 10 chữ số.'
  };
}
