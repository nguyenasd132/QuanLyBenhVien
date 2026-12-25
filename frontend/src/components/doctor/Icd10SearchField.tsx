import React, { useEffect, useMemo, useState } from 'react';
import { SearchCombobox, matchesQuery, type SearchSuggestion } from '@/components/ui';
import { ICD10_CATALOG, searchIcd10Catalog, type Icd10CodeItem } from '@/lib/icd10';

/**
 * Ô chọn mã ICD-10 có tìm kiếm bằng chữ (TV3 — màn hình khám bệnh):
 *  - Gõ tên bệnh không cần dấu ("viem hong"), nhóm bệnh ("tim mach") hoặc mã ("J02").
 *  - ↑ ↓ + Enter hoặc bấm để chọn; Enter với mã đúng định dạng ICD-10 (vd A15.0) thì nhận mã ngoài danh mục.
 *  - Xóa ô = bỏ mã đã chọn.
 */

// Mã có trong danh sách cũ của màn hình khám nhưng chưa có trong danh mục dùng chung
const EXTRA_CODES: Icd10CodeItem[] = [
  { code: 'K59.1', label: 'Tiêu chảy chức năng', group: 'Tiêu hóa' },
];

const ICD10_PATTERN = /^[A-Z]\d{2}(\.\d{1,2})?$/;

export function findIcd10(code: string): Icd10CodeItem | undefined {
  return [...ICD10_CATALOG, ...EXTRA_CODES].find((it) => it.code === code);
}

const displayOf = (code: string) => {
  const item = findIcd10(code);
  return item ? `${item.code} — ${item.label}` : code;
};

interface Icd10SearchFieldProps {
  value: string;
  onChange: (code: string, item?: Icd10CodeItem) => void;
  disabled?: boolean;
  label?: string;
}

export const Icd10SearchField: React.FC<Icd10SearchFieldProps> = ({
  value,
  onChange,
  disabled,
  label = 'Mã ICD-10',
}) => {
  const [text, setText] = useState(() => (value ? displayOf(value) : ''));

  // Đồng bộ khi đổi hồ sơ / nạp lại dữ liệu từ ngoài
  useEffect(() => {
    setText(value ? displayOf(value) : '');
  }, [value]);

  const showingSelected = !!value && text === displayOf(value);

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    const q = showingSelected ? '' : text;
    const extra = EXTRA_CODES.filter((it) => matchesQuery(q, it.code, it.label, it.group));
    const list = [...searchIcd10Catalog(q), ...extra].sort((a, b) => a.group.localeCompare(b.group, 'vi'));
    return list.map((it) => ({
      id: it.code,
      title: `${it.code} — ${it.label}`,
      group: it.group,
      tags: it.code === value ? [{ label: 'Đang chọn', tone: 'emerald' as const }] : undefined,
    }));
  }, [text, showingSelected, value]);

  const pickCode = (code: string) => {
    const item = findIcd10(code);
    onChange(code, item);
    setText(displayOf(code));
  };

  if (disabled) {
    return (
      <div>
        <p className="block text-xs sm:text-sm font-semibold text-slate-800 mb-1.5">{label}</p>
        <div
          data-testid="icd10-readonly"
          className="h-10 px-3 flex items-center rounded-xl border border-[#C7D6EA] bg-slate-50 text-sm text-slate-700 truncate"
        >
          {value ? displayOf(value) : 'Chưa chọn mã'}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="icd10-search">
      <p className="block text-xs sm:text-sm font-semibold text-slate-800 mb-1.5">{label}</p>
      <SearchCombobox
        value={text}
        onValueChange={(v) => {
          setText(v);
          if (!v.trim() && value) onChange('');
        }}
        onSelect={(s) => pickCode(s.id)}
        onSubmit={(v) => {
          const typed = v.trim().toUpperCase();
          if (ICD10_PATTERN.test(typed)) {
            pickCode(typed);
          } else if (suggestions.length === 1) {
            pickCode(suggestions[0].id);
          }
        }}
        suggestions={suggestions}
        maxItems={50}
        placeholder="Gõ tên bệnh hoặc mã, vd: viêm họng, J02"
        aria-label="Tìm mã ICD-10"
        dropdownClassName="left-auto w-[28rem] max-w-[calc(100vw-2rem)] rounded-tl-xl"
      />
      <p className="text-[11px] text-slate-600 mt-1">
        {value
          ? findIcd10(value)
            ? `Đã chọn: ${value} (${findIcd10(value)?.group})`
            : `Mã ngoài danh mục: ${value}`
          : 'Tìm không dấu được. Enter với mã đúng định dạng (vd A15.0) để nhập mã khác.'}
      </p>
    </div>
  );
};
