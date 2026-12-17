import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FileSignature,
  Lock,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { imagingApi } from '@/lib/api';
import { formatDateTimeVN } from '@/lib/format';
import { getRoleGroupMeta, useRbac } from '@/lib/rbac';
import { useAuth } from '@/contexts/AuthContext';
import {
  DicomPacsViewerModal,
  MODALITY_META,
} from '@/components/imaging/DicomPacsViewerModal';
import type {
  ImagingModality,
  ImagingStudyDto,
  PacsRadiologyReport,
  PacsReportStatus,
} from '@/types';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Spinner,
  useToast,
} from '@/components/ui';

type ReportStatusFilter = 'ALL' | 'PENDING' | 'READ_DONE' | 'APPROVED';

function getStudyReport(study: ImagingStudyDto): PacsRadiologyReport | null {
  const meta = study.dicomMetadata as Record<string, unknown> | undefined;
  if (!meta || typeof meta !== 'object' || !meta.pacsReport || typeof meta.pacsReport !== 'object') {
    return null;
  }
  return meta.pacsReport as PacsRadiologyReport;
}

function getStudyStatus(study: ImagingStudyDto): PacsReportStatus {
  return getStudyReport(study)?.status || 'DRAFT';
}

export const DoctorPacsPage: React.FC = () => {
  const toast = useToast();
  const { user } = useAuth();
  const { hasPermission, getUserRoleGroup } = useRbac();

  const roleGroup = getUserRoleGroup(user);
  const roleMeta = getRoleGroupMeta(roleGroup);
  const canInputPacs = hasPermission(user, 'PACS_DICOM_INPUT');

  const [loading, setLoading] = useState(true);
  const [studies, setStudies] = useState<ImagingStudyDto[]>([]);
  const [search, setSearch] = useState('');
  const [modalityFilter, setModalityFilter] = useState<'ALL' | ImagingModality>('ALL');
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('ALL');
  const [activeStudy, setActiveStudy] = useState<ImagingStudyDto | null>(null);

  const loadStudies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await imagingApi.listStudies({
        modality: modalityFilter === 'ALL' ? undefined : modalityFilter,
        search: search.trim() || undefined,
      });
      setStudies(data);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách ca chụp PACS',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [modalityFilter, search, toast]);

  useEffect(() => {
    if (canInputPacs) {
      void loadStudies();
    } else {
      setLoading(false);
    }
  }, [canInputPacs, loadStudies]);

  const counts = useMemo(() => {
    let pending = 0;
    let readDone = 0;
    let approved = 0;
    for (const s of studies) {
      const st = getStudyStatus(s);
      if (st === 'APPROVED') approved += 1;
      else if (st === 'READ_DONE') readDone += 1;
      else pending += 1;
    }
    return { total: studies.length, pending, readDone, approved };
  }, [studies]);

  const filteredStudies = useMemo(() => {
    if (statusFilter === 'ALL') return studies;
    return studies.filter((s) => {
      const st = getStudyStatus(s);
      if (statusFilter === 'PENDING') return st === 'DRAFT';
      return st === statusFilter;
    });
  }, [studies, statusFilter]);

  if (!canInputPacs) {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <Card className="border-amber-200 bg-white shadow-sm overflow-hidden">
          <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
                Phân hệ PACS / DICOM — Dành cho Bác sĩ Cận lâm sàng &amp; Chuyên khoa
              </h1>
              <p className="text-xs text-amber-800 mt-0.5">
                Quyền nhập liệu &amp; duyệt kết quả CĐHA / Nội soi được phân quyền bởi Giám đốc Bệnh viện.
              </p>
            </div>
          </div>

          <CardContent className="p-6 space-y-4 text-sm text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <span>Nhóm vai trò hiện tại của bạn:</span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${roleMeta.badgeClass}`}
              >
                {roleMeta.label}
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs leading-relaxed">
              <div className="flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Quy trình phân tách vai trò:</p>
                  <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-600">
                    <li>
                      <strong>Bác sĩ Lâm sàng:</strong> Khám bệnh, kê đơn, chỉ định CLS và{' '}
                      <strong>xem Phiếu KQ / Phim DICOM (chỉ đọc)</strong> trong màn hình Khám bệnh.
                    </li>
                    <li>
                      <strong>Bác sĩ CLS / Chuyên khoa (CĐHA, Nội soi, Siêu âm...):</strong> Đọc phim tại mục{' '}
                      <strong>PACS / DICOM</strong>, nhập mô tả hình ảnh, kết luận, duyệt, ký số và gửi kết quả về HIS.
                    </li>
                    <li>
                      <strong>Giám đốc Bệnh viện:</strong> Bật/tắt quyền hoặc gán bác sĩ vào nhóm{' '}
                      <em>BS CLS / Chuyên khoa</em> tại mục <strong>Phân quyền &amp; Vai trò</strong>.
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {user?.role === 'ADMIN' ? (
                <Link to="/admin/permissions">
                  <Button variant="primary" size="sm">
                    Về Phân quyền &amp; Vai trò
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/doctor/exam">
                    <Button variant="primary" size="sm">
                      <Stethoscope className="h-4 w-4 mr-1.5" /> Quay lại Khám bệnh &amp; Kê đơn
                    </Button>
                  </Link>
                  <Link to="/doctor">
                    <Button variant="outline" size="sm">
                      Về Hàng đợi khám
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
              <ScanLine className="h-6 w-6 text-violet-600" />
              Trạm đọc phim PACS / DICOM
            </h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${roleMeta.badgeClass}`}
            >
              {roleMeta.label}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Dành cho Bác sĩ Cận lâm sàng &amp; Bác sĩ Chuyên khoa đọc phim, nhập mô tả hình ảnh, duyệt, ký số và gửi kết quả về HIS.
          </p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={() => void loadStudies()}>
          <RefreshCw className="h-4 w-4 mr-1.5" /> Làm mới danh sách
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 border-slate-200">
          <div className="text-xs font-semibold text-slate-500">Tổng ca chụp PACS</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{counts.total}</div>
        </Card>
        <Card className="p-4 border-amber-200 bg-amber-50/40">
          <div className="text-xs font-semibold text-amber-700 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> Chờ đọc / Đang đọc
          </div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{counts.pending}</div>
        </Card>
        <Card className="p-4 border-sky-200 bg-sky-50/40">
          <div className="text-xs font-semibold text-sky-700 flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" /> Đọc xong (Chờ duyệt)
          </div>
          <div className="text-2xl font-extrabold text-sky-700 mt-1">{counts.readDone}</div>
        </Card>
        <Card className="p-4 border-emerald-200 bg-emerald-50/40">
          <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
            <FileCheck2 className="h-3.5 w-3.5" /> Đã duyệt kết quả
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{counts.approved}</div>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-3.5 border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm bệnh nhân, mã BN, mã ca chụp, bộ phận..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'XRAY', 'CT', 'MRI', 'ULTRASOUND'] as const).map((mod) => (
              <button
                key={mod}
                type="button"
                onClick={() => setModalityFilter(mod)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  modalityFilter === mod
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {mod === 'ALL' ? 'Tất cả kỹ thuật' : MODALITY_META[mod].shortLabel}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Mọi trạng thái' },
                { id: 'PENDING', label: 'Đang đọc' },
                { id: 'READ_DONE', label: 'Đọc xong' },
                { id: 'APPROVED', label: 'Đã duyệt' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  statusFilter === st.id
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Worklist Table */}
      <Card className="overflow-hidden border-slate-200">
        {loading ? (
          <div className="py-14 flex items-center justify-center">
            <Spinner />
          </div>
        ) : filteredStudies.length === 0 ? (
          <div className="py-10">
            <EmptyState
              icon={<ScanLine className="h-10 w-10 text-slate-400" />}
              title="Chưa có ca chụp phù hợp"
              description="Thay đổi bộ lọc kỹ thuật hoặc trạng thái để xem các ca chụp trên hệ thống Orthanc PACS."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">Ca chụp / Kỹ thuật</th>
                  <th className="py-3 px-4">Bệnh nhân</th>
                  <th className="py-3 px-4">Trạng thái đọc</th>
                  <th className="py-3 px-4">Kết luận hiện tại</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredStudies.map((study) => {
                  const mod = MODALITY_META[study.modality];
                  const rep = getStudyReport(study);
                  const st = rep?.status || 'DRAFT';
                  return (
                    <tr key={study.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={study.previewUrl}
                            alt={study.title}
                            className="h-12 w-12 rounded-lg object-cover bg-slate-950 border border-slate-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Badge variant={mod.badgeVariant} size="sm">
                                {mod.shortLabel}
                              </Badge>
                              <span className="font-mono text-xs text-slate-500">
                                {study.studyCode}
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 truncate mt-0.5">
                              {study.title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {study.bodyPart} • {study.sliceCount} lát •{' '}
                              {formatDateTimeVN(study.capturedAt)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{study.patientName}</div>
                        <div className="text-xs font-mono text-slate-500">{study.patientCode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1">
                          {st === 'APPROVED' ? (
                            <Badge variant="emerald" size="sm">
                              Đã duyệt
                            </Badge>
                          ) : st === 'READ_DONE' ? (
                            <Badge variant="blue" size="sm">
                              Đọc xong
                            </Badge>
                          ) : (
                            <Badge variant="amber" size="sm">
                              Đang đọc
                            </Badge>
                          )}
                          {rep?.digitalSigned && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200"
                              title="Đã ký số"
                            >
                              <FileSignature className="h-3 w-3" /> Ký số
                            </span>
                          )}
                          {rep?.sentToHis && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200"
                              title="Đã gửi HIS"
                            >
                              <Send className="h-3 w-3" /> HIS
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="text-xs text-slate-700 line-clamp-2">
                          {(rep?.conclusion || study.radiologistNote) ? (
                            (rep?.conclusion || study.radiologistNote || '')
                              .replace(/<[^>]+>/g, ' ')
                              .replace(/&nbsp;/g, ' ')
                              .replace(/\s+/g, ' ')
                              .trim()
                          ) : (
                            <span className="italic text-slate-400">Chưa nhập kết luận</span>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => setActiveStudy(study)}
                        >
                          <ScanLine className="h-4 w-4 mr-1.5" />
                          {st === 'APPROVED' ? 'Xem / Sửa (duyệt)' : 'Đọc phim & Nhập KQ'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Viettel-style Split-View PACS Workstation */}
      <DicomPacsViewerModal
        open={Boolean(activeStudy)}
        study={activeStudy}
        canEditReport
        defaultShowReportPanel
        historyStudies={studies}
        onStudyUpdated={(updated) => {
          setActiveStudy(updated);
          setStudies((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        }}
        onClose={() => setActiveStudy(null)}
      />
    </div>
  );
};
