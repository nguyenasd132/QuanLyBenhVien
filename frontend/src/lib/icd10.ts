export interface Icd10CodeItem {
  code: string;
  label: string;
  group: string;
}

export const ICD10_CATALOG: Icd10CodeItem[] = [
  { code: 'J20.9', label: 'Viêm phế quản cấp, không đặc hiệu', group: 'Hô hấp' },
  { code: 'J02.9', label: 'Viêm họng cấp, không đặc hiệu', group: 'Hô hấp' },
  { code: 'J06.9', label: 'Nhiễm khuẩn đường hô hấp trên cấp', group: 'Hô hấp' },
  { code: 'J00', label: 'Viêm mũi họng cấp (Cảm lạnh thông thường)', group: 'Hô hấp' },
  { code: 'J03.9', label: 'Viêm amidan cấp', group: 'Hô hấp' },
  { code: 'J04.0', label: 'Viêm thanh quản cấp', group: 'Hô hấp' },
  { code: 'J11.1', label: 'Cúm có biểu hiện hô hấp khác', group: 'Hô hấp' },
  { code: 'J18.9', label: 'Viêm phổi, không đặc hiệu', group: 'Hô hấp' },
  { code: 'J21.9', label: 'Viêm tiểu phế quản cấp', group: 'Hô hấp' },
  { code: 'J30.4', label: 'Viêm mũi dị ứng', group: 'Hô hấp' },
  { code: 'J32.9', label: 'Viêm xoang mạn tính', group: 'Hô hấp' },
  { code: 'J44.9', label: 'Bệnh phổi tắc nghẽn mạn tính (COPD)', group: 'Hô hấp' },
  { code: 'J45.9', label: 'Hen phế quản, không đặc hiệu', group: 'Hô hấp' },
  { code: 'I10', label: 'Tăng huyết áp vô căn (nguyên phát)', group: 'Tim mạch' },
  { code: 'I20.9', label: 'Cơn đau thắt ngực', group: 'Tim mạch' },
  { code: 'I25.9', label: 'Bệnh tim thiếu máu cục bộ mạn', group: 'Tim mạch' },
  { code: 'I49.9', label: 'Rối loạn nhịp tim', group: 'Tim mạch' },
  { code: 'E11.9', label: 'Đái tháo đường type 2 không biến chứng', group: 'Nội tiết' },
  { code: 'E78.5', label: 'Rối loạn lipid máu (Mỡ máu cao)', group: 'Nội tiết' },
  { code: 'K21.9', label: 'Trào ngược dạ dày - thực quản (GERD)', group: 'Tiêu hóa' },
  { code: 'K29.7', label: 'Viêm dạ dày, không đặc hiệu', group: 'Tiêu hóa' },
  { code: 'K25.9', label: 'Loét dạ dày', group: 'Tiêu hóa' },
  { code: 'K58.9', label: 'Hội chứng ruột kích thích', group: 'Tiêu hóa' },
  { code: 'A09', label: 'Tiêu chảy và viêm dạ dày ruột do nhiễm khuẩn', group: 'Tiêu hóa' },
  { code: 'N39.0', label: 'Nhiễm khuẩn đường tiết niệu', group: 'Tiết niệu' },
  { code: 'M54.5', label: 'Đau thắt lưng cấp', group: 'Cơ xương khớp' },
  { code: 'M13.9', label: 'Viêm khớp, không đặc hiệu', group: 'Cơ xương khớp' },
  { code: 'G43.9', label: 'Đau nửa đầu (Migraine)', group: 'Thần kinh' },
  { code: 'G47.0', label: 'Rối loạn giấc ngủ (Mất ngủ)', group: 'Thần kinh' },
  { code: 'R50.9', label: 'Sốt chưa rõ nguyên nhân', group: 'Triệu chứng' },
  { code: 'R51', label: 'Đau đầu', group: 'Triệu chứng' },
  { code: 'R42', label: 'Chóng mặt và hoa mắt', group: 'Triệu chứng' },
  { code: 'L20.9', label: 'Viêm da cơ địa', group: 'Da liễu' },
  { code: 'L50.9', label: 'Mày đay (Dị ứng da)', group: 'Da liễu' },
  { code: 'H66.9', label: 'Viêm tai giữa', group: 'Tai Mũi Họng' },
  { code: 'H10.9', label: 'Viêm kết mạc mắt cấp', group: 'Mắt' }
];

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function searchIcd10Catalog(query: string): Icd10CodeItem[] {
  const q = norm(query.trim());
  if (!q) return ICD10_CATALOG;
  return ICD10_CATALOG.filter(
    (it) => norm(it.code).includes(q) || norm(it.label).includes(q) || norm(it.group).includes(q)
  );
}
