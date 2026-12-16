import type { ImagingModality, PacsTemplateScope } from '@/types';

export interface PacsReportTemplate {
  code: string;
  name: string;
  modality: ImagingModality;
  scope: PacsTemplateScope;
  descriptionHtml: string;
  conclusion: string;
  recommendation: string;
}

export interface PeerDoctorReading {
  id: string;
  doctorName: string;
  specialty: string;
  readAt: string;
  descriptionHtml: string;
  conclusion: string;
  recommendation: string;
}

export const PACS_REPORT_TEMPLATES: PacsReportTemplate[] = [
  // X-Quang (DX)
  {
    code: '0-129',
    name: '0-129 — X-Quang khớp gối thẳng, nghiêng (Bình thường)',
    modality: 'XRAY',
    scope: 'TEMPLATE',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp X-Quang kỹ thuật số khớp gối hai tư thế thẳng và nghiêng.</p>' +
      '<ul>' +
      '<li>Trục khớp gối cân đối, không thấy hình ảnh trật hay bán trật khớp.</li>' +
      '<li>Khe khớp đùi - chày và đùi - bánh chè bình thường, không hẹp khe khớp.</li>' +
      '<li>Không thấy đường gãy xương, không thấy hình ảnh tiêu xương hay đặc xương dưới sụn.</li>' +
      '<li>Phần mềm quanh khớp không thấy sưng nề hay vôi hóa bất thường.</li>' +
      '</ul>',
    conclusion: 'Hiện tại chưa phát hiện tổn thương xương khớp gối trên phim X-Quang.',
    recommendation: 'Kết hợp khám lâm sàng; cân nhắc chụp MRI khớp gối nếu nghi ngờ tổn thương dây chằng hoặc sụn chêm.',
  },
  {
    code: 'XQ-001',
    name: 'XQ-001 — X-Quang ngực thẳng (Bình thường)',
    modality: 'XRAY',
    scope: 'TEMPLATE',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp X-Quang ngực thẳng số hóa (tư thế PA đứng).</p>' +
      '<ul>' +
      '<li>Nhu mô hai phổi sáng đều, không thấy hình ảnh đông đặc, nốt mờ hay tổn thương kẽ.</li>' +
      '<li>Hai rốn phổi gọn, mạch máu phổi phân bố bình thường.</li>' +
      '<li>Góc sườn hoành hai bên nhọn, không thấy tràn dịch hay tràn khí màng phổi.</li>' +
      '<li>Bóng tim không to (chỉ số tim/ngực &lt; 0.5), trung thất cân đối.</li>' +
      '<li>Khung xương lồng ngực và mô mềm thành ngực bình thường.</li>' +
      '</ul>',
    conclusion: 'Hình ảnh tim phổi bình thường trên phim X-Quang ngực thẳng.',
    recommendation: 'Theo dõi sức khỏe định kỳ.',
  },
  {
    code: 'XQ-002',
    name: 'XQ-002 — X-Quang ngực (Viêm phổi thùy dưới phải)',
    modality: 'XRAY',
    scope: 'ORDER',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp X-Quang ngực thẳng số hóa.</p>' +
      '<ul>' +
      '<li>Đám mờ không đồng nhất vùng đáy phổi phải, bờ không rõ, có hình ảnh khí phế quản đồ.</li>' +
      '<li>Phổi trái sáng bình thường, chưa thấy tổn thương khu trú.</li>' +
      '<li>Góc sườn hoành hai bên còn sáng, không thấy tràn dịch màng phổi lượng nhiều.</li>' +
      '<li>Bóng tim và trung thất trong giới hạn bình thường.</li>' +
      '</ul>',
    conclusion: 'Hình ảnh mờ đông đặc đáy phổi phải, theo dõi viêm phổi thùy.',
    recommendation: 'Đối chiếu lâm sàng, xét nghiệm công thức máu/CRP và chụp lại X-Quang kiểm tra sau điều trị 7–10 ngày.',
  },
  {
    code: 'XQ-003',
    name: 'XQ-003 — X-Quang cột sống thắt lưng (Thoái hóa)',
    modality: 'XRAY',
    scope: 'PERSONAL',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp X-Quang cột sống thắt lưng thẳng - nghiêng.</p>' +
      '<ul>' +
      '<li>Giảm đường cong sinh lý cột sống thắt lưng, không thấy trượt đốt sống.</li>' +
      '<li>Hình ảnh gai xương nhỏ bờ trước thân đốt sống L4–L5, đặc xương dưới sụn nhẹ.</li>' +
      '<li>Hẹp nhẹ khe đĩa đệm L4–L5.</li>' +
      '</ul>',
    conclusion: 'Thoái hóa cột sống thắt lưng, hẹp nhẹ khe đĩa đệm L4–L5.',
    recommendation: 'Kết hợp vật lý trị liệu; cân nhắc chụp MRI cột sống thắt lưng nếu có dấu hiệu chèn ép rễ thần kinh.',
  },

  // CT Scan
  {
    code: 'CT-001',
    name: 'CT-001 — CT lồng ngực 64 lát (Bình thường)',
    modality: 'CT',
    scope: 'TEMPLATE',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp cắt lớp vi tính lồng ngực không tiêm thuốc cản quang, lát cắt dày 1.25 mm, tái tạo cửa sổ phổi &amp; trung thất.</p>' +
      '<ul>' +
      '<li>Nhu mô hai phổi thông khí đều, không thấy khối u, nốt mờ hay tổn thương đông đặc.</li>' +
      '<li>Cây khí - phế quản thông thoáng, thành phế quản không dày.</li>' +
      '<li>Khoang màng phổi hai bên không có dịch, không có khí.</li>' +
      '<li>Trung thất cân đối, không thấy hạch lớn bất thường (&lt; 10 mm).</li>' +
      '<li>Tim và các mạch máu lớn khẩu kính bình thường.</li>' +
      '</ul>',
    conclusion: 'Hiện tại chưa phát hiện bất thường nhu mô phổi và trung thất trên phim CT lồng ngực.',
    recommendation: 'Khám định kỳ theo chỉ định bác sĩ lâm sàng.',
  },
  {
    code: 'CT-002',
    name: 'CT-002 — CT lồng ngực (Nốt mờ đơn độc thùy trên)',
    modality: 'CT',
    scope: 'ORDER',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp HRCT lồng ngực 64 lát cắt.</p>' +
      '<ul>' +
      '<li>Ghi nhận 01 nốt đặc kích thước ~6 mm ở phân thùy đỉnh thùy trên phổi phải, bờ đều, không vôi hóa.</li>' +
      '<li>Phần còn lại nhu mô hai phổi chưa thấy tổn thương khu trú.</li>' +
      '<li>Không thấy tràn dịch màng phổi, không có hạch trung thất bệnh lý.</li>' +
      '</ul>',
    conclusion: 'Nốt mờ đơn độc kích thước 6 mm thùy trên phổi phải (Fleischner nhóm nguy cơ thấp).',
    recommendation: 'Chụp CT lồng ngực liều thấp kiểm tra lại sau 6–12 tháng theo khuyến cáo Fleischner.',
  },

  // MRI
  {
    code: 'MR-001',
    name: 'MR-001 — MRI sọ não 1.5T (Bình thường)',
    modality: 'MRI',
    scope: 'TEMPLATE',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Chụp cộng hưởng từ sọ não 1.5 Tesla với các chuỗi xung T1W, T2W, T2-FLAIR, DWI/ADC đa mặt phẳng.</p>' +
      '<ul>' +
      '<li>Nhu mô đại não và tiểu não hai bên tín hiệu đồng nhất, phân biệt chất xám - chất trắng rõ.</li>' +
      '<li>Không thấy ổ hạn chế khuếch tán cấp tính trên chuỗi xung DWI/ADC.</li>' +
      '<li>Đường giữa cân đối, không di lệch.</li>' +
      '<li>Hệ thống não thất và khoang dưới nhện kích thước bình thường, không giãn.</li>' +
      '<li>Thân não, cầu não, hành não và hố sau không thấy bất thường.</li>' +
      '</ul>',
    conclusion: 'Chưa phát hiện tổn thương khu trú nhu mô não trên phim MRI sọ não.',
    recommendation: 'Kết hợp khám chuyên khoa Thần kinh để đánh giá nguyên nhân lâm sàng.',
  },
  {
    code: 'MR-002',
    name: 'MR-002 — MRI sọ não (Viêm xoang hàm & thoái hóa chất trắng nhẹ)',
    modality: 'MRI',
    scope: 'PERSONAL',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> MRI sọ não thường quy T1W, T2W, FLAIR, DWI.</p>' +
      '<ul>' +
      '<li>Vài chấm tăng tín hiệu nhỏ chất trắng dưới vỏ thùy trán hai bên trên T2/FLAIR (Fazekas độ 1), không hạn chế khuếch tán trên DWI.</li>' +
      '<li>Dày niêm mạc xoang hàm hai bên, không thấy mức dịch - khí.</li>' +
      '<li>Đường giữa cân đối, não thất không giãn.</li>' +
      '</ul>',
    conclusion: 'Thoái hóa chất trắng dưới vỏ mức độ nhẹ (Fazekas 1); dày niêm mạc xoang hàm hai bên.',
    recommendation: 'Kiểm soát huyết áp, mỡ máu và khám chuyên khoa Tai Mũi Họng nếu có triệu chứng xoang.',
  },

  // Ultrasound
  {
    code: 'SA-001',
    name: 'SA-001 — Siêu âm ổ bụng tổng quát (Bình thường)',
    modality: 'ULTRASOUND',
    scope: 'TEMPLATE',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Siêu âm ổ bụng tổng quát đầu dò Convex 3.5 MHz.</p>' +
      '<ul>' +
      '<li><strong>Gan:</strong> Kích thước bình thường, bờ đều, nhu mô đồng nhất, không thấy khối khu trú.</li>' +
      '<li><strong>Đường mật &amp; Túi mật:</strong> Không giãn đường mật trong và ngoài gan; túi mật thành mỏng, không sỏi.</li>' +
      '<li><strong>Tụy &amp; Lách:</strong> Kích thước và cấu trúc bình thường, không thấy tổn thương khu trú.</li>' +
      '<li><strong>Thận hai bên:</strong> Kích thước bình thường, phân biệt tủy - vỏ rõ, không ứ nước, không sỏi.</li>' +
      '<li><strong>Bàng quang &amp; Ổ bụng:</strong> Thành mỏng đều, không thấy dịch tự do ổ bụng.</li>' +
      '</ul>',
    conclusion: 'Hiện tại chưa phát hiện bất thường các tạng trong ổ bụng trên siêu âm.',
    recommendation: 'Siêu âm kiểm tra sức khỏe định kỳ 6–12 tháng/lần.',
  },
  {
    code: 'SA-002',
    name: 'SA-002 — Siêu âm ổ bụng (Gan nhiễm mỡ độ I)',
    modality: 'ULTRASOUND',
    scope: 'ORDER',
    descriptionHtml:
      '<p><strong>Kỹ thuật:</strong> Siêu âm ổ bụng tổng quát.</p>' +
      '<ul>' +
      '<li><strong>Gan:</strong> Kích thước hơi lớn, nhu mô tăng âm lan tỏa nhẹ, giảm âm vùng sâu ít, còn rõ thành tĩnh mạch cửa.</li>' +
      '<li><strong>Túi mật, Tụy, Lách, Thận hai bên:</strong> Trong giới hạn bình thường, không sỏi.</li>' +
      '<li><strong>Ổ bụng:</strong> Không có dịch tự do.</li>' +
      '</ul>',
    conclusion: 'Gan nhiễm mỡ độ I.',
    recommendation: 'Điều chỉnh chế độ ăn giảm tinh bột/chất béo, tăng vận động và kiểm tra men gan, bilan lipid máu.',
  },
];

