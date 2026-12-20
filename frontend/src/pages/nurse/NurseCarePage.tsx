import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, HeartPulse, Repeat } from 'lucide-react';
import {
  CARE_LEVEL_SHORT,
  inpatientApi,
  SHIFT_OPTIONS,
  type CareVitals,
  type HandoverList,
  type Shift,
  type StayDetail,
} from '@/lib/inpatient-api';
import { formatDateTimeVN, formatDateVN, getTodayISODate } from '@/lib/format';
import { StayListPanel } from '@/components/inpatient/StayListPanel';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Spinner, Tabs, Textarea, useToast } from '@/components/ui';

const VITAL_FIELDS: Array<{ key: keyof CareVitals; label: string; step?: string }> = [
  { key: 'temperature', label: 'Nhiệt độ (°C)', step: '0.1' },
  { key: 'heartRate', label: 'Mạch (l/ph)' },
  { key: 'bloodPressureSystolic', label: 'HA tâm thu' },
  { key: 'bloodPressureDiastolic', label: 'HA tâm trương' },
  { key: 'respiratoryRate', label: 'Nhịp thở' },
  { key: 'spo2', label: 'SpO₂ (%)' },
];

/** Chăm sóc nội trú — cấp chăm sóc, phiếu chăm sóc theo ca, bàn giao ca. */
export const NurseCarePage: React.FC = () => {
  const [tab, setTab] = useState<'care' | 'handover'>('care');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <HeartPulse className="h-6 w-6 text-[#1D5BB8]" />
          Chăm sóc nội trú
        </h1>
        <p className="text-sm text-slate-500">Phân cấp chăm sóc, ghi phiếu chăm sóc theo ca và bàn giao ca trực.</p>
      </div>
      <Tabs
        items={[
          { id: 'care', label: 'Phiếu chăm sóc', icon: <ClipboardList className="h-4 w-4" /> },
          { id: 'handover', label: 'Bàn giao ca', icon: <Repeat className="h-4 w-4" /> },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as 'care' | 'handover')}
        variant="underline"
      />
      {tab === 'care' ? <CareTab /> : <HandoverTab />}
    </div>
  );
};

