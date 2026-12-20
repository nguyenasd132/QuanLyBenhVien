import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { directorApi, type AuditLogDto } from '@/lib/api';
import { formatDateTimeVN } from '@/lib/format';
import type { PaginationMeta } from '@/types';
import { Badge, Button, EmptyState, Input, Select, Spinner, Table, useToast } from '@/components/ui';

const PAGE_SIZE = 20;

const ACTION_LABELS: Record<string, string> = {
  ACCESS_DENIED: 'Truy cập bị từ chối',
  BREAK_GLASS_ACCESS: 'Truy cập khẩn cấp',
  CONFIRM_PAYMENT: 'Xác nhận thanh toán',
  CREATE_COUNTER_INVOICE: 'Lập hóa đơn tại quầy',
  E_INVOICE_ISSUED: 'Phát hành hóa đơn điện tử',
  DISPENSE_PRESCRIPTION: 'Phát thuốc',
  CREATE_DEPOSIT: 'Thu tạm ứng',
  REFUND_DEPOSIT: 'Hoàn tạm ứng',
  ADMIT: 'Nhập viện',
  TRANSFER_IN: 'Chuyển giường (đến)',
  TRANSFER_OUT: 'Chuyển giường (đi)',
  DISCHARGE: 'Xuất viện',
  DISCHARGE_SUMMARY_SIGNED: 'Ký giấy ra viện',
  BHYT_ROUTING_SET: 'Xác định tuyến BHYT',
  REFERRAL_OUT_CREATED: 'Lập giấy chuyển tuyến',
  CARE_LEVEL_SET: 'Đặt cấp chăm sóc',
  OTP_REQUESTED: 'Yêu cầu mã OTP',
  LOGIN_SUCCESS: 'Đăng nhập',
  LOGIN_FAILED: 'Đăng nhập sai mật khẩu',
  LOGIN_LOCKED: 'Khóa đăng nhập tạm thời',
  LOGIN_BLOCKED_INACTIVE: 'Đăng nhập tài khoản bị khóa',
  LOGOUT: 'Đăng xuất',
  PAYMENT_REJECTED: 'Từ chối thanh toán',
  CANCEL_INVOICE: 'Hủy hóa đơn',
  REFUND_INVOICE: 'Hoàn phí hóa đơn',
  MEDICAL_RECORD_PUBLISHED: 'Ký số và công bố bệnh án',
  IMAGING_REPORT_UPDATED: 'Cập nhật kết quả chẩn đoán hình ảnh',
  IMAGING_REPORT_APPROVED: 'Duyệt kết quả chẩn đoán hình ảnh',
  BED_STATUS_CHANGED: 'Đổi trạng thái giường',
  ADMISSION_REQUEST_CANCELLED: 'Hủy chỉ định nhập viện',
  ACCOUNT_CREATED: 'Tạo tài khoản nhân viên',
  ACCOUNT_UPDATED: 'Sửa tài khoản nhân viên',
  ACCOUNT_LOCKED: 'Khóa tài khoản',
  ACCOUNT_UNLOCKED: 'Mở khóa tài khoản',
  DEPARTMENT_CREATED: 'Thêm khoa',
  DEPARTMENT_UPDATED: 'Sửa khoa',
  DEPARTMENT_PRICE_CHANGED: 'Sửa giá khám của khoa',
  DEPARTMENT_DEACTIVATED: 'Ngưng hoạt động khoa',
  ROOM_CREATED: 'Thêm phòng',
  ROOM_UPDATED: 'Sửa phòng',
  ROOM_PRICE_CHANGED: 'Sửa giá ngày giường của phòng',
  ROOM_DEACTIVATED: 'Ngưng hoạt động phòng',
  BED_CREATED: 'Thêm giường',
  BED_UPDATED: 'Sửa giường',
  BED_DELETED: 'Xóa giường',
  MEDICINE_CREATED: 'Thêm thuốc',
  MEDICINE_UPDATED: 'Sửa thông tin thuốc',
  MEDICINE_PRICE_CHANGED: 'Sửa giá thuốc',
  MEDICINE_DEACTIVATED: 'Ngưng sử dụng thuốc',
  SERVICE_CREATED: 'Thêm dịch vụ',
  SERVICE_UPDATED: 'Sửa thông tin dịch vụ',
  SERVICE_PRICE_CHANGED: 'Sửa giá dịch vụ',
  SERVICE_DEACTIVATED: 'Ngưng dịch vụ',
  SCHEDULE_CREATED: 'Tạo lịch bác sĩ',
  SCHEDULE_UPSERTED: 'Bác sĩ tự đặt lịch',
  SCHEDULE_UPDATED: 'Sửa lịch bác sĩ',
};

const ROLE_LABELS: Record<string, string> = {
  PATIENT: 'Bệnh nhân',
  DOCTOR: 'Bác sĩ',
  NURSE: 'Điều dưỡng',
  CASHIER: 'Thu ngân',
  ADMIN: 'Quản trị hệ thống',
  DIRECTOR: 'Giám đốc',
};

