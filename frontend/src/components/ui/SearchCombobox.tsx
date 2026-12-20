import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/useDebouncedValue';

/**
 * Ô tìm kiếm có danh sách gợi ý thả xuống (dùng chung cho mọi màn hình):
 *  - Gợi ý ngay khi gõ, tô đậm phần chữ khớp (không phân biệt dấu).
 *  - ↑ ↓ chọn, Enter mở gợi ý đang chọn (hoặc chỉ lọc danh sách nếu chưa chọn gợi ý), Esc đóng rồi xóa.
 *  - Gợi ý lấy từ dữ liệu đã tải (`suggestions`) hoặc gọi máy chủ (`loadSuggestions`, tự chờ gõ xong).
 */

export type SuggestionTone = 'blue' | 'amber' | 'emerald' | 'violet' | 'rose' | 'slate';

export interface SearchSuggestion {
  id: string;
  title: string;
  subtitle?: string;
  /** Giá trị bên phải, ví dụ số tiền */
  meta?: string;
  tags?: Array<{ label: string; tone?: SuggestionTone }>;
  icon?: React.ReactNode;
  /** Tên nhóm hiển thị phía trên */
  group?: string;
}

export interface SearchComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  onSelect?: (item: SearchSuggestion) => void;
  /** Enter khi không chọn gợi ý nào */
  onSubmit?: (value: string) => void;
  suggestions?: SearchSuggestion[];
  loadSuggestions?: (query: string) => Promise<SearchSuggestion[]>;
  minChars?: number;
  placeholder?: string;
  /** Hiện khi ô trống mà đang mở, ví dụ gợi ý cách tìm */
  emptyHint?: string;
  shortcut?: string;
  maxItems?: number;
  size?: 'sm' | 'md';
  className?: string;
  dropdownClassName?: string;
  inputClassName?: string;
  autoFocus?: boolean;
  'aria-label'?: string;
  title?: string;
}

const TONE: Record<SuggestionTone, string> = {
  blue: 'bg-[#DCEAFB] text-[#15458E]',
  amber: 'bg-amber-100 text-amber-900',
  emerald: 'bg-emerald-100 text-emerald-800',
  violet: 'bg-violet-100 text-violet-800',
  rose: 'bg-rose-100 text-rose-800',
  slate: 'bg-slate-100 text-slate-700',
};

const normChar = (c: string) =>
  c
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
const normQuery = (q: string) => [...q].map(normChar).join('').trim();

/** Tô đậm đoạn khớp, so khớp không dấu nhưng giữ nguyên chữ gốc */
export const Highlight: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const q = normQuery(query);
  if (!q) return <>{text}</>;
  const chars = [...text];
  const map: number[] = [];
  let norm = '';
  chars.forEach((c, i) => {
    const n = normChar(c);
    for (let k = 0; k < n.length; k++) map.push(i);
    norm += n;
  });
  const at = norm.indexOf(q);
  if (at < 0) return <>{text}</>;
  const start = map[at];
  const end = map[at + q.length - 1] + 1;
  return (
    <>
      {chars.slice(0, start).join('')}
      <mark className="bg-transparent text-[#1D5BB8] font-extrabold">{chars.slice(start, end).join('')}</mark>
      {chars.slice(end).join('')}
    </>
  );
};

/** Lọc gợi ý tại chỗ: khớp không dấu trên các trường cho trước */
export function matchesQuery(query: string, ...fields: Array<string | number | null | undefined>): boolean {
  const q = normQuery(query);
  if (!q) return true;
  return normQuery(fields.filter((f) => f !== null && f !== undefined).join(' ')).includes(q);
}

