import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Search, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { nurseApi } from '@/lib/api';
import {
  bhytApi,
  fmtDateVi,
  ROUTING_OPTIONS,
  type AppointmentRoutingDto,
  type BhytRouting,
  type VisitType,
} from '@/lib/bhyt-api';
import { formatQueueNumber, getSessionShortLabel, getTodayISODate } from '@/lib/format';
import type { AppointmentDto } from '@/types';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Spinner, Textarea, useToast } from '@/components/ui';

/**
 * Quầy tiếp đón — đối tượng khám (BHYT / dịch vụ) và tuyến BHYT.
 * Luật BHYT sửa đổi 2024: có giấy chuyển tuyến / đăng ký ban đầu / cấp cứu → hưởng đủ mức thẻ;
 * tự đến khám ngoại trú → hưởng theo tỷ lệ của cấp cơ sở.
 */
export const NurseBhytPage: React.FC = () => {
  const toast = useToast();
  const [params] = useSearchParams();
  const [date, setDate] = useState(getTodayISODate());
  const [search, setSearch] = useState(params.get('search') || '');
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(params.get('appointmentId'));
  const [detail, setDetail] = useState<AppointmentRoutingDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form
  const [visitType, setVisitType] = useState<VisitType>('SERVICE');
  const [routing, setRouting] = useState<BhytRouting>('TU_DEN');
  const [useSavedReferral, setUseSavedReferral] = useState<string>('');
  const [refDocNumber, setRefDocNumber] = useState('');
  const [refFromCode, setRefFromCode] = useState('');
  const [refFromName, setRefFromName] = useState('');
  const [refIssuedAt, setRefIssuedAt] = useState(getTodayISODate());
  const [refValidUntil, setRefValidUntil] = useState('');
  const [refDiagnosis, setRefDiagnosis] = useState('');
  const [refIcd, setRefIcd] = useState('');
  const [refChronic, setRefChronic] = useState(false);
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [note, setNote] = useState('');

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const rows = await nurseApi.getAppointments({ date, search: search.trim() || undefined });
      setAppointments(rows.filter((a) => a.status !== 'CANCELLED'));
    } catch (e) {
      toast.error('Không tải được danh sách lượt khám', e instanceof Error ? e.message : undefined);
    } finally {
      setLoadingList(false);
    }
  }, [date, search, toast]);

  useEffect(() => {
    const t = setTimeout(loadList, 300);
    return () => clearTimeout(t);
  }, [loadList]);

  const loadDetail = useCallback(
    async (id: string) => {
      setLoadingDetail(true);
      try {
        const d = await bhytApi.getRouting(id);
        setDetail(d);
        setVisitType(d.visitType);
        setRouting(d.bhytRouting || (d.registeredHere ? 'DANG_KY_BAN_DAU' : 'TU_DEN'));
        setUseSavedReferral(d.referral?.id || '');
        setRegCode(d.registeredFacilityCode || '');
        setRegName(d.registeredFacilityName || '');
        setNote('');
      } catch (e) {
        toast.error('Không tải được thông tin BHYT', e instanceof Error ? e.message : undefined);
      } finally {
        setLoadingDetail(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const preview = useMemo(
    () => (detail && visitType === 'BHYT' ? detail.previews.find((p) => p.routing === routing) : null),
    [detail, visitType, routing]
  );

  const handleSave = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const payload: Parameters<typeof bhytApi.setRouting>[1] = {
        visitType,
        registeredFacilityCode: regCode.trim() || null,
        registeredFacilityName: regName.trim() || null,
        note: note.trim() || null,
      };
      if (visitType === 'BHYT') {
        payload.routing = routing;
        if (routing === 'CHUYEN_TUYEN') {
          if (useSavedReferral) payload.referralId = useSavedReferral;
          else
            payload.referral = {
              documentNumber: refDocNumber.trim() || null,
              fromFacilityCode: refFromCode.trim() || null,
              fromFacilityName: refFromName.trim(),
              issuedAt: refIssuedAt,
              validUntil: refValidUntil || undefined,
              diagnosis: refDiagnosis.trim(),
              icdCode: refIcd.trim() || null,
              isChronic: refChronic,
            };
        }
      }
      const updated = await bhytApi.setRouting(detail.appointmentId, payload);
      setDetail(updated);
      toast.success(
        'Đã lưu đối tượng khám',
        updated.bhytApplied ? `BHYT chi trả ${updated.bhytCoverageRate}%` : 'Khám dịch vụ (tự chi trả)'
      );
      void loadList();
    } catch (e) {
      toast.error('Không lưu được', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-[#1D5BB8]" />
          Đối tượng khám &amp; tuyến BHYT
        </h1>
        <p className="text-sm text-slate-500">
          Chọn khám BHYT hay dịch vụ, đối chiếu nơi đăng ký KCB ban đầu và giấy chuyển tuyến trước khi khám.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
        <Card padding="sm" className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" label="Ngày khám" value={date} onChange={(e) => setDate(e.target.value)} />
            <Input
              label="Tìm"
              placeholder="Tên, mã BN, SĐT"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          {loadingList ? (
            <Spinner label="Đang tải..." />
          ) : appointments.length === 0 ? (
            <EmptyState title="Không có lượt khám" description="Đổi ngày hoặc từ khóa tìm kiếm." />
          ) : (
            <ul className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-1">
              {appointments.map((a) => {
                const ext = a as AppointmentDto & { visitType?: VisitType; bhytCoverageRate?: number };
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(a.id)}
                      className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${
                        selectedId === a.id
                          ? 'border-[#1D5BB8] bg-[#EDF3FB]'
                          : 'border-slate-200 hover:border-[#9EC0EC] bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 truncate">{a.patientName}</span>
                        <Badge variant={ext.visitType === 'BHYT' ? 'blue' : 'slate'} size="sm">
                          {ext.visitType === 'BHYT' ? `BHYT ${ext.bhytCoverageRate ?? 0}%` : 'Dịch vụ'}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        STT {formatQueueNumber(a.queueNumber)} • {getSessionShortLabel(a.session)} • {a.doctorName}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card padding="md" className="space-y-4">
          {!selectedId ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="Chọn một lượt khám"
              description="Thông tin thẻ, tuyến và mức hưởng sẽ hiện ở đây."
            />
          ) : loadingDetail || !detail ? (
            <Spinner label="Đang tải..." />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">{detail.patientName}</h2>
                  <p className="text-xs text-slate-500">
                    {detail.appointmentCode} • ngày {fmtDateVi(detail.appointmentDate)}
                  </p>
                </div>
                <Badge variant={detail.bhytApplied ? 'blue' : 'slate'}>
                  Đang áp: {detail.bhytApplied ? `BHYT ${detail.bhytCoverageRate}% (${detail.bhytRoutingLabel})` : 'Khám dịch vụ'}
                </Badge>
              </div>

              {detail.card ? (
                <Alert variant={detail.card.valid ? 'success' : 'error'} title={`Thẻ ${detail.card.cardNumber}`}>
                  {detail.card.message} • Hạn {fmtDateVi(detail.card.validFrom)} – {fmtDateVi(detail.card.validTo)}
                </Alert>
              ) : (
                <Alert variant="warning" title="Chưa có thẻ BHYT">
                  Hồ sơ chưa khai báo số thẻ. Chỉ khám dịch vụ được, hoặc cập nhật thẻ ở hồ sơ bệnh nhân trước.
                </Alert>
              )}

              {detail.lockedByInvoices.length > 0 && (
                <Alert variant="warning" title="Đã lập hóa đơn">
                  Lượt khám đã có hóa đơn {detail.lockedByInvoices.join(', ')}. Thu ngân cần hủy hóa đơn chưa thu
                  trước khi đổi đối tượng hoặc tuyến.
                </Alert>
              )}

              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Đối tượng khám">
                {(['BHYT', 'SERVICE'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={visitType === v}
                    disabled={v === 'BHYT' && !detail.card?.valid}
                    onClick={() => setVisitType(v)}
                    className={`rounded-xl border px-3 py-2 text-left disabled:opacity-50 ${
                      visitType === v ? 'border-[#1D5BB8] ring-2 ring-[#1D5BB8]/20' : 'border-slate-200'
                    }`}
                  >
                    <span className="block font-bold text-sm">{v === 'BHYT' ? 'Khám BHYT' : 'Khám dịch vụ'}</span>
                    <span className="block text-[11px] text-slate-500">
                      {v === 'BHYT' ? 'Giảm trừ theo mức hưởng và tuyến' : 'Người bệnh tự chi trả toàn bộ'}
                    </span>
                  </button>
                ))}
              </div>

              {visitType === 'BHYT' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Mã nơi đăng ký KCB ban đầu"
                      value={regCode}
                      onChange={(e) => setRegCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
                      hint={`Mã An Tâm: ${detail.policy.hospitalBhytCode}`}
                    />
                    <Input label="Tên nơi đăng ký" value={regName} onChange={(e) => setRegName(e.target.value)} />
                  </div>
                  <Select
                    label="Tuyến khám"
                    value={routing}
                    onChange={(e) => setRouting(e.target.value as BhytRouting)}
                    options={ROUTING_OPTIONS}
                    hint={`${detail.policy.hospitalName} là cơ sở ${detail.policy.levelLabel.toLowerCase()}`}
                  />

                  {routing === 'CHUYEN_TUYEN' && (
                    <div className="rounded-xl border border-[#C7D6EA] bg-[#F6FAFF] p-3 space-y-3">
                      {detail.savedIncomingReferrals.length > 0 && (
                        <Select
                          label="Dùng giấy chuyển tuyến đã lưu"
                          value={useSavedReferral}
                          onChange={(e) => setUseSavedReferral(e.target.value)}
                          options={[
                            { value: '', label: 'Nhập giấy mới' },
                            ...detail.savedIncomingReferrals.map((r) => ({
                              value: r.id,
                              label: `${r.fromFacilityName} • ${r.diagnosis} • hạn ${fmtDateVi(r.validUntil)}`,
                            })),
                          ]}
                        />
                      )}
                      {!useSavedReferral && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input label="Số giấy" value={refDocNumber} onChange={(e) => setRefDocNumber(e.target.value)} />
                          <Input label="Mã cơ sở chuyển" value={refFromCode} onChange={(e) => setRefFromCode(e.target.value)} />
                          <div className="sm:col-span-2">
                            <Input
                              label="Cơ sở chuyển đến (nơi cấp giấy)"
                              value={refFromName}
                              onChange={(e) => setRefFromName(e.target.value)}
                            />
                          </div>
                          <Input type="date" label="Ngày cấp" value={refIssuedAt} onChange={(e) => setRefIssuedAt(e.target.value)} />
                          <Input
                            type="date"
                            label="Có giá trị đến"
                            value={refValidUntil}
                            onChange={(e) => setRefValidUntil(e.target.value)}
                            hint="Để trống: 10 ngày, hoặc hết năm nếu bệnh mạn tính"
                          />
                          <Input label="Chẩn đoán" value={refDiagnosis} onChange={(e) => setRefDiagnosis(e.target.value)} />
                          <Input label="Mã ICD-10" value={refIcd} onChange={(e) => setRefIcd(e.target.value.toUpperCase())} />
                          <label className="sm:col-span-2 flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={refChronic} onChange={(e) => setRefChronic(e.target.checked)} />
                            Bệnh mạn tính (giấy dùng đến hết năm)
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {preview && (
                    <Alert variant={preview.levelRate === 100 ? 'success' : 'warning'} title={`Mức hưởng: ${preview.effectiveRate}%`}>
                      {preview.explanation}
                    </Alert>
                  )}
                </div>
              )}

              <Textarea label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
              <div className="flex justify-end">
                <Button onClick={handleSave} loading={saving} disabled={detail.lockedByInvoices.length > 0}>
                  Lưu đối tượng khám
                </Button>
              </div>
              <p className="text-[11px] text-slate-400">{detail.policy.legalBasis}</p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};