export const PEER_DOCTOR_READINGS: Record<ImagingModality, PeerDoctorReading[]> = {
  XRAY: [
    {
      id: 'peer-xr-1',
      doctorName: 'BS.CKII Nguyễn Minh Hoàng',
      specialty: 'Chẩn đoán hình ảnh',
      readAt: '10 phút trước',
      descriptionHtml:
        '<p>Phim chụp đạt chuẩn kỹ thuật, tương phản rõ. Không thấy đường gãy xương hay tổn thương đông đặc nhu mô khu trú. Khe khớp và các cấu trúc giải phẫu chính trong giới hạn bình thường.</p>',
      conclusion: 'Chưa phát hiện bất thường cấp tính trên phim X-Quang.',
      recommendation: 'Theo dõi lâm sàng, đối chiếu triệu chứng thực thể.',
    },
  ],
  CT: [
    {
      id: 'peer-ct-1',
      doctorName: 'ThS.BS Trần Quốc Bảo',
      specialty: 'CĐHA — Cắt lớp vi tính',
      readAt: '25 phút trước',
      descriptionHtml:
        '<p>Đánh giá đủ các lát cắt cửa sổ nhu mô và trung thất. Không thấy tràn dịch màng phổi, không thấy hạch trung thất bệnh lý hay huyết khối mạch lớn.</p>',
      conclusion: 'Chưa ghi nhận tổn thương ác tính hay cấp cứu trên CT.',
      recommendation: 'Hội chẩn lâm sàng nếu triệu chứng kéo dài.',
    },
  ],
  MRI: [
    {
      id: 'peer-mr-1',
      doctorName: 'TS.BS Lê Thị Thu Hà',
      specialty: 'CĐHA — Thần kinh',
      readAt: '18 phút trước',
      descriptionHtml:
        '<p>Chuỗi xung DWI/ADC không thấy ổ nhồi máu cấp. Hệ thống não thất cân đối, không có hiệu ứng choán chỗ hay tụ máu nội sọ.</p>',
      conclusion: 'Không có tổn thương nhồi máu cấp hay xuất huyết nội sọ.',
      recommendation: 'Tiếp tục điều trị nội khoa theo phác đồ.',
    },
  ],
  ULTRASOUND: [
    {
      id: 'peer-us-1',
      doctorName: 'BS.CKI Phạm Văn Đức',
      specialty: 'Siêu âm tổng quát',
      readAt: '12 phút trước',
      descriptionHtml:
        '<p>Các tạng đặc (gan, tụy, lách, hai thận) cấu trúc đồng nhất, không khối khu trú, không sỏi đường tiết niệu và không dịch tự do ổ bụng.</p>',
      conclusion: 'Siêu âm ổ bụng trong giới hạn bình thường.',
      recommendation: 'Kiểm tra định kỳ.',
    },
  ],
};

export function getDefaultTemplateForStudy(
  modality: ImagingModality,
  title?: string
): PacsReportTemplate {
  const lower = (title || '').toLowerCase();
  if (modality === 'XRAY' && (lower.includes('gối') || lower.includes('khớp'))) {
    return PACS_REPORT_TEMPLATES[0];
  }
  if (modality === 'XRAY' && (lower.includes('ngực') || lower.includes('phổi'))) {
    return PACS_REPORT_TEMPLATES[1];
  }
  return (
    PACS_REPORT_TEMPLATES.find((t) => t.modality === modality) ||
    PACS_REPORT_TEMPLATES[0]
  );
}

export function buildAiSuggestionForStudy(
  modality: ImagingModality,
  title: string,
  bodyPart: string
): { descriptionHtml: string; conclusion: string; recommendation: string } {
  const tpl = getDefaultTemplateForStudy(modality, title);
  return {
    descriptionHtml:
      `<p><em>[AI PACS hỗ trợ sơ bộ — ${bodyPart}]</em></p>` + tpl.descriptionHtml,
    conclusion: tpl.conclusion,
    recommendation: tpl.recommendation,
  };
}
