import { PrescriptionItemJson } from '../types';
import { addDays, getTodayDateString } from './date';

export interface MedicationReminderSlot {
  id: string;
  medicineName: string;
  dosage: string;
  frequencyLabel: string;
  timeOfDay: string;
  sessionLabel: 'Sáng' | 'Trưa' | 'Tối';
  durationDays: number;
  startDate: string;
  endDate: string;
  instructions: string;
}

interface ParsedScheduleSlot {
  timeOfDay: string;
  sessionLabel: 'Sáng' | 'Trưa' | 'Tối';
}

function resolveDailySlots(frequency?: string | null, dosage?: string | null): ParsedScheduleSlot[] {
  const combined = `${frequency || ''} ${dosage || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const slots: ParsedScheduleSlot[] = [];
  if (combined.includes('sang')) slots.push({ timeOfDay: '07:30', sessionLabel: 'Sáng' });
  if (combined.includes('trua')) slots.push({ timeOfDay: '12:00', sessionLabel: 'Trưa' });
  if (combined.includes('toi') || combined.includes('chieu')) {
    slots.push({ timeOfDay: '19:30', sessionLabel: 'Tối' });
  }
  if (slots.length > 0) return slots;

  if (combined.includes('3 lan') || combined.includes('x 3')) {
    return [
      { timeOfDay: '07:30', sessionLabel: 'Sáng' },
      { timeOfDay: '12:00', sessionLabel: 'Trưa' },
      { timeOfDay: '19:30', sessionLabel: 'Tối' }
    ];
  }
  if (combined.includes('1 lan') || combined.includes('x 1')) {
    return [{ timeOfDay: '08:00', sessionLabel: 'Sáng' }];
  }
  return [
    { timeOfDay: '07:30', sessionLabel: 'Sáng' },
    { timeOfDay: '19:30', sessionLabel: 'Tối' }
  ];
}

export function buildMedicationSchedule(
  items: PrescriptionItemJson[],
  startDateStr?: string
): MedicationReminderSlot[] {
  const start = startDateStr || getTodayDateString();
  const slots: MedicationReminderSlot[] = [];

  for (const item of items) {
    const durationDays = Math.max(1, Number(item.durationDays || 5));
    const end = addDays(start, Math.max(0, durationDays - 1));
    const dailySlots = resolveDailySlots(item.frequency, item.dosage);
    for (const ds of dailySlots) {
      slots.push({
        id: `${item.medicineId}-${ds.timeOfDay}`,
        medicineName: item.medicineName,
        dosage: item.dosage,
        frequencyLabel: item.frequency || `${dailySlots.length} lần/ngày`,
        timeOfDay: ds.timeOfDay,
        sessionLabel: ds.sessionLabel,
        durationDays,
        startDate: start,
        endDate: end,
        instructions: item.instructions || 'Uống theo hướng dẫn bác sĩ'
      });
    }
  }

  return slots.sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay));
}

export function buildMedicationScheduleIcs(
  prescriptionCode: string,
  slots: MedicationReminderSlot[]
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Benh Vien Da Khoa An Tam//Medication Reminder//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH'
  ];

  for (const slot of slots) {
    const compactDate = slot.startDate.replace(/-/g, '');
    const [hh, mm] = slot.timeOfDay.split(':');
    const uid = `${prescriptionCode}-${slot.id}@antam.vn`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTART:${compactDate}T${hh}${mm}00`,
      `RRULE:FREQ=DAILY;COUNT=${slot.durationDays}`,
      `SUMMARY:Uống thuốc ${slot.medicineName} (${slot.sessionLabel})`,
      `DESCRIPTION:Liều dùng: ${slot.dosage}. ${slot.instructions}. Đơn thuốc ${prescriptionCode}.`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:Đến giờ uống ${slot.medicineName}`,
      'TRIGGER:-PT5M',
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