export const SearchCombobox = React.forwardRef<HTMLInputElement, SearchComboboxProps>(
  (
    {
      value,
      onValueChange,
      onSelect,
      onSubmit,
      suggestions,
      loadSuggestions,
      minChars = 1,
      placeholder,
      emptyHint,
      shortcut,
      maxItems = 8,
      size = 'md',
      className,
      dropdownClassName,
      inputClassName,
      autoFocus,
      title,
      ...rest
    },
    forwardedRef
  ) => {
    const listId = useId();
    const innerRef = useRef<HTMLInputElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [remote, setRemote] = useState<SearchSuggestion[]>([]);
    const [loading, setLoading] = useState(false);
    const query = value.trim();
    const debounced = useDebouncedValue(query, 250);

    const setRefs = (el: HTMLInputElement | null) => {
      (innerRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
      if (typeof forwardedRef === 'function') forwardedRef(el);
      else if (forwardedRef) forwardedRef.current = el;
    };

    useEffect(() => {
      if (!loadSuggestions || !open || debounced.length < minChars) {
        setRemote([]);
        setLoading(false);
        return;
      }
      let cancelled = false;
      setLoading(true);
      loadSuggestions(debounced)
        .then((items) => !cancelled && setRemote(items))
        .catch(() => !cancelled && setRemote([]))
        .finally(() => !cancelled && setLoading(false));
      return () => {
        cancelled = true;
      };
    }, [loadSuggestions, debounced, open, minChars]);

    const items = useMemo(() => {
      const list = loadSuggestions ? remote : suggestions ?? [];
      return query.length >= minChars || !loadSuggestions ? list.slice(0, maxItems) : [];
    }, [loadSuggestions, remote, suggestions, query, minChars, maxItems]);

    useEffect(() => setActive(-1), [query]);

    // Bấm ra ngoài thì đóng
    useEffect(() => {
      if (!open) return;
      const onDown = (e: MouseEvent) => {
        if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
      };
      document.addEventListener('mousedown', onDown);
      return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    const pick = (item: SearchSuggestion) => {
      setOpen(false);
      onSelect?.(item);
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
        setActive((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => Math.max(-1, i - 1));
      } else if (e.key === 'Enter') {
        if (open && active >= 0 && items[active]) {
          e.preventDefault();
          pick(items[active]);
        } else {
          setOpen(false);
          onSubmit?.(value);
        }
      } else if (e.key === 'Escape') {
        if (open) setOpen(false);
        else onValueChange('');
      }
    };

    const showPanel =
      open && (items.length > 0 || loading || (query.length >= minChars && !!(loadSuggestions || suggestions)) || (!query && !!emptyHint));

    let lastGroup: string | undefined;
    return (
      <div ref={rootRef} className={cn('relative w-full', className)}>
        <div className="relative">
          <Search
            className={cn(
              'absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none transition-colors',
              open ? 'text-[#1D5BB8]' : 'text-slate-500'
            )}
          />
          <input
            ref={setRefs}
            value={value}
            onChange={(e) => {
              onValueChange(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            autoFocus={autoFocus}
            title={title}
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-label={rest['aria-label'] ?? placeholder}
            className={cn(
              'w-full rounded-xl border bg-white pl-9 text-slate-900 placeholder:text-slate-500 transition-all focus:outline-none',
              size === 'sm' ? 'h-9 text-xs pr-14' : 'h-10 text-sm pr-16',
              showPanel
                ? 'border-[#1D5BB8] ring-2 ring-[#1D5BB8]/20 rounded-b-none'
                : 'border-[#C7D6EA] hover:border-[#9EC0EC] focus:border-[#1D5BB8] focus:ring-2 focus:ring-[#1D5BB8]/20',
              inputClassName
            )}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {loading && <Loader2 className="h-4 w-4 text-[#1D5BB8] animate-spin" />}
            {value ? (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onValueChange('');
                  innerRef.current?.focus();
                }}
                className="h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-[#EDF3FB]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              shortcut && (
                <kbd className="text-[10px] font-mono px-1.5 py-0.5 border border-[#C7D6EA] rounded bg-[#EDF3FB] text-slate-600">
                  {shortcut}
                </kbd>
              )
            )}
          </div>
        </div>

        {showPanel && (
          <div
            id={listId}
            role="listbox"
            className={cn(
              'absolute left-0 right-0 top-full z-40 -mt-px bg-white border border-[#1D5BB8] rounded-b-xl shadow-xl overflow-hidden antam-nav-fade',
              dropdownClassName
            )}
          >
            <div className="max-h-80 overflow-y-auto py-1">
              {!query && emptyHint && items.length === 0 && (
                <div className="px-3.5 py-2.5 text-xs text-slate-600">{emptyHint}</div>
              )}
              {items.map((item, idx) => {
                const header = item.group && item.group !== lastGroup ? item.group : null;
                lastGroup = item.group;
                return (
                  <React.Fragment key={item.id}>
                    {header && (
                      <div className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        {header}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx === active}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(idx)}
                      onClick={() => pick(item)}
                      className={cn(
                        'w-full flex items-center gap-2.5 px-3.5 py-2 text-left transition-colors',
                        idx === active ? 'bg-[#EDF3FB]' : 'bg-white'
                      )}
                    >
                      {item.icon && (
                        <span
                          className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center shrink-0 [&>svg]:h-4 [&>svg]:w-4',
                            idx === active ? 'bg-[#DCEAFB] text-[#15458E]' : 'bg-[#F3F7FC] text-slate-600'
                          )}
                        >
                          {item.icon}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-900 truncate">
                          <Highlight text={item.title} query={query} />
                        </span>
                        {item.subtitle && (
                          <span className="block text-xs text-slate-600 truncate">
                            <Highlight text={item.subtitle} query={query} />
                          </span>
                        )}
                      </span>
                      {item.tags?.map((t) => (
                        <span
                          key={t.label}
                          className={cn(
                            'hidden sm:inline px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                            TONE[t.tone ?? 'blue']
                          )}
                        >
                          {t.label}
                        </span>
                      ))}
                      {item.meta && <span className="text-xs font-bold text-slate-900 shrink-0">{item.meta}</span>}
                      <CornerDownLeft
                        className={cn('h-3.5 w-3.5 shrink-0', idx === active ? 'text-[#1D5BB8]' : 'text-transparent')}
                      />
                    </button>
                  </React.Fragment>
                );
              })}
              {query.length >= minChars && !loading && items.length === 0 && (
                <div className="px-3.5 py-3 text-xs text-slate-600">Không có gợi ý khớp "{query}".</div>
              )}
              {query.length > 0 && query.length < minChars && loadSuggestions && (
                <div className="px-3.5 py-3 text-xs text-slate-600">Gõ thêm để xem gợi ý...</div>
              )}
            </div>
            <div className="flex items-center gap-3 px-3.5 py-1.5 border-t border-[#E2EBF6] bg-[#F8FBFF] text-[10px] text-slate-600">
              <span>↑ ↓ chọn</span>
              <span>Enter {active >= 0 ? 'mở gợi ý' : onSubmit ? 'lọc danh sách' : 'chọn'}</span>
              <span>Esc đóng</span>
            </div>
          </div>
        )}
      </div>
    );
  }
);
SearchCombobox.displayName = 'SearchCombobox';
