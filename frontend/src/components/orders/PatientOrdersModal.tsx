import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { doctorApi } from '@/lib/api';
import type { MedicalOrderDto, PatientOrdersDto, ProcedureRoomDto } from '@/types';
import { Alert, Button, Modal, Select, Spinner, useToast } from '@/components/ui';
import {
  OrderItemsEditor,
  OrderList,
  ResponsibleNurseNote,
  orderItemProblem,
  toOrderInputs,
  type DraftOrderItem,
} from './OrderComponents';

/**
 * Bác sĩ ra y lệnh cho một người bệnh.
 * - Nội trú: y lệnh gắn đợt điều trị, điều dưỡng được tra theo giường → buồng → ca.
 * - Ngoại trú (theo dõi tại chỗ): y lệnh gắn hồ sơ khám, chọn phòng thủ thuật / lưu theo dõi.
 */
export const PatientOrdersModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patientId: string;
  patientName: string;
  patientCode: string;
  /** Nội trú: bỏ trống cả hai, máy chủ tự lấy đợt nội trú đang điều trị */
  inpatient: boolean;
  medicalRecordId?: string | null;
  /** Ngoại trú chưa có hồ sơ: tạo hồ sơ nháp rồi trả về id */
  ensureRecord?: () => Promise<string>;
  onChanged?: () => void;
}> = ({ open, onClose, patientId, patientName, patientCode, inpatient, medicalRecordId, ensureRecord, onChanged }) => {
  const toast = useToast();
  const [data, setData] = useState<PatientOrdersDto | null>(null);
  const [rooms, setRooms] = useState<ProcedureRoomDto[]>([]);
  const [roomId, setRoomId] = useState('');
  const [items, setItems] = useState<DraftOrderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(medicalRecordId ?? null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [orders, procRooms] = await Promise.all([
        doctorApi.getPatientOrders(patientId),
        inpatient ? Promise.resolve([] as ProcedureRoomDto[]) : doctorApi.getProcedureRooms(),
      ]);
      setData(orders);
      setRooms(procRooms);
      setRoomId((cur) => cur || procRooms[0]?.id || '');
    } catch (err) {
      toast.error('Không tải được y lệnh', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setLoading(false);
    }
  }, [patientId, inpatient, toast]);

  useEffect(() => {
    if (!open) return;
    setItems([]);
    setRecordId(medicalRecordId ?? null);
    void load();
  }, [open, load, medicalRecordId]);

  // Ngoại trú: chỉ hiện y lệnh của lượt khám này
  const visibleOrders = (data?.orders || []).filter((o) =>
    inpatient ? Boolean(o.stayId) : recordId ? o.medicalRecordId === recordId : false
  );

  const problems = items.map(orderItemProblem).filter(Boolean);

  const submit = async (sign: boolean) => {
    if (items.length === 0 || problems.length > 0) return;
    setSaving(true);
    try {
      let mrId = recordId;
      if (!inpatient && !mrId) {
        if (!ensureRecord) throw new Error('Chưa có hồ sơ khám để gắn y lệnh');
        mrId = await ensureRecord();
        setRecordId(mrId);
      }
      await doctorApi.createOrders({
        patientId,
        medicalRecordId: inpatient ? undefined : mrId || undefined,
        executionRoomId: !inpatient && roomId ? roomId : undefined,
        sign,
        items: toOrderInputs(items),
      });
      toast.success(sign ? 'Đã ký y lệnh, điều dưỡng phụ trách đã được báo' : 'Đã lưu y lệnh nháp');
      setItems([]);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error('Không lưu được y lệnh', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  const handleSign = async (o: MedicalOrderDto) => {
    setBusyId(o.id);
    try {
      await doctorApi.signOrders([o.id]);
      toast.success('Đã ký y lệnh');
      await load();
      onChanged?.();
    } catch (err) {
      toast.error('Không ký được y lệnh', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleStop = async (o: MedicalOrderDto, reason: string) => {
    setBusyId(o.id);
    try {
      await doctorApi.stopOrder(o.id, reason);
      toast.success(o.status === 'DRAFT' ? 'Đã hủy y lệnh nháp' : 'Đã ngưng y lệnh');
      await load();
      onChanged?.();
    } catch (err) {
      toast.error('Không ngưng được y lệnh', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const roomName = rooms.find((r) => r.id === roomId)?.name ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="2xl"
      title={`Y lệnh — ${patientName}`}
      description={`Mã BN: ${patientCode} · Y lệnh ra cho người bệnh, không chọn điều dưỡng`}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button
            variant="outline"
            onClick={() => void submit(false)}
            disabled={saving || items.length === 0 || problems.length > 0}
          >
            Lưu nháp
          </Button>
          <Button
            variant="success"
            onClick={() => void submit(true)}
            loading={saving}
            disabled={items.length === 0 || problems.length > 0}
          >
            Ký và gửi y lệnh
          </Button>
        </div>
      }
    >
      {loading && !data ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-4">
          {inpatient ? (
            <ResponsibleNurseNote responsible={data?.responsible ?? null} />
          ) : (
            <div className="space-y-2">
              {rooms.length > 0 ? (
                <Select
                  label="Nơi thực hiện / lưu theo dõi"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  options={rooms.map((r) => ({ value: r.id, label: `${r.name} (${r.departmentName})` }))}
                />
              ) : (
                <Alert variant="warning">
                  Chưa có phòng thủ thuật / lưu theo dõi. Y lệnh sẽ báo cho điều dưỡng cả khoa.
                </Alert>
              )}
              <ResponsibleNurseNote responsible={null} outpatientRoom={roomName} />
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Ra y lệnh mới</h3>
            <OrderItemsEditor items={items} onChange={setItems} />
            {problems.length > 0 && (
              <p className="text-xs text-amber-700 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> Hoàn thiện các y lệnh đánh dấu trước khi lưu.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              {inpatient ? 'Y lệnh trong đợt điều trị' : 'Y lệnh của lượt khám'} ({visibleOrders.length})
            </h3>
            <OrderList orders={visibleOrders} busyId={busyId} onSign={handleSign} onStop={handleStop} />
          </div>
        </div>
      )}
    </Modal>
  );
};
