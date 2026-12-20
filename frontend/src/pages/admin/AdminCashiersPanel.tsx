import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { formatDateVN } from '@/lib/format';
import { Badge, Button, Card, EmptyState, Input, Modal, Spinner, useToast } from '@/components/ui';

interface CashierDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  confirmedPaymentsCount: number;
}

const cashierAdminApi = {
  list: (params: { search?: string; includeInactive?: string }) => apiClient.get<CashierDto[]>('/admin/cashiers', params),
  create: (p: { email: string; password: string; fullName: string; phone?: string | null }) =>
    apiClient.post<CashierDto>('/admin/cashiers', p),
  update: (id: string, p: { fullName?: string; phone?: string | null; password?: string; isActive?: boolean }) =>
    apiClient.patch<CashierDto>(`/admin/cashiers/${id}`, p),
};

/** Tab "Thu ngân" trong Quản lý nhân sự: tạo, sửa, đặt lại mật khẩu, ngưng / mở lại tài khoản. */
export const AdminCashiersPanel: React.FC = () => {
  const toast = useToast();
  const [rows, setRows] = useState<CashierDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<CashierDto | 'new' | null>(null);
  const [form, setForm] = useState({ email: '', fullName: '', phone: '', password: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await cashierAdminApi.list({ search: search.trim() || undefined, includeInactive: showInactive ? 'true' : undefined }));
    } catch (e) {
      toast.error('Không tải được danh sách thu ngân', e instanceof Error ? e.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [search, showInactive, toast]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const open = (c: CashierDto | 'new') => {
    setEditing(c);
    setForm(c === 'new' ? { email: '', fullName: '', phone: '', password: '' } : { email: c.email, fullName: c.fullName, phone: c.phone || '', password: '' });
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      if (editing === 'new') {
        await cashierAdminApi.create({
          email: form.email.trim(),
          password: form.password,
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
        });
        toast.success('Đã tạo tài khoản thu ngân');
      } else {
        await cashierAdminApi.update(editing.id, {
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          ...(form.password ? { password: form.password } : {}),
        });
        toast.success('Đã cập nhật thu ngân');
      }
      setEditing(null);
      void load();
    } catch (e) {
      toast.error('Không lưu được', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: CashierDto) => {
    try {
      await cashierAdminApi.update(c.id, { isActive: !c.isActive });
      toast.success(c.isActive ? 'Đã ngưng tài khoản, các phiên đăng nhập bị thu hồi' : 'Đã mở lại tài khoản');
      void load();
    } catch (e) {
      toast.error('Không đổi được trạng thái', e instanceof Error ? e.message : undefined);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
          <div className="w-full sm:w-64">
            <Input
              placeholder="Tìm tên, email, SĐT..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Hiện tài khoản đã ngưng
          </label>
        </div>
        <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => open('new')}>
          Thêm Thu ngân
        </Button>
      </div>
      {loading ? (
        <Spinner label="Đang tải..." />
      ) : rows.length === 0 ? (
        <EmptyState title="Chưa có thu ngân nào" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {rows.map((c) => (
            <Card key={c.id} padding="sm" className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{c.fullName}</span>
                <Badge size="sm" variant={c.isActive ? 'emerald' : 'slate'}>
                  {c.isActive ? 'Đang làm việc' : 'Đã ngưng'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                {c.email}
                {c.phone ? ` • ${c.phone}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                Tạo ngày {formatDateVN(c.createdAt)} • đã xác nhận {c.confirmedPaymentsCount} khoản thu
              </p>
              <div className="flex gap-2 pt-1">
                <Button size="xs" variant="outline" onClick={() => open(c)}>
                  Sửa
                </Button>
                <Button size="xs" variant={c.isActive ? 'ghost' : 'secondary'} onClick={() => toggleActive(c)}>
                  {c.isActive ? 'Ngưng tài khoản' : 'Mở lại'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Thêm nhân viên thu ngân' : 'Sửa thông tin thu ngân'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>
              Hủy
            </Button>
            <Button onClick={save} loading={saving}>
              Lưu
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            label="Email đăng nhập"
            value={form.email}
            disabled={editing !== 'new'}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          <Input label="Họ tên" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} />
          <Input label="Số điện thoại" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          <Input
            type="password"
            label={editing === 'new' ? 'Mật khẩu' : 'Mật khẩu mới (để trống nếu không đổi)'}
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            hint="Ít nhất 6 ký tự"
          />
        </div>
      </Modal>
    </div>
  );
};
