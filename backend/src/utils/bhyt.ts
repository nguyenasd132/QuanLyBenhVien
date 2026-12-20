export interface BhytVerificationResult {
  valid: boolean;
  cardNumber: string;
  coverageRate: number;
  benefitGroup: string;
  registeredFacility: string;
  /** Hạn thẻ lấy từ hồ sơ bệnh nhân / thẻ khai báo (YYYY-MM-DD); null khi chưa khai báo */
  validFrom: string | null;
  validTo: string | null;
  /** true khi hồ sơ chưa có hạn thẻ — cần đối chiếu thẻ tại quầy tiếp đón */
  expiryUnknown: boolean;
  message: string;
}

export interface BhytValidityInput {
  validFrom?: Date | string | null;
  validTo?: Date | string | null;
  /** Thời điểm kiểm tra (mặc định: hôm nay theo giờ Việt Nam) */
  at?: Date | string;
}

function toDateString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const trimmed = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function vnToday(at?: Date | string): string {
  if (typeof at === 'string') return at.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(at ?? new Date());
}

const fmtVi = (d: string) => d.split('-').reverse().join('/');

/**
 * Xác thực & tính mức hưởng BHYT từ mã thẻ 15 ký tự (chuẩn QĐ 1351/QĐ-BHXH) hoặc mã BHXH 10 số.
 * - Mã quyền lợi 1, 2: Hưởng 100% chi phí thuộc phạm vi BHYT.
 * - Mã quyền lợi 3: Hưởng 95%.
 * - Mã quyền lợi 4, 5 hoặc mã 10 số tiêu chuẩn: Hưởng 80%.
 *
 * Hạn thẻ lấy từ hồ sơ bệnh nhân (insuranceValidFrom/To). Thẻ chưa đến hạn hoặc đã hết hạn
 * thì không được hưởng. Hồ sơ chưa khai báo hạn thẻ vẫn tạm chấp nhận nhưng đánh dấu
 * `expiryUnknown` để quầy tiếp đón đối chiếu thẻ thật.
 */
export function verifyBhytCard(
  rawCardNumber: string,
  validity: BhytValidityInput = {}
): BhytVerificationResult {
  const normalized = rawCardNumber.trim().toUpperCase().replace(/[\s-]+/g, '');
  const registeredFacility = 'Bệnh viện Đa khoa An Tâm (Đúng tuyến)';
  const validFrom = toDateString(validity.validFrom);
  const validTo = toDateString(validity.validTo);
  const today = vnToday(validity.at);

  let rate = 0;
  let benefitGroup = 'Không xác định';
  const fullCodeMatch = normalized.match(/^([A-Z]{2})([1-5])([0-9]{10,12})$/);
  if (fullCodeMatch) {
    const [, prefix, benefitDigit] = fullCodeMatch;
    rate = benefitDigit === '1' || benefitDigit === '2' ? 100 : benefitDigit === '3' ? 95 : 80;
    benefitGroup = `Đối tượng ${prefix} • Mã quyền lợi ${benefitDigit} (${rate}%)`;
  } else if (/^[0-9]{10}$/.test(normalized)) {
    rate = 80;
    benefitGroup = 'Mã số BHXH 10 ký tự • Mức hưởng phổ thông (80%)';
  } else {
    return {
      valid: false,
      cardNumber: normalized,
      coverageRate: 0,
      benefitGroup,
      registeredFacility,
      validFrom,
      validTo,
      expiryUnknown: !validTo,
      message:
        'Mã thẻ BHYT không hợp lệ. Vui lòng nhập mã thẻ 15 ký tự (VD: GD4791234567890) hoặc mã BHXH 10 chữ số.'
    };
  }

  if (validFrom && validTo && validFrom > validTo) {
    return {
      valid: false,
      cardNumber: normalized,
      coverageRate: 0,
      benefitGroup,
      registeredFacility,
      validFrom,
      validTo,
      expiryUnknown: false,
      message: 'Hạn thẻ BHYT không hợp lệ: ngày bắt đầu sau ngày hết hạn.'
    };
  }
  if (validFrom && today < validFrom) {
    return {
      valid: false,
      cardNumber: normalized,
      coverageRate: 0,
      benefitGroup,
      registeredFacility,
      validFrom,
      validTo,
      expiryUnknown: false,
      message: `Thẻ BHYT chưa đến hạn sử dụng (có giá trị từ ${fmtVi(validFrom)}).`
    };
  }
  if (validTo && today > validTo) {
    return {
      valid: false,
      cardNumber: normalized,
      coverageRate: 0,
      benefitGroup,
      registeredFacility,
      validFrom,
      validTo,
      expiryUnknown: false,
      message: `Thẻ BHYT đã hết hạn ngày ${fmtVi(validTo)}. Vui lòng gia hạn thẻ hoặc khám dịch vụ.`
    };
  }

  const scope = 'chi phí trong danh mục BHYT (theo giá BHYT)';
  const base =
    normalized.length === 10
      ? `Mã thẻ BHYT / BHXH hợp lệ — được quỹ BHYT chi trả ${rate}% ${scope}.`
      : `Thẻ BHYT hợp lệ — được quỹ BHYT chi trả ${rate}% ${scope}.`;
  return {
    valid: true,
    cardNumber: normalized,
    coverageRate: rate,
    benefitGroup,
    registeredFacility,
    validFrom,
    validTo,
    expiryUnknown: !validTo,
    message: validTo
      ? `${base} Hạn thẻ đến ${fmtVi(validTo)}.`
      : `${base} Hồ sơ chưa có hạn thẻ, cần đối chiếu thẻ tại quầy tiếp đón.`
  };
}
