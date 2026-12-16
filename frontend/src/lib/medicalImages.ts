/**
 * Mapping helper for open-access (CC0 / CC-BY) hospital & specialty visuals
 * stored under `frontend/public/departments/`.
 */
export interface SpecialtyVisualItem {
  key: string;
  label: string;
  subtitle: string;
  imageUrl: string;
}

export const HOSPITAL_HERO_IMAGE = '/departments/hospital-hero.jpg';

export const SPECIALTY_VISUALS: SpecialtyVisualItem[] = [
  {
    key: 'noi',
    label: 'Nội tổng quát',
    subtitle: 'Khám tổng quát & bệnh mạn tính',
    imageUrl: '/departments/noi-tong-quat.jpg',
  },
  {
    key: 'tim-mach',
    label: 'Tim mạch',
    subtitle: 'Siêu âm tim, ECG & huyết áp',
    imageUrl: '/departments/tim-mach.png',
  },
  {
    key: 'ngoai',
    label: 'Ngoại khoa',
    subtitle: 'Phẫu thuật & chấn thương chỉnh hình',
    imageUrl: '/departments/ngoai-khoa.jpg',
  },
  {
    key: 'san-nhi',
    label: 'Sản & Nhi',
    subtitle: 'Chăm sóc thai sản & siêu âm 4D',
    imageUrl: '/departments/san-nhi.jpg',
  },
  {
    key: 'nhi',
    label: 'Nhi khoa',
    subtitle: 'Khám nhi & tiêm chủng an toàn',
    imageUrl: '/departments/nhi-khoa.jpg',
  },
  {
    key: 'da-lieu',
    label: 'Da liễu',
    subtitle: 'Soi da & điều trị da liễu',
    imageUrl: '/departments/da-lieu.jpg',
  },
  {
    key: 'cdha',
    label: 'Chẩn đoán hình ảnh',
    subtitle: 'CT 64 lát, MRI 1.5T, X-Quang số',
    imageUrl: '/departments/chan-doan-hinh-anh.jpg',
  },
];

export function getDepartmentImageUrl(departmentName?: string): string {
  const lower = (departmentName || '').toLowerCase();
  if (lower.includes('tim')) return '/departments/tim-mach.png';
  if (lower.includes('ngoại')) return '/departments/ngoai-khoa.jpg';
  if (lower.includes('sản')) return '/departments/san-nhi.jpg';
  if (lower.includes('nhi')) return '/departments/nhi-khoa.jpg';
  if (lower.includes('da liễu')) return '/departments/da-lieu.jpg';
  if (lower.includes('hình ảnh') || lower.includes('cđha')) return '/departments/chan-doan-hinh-anh.jpg';
  if (lower.includes('nội')) return '/departments/noi-tong-quat.jpg';
  return '/departments/hospital-hero.jpg';
}
