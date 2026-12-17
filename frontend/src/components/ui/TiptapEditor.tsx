import React, { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Underline,
  Undo2,
} from 'lucide-react';

export interface TiptapEditorProps {
  label?: string;
  required?: boolean;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeightClass?: string;
}

function normalizeToHtml(val: string): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
  return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
}

export const TiptapEditor: React.FC<TiptapEditorProps> = ({
  label,
  required,
  value,
  onChange,
  placeholder = 'Nhập nội dung...',
  disabled = false,
  minHeightClass = 'min-h-[110px]',
}) => {
  const [, setTick] = useState(0);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        link: { openOnClick: false },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: normalizeToHtml(value),
    editable: !disabled,
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const plain = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '').trim();
      onChange(plain ? html : '');
    },
    onSelectionUpdate: () => setTick((t) => t + 1),
    onTransaction: () => setTick((t) => t + 1),
  });

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) return;
    const normalized = normalizeToHtml(value);
    const current = editor.getHTML();
    const curEmpty = current === '<p></p>' && normalized === '';
    if (!curEmpty && current !== normalized) {
      editor.commands.setContent(normalized, { emitUpdate: false });
    }
  }, [value, editor]);

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs sm:text-sm font-semibold text-slate-800">
          {label}
          {required && <span className="text-rose-600 ml-0.5">*</span>}
        </label>
      )}
      <div
        className={`rounded-xl border overflow-hidden transition-colors ${
          disabled
            ? 'border-slate-200 bg-slate-50 cursor-not-allowed'
            : 'border-[#9FB5D0] bg-white focus-within:border-[#1D5BB8] focus-within:ring-2 focus-within:ring-[#1D5BB8]/15'
        }`}
      >
        <div
          className={`flex flex-wrap items-center gap-0.5 px-2 py-1 border-b border-slate-200 bg-slate-50 text-slate-700 ${
            disabled ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className={`p-1 rounded ${
              editor?.isActive('bold') ? 'bg-sky-100 text-sky-800' : 'hover:bg-slate-200'
            }`}
            title="In đậm (Ctrl+B)"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className={`p-1 rounded ${
              editor?.isActive('italic') ? 'bg-sky-100 text-sky-800' : 'hover:bg-slate-200'
            }`}
            title="In nghiêng (Ctrl+I)"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className={`p-1 rounded ${
              editor?.isActive('underline') ? 'bg-sky-100 text-sky-800' : 'hover:bg-slate-200'
            }`}
            title="Gạch chân (Ctrl+U)"
          >
            <Underline className="h-3.5 w-3.5" />
          </button>

          <span className="h-4 w-px bg-slate-300 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={`p-1 rounded ${
              editor?.isActive('bulletList') ? 'bg-sky-100 text-sky-800' : 'hover:bg-slate-200'
            }`}
            title="Danh sách gạch đầu dòng"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={`p-1 rounded ${
              editor?.isActive('orderedList') ? 'bg-sky-100 text-sky-800' : 'hover:bg-slate-200'
            }`}
            title="Danh sách đánh số"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>

          <span className="h-4 w-px bg-slate-300 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().undo().run()}
            disabled={!editor?.can().undo()}
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-35"
            title="Hoàn tác (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().redo().run()}
            disabled={!editor?.can().redo()}
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-35"
            title="Làm lại (Ctrl+Y)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          onClick={() => {
            if (!disabled) editor?.commands.focus();
          }}
          className="cursor-text"
        >
          <EditorContent
            editor={editor}
            className={`${minHeightClass} max-h-[260px] overflow-y-auto px-3 py-2 text-xs sm:text-sm leading-relaxed text-slate-900 [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[84px]`}
          />
        </div>
      </div>
    </div>
  );
};
