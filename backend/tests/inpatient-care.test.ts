import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { currentShift } from '../src/services/inpatient-care.service';
import { uniquePhone } from './helpers/unique-phone';

/**
 * Nội trú hằng ngày: cấp chăm sóc, phiếu chăm sóc, bàn giao ca, tờ điều trị, giấy ra viện.
 */
const STAMP = Date.now();
const HANDOVER_DATE = '2099-02-03';
let nurseToken = '';
let nurse2Token = '';
let doctorToken = '';
let patientToken = '';
let patientUserId = '';
let patientId = '';
let stayId = '';
let departmentId = '';
let handoverId = '';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe('Ca trực hiện tại', () => {
  it('tính theo giờ Việt Nam, ca đêm sau 0h thuộc ngày hôm trước', () => {
    expect(currentShift(new Date('2026-12-18T01:00:00Z'))).toEqual({ shift: 'MORNING', shiftDate: '2026-12-18' });
    expect(currentShift(new Date('2026-12-18T08:00:00Z'))).toEqual({ shift: 'AFTERNOON', shiftDate: '2026-12-18' });
    expect(currentShift(new Date('2026-12-18T15:00:00Z'))).toEqual({ shift: 'NIGHT', shiftDate: '2026-12-18' });
    expect(currentShift(new Date('2026-12-18T20:00:00Z'))).toEqual({ shift: 'NIGHT', shiftDate: '2026-12-18' });
  });
});

