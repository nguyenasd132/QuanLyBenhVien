/**
 * Hỗ trợ tìm kiếm mờ tiếng Việt không dấu (mã bệnh nhân, họ tên, viết tắt, lỗi gõ/đảo ký tự, SĐT/CCCD/BHYT).
 */

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
  reason: string;
}

export interface FuzzyPatientCandidate {
  patientCode?: string | null;
  fullName?: string | null;
  phone?: string | null;
  nationalId?: string | null;
  insuranceNumber?: string | null;
  email?: string | null;
}

export interface FuzzyBedCandidate {
  bedNumber?: string | null;
  roomCode?: string | null;
  roomName?: string | null;
  departmentName?: string | null;
  currentPatient?: FuzzyPatientCandidate | null;
}

export function normalizeVietnamese(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactText(input: string | null | undefined): string {
  return normalizeVietnamese(input).replace(/\s+/g, '');
}

/** Khoảng cách Damerau-Levenshtein (cho phép đảo 2 ký tự liền kề tính là 1 thao tác). */
export function damerauDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

export function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (needle[i] === haystack[j]) i += 1;
  }
  return i === needle.length;
}

export function fuzzyMatchPatient(
  candidate: FuzzyPatientCandidate | null | undefined,
  rawQuery: string | null | undefined
): FuzzyMatchResult {
  const qNorm = normalizeVietnamese(rawQuery);
  const qCompact = compactText(rawQuery);

  if (!qNorm && !qCompact) {
    return { matched: true, score: 1, reason: '' };
  }
  if (!candidate) {
    return { matched: false, score: 0, reason: '' };
  }

  const codeNorm = normalizeVietnamese(candidate.patientCode);
  const codeCompact = compactText(candidate.patientCode);

  if (codeCompact && qCompact) {
    if (codeCompact === qCompact) {
      return { matched: true, score: 120, reason: 'Khớp mã BN' };
    }
    if (codeCompact.includes(qCompact) || (qNorm && codeNorm.includes(qNorm))) {
      return { matched: true, score: 105, reason: 'Khớp mã BN' };
    }
  }

  // SĐT / CCCD / BHYT / Email
  const idFields = [candidate.phone, candidate.nationalId, candidate.insuranceNumber, candidate.email];
  for (const field of idFields) {
    const fNorm = normalizeVietnamese(field);
    const fCompact = compactText(field);
    if (
      (qCompact.length >= 2 && fCompact.includes(qCompact)) ||
      (qNorm.length >= 2 && fNorm.includes(qNorm))
    ) {
      return { matched: true, score: 100, reason: 'Khớp SĐT / giấy tờ' };
    }
  }

  const nameNorm = normalizeVietnamese(candidate.fullName);
  const nameCompact = compactText(candidate.fullName);
  const nameTokens = nameNorm ? nameNorm.split(' ').filter(Boolean) : [];
  const qTokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];

  if (!nameNorm) {
    return { matched: false, score: 0, reason: '' };
  }

  if (nameNorm.includes(qNorm) || (qCompact.length >= 3 && nameCompact.includes(qCompact))) {
    return { matched: true, score: 95, reason: 'Khớp tên' };
  }

  // Mọi từ khóa trong truy vấn khớp tiền tố / chứa trong các từ của tên
  if (
    qTokens.length > 0 &&
    qTokens.every((qt) => nameTokens.some((nt) => nt.startsWith(qt) || (qt.length >= 2 && nt.includes(qt))))
  ) {
    return { matched: true, score: 92, reason: 'Khớp tên' };
  }

  // Viết tắt đầu từ (VD: phn -> Phạm Hoàng Nam)
  const initials = nameTokens.map((t) => t[0]).join('');
  if (qCompact.length >= 2 && initials && initials.includes(qCompact)) {
    return { matched: true, score: 85, reason: 'Khớp viết tắt' };
  }

  // Khớp mờ theo từng từ bằng khoảng cách Damerau-Levenshtein (VD: hoang nma -> nam, minh anhh -> anh)
  if (qTokens.length > 0) {
    const allTokensFuzzyMatched = qTokens.every((qt) => {
      if (nameTokens.some((nt) => nt.startsWith(qt) || (qt.length >= 2 && nt.includes(qt)))) {
        return true;
      }
      const allowFuzzy = qt.length >= 4 || (qTokens.length >= 2 && qt.length >= 3);
      if (!allowFuzzy) return false;
      return nameTokens.some((nt) => {
        if (Math.abs(nt.length - qt.length) > 1) return false;
        return damerauDistance(qt, nt) <= 1;
      });
    });

    if (allTokensFuzzyMatched) {
      return { matched: true, score: 82, reason: 'Gần đúng' };
    }
  }

  // Chuỗi con theo thứ tự ký tự (subsequence)
  if (qCompact.length >= 3 && isSubsequence(qCompact, nameCompact)) {
    return { matched: true, score: 65, reason: 'Gần đúng' };
  }

  return { matched: false, score: 0, reason: '' };
}

export function fuzzyMatchBed(
  bed: FuzzyBedCandidate,
  rawQuery: string | null | undefined
): FuzzyMatchResult {
  const qNorm = normalizeVietnamese(rawQuery);
  const qCompact = compactText(rawQuery);

  if (!qNorm && !qCompact) {
    return { matched: true, score: 1, reason: '' };
  }

  const locationFields = [bed.bedNumber, bed.roomCode, bed.roomName, bed.departmentName];
  for (const field of locationFields) {
    const fNorm = normalizeVietnamese(field);
    const fCompact = compactText(field);
    if ((qNorm && fNorm.includes(qNorm)) || (qCompact && fCompact.includes(qCompact))) {
      return { matched: true, score: 110, reason: 'Khớp giường / phòng' };
    }
  }

  if (bed.currentPatient) {
    return fuzzyMatchPatient(bed.currentPatient, rawQuery);
  }

  return { matched: false, score: 0, reason: '' };
}
