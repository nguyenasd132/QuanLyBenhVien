import React, { useRef } from 'react';
import { Printer } from 'lucide-react';
import { Button, Modal } from '@/components/ui';

/** Xem và in một giấy tờ (giấy ra viện, giấy chuyển tuyến). In trong cửa sổ riêng, giữ nguyên kiểu chữ của ứng dụng. */
export const PrintableDocModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const print = () => {
    const el = ref.current;
    if (!el) return;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) {
      window.print();
      return;
    }
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((n) => n.outerHTML)
      .join('');
    win.document.open();
    win.document.write(
      `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title></title>${styles}</head>` +
        `<body style="padding:24px;background:#fff">${el.innerHTML}</body></html>`
    );
    win.document.title = title;
    win.document.close();
    // Chờ CSS tải xong rồi in một lần
    setTimeout(() => {
      win.focus();
      win.print();
    }, 600);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button leftIcon={<Printer className="h-4 w-4" />} onClick={print}>
            In
          </Button>
        </div>
      }
    >
      <div ref={ref}>{children}</div>
    </Modal>
  );
};
