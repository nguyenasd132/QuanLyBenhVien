/** Bỏ thẻ HTML (nội dung soạn bằng Tiptap) để hiển thị dạng một dòng văn bản thuần. */
export function stripHtmlPlain(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
