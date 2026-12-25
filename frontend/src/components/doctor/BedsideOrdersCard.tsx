import React, { useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import type { MedicalOrderDto, NursingOrderItem } from '@/types';
import { Badge, Button, Card, CardContent, Input } from '@/components/ui';
import { OrderList } from '@/components/orders/OrderComponents';

/**
 * Y lệnh tại chỗ trong lượt khám ngoại trú (ví dụ uống hạ sốt rồi lưu theo dõi 30 phút).
 * Y lệnh gắn với người bệnh và phòng thủ thuật / lưu theo dõi của khoa, không chọn điều dưỡng.
 * Lưu nháp cùng hồ sơ; khi "Công bố" bệnh án, y lệnh được ký và báo điều dưỡng phân công phòng đó.
 */

const newId = () => `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export const FEVER_PRESET = (): NursingOrderItem => ({
  id: newId(),
  title: 'Uống hạ sốt Paracetamol 500mg, theo dõi tại chỗ 30 phút',
  medicationName: 'Paracetamol 500mg',
  dosage: '1 viên',
  monitoringMinutes: 30,
  instructions: 'Đo lại nhiệt độ sau 30 phút. Báo bác sĩ nếu nhiệt độ còn ≥ 38,5°C.',
  status: 'PENDING',
});

export const BedsideOrdersCard: React.FC<{
  items: NursingOrderItem[];
  setItems: React.Dispatch<React.SetStateAction<NursingOrderItem[]>>;
  signedOrders: MedicalOrderDto[];
  locked: boolean;
}> = ({ items, setItems, signedOrders, locked }) => {
  const [title, setTitle] = useState('');
  const [medicationName, setMedicationName] = useState('');
  const [dosage, setDosage] = useState('');
  const [minutes, setMinutes] = useState('');

  const add = () => {
    if (!title.trim()) return;
    setItems((prev) => [
      ...prev,
      {
        id: newId(),
        title: title.trim(),
        medicationName: medicationName.trim() || null,
        dosage: dosage.trim() || null,
        monitoringMinutes: minutes ? Number(minutes) : null,
        instructions: null,
        status: 'PENDING',
      },
    ]);
    setTitle('');
    setMedicationName('');
    setDosage('');
    setMinutes('');
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-teal-600" /> Y lệnh tại chỗ
          </h3>
          {items.length > 0 && <Badge variant="amber">{items.length} chờ ký khi công bố</Badge>}
        </div>
        <p className="text-xs text-slate-500">
          Y lệnh ra cho người bệnh. Điều dưỡng được phân công phòng thủ thuật / lưu theo dõi trong ca sẽ nhận và thực hiện.
        </p>

        {items.map((o) => (
          <div key={o.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-sm">
            <div>
              <div className="font-semibold text-slate-900">{o.title}</div>
              <div className="text-xs text-slate-500">
                {[o.medicationName, o.dosage, o.monitoringMinutes ? `theo dõi ${o.monitoringMinutes} phút` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
            {!locked && (
              <Button
                size="xs"
                variant="ghost"
                aria-label="Bỏ y lệnh"
                onClick={() => setItems((prev) => prev.filter((x) => x.id !== o.id))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}

        {!locked && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_110px_110px_auto] gap-2 items-end">
              <Input placeholder="Nội dung y lệnh" aria-label="Nội dung y lệnh" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Input
                placeholder="Thuốc (nếu có)"
                aria-label="Thuốc"
                value={medicationName}
                onChange={(e) => setMedicationName(e.target.value)}
              />
              <Input placeholder="Liều" aria-label="Liều" value={dosage} onChange={(e) => setDosage(e.target.value)} />
              <Input
                type="number"
                min={1}
                placeholder="Theo dõi (phút)"
                aria-label="Theo dõi sau (phút)"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
              <Button size="sm" variant="outline" onClick={add} disabled={!title.trim()} leftIcon={<Plus className="h-4 w-4" />}>
                Thêm
              </Button>
            </div>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                if (items.some((o) => /hạ sốt/i.test(o.title))) return;
                setItems((prev) => [...prev, FEVER_PRESET()]);
              }}
            >
              + Y lệnh hạ sốt theo dõi tại chỗ 30 phút
            </Button>
          </>
        )}

        {signedOrders.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-600">Y lệnh đã ký của lượt khám</div>
            <OrderList orders={signedOrders} />
          </div>
        )}
      </CardContent>
    </Card>
  );
};
