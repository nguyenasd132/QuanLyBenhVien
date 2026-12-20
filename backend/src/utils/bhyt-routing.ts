import { env } from '../config/env';

/**
 * Tuyến KCB BHYT — Luật BHYT sửa đổi 2024 (Luật 51/2024/QH15, hiệu lực 01/7/2025), Điều 22.
 *
 * Mức hưởng thực tế = mức hưởng theo mã quyền lợi trên thẻ × tỷ lệ theo tuyến.
 *  - Đăng ký KCB ban đầu tại bệnh viện / có giấy chuyển tuyến hợp lệ / cấp cứu: 100% tỷ lệ tuyến.
 *  - Tự đến (không giấy chuyển):
 *      • Cơ sở cấp ban đầu: 100%.
 *      • Cơ sở cấp cơ bản: nội trú 100%; ngoại trú 50% (một số cơ sở trước đây là tuyến huyện được 100%
 *        — cấu hình qua BHYT_SELF_REFERRAL_OUTPATIENT_RATE).
 *      • Cơ sở cấp chuyên sâu: nội trú 40%; ngoại trú 50%.
 *  - Bệnh hiếm, bệnh hiểm nghèo cần kỹ thuật cao tại cấp chuyên sâu (BENH_HIEM): 100%.
 */
export type BhytRoutingCode = 'DANG_KY_BAN_DAU' | 'CHUYEN_TUYEN' | 'CAP_CUU' | 'TU_DEN' | 'BENH_HIEM';
export type FacilityLevel = 'BAN_DAU' | 'CO_BAN' | 'CHUYEN_SAU';

export const BHYT_ROUTING_LABELS: Record<BhytRoutingCode, string> = {
  DANG_KY_BAN_DAU: 'Đăng ký KCB ban đầu tại bệnh viện',
  CHUYEN_TUYEN: 'Có giấy chuyển tuyến',
  CAP_CUU: 'Cấp cứu',
  TU_DEN: 'Tự đến (không có giấy chuyển tuyến)',
  BENH_HIEM: 'Bệnh hiếm / hiểm nghèo cần kỹ thuật cao'
};

export const FACILITY_LEVEL_LABELS: Record<FacilityLevel, string> = {
  BAN_DAU: 'Cấp ban đầu',
  CO_BAN: 'Cấp cơ bản',
  CHUYEN_SAU: 'Cấp chuyên sâu'
};

export function hospitalLevel(): FacilityLevel {
  const raw = env.HOSPITAL_TECH_LEVEL;
  return raw === 'BAN_DAU' || raw === 'CHUYEN_SAU' ? raw : 'CO_BAN';
}

function clampRate(v: number) {
  if (!Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, Math.round(v)));
}

export interface BhytBenefitInput {
  cardRate: number;
  routing: BhytRoutingCode;
  inpatient?: boolean;
  level?: FacilityLevel;
}

export interface BhytBenefit {
  routing: BhytRoutingCode;
  routingLabel: string;
  level: FacilityLevel;
  levelLabel: string;
  cardRate: number;
  /** Tỷ lệ áp theo tuyến (0–100) */
  levelRate: number;
  /** Mức hưởng thực tế dùng để tính hóa đơn */
  effectiveRate: number;
  explanation: string;
}

export function routingLevelRate(routing: BhytRoutingCode, level: FacilityLevel, inpatient: boolean): number {
  if (routing !== 'TU_DEN') return 100;
  if (level === 'BAN_DAU') return 100;
  if (level === 'CO_BAN') return inpatient ? 100 : clampRate(env.BHYT_SELF_REFERRAL_OUTPATIENT_RATE);
  return inpatient ? 40 : 50;
}

export function computeBhytBenefit(input: BhytBenefitInput): BhytBenefit {
  const level = input.level ?? hospitalLevel();
  const cardRate = clampRate(input.cardRate);
  const inpatient = Boolean(input.inpatient);
  const levelRate = routingLevelRate(input.routing, level, inpatient);
  const effectiveRate = clampRate((cardRate * levelRate) / 100);
  const routingLabel = BHYT_ROUTING_LABELS[input.routing];
  const levelLabel = FACILITY_LEVEL_LABELS[level];
  const explanation =
    levelRate === 100
      ? `${routingLabel}: hưởng đủ ${cardRate}% theo thẻ`
      : `${routingLabel} tại cơ sở ${levelLabel.toLowerCase()} (${inpatient ? 'nội trú' : 'ngoại trú'}): ` +
        `${levelRate}% × ${cardRate}% = ${effectiveRate}%`;
  return { routing: input.routing, routingLabel, level, levelLabel, cardRate, levelRate, effectiveRate, explanation };
}

/** Thẻ có đăng ký KCB ban đầu tại chính bệnh viện? */
export function isRegisteredHere(registeredFacilityCode: string | null | undefined): boolean {
  const code = (registeredFacilityCode ?? '').trim().replace(/[^0-9]/g, '');
  return code.length > 0 && code === env.HOSPITAL_BHYT_CODE.replace(/[^0-9]/g, '');
}

/** Tuyến mặc định khi đặt lịch (chưa đối chiếu giấy tờ). */
export function defaultRouting(registeredFacilityCode: string | null | undefined): BhytRoutingCode {
  return isRegisteredHere(registeredFacilityCode) ? 'DANG_KY_BAN_DAU' : 'TU_DEN';
}

/**
 * Hạn mặc định của giấy chuyển tuyến: bệnh mạn tính dùng đến hết 31/12 năm cấp;
 * trường hợp khác 10 ngày kể từ ngày cấp (có thể sửa theo giấy thực tế).
 */
export function defaultReferralValidUntil(issuedAt: string, isChronic: boolean): string {
  if (isChronic) return `${issuedAt.slice(0, 4)}-12-31`;
  const d = new Date(`${issuedAt}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 10);
  return d.toISOString().slice(0, 10);
}