describe('API nội trú: chăm sóc, bàn giao, tờ điều trị, giấy ra viện', () => {
  beforeAll(async () => {
    const login = (email: string) => request(app).post('/api/auth/login').send({ email, password: '123456' });
    const [n1, n2, d] = await Promise.all([
      login('mai.nurse@antam.vn'),
      login('vantuan.nurse@antam.vn'),
      login('long.doctor@antam.vn')
    ]);
    nurseToken = n1.body.data.token;
    nurse2Token = n2.body.data.token;
    doctorToken = d.body.data.token;
    const nurse = await prisma.nurse.findFirstOrThrow({ where: { user: { email: 'mai.nurse@antam.vn' } } });
    departmentId = nurse.departmentId;

    const email = `inpatient.care.${STAMP}@antam.vn`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash('123456', 4),
        fullName: 'Ngô Văn Nội Trú',
        phone: uniquePhone(),
        role: 'PATIENT',
        patientProfile: { create: { patientCode: `BN-IC-${String(STAMP).slice(-6)}` } }
      },
      include: { patientProfile: true }
    });
    patientUserId = user.id;
    patientId = user.patientProfile!.id;
    const stay = await prisma.inpatientStay.create({
      data: {
        stayCode: `NT-IC-${String(STAMP).slice(-6)}`,
        patientId,
        departmentId,
        admittedAt: new Date(Date.now() - 2 * 86_400_000),
        bedSegments: []
      }
    });
    stayId = stay.id;
    const pl = await login(email);
    patientToken = pl.body.data.token;
  });

  afterAll(async () => {
    await prisma.shiftHandover.deleteMany({ where: { shiftDate: new Date(`${HANDOVER_DATE}T00:00:00Z`) } });
    await prisma.inpatientStay.deleteMany({ where: { id: stayId } });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  it('điều dưỡng thấy người bệnh trong danh sách, đặt cấp chăm sóc và ghi phiếu chăm sóc', async () => {
    const list = await request(app).get('/api/inpatient/stays').query({ departmentId }).set(auth(nurseToken));
    expect(list.status).toBe(200);
    expect(list.body.data.some((s: { id: string }) => s.id === stayId)).toBe(true);

    const level = await request(app).put(`/api/inpatient/stays/${stayId}/care-level`).set(auth(nurseToken)).send({ careLevel: 1 });
    expect(level.status).toBe(200);
    expect(level.body.data.careLevel).toBe(1);

    const bad = await request(app).put(`/api/inpatient/stays/${stayId}/care-level`).set(auth(nurseToken)).send({ careLevel: 4 });
    expect(bad.status).toBe(400);

    const note = await request(app)
      .post(`/api/inpatient/stays/${stayId}/care-notes`)
      .set(auth(nurseToken))
      .send({
        shift: 'MORNING',
        vitals: { temperature: 37.8, heartRate: 92, spo2: 96 },
        observations: 'Tỉnh, sốt nhẹ, ăn kém',
        interventions: 'Chườm ấm, thực hiện y lệnh truyền dịch'
      });
    expect(note.status).toBe(201);
    expect(note.body.data.careNotes[0].vitals.temperature).toBe(37.8);
    expect(note.body.data.lastCareNoteAt).toBeTruthy();
  });

  it('bác sĩ ghi tờ điều trị; cấp chăm sóc theo chỉ định; không ghi cho ngày tương lai', async () => {
    const sheet = await request(app)
      .post(`/api/inpatient/stays/${stayId}/treatment-sheets`)
      .set(auth(doctorToken))
      .send({
        progress: 'Hết sốt, còn ho',
        orders: 'Tiếp tục kháng sinh, theo dõi nhiệt độ 2 lần/ngày',
        medications: [{ medicineName: 'Amoxicillin 500mg', dosage: '1 viên', frequency: '3 lần/ngày' }],
        careLevel: 2,
        diet: 'Cơm mềm'
      });
    expect(sheet.status).toBe(201);
    expect(sheet.body.data.careLevel).toBe(2);
    expect(sheet.body.data.treatmentSheetToday).toBe(true);

    const future = await request(app)
      .post(`/api/inpatient/stays/${stayId}/treatment-sheets`)
      .set(auth(doctorToken))
      .send({ sheetDate: '2099-01-01', progress: 'x x', orders: 'y y' });
    expect(future.status).toBe(400);

    const nurseTry = await request(app)
      .post(`/api/inpatient/stays/${stayId}/treatment-sheets`)
      .set(auth(nurseToken))
      .send({ progress: 'x x', orders: 'y y' });
    expect(nurseTry.status).toBe(403);
  });

  it('bàn giao ca: tự lấy danh sách người bệnh, không trùng ca, người nhận xác nhận', async () => {
    const nurse2 = await prisma.user.findUniqueOrThrow({ where: { email: 'vantuan.nurse@antam.vn' } });
    const created = await request(app)
      .post('/api/inpatient/handovers')
      .set(auth(nurseToken))
      .send({
        shiftDate: HANDOVER_DATE,
        shift: 'NIGHT',
        toUserId: nurse2.id,
        generalNotes: 'Khoa ổn định',
        notes: { [stayId]: 'Theo dõi sốt về đêm' }
      });
    expect(created.status).toBe(201);
    handoverId = created.body.data.id;
    const item = created.body.data.items.find((i: { stayId: string }) => i.stayId === stayId);
    expect(item.note).toBe('Theo dõi sốt về đêm');
    expect(item.careLevel).toBe(2);

    const dup = await request(app)
      .post('/api/inpatient/handovers')
      .set(auth(nurseToken))
      .send({ shiftDate: HANDOVER_DATE, shift: 'NIGHT' });
    expect(dup.status).toBe(409);

    const selfAck = await request(app).post(`/api/inpatient/handovers/${handoverId}/acknowledge`).set(auth(nurseToken));
    expect(selfAck.status).toBe(400);
    const ack = await request(app).post(`/api/inpatient/handovers/${handoverId}/acknowledge`).set(auth(nurse2Token));
    expect(ack.status).toBe(200);
    expect(ack.body.data.acknowledgedAt).toBeTruthy();

    const listed = await request(app).get('/api/inpatient/handovers').query({ date: HANDOVER_DATE }).set(auth(nurseToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.handovers[0].toName).toBeTruthy();
  });

  it('giấy ra viện: bản nháp bệnh nhân chưa thấy; ký rồi thì thấy và không sửa được', async () => {
    const body = {
      dischargeDiagnosis: 'Viêm phổi cộng đồng',
      icdCode: 'J18.9',
      treatmentSummary: 'Kháng sinh 5 ngày, hạ sốt, theo dõi sinh hiệu',
      conditionAtDischarge: 'Tỉnh, hết sốt, ăn uống được',
      outcome: 'DO',
      followUpInstructions: 'Uống hết thuốc, tái khám sau 7 ngày'
    };
    const draft = await request(app).put(`/api/inpatient/stays/${stayId}/discharge-summary`).set(auth(doctorToken)).send(body);
    expect(draft.status).toBe(200);
    expect(draft.body.data.hasDischargeSummary).toBe(true);
    expect(draft.body.data.dischargeSummarySigned).toBe(false);

    const none = await request(app).get('/api/inpatient/my/discharge-summaries').set(auth(patientToken));
    expect(none.body.data).toHaveLength(0);

    const signed = await request(app)
      .put(`/api/inpatient/stays/${stayId}/discharge-summary`)
      .set(auth(doctorToken))
      .send({ ...body, sign: true });
    expect(signed.status).toBe(200);
    expect(signed.body.data.dischargeSummary.signedAt).toBeTruthy();

    const mine = await request(app).get('/api/inpatient/my/discharge-summaries').set(auth(patientToken));
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].dischargeDiagnosis).toBe('Viêm phổi cộng đồng');
    expect(mine.body.data[0].outcomeLabel).toBe('Đỡ, giảm');

    const edit = await request(app).put(`/api/inpatient/stays/${stayId}/discharge-summary`).set(auth(doctorToken)).send(body);
    expect(edit.status).toBe(409);

    const patientStays = await request(app).get('/api/inpatient/stays').set(auth(patientToken));
    expect(patientStays.status).toBe(403);
  });
});
