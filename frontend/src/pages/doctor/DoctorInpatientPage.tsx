import React, { useCallback, useEffect, useState } from 'react';
import { FileSignature, FileText, Plus, Send, Stethoscope, Trash2 } from 'lucide-react';
import { doctorApi } from '@/lib/api';
import { bhytApi, fmtDateVi, type ReferralDto } from '@/lib/bhyt-api';
import {
  CARE_LEVEL_SHORT,
  inpatientApi,
  OUTCOME_OPTIONS,
  type DischargeOutcome,
  type StayDetail,
  type TreatmentSheet,
} from '@/lib/inpatient-api';
import { formatDateVN, getTodayISODate } from '@/lib/format';
import { StayListPanel } from '@/components/inpatient/StayListPanel';
import { DischargeSummaryView } from '@/components/documents/DischargeSummaryView';
import { ReferralLetterView } from '@/components/documents/ReferralLetterView';
import { PrintableDocModal } from '@/components/documents/PrintableDocModal';
import {
  OrderItemsEditor,
  OrderList,
  ResponsibleNurseNote,
  orderItemProblem,
  toOrderInputs,
  type DraftOrderItem,
} from '@/components/orders/OrderComponents';
import type { MedicalOrderDto } from '@/types';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Spinner, Tabs, Textarea, useToast } from '@/components/ui';

type MedRow = TreatmentSheet['medications'][number];

/** Bác sĩ — tờ điều trị hằng ngày, giấy ra viện, giấy chuyển tuyến đi. */
export const DoctorInpatientPage: React.FC = () => {
  const [tab, setTab] = useState<'inpatient' | 'referrals'>('inpatient');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Stethoscope className="h-6 w-6 text-[#1D5BB8]" />
          Điều trị nội trú &amp; giấy tờ
        </h1>
        <p className="text-sm text-slate-500">Tờ điều trị hằng ngày, giấy ra viện và giấy chuyển tuyến.</p>
      </div>
      <Tabs
        items={[
          { id: 'inpatient', label: 'Người bệnh nội trú', icon: <FileText className="h-4 w-4" /> },
          { id: 'referrals', label: 'Giấy chuyển tuyến', icon: <Send className="h-4 w-4" /> },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as 'inpatient' | 'referrals')}
        variant="underline"
      />
      {tab === 'inpatient' ? <InpatientTab /> : <ReferralsTab />}
    </div>
  );
};