const CareTab: React.FC = () => {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StayDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [shift, setShift] = useState<Shift | ''>('');
  const [vitals, setVitals] = useState<Record<string, string>>({});
  const [observations, setObservations] = useState('');
  const [problem, setProblem] = useState('');
  const [interventions, setInterventions] = useState('');
  const [evaluation, setEvaluation] = useState('');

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

  const changeLevel = async (level: number) => {
    if (!detail) return;
    try {
      setDetail(await inpatientApi.setCareLevel(detail.id, level));
      setRefreshKey((k) => k + 1);
      toast.success(`Đã chuyển sang chăm sóc ${CARE_LEVEL_SHORT[level]}`);
    } catch (e) {
      toast.error('Không đổi được cấp chăm sóc', e instanceof Error ? e.message : undefined);
    }
  };

  const saveNote = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const v: CareVitals = {};
      for (const f of VITAL_FIELDS) {
        const raw = vitals[f.key];
        if (raw !== undefined && raw !== '') v[f.key] = Number(raw);
      }
      const updated = await inpatientApi.addCareNote(detail.id, {
        shift: shift || undefined,
        vitals: v,
        observations: observations.trim(),
        nursingProblem: problem.trim() || null,
        interventions: interventions.trim() || null,
        evaluation: evaluation.trim() || null,
      });
      setDetail(updated);
      setVitals({});
      setObservations('');
      setProblem('');
      setInterventions('');
      setEvaluation('');
      setRefreshKey((k) => k + 1);
      toast.success('Đã lưu phiếu chăm sóc');
    } catch (e) {
      toast.error('Không lưu được phiếu chăm sóc', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const latestSheet = detail?.treatmentSheets[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5">
      <StayListPanel selectedId={selectedId} onSelect={setSelectedId} refreshKey={refreshKey} />
      <div className="space-y-4">
        {!selectedId ? (
          <Card padding="md">
            <EmptyState title="Chọn một người bệnh" description="Phiếu chăm sóc và y lệnh mới nhất sẽ hiện ở đây." />
          </Card>
        ) : loading || !detail ? (
          <Card padding="md">
            <Spinner label="Đang tải..." />
          </Card>
        ) : (
          <>
            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">{detail.patientName}</h2>
                  <p className="text-xs text-slate-500">
                    {detail.patientCode} • {detail.stayCode} • {detail.bedLabel || detail.departmentName} • vào viện{' '}
                    {formatDateVN(detail.admittedAt)} (ngày thứ {detail.daysInHospital})
                  </p>
                  {detail.admission && (
                    <p className="text-sm mt-1">
                      <span className="text-slate-500">Chẩn đoán:</span> {detail.admission.diagnosis}
                    </p>
                  )}
                </div>
                {detail.allergies.length > 0 && <Badge variant="rose">Có dị ứng</Badge>}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">Cấp chăm sóc</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[1, 2, 3].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => changeLevel(lv)}
                      disabled={detail.status !== 'ACTIVE'}
                      className={`rounded-xl border px-3 py-2 text-left text-xs disabled:opacity-50 ${
                        detail.careLevel === lv ? 'border-[#1D5BB8] ring-2 ring-[#1D5BB8]/20 bg-white' : 'border-slate-200 bg-white/60'
                      }`}
                    >
                      <span className="block font-bold text-sm">{CARE_LEVEL_SHORT[lv]}</span>
                      <span className="text-slate-500">{detail.careLevelLabels[String(lv)]?.split('— ')[1]}</span>
                    </button>
                  ))}
                </div>
              </div>
              {latestSheet ? (
                <Alert variant="info" title={`Y lệnh mới nhất (${formatDateVN(latestSheet.sheetDate)} • ${latestSheet.authorName})`}>
                  <p className="whitespace-pre-line">{latestSheet.orders}</p>
                  {latestSheet.diet && <p className="mt-1">Chế độ ăn: {latestSheet.diet}</p>}
                </Alert>
              ) : (
                <Alert variant="warning">Chưa có tờ điều trị nào cho đợt nội trú này.</Alert>
              )}
            </Card>

            {detail.status === 'ACTIVE' && (
              <Card padding="md" className="space-y-3">
                <h3 className="font-bold text-slate-900">Ghi phiếu chăm sóc</h3>
                <Select
                  label="Ca"
                  value={shift}
                  onChange={(e) => setShift(e.target.value as Shift | '')}
                  options={[{ value: '', label: 'Theo giờ hiện tại' }, ...SHIFT_OPTIONS]}
                />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {VITAL_FIELDS.map((f) => (
                    <Input
                      key={f.key}
                      type="number"
                      step={f.step}
                      label={f.label}
                      value={vitals[f.key] ?? ''}
                      onChange={(e) => setVitals((v) => ({ ...v, [f.key]: e.target.value }))}
                    />
                  ))}
                </div>
                <Textarea label="Theo dõi diễn biến" value={observations} onChange={(e) => setObservations(e.target.value)} rows={3} />
                <Textarea label="Vấn đề / chẩn đoán điều dưỡng" value={problem} onChange={(e) => setProblem(e.target.value)} rows={2} />
                <Textarea
                  label="Thực hiện y lệnh & can thiệp điều dưỡng"
                  value={interventions}
                  onChange={(e) => setInterventions(e.target.value)}
                  rows={3}
                />
                <Textarea label="Đánh giá" value={evaluation} onChange={(e) => setEvaluation(e.target.value)} rows={2} />
                <div className="flex justify-end">
                  <Button onClick={saveNote} loading={saving} disabled={observations.trim().length < 2}>
                    Lưu phiếu chăm sóc
                  </Button>
                </div>
              </Card>
            )}

            <Card padding="md" className="space-y-3">
              <h3 className="font-bold text-slate-900">Phiếu chăm sóc đã ghi ({detail.careNotes.length})</h3>
              {detail.careNotes.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có phiếu chăm sóc.</p>
              ) : (
                <ul className="space-y-2">
                  {detail.careNotes.map((n) => (
                    <li key={n.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1">
                      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {formatDateTimeVN(n.recordedAt)} • {n.shiftLabel} • {n.authorName}
                        </span>
                        {n.careLevel && <Badge size="sm" variant="slate">{CARE_LEVEL_SHORT[n.careLevel]}</Badge>}
                      </div>
                      {Object.keys(n.vitals || {}).length > 0 && (
                        <p className="text-xs text-slate-600">
                          {n.vitals.temperature != null && `T° ${n.vitals.temperature} • `}
                          {n.vitals.heartRate != null && `M ${n.vitals.heartRate} • `}
                          {n.vitals.bloodPressureSystolic != null &&
                            `HA ${n.vitals.bloodPressureSystolic}/${n.vitals.bloodPressureDiastolic ?? '?'} • `}
                          {n.vitals.respiratoryRate != null && `NT ${n.vitals.respiratoryRate} • `}
                          {n.vitals.spo2 != null && `SpO₂ ${n.vitals.spo2}%`}
                        </p>
                      )}
                      <p className="whitespace-pre-line">{n.observations}</p>
                      {n.nursingProblem && <p className="text-slate-600">Vấn đề: {n.nursingProblem}</p>}
                      {n.interventions && <p className="text-slate-600 whitespace-pre-line">Can thiệp: {n.interventions}</p>}
                      {n.evaluation && <p className="text-slate-600">Đánh giá: {n.evaluation}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

const HandoverTab: React.FC = () => {
  const toast = useToast();
  const [date, setDate] = useState(getTodayISODate());
  const [data, setData] = useState<HandoverList | null>(null);
  const [loading, setLoading] = useState(false);
  const [nurses, setNurses] = useState<Array<{ userId: string; fullName: string; nurseCode: string; sameDepartment: boolean }>>([]);
  const [stays, setStays] = useState<Array<{ id: string; patientName: string; bedLabel: string | null; careLevel: number | null }>>([]);
  const [shift, setShift] = useState<Shift | ''>('');
  const [toUserId, setToUserId] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await inpatientApi.listHandovers({ date });
      setData(d);
      const [n, s] = await Promise.all([
        inpatientApi.listHandoverNurses(),
        inpatientApi.listStays({ departmentId: d.departmentId }),
      ]);
      setNurses(n);
      setStays(s);
    } catch (e) {
      toast.error('Không tải được bàn giao ca', e instanceof Error ? e.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [date, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setSaving(true);
    try {
      await inpatientApi.createHandover({
        shiftDate: date,
        shift: shift || undefined,
        toUserId: toUserId || null,
        generalNotes: generalNotes.trim() || null,
        notes: Object.fromEntries(Object.entries(notes).filter(([, v]) => v.trim())),
      });
      setNotes({});
      setGeneralNotes('');
      toast.success('Đã lập biên bản bàn giao ca');
      void load();
    } catch (e) {
      toast.error('Không lập được biên bản', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const acknowledge = async (id: string) => {
    try {
      await inpatientApi.acknowledgeHandover(id);
      toast.success('Đã xác nhận nhận ca');
      void load();
    } catch (e) {
      toast.error('Không xác nhận được', e instanceof Error ? e.message : undefined);
    }
  };

  if (loading && !data) return <Spinner label="Đang tải..." />;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <Card padding="md" className="space-y-3">
        <h3 className="font-bold text-slate-900">
          Lập biên bản bàn giao • {data?.departmentName}
        </h3>
        {data && (
          <p className="text-xs text-slate-500">
            Ca hiện tại: {data.currentShift.label}, ngày {formatDateVN(data.currentShift.shiftDate)}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input type="date" label="Ngày" value={date} onChange={(e) => setDate(e.target.value)} />
          <Select
            label="Ca giao"
            value={shift}
            onChange={(e) => setShift(e.target.value as Shift | '')}
            options={[{ value: '', label: 'Ca hiện tại' }, ...SHIFT_OPTIONS]}
          />
          <Select
            label="Người nhận ca"
            value={toUserId}
            onChange={(e) => setToUserId(e.target.value)}
            options={[
              { value: '', label: 'Ai nhận trước thì xác nhận' },
              ...nurses.map((n) => ({ value: n.userId, label: `${n.fullName}${n.sameDepartment ? '' : ' (khoa khác)'}` })),
            ]}
          />
        </div>
        <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
          {stays.length === 0 ? (
            <p className="text-sm text-slate-500">Khoa không có người bệnh nội trú.</p>
          ) : (
            stays.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200 p-2.5">
                <p className="text-sm font-semibold">
                  {s.patientName}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    {s.bedLabel} {s.careLevel ? `• ${CARE_LEVEL_SHORT[s.careLevel]}` : ''}
                  </span>
                </p>
                <Input
                  placeholder="Lưu ý cho ca sau (để trống nếu không có)"
                  value={notes[s.id] ?? ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                />
              </div>
            ))
          )}
        </div>
        <Textarea label="Ghi chú chung" value={generalNotes} onChange={(e) => setGeneralNotes(e.target.value)} rows={2} />
        <div className="flex justify-end">
          <Button onClick={create} loading={saving}>
            Lập biên bản bàn giao
          </Button>
        </div>
      </Card>

      <Card padding="md" className="space-y-3">
        <h3 className="font-bold text-slate-900">Biên bản ngày {formatDateVN(date)}</h3>
        {!data || data.handovers.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có biên bản bàn giao.</p>
        ) : (
          data.handovers.map((h) => (
            <div key={h.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{h.shiftLabel}</span>
                {h.acknowledgedAt ? (
                  <Badge variant="emerald" size="sm">Đã nhận ca • {formatDateTimeVN(h.acknowledgedAt)}</Badge>
                ) : (
                  <Button size="xs" variant="secondary" onClick={() => acknowledge(h.id)}>
                    Xác nhận nhận ca
                  </Button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {h.fromName} giao{h.toName ? ` cho ${h.toName}` : ''} • {h.items.length} người bệnh
              </p>
              {h.generalNotes && <p className="whitespace-pre-line">{h.generalNotes}</p>}
              <ul className="text-xs space-y-0.5">
                {h.items
                  .filter((i) => i.note)
                  .map((i) => (
                    <li key={i.stayId}>
                      <span className="font-semibold">{i.patientName}</span> ({i.bedLabel || i.stayCode}): {i.note}
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
      </Card>
    </div>
  );
};
