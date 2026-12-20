import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { matchesQuery, SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import type { NavItem } from './AppShell';

/**
 * Tìm nhanh trên thanh trên cùng (Ctrl + K để nhảy vào ô):
 * gõ là danh sách gợi ý thả xuống ngay dưới ô, gồm trang của cổng và người bệnh (qua hàm tìm của cổng).
 */

export interface QuickSearchResult {
  id: string;
  title: string;
  subtitle?: string;
  tags?: SearchSuggestion['tags'];
  to: string;
}

export interface QuickSearchProvider {
  /** Tên nhóm kết quả, ví dụ "Người bệnh" */
  label: string;
  placeholder?: string;
  search: (query: string) => Promise<QuickSearchResult[]>;
}

export const HeaderQuickSearch: React.FC<{ navItems: NavItem[]; provider?: QuickSearchProvider }> = ({
  navItems,
  provider,
}) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const routes = useRef(new Map<string, string>());

  // Ctrl + K (⌘ + K trên Mac) nhảy vào ô tìm ở mọi trang của cổng
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const load = useCallback(
    async (q: string): Promise<SearchSuggestion[]> => {
      const map = new Map<string, string>();
      const pages: SearchSuggestion[] = navItems
        .filter((n) => matchesQuery(q, n.label, n.shortLabel, n.group))
        .slice(0, 4)
        .map((n) => {
          map.set(`nav:${n.to}`, n.to);
          return { id: `nav:${n.to}`, title: n.label, subtitle: n.group, icon: n.icon, group: 'Chuyển trang' };
        });
      let people: SearchSuggestion[] = [];
      if (provider && q.length >= 2) {
        const found = await provider.search(q);
        people = found.slice(0, 8).map((r) => {
          map.set(`p:${r.id}`, r.to);
          return {
            id: `p:${r.id}`,
            title: r.title,
            subtitle: r.subtitle,
            tags: r.tags,
            icon: <UserRound />,
            group: provider.label,
          };
        });
      }
      routes.current = map;
      return [...people, ...pages];
    },
    [navItems, provider]
  );

  return (
    <SearchCombobox
      ref={inputRef}
      value={value}
      onValueChange={setValue}
      loadSuggestions={load}
      minChars={1}
      maxItems={12}
      shortcut="Ctrl K"
      placeholder={provider?.placeholder ?? 'Tìm trang...'}
      aria-label="Tìm nhanh (Ctrl + K)"
      className="w-full"
      inputClassName="rounded-full bg-[#F3F7FC] focus:bg-white"
      dropdownClassName="rounded-xl mt-1 border-[#C7D6EA] min-w-[22rem]"
      onSelect={(item) => {
        const to = routes.current.get(item.id);
        if (!to) return;
        setValue('');
        inputRef.current?.blur();
        navigate(to);
      }}
    />
  );
};