// ---------------------------------------------------------------------------
const InpatientTab: React.FC = () => {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StayDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [section, setSection] = useState<'sheets' | 'discharge' | 'referral'>('sheets');

  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        setDetail(await inpatientApi.getStay(id));
      } catch (e) {
        toast.error('Không tải được hồ sơ nội trú', e instanceof Error ? e.message : undefined);
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (selectedId) void load(selectedId);
  }, [selectedId, load]);

  const onUpdated = (d: StayDetail) => {
    setDetail(d);
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5">
      <StayListPanel selectedId={selectedId} onSelect={setSelectedId} refreshKey={refreshKey} showTreatmentFlag />
      <div className="space-y-4">
        {!selectedId ? (
          <Card padding="md">
            <EmptyState title="Chọn một người bệnh" description="Danh sách đánh dấu người chưa có tờ điều trị hôm nay." />
          </Card>
        ) : loading || !detail ? (
          <Card padding="md">
            <Spinner label="Đang tải..." />
          </Card>
        ) : (
          <>
            <Card padding="md" className="space-y-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">{detail.patientName}</h2>
                  <p className="text-xs text-slate-500">
                    {detail.patientCode} • {detail.stayCode} • {detail.bedLabel || detail.departmentName} • vào viện{' '}
                    {formatDateVN(detail.admittedAt)} (ngày thứ {detail.daysInHospital})
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {detail.careLevel && <Badge variant="amber">{CARE_LEVEL_SHORT[detail.careLevel]}</Badge>}
                  {detail.bhytCoverageRate > 0 && <Badge variant="blue">BHYT {detail.bhytCoverageRate}%</Badge>}
                </div>
              </div>
              {detail.admission && (
                <p className="text-sm">
                  <span className="text-slate-500">Chẩn đoán vào viện:</span> {detail.admission.diagnosis}
                  {detail.admission.icdCode ? ` (${detail.admission.icdCode})` : ''}
                </p>
              )}
              {detail.careNotes[0] && (
                <p className="text-xs text-slate-500">
                  Phiếu chăm sóc gần nhất ({detail.careNotes[0].authorName}): {detail.careNotes[0].observations}
                </p>
              )}
            </Card>
            <Tabs
              items={[
                { id: 'sheets', label: `Tờ điều trị (${detail.treatmentSheets.length})` },
                { id: 'discharge', label: detail.dischargeSummarySigned ? 'Giấy ra viện ✓' : 'Giấy ra viện' },
                { id: 'referral', label: 'Chuyển tuyến' },
              ]}
              activeId={section}
              onChange={(id) => setSection(id as typeof section)}
            />
            {section === 'sheets' && <TreatmentSheetSection detail={detail} onUpdated={onUpdated} />}
            {section === 'discharge' && <DischargeSection detail={detail} onUpdated={onUpdated} />}
            {section === 'referral' && (
              <OutgoingReferralForm
                source={{ inpatientStayId: detail.id }}
                defaultDiagnosis={detail.admission?.diagnosis ?? ''}
                defaultIcd={detail.admission?.icdCode ?? ''}
                onCreated={() => void load(detail.id)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

const TreatmentSheetSection: React.FC<{ detail: StayDetail; onUpdated: (d: StayDetail) => void }> = ({
  detail,
  onUpdated,
}) => {
  const toast = useToast();
  const [sheetDate, setSheetDate] = useState(getTodayISODate());
  const [progress, setProgress] = useState('');
  const [orders, setOrders] = useState('');
  const [careLevel, setCareLevel] = useState<string>(detail.careLevel ? String(detail.careLevel) : '');
  const [diet, setDiet] = useState('');
  const [meds, setMeds] = useState<MedRow[]>([]);
  const [orderItems, setOrderItems] = useState<DraftOrderItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isToday = sheetDate === getTodayISODate();
  const itemProblems = orderItems.map(orderItemProblem).filter(Boolean);
  const hasOrders = orders.trim().length >= 2 || orderItems.length > 0 || meds.some((m) => m.medicineName.trim());

  const stopOrder = async (o: MedicalOrderDto, reason: string) => {
    setBusyId(o.id);
    try {
      await doctorApi.stopOrder(o.id, reason);
      onUpdated(await inpatientApi.getStay(detail.id));
      toast.success(o.status === 'DRAFT' ? 'Đã hủy y lệnh nháp' : 'Đã ngưng y lệnh, các lần chưa làm đã được hủy');
    } catch (e) {
      toast.error('Không ngưng được y lệnh', e instanceof Error ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const copyPrevious = () => {
    const prev = detail.treatmentSheets[0];
    if (!prev) return;
    setOrders(prev.orders);
    setMeds(prev.medications);
    setDiet(prev.diet || '');
    if (prev.careLevel) setCareLevel(String(prev.careLevel));
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = await inpatientApi.addTreatmentSheet(detail.id, {
        sheetDate,
        progress: progress.trim(),
        orders: orders.trim(),
        orderItems: toOrderInputs(orderItems),
        medications: meds.filter((m) => m.medicineName.trim()),
        careLevel: careLevel ? Number(careLevel) : undefined,
        diet: diet.trim() || null,
      });
      onUpdated(d);
      setProgress('');
      setOrderItems([]);
      toast.success(
        'Đã lưu tờ điều trị',
        isToday ? 'Y lệnh thuốc và chăm sóc đã ký, điều dưỡng phụ trách buồng đã được báo' : undefined
      );
    } catch (e) {
      toast.error('Không lưu được tờ điều trị', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {detail.status === 'ACTIVE' && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900">Ghi tờ điều trị</h3>
            {detail.treatmentSheets.length > 0 && (
              <Button size="xs" variant="ghost" onClick={copyPrevious}>
                Chép y lệnh hôm trước
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input type="date" label="Ngày" value={sheetDate} onChange={(e) => setSheetDate(e.target.value)} />
            <Select
              label="Cấp chăm sóc"
              value={careLevel}
              onChange={(e) => setCareLevel(e.target.value)}
              options={[
                { value: '', label: 'Giữ nguyên' },
                { value: '1', label: 'Cấp I' },
                { value: '2', label: 'Cấp II' },
                { value: '3', label: 'Cấp III' },
              ]}
            />
            <Input label="Chế độ ăn" value={diet} onChange={(e) => setDiet(e.target.value)} />
          </div>
          <Textarea label="Diễn biến bệnh" value={progress} onChange={(e) => setProgress(e.target.value)} rows={3} />
          <ResponsibleNurseNote responsible={detail.responsibleNurses ?? null} />
          <Textarea
            label="Y lệnh ghi chú thêm (không tạo việc cho điều dưỡng)"
            value={orders}
            onChange={(e) => setOrders(e.target.value)}
            rows={2}
          />
          <div className="space-y-2">
            <p className="text-xs sm:text-sm font-semibold text-slate-800">Y lệnh theo dõi, chăm sóc, thủ thuật</p>
            <OrderItemsEditor items={orderItems} onChange={setOrderItems} allowMedication={false} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs sm:text-sm font-semibold text-slate-800">Thuốc <span className="font-normal text-slate-500">(ghi số lần, ví dụ "2 lần/ngày", để lên lịch dùng thuốc)</span></p>
              <Button
                size="xs"
                variant="ghost"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setMeds((m) => [...m, { medicineName: '', dosage: '', route: 'Uống', frequency: '' }])}
              >
                Thêm thuốc
              </Button>
            </div>
            {meds.map((m, i) => (
              <div key={i} className="grid grid-cols-[1fr_90px_80px_1fr_auto] gap-1.5 items-end">
                {(['medicineName', 'dosage', 'route', 'frequency'] as const).map((k) => (
                  <Input
                    key={k}
                    placeholder={{ medicineName: 'Tên thuốc', dosage: 'Liều', route: 'Đường', frequency: '2 lần/ngày' }[k]}
                    value={m[k] ?? ''}
                    onChange={(e) => setMeds((rows) => rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))}
                  />
                ))}
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label="Xóa thuốc"
                  onClick={() => setMeds((rows) => rows.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {!isToday && (
              <span className="text-xs text-slate-500 self-center mr-auto">
                Tờ điều trị không phải hôm nay: chỉ lưu hồ sơ, không tạo việc cho điều dưỡng.
              </span>
            )}
            <Button
              onClick={save}
              loading={saving}
              disabled={progress.trim().length < 2 || !hasOrders || itemProblems.length > 0}
            >
              Lưu tờ điều trị
            </Button>
          </div>
        </Card>
      )}
      <Card padding="md" className="space-y-2">
        <h3 className="font-bold text-slate-900">Y lệnh của đợt điều trị</h3>
        <OrderList
          orders={detail.orders ?? []}
          busyId={busyId}
          onStop={detail.status === 'ACTIVE' ? stopOrder : undefined}
          emptyText="Chưa có y lệnh có giờ thực hiện. Ghi tờ điều trị hôm nay để tạo y lệnh."
        />
      </Card>
      <Card padding="md" className="space-y-2">
        <h3 className="font-bold text-slate-900">Các tờ điều trị</h3>
        {detail.treatmentSheets.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có tờ điều trị.</p>
        ) : (
          detail.treatmentSheets.map((s) => (
            <div key={s.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1">
              <p className="text-xs text-slate-500">
                {formatDateVN(s.sheetDate)} • {s.authorName}
                {s.careLevel ? ` • ${CARE_LEVEL_SHORT[s.careLevel]}` : ''}
                {s.diet ? ` • Ăn: ${s.diet}` : ''}
              </p>
              <p className="whitespace-pre-line">
                <span className="font-semibold">Diễn biến:</span> {s.progress}
              </p>
              <p className="whitespace-pre-line">
                <span className="font-semibold">Y lệnh:</span> {s.orders}
              </p>
              {s.medications.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-slate-700">
                  {s.medications.map((m, i) => (
                    <li key={i}>{[m.medicineName, m.dosage, m.route, m.frequency].filter(Boolean).join(' • ')}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </Card>
    </div>
  );
};

const DischargeSection: React.FC<{ detail: StayDetail; onUpdated: (d: StayDetail) => void }> = ({ detail, onUpdated }) => {
  const toast = useToast();
  const ds = detail.dischargeSummary;
  const [admissionDiagnosis, setAdmissionDiagnosis] = useState(ds?.admissionDiagnosis ?? detail.admission?.diagnosis ?? '');
  const [dischargeDiagnosis, setDischargeDiagnosis] = useState(ds?.dischargeDiagnosis ?? detail.admission?.diagnosis ?? '');
  const [icdCode, setIcdCode] = useState(ds?.icdCode ?? detail.admission?.icdCode ?? '');
  const [treatmentSummary, setTreatmentSummary] = useState(
    ds?.treatmentSummary ??
      detail.treatmentSheets
        .slice()
        .reverse()
        .map((s) => `${formatDateVN(s.sheetDate)}: ${s.progress}`)
        .join('\n')
  );
  const [procedures, setProcedures] = useState(ds?.procedures ?? '');
  const [condition, setCondition] = useState(ds?.conditionAtDischarge ?? '');
  const [outcome, setOutcome] = useState<DischargeOutcome>(ds?.outcome ?? 'DO');
  const [instructions, setInstructions] = useState(ds?.followUpInstructions ?? '');
  const [followUpDate, setFollowUpDate] = useState(ds?.followUpDate ?? '');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const signed = Boolean(ds?.signedAt);

  const save = async (sign: boolean) => {
    setSaving(true);
    try {
      const d = await inpatientApi.saveDischargeSummary(detail.id, {
        admissionDiagnosis: admissionDiagnosis.trim() || null,
        dischargeDiagnosis: dischargeDiagnosis.trim(),
        icdCode: icdCode.trim() || null,
        treatmentSummary: treatmentSummary.trim(),
        procedures: procedures.trim() || null,
        conditionAtDischarge: condition.trim(),
        outcome,
        followUpInstructions: instructions.trim() || null,
        followUpDate: followUpDate || null,
        sign,
      });
      onUpdated(d);
      toast.success(sign ? 'Đã ký giấy ra viện, người bệnh xem được trong ứng dụng' : 'Đã lưu bản nháp');
    } catch (e) {
      toast.error('Không lưu được giấy ra viện', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="md" className="space-y-3">
      {signed && (
        <Alert variant="success" title="Giấy ra viện đã ký">
          Không sửa được nữa. Bấm "Xem & in" để in cho người bệnh.
        </Alert>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Chẩn đoán vào viện" value={admissionDiagnosis} onChange={(e) => setAdmissionDiagnosis(e.target.value)} disabled={signed} />
        <Input label="Chẩn đoán ra viện" value={dischargeDiagnosis} onChange={(e) => setDischargeDiagnosis(e.target.value)} disabled={signed} />
        <Input label="Mã ICD-10" value={icdCode} onChange={(e) => setIcdCode(e.target.value.toUpperCase())} disabled={signed} />
        <Select
          label="Kết quả điều trị"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as DischargeOutcome)}
          options={OUTCOME_OPTIONS}
          disabled={signed}
        />
      </div>
      <Textarea label="Tóm tắt quá trình điều trị" value={treatmentSummary} onChange={(e) => setTreatmentSummary(e.target.value)} rows={5} disabled={signed} />
      <Textarea label="Thủ thuật, phẫu thuật (nếu có)" value={procedures} onChange={(e) => setProcedures(e.target.value)} rows={2} disabled={signed} />
      <Textarea label="Tình trạng khi ra viện" value={condition} onChange={(e) => setCondition(e.target.value)} rows={2} disabled={signed} />
      <Textarea label="Lời dặn" value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} disabled={signed} />
      <Input type="date" label="Hẹn tái khám" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} disabled={signed} />
      <div className="flex flex-wrap justify-end gap-2">
        {ds && (
          <Button variant="outline" onClick={() => setPreview(true)}>
            Xem &amp; in
          </Button>
        )}
        {!signed && (
          <>
            <Button variant="secondary" onClick={() => save(false)} loading={saving}>
              Lưu nháp
            </Button>
            <Button leftIcon={<FileSignature className="h-4 w-4" />} onClick={() => save(true)} loading={saving}>
              Ký giấy ra viện
            </Button>
          </>
        )}
      </div>
      {ds && (
        <PrintableDocModal open={preview} onClose={() => setPreview(false)} title={`Giấy ra viện ${ds.summaryCode}`}>
          <DischargeSummaryView summary={ds} />
        </PrintableDocModal>
      )}
    </Card>
  );
};

// ---------------------------------------------------------------------------
const OutgoingReferralForm: React.FC<{
  source: { medicalRecordId?: string; inpatientStayId?: string };
  defaultDiagnosis: string;
  defaultIcd: string;
  onCreated: (r: ReferralDto) => void;
}> = ({ source, defaultDiagnosis, defaultIcd, onCreated }) => {
  const toast = useToast();
  const [toFacilityName, setToFacilityName] = useState('');
  const [toFacilityCode, setToFacilityCode] = useState('');
  const [diagnosis, setDiagnosis] = useState(defaultDiagnosis);
  const [icdCode, setIcdCode] = useState(defaultIcd);
  const [reason, setReason] = useState('');
  const [summary, setSummary] = useState('');
  const [transport, setTransport] = useState('Tự túc');
  const [isChronic, setIsChronic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<ReferralDto | null>(null);

  const save = async () => {
    setSaving(true);
    try {
      const r = await bhytApi.createOutgoingReferral({
        ...source,
        toFacilityName: toFacilityName.trim(),
        toFacilityCode: toFacilityCode.trim() || null,
        diagnosis: diagnosis.trim() || null,
        icdCode: icdCode.trim() || null,
        reason: reason.trim(),
        treatmentSummary: summary.trim() || null,
        transportMode: transport.trim() || null,
        isChronic,
      });
      setCreated(r);
      onCreated(r);
      toast.success('Đã lập giấy chuyển tuyến', `Có hiệu lực đến ${fmtDateVi(r.validUntil)}`);
    } catch (e) {
      toast.error('Không lập được giấy chuyển tuyến', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="md" className="space-y-3">
      <h3 className="font-bold text-slate-900">Lập giấy chuyển tuyến đi</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Nơi chuyển đến" value={toFacilityName} onChange={(e) => setToFacilityName(e.target.value)} />
        <Input label="Mã cơ sở (nếu biết)" value={toFacilityCode} onChange={(e) => setToFacilityCode(e.target.value)} />
        <Input label="Chẩn đoán" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
        <Input label="Mã ICD-10" value={icdCode} onChange={(e) => setIcdCode(e.target.value.toUpperCase())} />
      </div>
      <Textarea label="Lý do chuyển" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
      <Textarea
        label="Tóm tắt điều trị (để trống sẽ lấy từ hồ sơ)"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        rows={3}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <Input label="Phương tiện vận chuyển" value={transport} onChange={(e) => setTransport(e.target.value)} />
        <label className="flex items-center gap-2 text-sm pb-2">
          <input type="checkbox" checked={isChronic} onChange={(e) => setIsChronic(e.target.checked)} />
          Bệnh mạn tính (giấy dùng đến hết năm)
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={save} loading={saving} disabled={toFacilityName.trim().length < 2 || reason.trim().length < 2}>
          Lập giấy chuyển tuyến
        </Button>
      </div>
      {created && (
        <PrintableDocModal open={Boolean(created)} onClose={() => setCreated(null)} title={`Giấy chuyển tuyến ${created.referralCode}`}>
          <ReferralLetterView referral={created} />
        </PrintableDocModal>
      )}
    </Card>
  );
};

const ReferralsTab: React.FC = () => {
  const toast = useToast();
  const [rows, setRows] = useState<ReferralDto[]>([]);
  const [records, setRecords] = useState<Array<{ recordId: string; label: string; diagnosis: string; icdCode: string }>>([]);
  const [recordId, setRecordId] = useState('');
  const [viewing, setViewing] = useState<ReferralDto | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [refs, patients] = await Promise.all([bhytApi.listReferrals({ direction: 'OUT' }), doctorApi.getMyPatients()]);
      setRows(refs);
      setRecords(
        patients.items
          .filter((p) => p.recordId)
          .slice(0, 60)
          .map((p) => ({
            recordId: p.recordId!,
            label: `${p.patientName} • ${formatDateVN(p.appointmentDate)} • ${p.diagnosis || 'chưa có chẩn đoán'}`,
            diagnosis: p.diagnosis || '',
            icdCode: p.icdCode || '',
          }))
      );
    } catch (e) {
      toast.error('Không tải được giấy chuyển tuyến', e instanceof Error ? e.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = records.find((r) => r.recordId === recordId);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <div className="space-y-3">
        <Card padding="md">
          <Select
            label="Chuyển tuyến từ lượt khám ngoại trú"
            value={recordId}
            onChange={(e) => setRecordId(e.target.value)}
            options={[{ value: '', label: 'Chọn hồ sơ khám' }, ...records.map((r) => ({ value: r.recordId, label: r.label }))]}
          />
        </Card>
        {selected && (
          <OutgoingReferralForm
            key={selected.recordId}
            source={{ medicalRecordId: selected.recordId }}
            defaultDiagnosis={selected.diagnosis}
            defaultIcd={selected.icdCode}
            onCreated={() => void load()}
          />
        )}
      </div>
      <Card padding="md" className="space-y-2">
        <h3 className="font-bold text-slate-900">Giấy chuyển tuyến đi đã lập</h3>
        {loading ? (
          <Spinner label="Đang tải..." />
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có giấy chuyển tuyến.</p>
        ) : (
          rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setViewing(r)}
              className="w-full text-left rounded-xl border border-slate-200 p-3 text-sm hover:border-[#9EC0EC]"
            >
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{r.patientName}</span>
                <Badge size="sm" variant={r.isValidToday ? 'emerald' : 'slate'}>
                  {r.isValidToday ? 'Còn hạn' : 'Hết hạn'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                {r.referralCode} • đến {r.toFacilityName} • cấp {fmtDateVi(r.issuedAt)}
              </p>
            </button>
          ))
        )}
      </Card>
      {viewing && (
        <PrintableDocModal open onClose={() => setViewing(null)} title={`Giấy chuyển tuyến ${viewing.referralCode}`}>
          <ReferralLetterView referral={viewing} />
        </PrintableDocModal>
      )}
    </div>
  );
};
