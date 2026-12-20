import { useEffect, useState } from 'react';

/** Trả về giá trị sau khi người dùng ngừng gõ `delay` ms, tránh gọi API theo từng phím. */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
