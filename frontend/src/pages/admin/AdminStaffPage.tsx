import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  Users,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { AdminCashiersPanel } from './AdminCashiersPanel';
import { formatCurrencyVND } from '@/lib/format';
import type { DepartmentDto, DoctorDto, NurseDto, RoomDto } from '@/types';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Table,
  Tabs,
  useToast,
} from '@/components/ui';

export const AdminStaffPage: React.FC = () => {
  const toast = useToast();

  const [tab, setTab] = useState<'DOCTORS' | 'NURSES' | 'CASHIERS'>('DOCTORS');
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string>('');

  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [rooms, setRooms] = useState<RoomDto[]>([]);
  const [doctors, setDoctors] = useState<DoctorDto[]>([]);
  const [nurses, setNurses] = useState<NurseDto[]>([]);

  // Doctor modal
  const [docModalOpen, setDocModalOpen] = useState<boolean>(false);
  const [editingDoc, setEditingDoc] = useState<DoctorDto | null>(null);
  const [docForm, setDocForm] = useState({
    email: '',
    password: '',
    fullName: '',
    phone: '',
    doctorCode: '',
    departmentId: '',
    roomId: '',
    specialty: '',
    title: 'BS.',
    yearsOfExperience: 5,
    consultationFee: 150000,
    isOnDuty: true,
    isActive: true,
  });

  // Nurse modal
  const [nurseModalOpen, setNurseModalOpen] = useState<boolean>(false);
  const [editingNurse, setEditingNurse] = useState<NurseDto | null>(null);
  const [nurseForm, setNurseForm] = useState({
    email: '',
    password: '',
    fullName: '',
    phone: '',
    nurseCode: '',
    departmentId: '',
    shift: 'Ca sáng (07:00 - 15:00)',
    position: 'STAFF' as 'STAFF' | 'HEAD',
    isActive: true,
  });

  const [saving, setSaving] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [deptsRes, roomsRes, docsRes, nursesRes] = await Promise.all([
        adminApi.getDepartments(),
        adminApi.getRooms(),
        adminApi.getDoctors({
          departmentId: deptFilter || undefined,
          search: search.trim() || undefined,
        }),
        adminApi.getNurses({
          departmentId: deptFilter || undefined,
          search: search.trim() || undefined,
        }),
      ]);
      setDepartments(deptsRes);
      setRooms(roomsRes);
      setDoctors(docsRes);
      setNurses(nursesRes);
    } catch (err) {
      toast.error(
        'Không thể tải dữ liệu nhân sự',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [deptFilter, search, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateDoctor = () => {
    setEditingDoc(null);
    setDocForm({
      email: '',
      password: '',
      fullName: '',
      phone: '',
      doctorCode: `BS-${String(doctors.length + 1).padStart(3, '0')}`,
      departmentId: departments[0]?.id || '',
      roomId: '',
      specialty: departments[0]?.name || 'Nội tổng quát',
      title: 'BS.CKI',
      yearsOfExperience: 5,
      consultationFee: 150000,
      isOnDuty: true,
      isActive: true,
    });
    setDocModalOpen(true);
  };

  const openEditDoctor = (doc: DoctorDto) => {
    setEditingDoc(doc);
    setDocForm({
      email: doc.email,
      password: '',
      fullName: doc.fullName,
      phone: doc.phone || '',
      doctorCode: doc.doctorCode,
      departmentId: doc.department.id,
      roomId: doc.room?.id || '',
      specialty: doc.specialty,
      title: doc.title || '',
      yearsOfExperience: doc.yearsOfExperience,
      consultationFee: Number(doc.consultationFee),
      isOnDuty: doc.isOnDuty,
      isActive: doc.isActive,
    });
    setDocModalOpen(true);
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingDoc) {
        await adminApi.updateDoctor(editingDoc.id, {
          fullName: docForm.fullName,
          phone: docForm.phone || undefined,
          departmentId: docForm.departmentId,
          roomId: docForm.roomId || null,
          specialty: docForm.specialty,
          title: docForm.title || undefined,
          yearsOfExperience: Number(docForm.yearsOfExperience),
          consultationFee: Number(docForm.consultationFee),
          isOnDuty: docForm.isOnDuty,
          isActive: docForm.isActive,
        });
        toast.success(`Đã cập nhật bác sĩ ${docForm.fullName}`);
      } else {
        await adminApi.createDoctor({
          email: docForm.email,
          password: docForm.password || undefined,
          fullName: docForm.fullName,
          phone: docForm.phone || undefined,
          doctorCode: docForm.doctorCode,
          departmentId: docForm.departmentId,
          roomId: docForm.roomId || undefined,
          specialty: docForm.specialty,
          title: docForm.title || undefined,
          yearsOfExperience: Number(docForm.yearsOfExperience),
          consultationFee: Number(docForm.consultationFee),
          isOnDuty: docForm.isOnDuty,
        });
        toast.success(`Đã thêm bác sĩ ${docForm.fullName}`);
      }
      setDocModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(
        'Lưu thông tin bác sĩ thất bại',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra dữ liệu'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivateDoctor = async (doc: DoctorDto) => {
    try {
      await adminApi.deleteDoctor(doc.id);
      toast.info(`Đã vô hiệu hóa tài khoản ${doc.fullName}`);
      await loadAll();
    } catch (err) {
      toast.error(
        'Thao tác thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    }
  };

  const openCreateNurse = () => {
    setEditingNurse(null);
    setNurseForm({
      email: '',
      password: '',
      fullName: '',
      phone: '',
      nurseCode: `DD-${String(nurses.length + 1).padStart(3, '0')}`,
      departmentId: departments[0]?.id || '',
      shift: 'Ca sáng (07:00 - 15:00)',
      position: 'STAFF',
      isActive: true,
    });
    setNurseModalOpen(true);
  };

  const openEditNurse = (n: NurseDto) => {
    setEditingNurse(n);
    setNurseForm({
      email: n.email,
      password: '',
      fullName: n.fullName,
      phone: n.phone || '',
      nurseCode: n.nurseCode,
      departmentId: n.department.id,
      shift: n.shift || '',
      position: n.position || 'STAFF',
      isActive: n.isActive,
    });
    setNurseModalOpen(true);
  };

  const handleSaveNurse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingNurse) {
        await adminApi.updateNurse(editingNurse.id, {
          fullName: nurseForm.fullName,
          phone: nurseForm.phone || undefined,
          departmentId: nurseForm.departmentId,
          shift: nurseForm.shift || undefined,
          position: nurseForm.position,
          isActive: nurseForm.isActive,
        });
        toast.success(`Đã cập nhật điều dưỡng ${nurseForm.fullName}`);
      } else {
        await adminApi.createNurse({
          email: nurseForm.email,
          password: nurseForm.password || undefined,
          fullName: nurseForm.fullName,
          phone: nurseForm.phone || undefined,
          nurseCode: nurseForm.nurseCode,
          departmentId: nurseForm.departmentId,
          shift: nurseForm.shift || undefined,
          position: nurseForm.position,
        });
        toast.success(`Đã thêm điều dưỡng ${nurseForm.fullName}`);
      }
      setNurseModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(
        'Lưu thông tin điều dưỡng thất bại',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra dữ liệu'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Quản lý Tài khoản Nhân viên
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Tạo và khóa tài khoản bác sĩ, điều dưỡng, thu ngân và phân công phòng khám. Lịch làm
            việc của bác sĩ do Giám đốc điều chỉnh ở cổng Giám đốc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadAll()}
          >
            Làm mới
          </Button>
          {tab === 'DOCTORS' && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateDoctor}
            >
              Thêm Bác sĩ
            </Button>
          )}
          {tab === 'NURSES' && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateNurse}
            >
              Thêm Điều dưỡng
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <Tabs
          activeId={tab}
          onChange={(id) => setTab(id as 'DOCTORS' | 'NURSES' | 'CASHIERS')}
          items={[
            {
              id: 'DOCTORS',
              label: 'Đội ngũ Bác sĩ',
              count: doctors.length,
              icon: <Stethoscope className="h-4 w-4" />,
            },
            {
              id: 'NURSES',
              label: 'Đội ngũ Điều dưỡng',
              count: nurses.length,
              icon: <Users className="h-4 w-4" />,
            },
            {
              id: 'CASHIERS',
              label: 'Thu ngân',
              icon: <Users className="h-4 w-4" />,
            },
          ]}
        />

        <div className="flex flex-col sm:flex-row gap-2.5">
          {tab !== 'CASHIERS' && (
            <div className="w-full sm:w-52">
              <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="">Tất cả chuyên khoa</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {tab !== 'CASHIERS' && (
            <div className="w-full sm:w-64">
              <Input
                placeholder="Tìm tên, mã NV, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
          )}
        </div>
      </div>

      {tab === 'CASHIERS' ? (
        <AdminCashiersPanel />
      ) : loading ? (
        <Spinner label="Đang tải dữ liệu nhân sự..." />
      ) : tab === 'DOCTORS' ? (
        <Table
          data={doctors}
          rowKey={(d) => d.id}
          emptyState={<EmptyState title="Chưa có bác sĩ nào" />}
          columns={[
            {
              key: 'code',
              header: 'Mã BS',
              render: (d) => (
                <span className="font-mono text-xs font-bold text-[#1D5BB8] bg-[#DCEAFB] px-2 py-1 rounded-lg">
                  {d.doctorCode}
                </span>
              ),
            },
            {
              key: 'name',
              header: 'Bác sĩ',
              render: (d) => (
                <div>
                  <p className="font-bold text-slate-900">
                    {d.title ? `${d.title} ` : ''}
                    {d.fullName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {d.email} {d.phone ? `• ${d.phone}` : ''}
                  </p>
                </div>
              ),
            },
            {
              key: 'dept',
              header: 'Khoa & Phòng',
              render: (d) => (
                <div className="text-xs">
                  <p className="font-semibold text-slate-800">{d.department.name}</p>
                  <p className="text-slate-600">{d.room ? d.room.name : 'Chưa gán phòng'}</p>
                </div>
              ),
            },
            {
              key: 'fee',
              header: 'Phí khám',
              render: (d) => (
                <span className="font-semibold text-slate-800">
                  {formatCurrencyVND(d.consultationFee)}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (d) => (
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={d.isOnDuty ? 'emerald' : 'slate'} dot pulse={d.isOnDuty} size="sm">
                    {d.isOnDuty ? 'Đang trực' : 'Nghỉ ca'}
                  </Badge>
                  {!d.isActive && (
                    <Badge variant="rose" size="sm">
                      Đã khóa
                    </Badge>
                  )}
                </div>
              ),
            },
            {
              key: 'actions',
              header: '',
              render: (d) => (
                <div className="flex items-center gap-1.5 justify-end">
                  <Button
                    variant="outline"
                    size="xs"
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => openEditDoctor(d)}
                  >
                    Sửa
                  </Button>
                  {d.isActive && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleDeactivateDoctor(d)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      ) : (
        <Table
          data={nurses}
          rowKey={(n) => n.id}
          emptyState={<EmptyState title="Chưa có điều dưỡng nào" />}
          columns={[
            {
              key: 'code',
              header: 'Mã ĐD',
              render: (n) => (
                <span className="font-mono text-xs font-bold text-teal-700 bg-teal-50 px-2 py-1 rounded-lg">
                  {n.nurseCode}
                </span>
              ),
            },
            {
              key: 'name',
              header: 'Điều dưỡng',
              render: (n) => (
                <div>
                  <p className="font-bold text-slate-900">{n.fullName}</p>
                  <p className="text-xs text-slate-600">
                    {n.email} {n.phone ? `• ${n.phone}` : ''}
                  </p>
                </div>
              ),
            },
            {
              key: 'dept',
              header: 'Chuyên khoa',
              render: (n) => <span className="font-semibold text-slate-800">{n.department.name}</span>,
            },
            {
              key: 'shift',
              header: 'Ca làm việc',
              render: (n) => <span className="text-xs text-slate-600">{n.shift || '—'}</span>,
            },
            {
              key: 'position',
              header: 'Chức vụ',
              render: (n) =>
                n.position === 'HEAD' ? (
                  <Badge variant="violet" size="sm">
                    Điều dưỡng trưởng
                  </Badge>
                ) : (
                  <span className="text-xs text-slate-600">Điều dưỡng</span>
                ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (n) => (
                <Badge variant={n.isActive ? 'emerald' : 'rose'} size="sm" dot>
                  {n.isActive ? 'Hoạt động' : 'Ngưng hoạt động'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: '',
              render: (n) => (
                <Button
                  variant="outline"
                  size="xs"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  onClick={() => openEditNurse(n)}
                >
                  Sửa
                </Button>
              ),
            },
          ]}
        />
      )}

      {/* Doctor Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        size="lg"
        title={editingDoc ? 'Cập nhật Thông tin Bác sĩ' : 'Thêm Bác sĩ mới'}
      >
        <form onSubmit={handleSaveDoctor} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Họ và tên"
              required
              value={docForm.fullName}
              onChange={(e) => setDocForm((f) => ({ ...f, fullName: e.target.value }))}
            />
            <Input
              label="Mã bác sĩ"
              required
              disabled={Boolean(editingDoc)}
              value={docForm.doctorCode}
              onChange={(e) => setDocForm((f) => ({ ...f, doctorCode: e.target.value }))}
            />
            {!editingDoc && (
              <>
                <Input
                  label="Email đăng nhập"
                  type="email"
                  required
                  value={docForm.email}
                  onChange={(e) => setDocForm((f) => ({ ...f, email: e.target.value }))}
                />
                <Input
                  label="Mật khẩu (tối thiểu 6 ký tự)"
                  type="password"
                  required
                  minLength={6}
                  value={docForm.password}
                  onChange={(e) => setDocForm((f) => ({ ...f, password: e.target.value }))}
                />
              </>
            )}
            <Input
              label="Học hàm / Danh xưng (VD: BS.CKII)"
              value={docForm.title}
              onChange={(e) => setDocForm((f) => ({ ...f, title: e.target.value }))}
            />
            <Input
              label="Số điện thoại"
              value={docForm.phone}
              onChange={(e) => setDocForm((f) => ({ ...f, phone: e.target.value }))}
            />
            <Select
              label="Chuyên khoa"
              value={docForm.departmentId}
              onChange={(e) => setDocForm((f) => ({ ...f, departmentId: e.target.value }))}
              required
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              label="Phòng khám phụ trách"
              value={docForm.roomId}
              onChange={(e) => setDocForm((f) => ({ ...f, roomId: e.target.value }))}
            >
              <option value="">-- Chưa phân phòng --</option>
              {rooms
                .filter((r) => r.roomType === 'EXAMINATION' || !docForm.departmentId || r.departmentId === docForm.departmentId)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
            </Select>
            <Input
              label="Chuyên môn sâu"
              required
              value={docForm.specialty}
              onChange={(e) => setDocForm((f) => ({ ...f, specialty: e.target.value }))}
            />
            <Input
              label="Phí khám (VNĐ)"
              type="number"
              min={0}
              step={10000}
              value={docForm.consultationFee}
              onChange={(e) =>
                setDocForm((f) => ({ ...f, consultationFee: Number(e.target.value) }))
              }
            />
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={docForm.isOnDuty}
                onChange={(e) => setDocForm((f) => ({ ...f, isOnDuty: e.target.checked }))}
                className="h-4 w-4 rounded text-[#1D5BB8]"
              />
              Đang trong ca trực (hiển thị trên Dashboard)
            </label>
            {editingDoc && (
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={docForm.isActive}
                  onChange={(e) => setDocForm((f) => ({ ...f, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded text-[#1D5BB8]"
                />
                Tài khoản hoạt động
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDocModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Lưu bác sĩ
            </Button>
          </div>
        </form>
      </Modal>

      {/* Nurse Modal */}
      <Modal
        open={nurseModalOpen}
        onClose={() => setNurseModalOpen(false)}
        title={editingNurse ? 'Cập nhật Thông tin Điều dưỡng' : 'Thêm Điều dưỡng mới'}
      >
        <form onSubmit={handleSaveNurse} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Họ và tên"
              required
              value={nurseForm.fullName}
              onChange={(e) => setNurseForm((f) => ({ ...f, fullName: e.target.value }))}
            />
            <Input
              label="Mã điều dưỡng"
              required
              disabled={Boolean(editingNurse)}
              value={nurseForm.nurseCode}
              onChange={(e) => setNurseForm((f) => ({ ...f, nurseCode: e.target.value }))}
            />
            {!editingNurse && (
              <>
                <Input
                  label="Email đăng nhập"
                  type="email"
                  required
                  value={nurseForm.email}
                  onChange={(e) => setNurseForm((f) => ({ ...f, email: e.target.value }))}
                />
                <Input
                  label="Mật khẩu (tối thiểu 6 ký tự)"
                  type="password"
                  required
                  minLength={6}
                  value={nurseForm.password}
                  onChange={(e) => setNurseForm((f) => ({ ...f, password: e.target.value }))}
                />
              </>
            )}
            <Select
              label="Khoa phụ trách"
              value={nurseForm.departmentId}
              onChange={(e) => setNurseForm((f) => ({ ...f, departmentId: e.target.value }))}
              required
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Input
              label="Ca trực"
              value={nurseForm.shift}
              onChange={(e) => setNurseForm((f) => ({ ...f, shift: e.target.value }))}
            />
            <Select
              label="Chức vụ"
              value={nurseForm.position}
              onChange={(e) => setNurseForm((f) => ({ ...f, position: e.target.value as 'STAFF' | 'HEAD' }))}
            >
              <option value="STAFF">Điều dưỡng</option>
              <option value="HEAD">Điều dưỡng trưởng khoa (phân công buồng theo ca)</option>
            </Select>
            <Input
              label="Số điện thoại"
              value={nurseForm.phone}
              onChange={(e) => setNurseForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNurseModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Lưu điều dưỡng
            </Button>
          </div>
        </form>
      </Modal>

    </div>
  );
};
