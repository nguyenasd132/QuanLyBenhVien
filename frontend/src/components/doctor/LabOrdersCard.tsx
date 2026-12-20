import React from 'react';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, Select } from '@/components/ui';
import { formatCurrencyVND } from '@/lib/format';
import { stripHtmlPlain } from '@/lib/text';
import type { AppointmentDto, ImagingStudyDto, LabOrderItem, ServiceDto } from '@/types';
import { ClipboardList, FileCheck2, FlaskConical, Plus, RefreshCw, ScanLine, Send, Trash2 } from 'lucide-react';
import { isImagingLabOrder, findMatchingPacsStudy } from '@/components/doctor/examHelpers';

interface LabOrdersCardProps {
  dispatchingCls: boolean;
  handleAddLabOrder: () => void;
  handleDispatchCls: () => Promise<void>;
  labOrders: LabOrderItem[];
  labTotalAmount: number;
  loadWorkspace: () => Promise<void>;
  pacsStudies: ImagingStudyDto[];
  recordStatus: "DRAFT" | "PUBLISHED" | null;
  selectedAppointment: AppointmentDto;
  selectedServiceToAdd: string;
  servicesCatalog: ServiceDto[];
  setActivePacsStudy: React.Dispatch<React.SetStateAction<ImagingStudyDto | null>>;
  setLabOrders: React.Dispatch<React.SetStateAction<LabOrderItem[]>>;
  setReportModalTarget: React.Dispatch<React.SetStateAction<{ order?: LabOrderItem; study?: ImagingStudyDto; } | null>>;
  setSelectedServiceToAdd: React.Dispatch<React.SetStateAction<string>>;
  setXrayPreview: React.Dispatch<React.SetStateAction<{ url: string; caption?: string; } | null>>;
}

/** Chỉ định cận lâm sàng & dịch vụ, theo dõi kết quả và phim PACS. */
export const LabOrdersCard: React.FC<LabOrdersCardProps> = ({
  dispatchingCls,
  handleAddLabOrder,
  handleDispatchCls,
  labOrders,
  labTotalAmount,
  loadWorkspace,
  pacsStudies,
  recordStatus,
  selectedAppointment,
  selectedServiceToAdd,
  servicesCatalog,
  setActivePacsStudy,
  setLabOrders,
  setReportModalTarget,
  setSelectedServiceToAdd,
  setXrayPreview
}) => (
  <Card>
    <CardHeader className="py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <FlaskConical className="h-4 w-4 text-[#1D5BB8]" />
        <CardTitle className="text-sm sm:text-base">
          Chỉ định Cận lâm sàng & Dịch vụ
        </CardTitle>
        {selectedAppointment.clinicalStage === 'WAITING_CLS' && (
          <Badge variant="amber" size="sm">
            Chờ kết quả CLS
          </Badge>
        )}
        {selectedAppointment.clinicalStage === 'CLS_READY' && (
          <Badge variant="emerald" size="sm">
            Đã có kết quả CLS
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="xs"
          variant="outline"
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadWorkspace()}
        >
          Tải kết quả CLS
        </Button>
        {labTotalAmount > 0 && (
          <Badge variant="blue">Phí DV: {formatCurrencyVND(labTotalAmount)}</Badge>
        )}
      </div>
    </CardHeader>
    <CardContent className="p-5 space-y-4">
      {selectedAppointment.clinicalStage === 'CLS_READY' && (
        <Alert variant="success" title="Đã có kết quả CLS">
          Phòng Xét nghiệm & Chẩn đoán hình ảnh đã trả đầy đủ kết quả. Vui lòng xem chỉ số và phim chụp bên dưới.
        </Alert>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex-1">
          <Select
            value={selectedServiceToAdd}
            onChange={(e) => setSelectedServiceToAdd(e.target.value)}
          >
            <option value="">-- Chọn xét nghiệm / dịch vụ cận lâm sàng --</option>
            {servicesCatalog
              .filter((s) => s.category !== 'CONSULTATION')
              .map((svc) => (
                <option key={svc.id} value={svc.id}>
                  [{svc.code}] {svc.name} — {formatCurrencyVND(svc.unitPrice)}
                </option>
              ))}
          </Select>
        </div>
        <Button
          variant="secondary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={handleAddLabOrder}
          disabled={!selectedServiceToAdd}
        >
          Thêm chỉ định
        </Button>
        <Button
          type="button"
          variant="primary"
          leftIcon={<Send className="h-4 w-4" />}
          loading={dispatchingCls}
          disabled={labOrders.length === 0 || recordStatus === 'PUBLISHED'}
          onClick={() => void handleDispatchCls()}
        >
          Gửi phiếu chỉ định CLS
        </Button>
      </div>

      {labOrders.length === 0 ? (
        <p className="text-xs text-slate-600">
          Chưa có chỉ định xét nghiệm / chẩn đoán hình ảnh.
        </p>
      ) : (
        <div className="space-y-2.5">
          {labOrders.map((order, idx) => {
            const isImaging = isImagingLabOrder(order);
            const matchedStudy = isImaging
              ? findMatchingPacsStudy(order, pacsStudies)
              : undefined;
            return (
              <div
                key={`${order.serviceId || order.testName}-${idx}`}
                className="p-3.5 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-[#1D5BB8]" />
                    <span className="text-sm font-bold text-slate-900">
                      {order.testName}
                    </span>
                    <Badge
                      variant={order.status === 'COMPLETED' ? 'emerald' : 'amber'}
                      size="sm"
                    >
                      {order.status === 'COMPLETED' ? 'Đã có kết quả' : 'Đã chỉ định'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isImaging && order.status === 'COMPLETED' && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
                        onClick={() => setReportModalTarget({ order })}
                      >
                        Xem phiếu kết quả
                      </Button>
                    )}
                    {recordStatus !== 'PUBLISHED' && (
                      <button
                        type="button"
                        onClick={() =>
                          setLabOrders((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                        title="Xóa chỉ định"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {order.metrics && order.metrics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {order.metrics.map((m, mIdx) => (
                      <span
                        key={mIdx}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                          m.flag === 'HIGH' || m.flag === 'LOW'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {m.name}: <strong>{m.value}</strong>
                        {m.unit ? ` ${m.unit}` : ''}
                        {m.flag === 'HIGH' ? ' ↑ Cao' : m.flag === 'LOW' ? ' ↓ Thấp' : ''}
                      </span>
                    ))}
                  </div>
                )}

                {(order.imageUrl || matchedStudy) && (
                  <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl bg-white border border-[#C7D6EA]">
                    <img
                      src={matchedStudy?.previewUrl || order.imageUrl}
                      alt={order.imageCaption || order.testName}
                      className="h-16 w-20 object-cover rounded border border-slate-300 bg-slate-900"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {matchedStudy?.title ||
                          order.imageCaption ||
                          'Phim chụp chẩn đoán hình ảnh'}
                      </p>
                      {order.technicianName && (
                        <p className="text-[11px] text-slate-500">
                          KTV thực hiện: {order.technicianName}
                        </p>
                      )}
                      {matchedStudy?.radiologistNote && (
                        <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                          KQ: {stripHtmlPlain(matchedStudy.radiologistNote)}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="primary"
                      leftIcon={<ScanLine className="h-3.5 w-3.5" />}
                      onClick={() => {
                        if (matchedStudy) {
                          setActivePacsStudy(matchedStudy);
                        } else if (order.imageUrl) {
                          setXrayPreview({
                            url: order.imageUrl,
                            caption: order.imageCaption || order.testName,
                          });
                        }
                      }}
                    >
                      PACS
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </CardContent>
  </Card>
);