const FIELD_LABELS: Record<string, string> = {
  unitPrice: 'Đơn giá',
  bhytPrice: 'Giá BHYT',
  bhytCovered: 'BHYT chi trả',
  consultationFee: 'Phí khám',
  bedDailyRate: 'Giá ngày giường',
  bhytBedDailyRate: 'Giá giường BHYT',
  isActive: 'Hoạt động',
  maxPatients: 'Số bệnh nhân tối đa',
  isAvailable: 'Nhận đặt lịch',
  fullName: 'Họ tên',
  departmentId: 'Khoa',
  roomId: 'Phòng',
  status: 'Trạng thái',
};

const showValue = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '(trống)';
  if (typeof v === 'boolean') return v ? 'Có' : 'Không';
  if (typeof v === 'number') return v.toLocaleString('vi-VN');
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 60);
  return String(v).slice(0, 60);
};

/** Tóm tắt chi tiết: tên/mã đối tượng, các trường đổi (cũ → mới), lý do. */
function summarizeDetails(details: Record<string, unknown>): string {
  const parts: string[] = [];
  const label = [details.code, details.name ?? details.fullName ?? details.bedNumber]
    .filter((x) => typeof x === 'string' && x)
    .join(' • ');
  if (label) parts.push(label);
  const changes = details.changes as Record<string, { from: unknown; to: unknown }> | undefined;
  if (changes && typeof changes === 'object') {
    for (const [key, c] of Object.entries(changes).slice(0, 4)) {
      parts.push(`${FIELD_LABELS[key] ?? key}: ${showValue(c?.from)} → ${showValue(c?.to)}`);
    }
  }
  if (details.passwordReset) parts.push('Đặt lại mật khẩu');
  if (typeof details.reason === 'string' && details.reason) parts.push(`Lý do: ${details.reason}`);
  if (typeof details.createdCount === 'number') parts.push(`${details.createdCount} buổi`);
  return parts.join(' | ');
}

const ALERT_ACTIONS = new Set(['ACCESS_DENIED', 'BREAK_GLASS_ACCESS', 'LOGIN_LOCKED', 'ACCOUNT_LOCKED']);

/** Nhật ký hệ thống (cổng Giám đốc): chỉ đọc, lọc theo loại thao tác. */
export const DirectorAuditLogsPage: React.FC = () => {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [action, setAction] = useState<string>('');
  const [entityType, setEntityType] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await directorApi.getAuditLogs({
        action: action || undefined,
        entityType: entityType.trim() || undefined,
        page,
        limit: PAGE_SIZE,
      });
      setLogs(res.data);
      setMeta(res.meta ?? null);
    } catch (err) {
      toast.error('Không thể tải nhật ký', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setLoading(false);
    }
  }, [action, entityType, page, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Nhật ký hệ thống
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Theo dõi thao tác quan trọng, truy cập bị từ chối và truy cập khẩn cấp vào hồ sơ.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void load()}
        >
          Làm mới
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="w-full sm:w-64">
          <Select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả thao tác</option>
            {Object.entries(ACTION_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Loại đối tượng (VD: INVOICE)"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải nhật ký..." />
      ) : (
        <Table
          data={logs}
          rowKey={(l) => l.id}
          emptyState={<EmptyState title="Không có bản ghi nhật ký khớp bộ lọc" />}
          columns={[
            {
              key: 'time',
              header: 'Thời điểm',
              render: (l) => <span className="text-xs text-slate-700">{formatDateTimeVN(l.createdAt)}</span>,
            },
            {
              key: 'action',
              header: 'Thao tác',
              render: (l) => (
                <Badge variant={ALERT_ACTIONS.has(l.action) ? 'rose' : 'slate'} size="sm">
                  {ACTION_LABELS[l.action] ?? l.action}
                </Badge>
              ),
            },
            {
              key: 'actor',
              header: 'Người thực hiện',
              render: (l) => (
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">{l.userFullName || l.userEmail || 'Hệ thống'}</p>
                  <p className="text-slate-600">{l.userRole ? ROLE_LABELS[l.userRole] ?? l.userRole : ''}</p>
                </div>
              ),
            },
            {
              key: 'entity',
              header: 'Đối tượng',
              render: (l) => (
                <span className="text-xs font-mono text-slate-700">
                  {l.entityType}
                  {l.entityId ? ` • ${l.entityId.slice(0, 8)}` : ''}
                </span>
              ),
            },
            {
              key: 'details',
              header: 'Chi tiết',
              render: (l) => (
                <span className="text-xs text-slate-700 break-words">{summarizeDetails(l.details ?? {}) || '—'}</span>
              ),
            },
          ]}
        />
      )}

      {meta && meta.total > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Trang {page}/{totalPages} • {meta.total} bản ghi
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="xs"
              disabled={page <= 1}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trước
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
