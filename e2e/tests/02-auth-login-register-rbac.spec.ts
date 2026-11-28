import path from 'path';
import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../../.env')
});
const { PrismaClient } = require(path.resolve(__dirname, '../../backend/node_modules/@prisma/client'));
const prisma = new PrismaClient();

const TEST_EMAIL = `e2e.patient.${Date.now()}@antam.vn`;

test.describe('Kịch bản 02: Đăng nhập, Đăng ký tài khoản Bệnh nhân & Bảo vệ RBAC UI', () => {
  test.afterAll(async () => {
    const user = await prisma.user.findUnique({ where: { email: TEST_EMAIL } });
    if (user) {
      await prisma.notification.deleteMany({ where: { userId: user.id } });
      await prisma.patient.deleteMany({ where: { userId: user.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
    await prisma.$disconnect();
  });

  test('Đăng nhập sai bị báo lỗi, đăng nhập Demo Điều dưỡng bị chặn vào Admin, và đăng ký BN mới thành công', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Thử đăng nhập sai mật khẩu tại /login', '02-login-wrong-password', async () => {
      await page.goto('/login');
      await page.getByPlaceholder('name@antam.vn').fill('minhanh.patient@antam.vn');
      await page.getByPlaceholder('Nhập mật khẩu').fill('sai-mat-khau');
      await page.getByRole('button', { name: 'Đăng nhập vào hệ thống' }).click();
      await expect(page.getByText(/không chính xác/i)).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Bấm thẻ Demo "ĐD. Phạm Thị Mai" vào Cổng Điều dưỡng', '02-login-demo-nurse', async () => {
      await loginWithDemoCard(page, 'Phạm Thị Mai');
      await expect(page).toHaveURL(/\/nurse/);
      await expect(page.getByText('Tiếp nhận Bệnh nhân & Đo sinh hiệu')).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 3: Thử truy cập trái vai trò sang /admin -> bị đẩy về /nurse', '02-rbac-redirect-nurse', async () => {
      await page.goto('/admin');
      await expect(page).toHaveURL(/\/nurse/);
    });

    await visualStep(page, testInfo, 'Bước 4: Đăng xuất về /login và chuyển sang trang Đăng ký (/register)', '02-register-patient-form', async () => {
      await page.getByTitle('Đăng xuất').click();
      await expect(page).toHaveURL(/\/login$/);
      await page.getByRole('link', { name: /Đăng ký tài khoản mới/i }).click();
      await expect(page).toHaveURL(/\/register$/);

      await page.getByPlaceholder('Nguyễn Văn An').fill('Trần Kiểm Thử UI');
      await page.getByPlaceholder('0901234567').fill('0908777666');
      await page.getByPlaceholder('nguyenvanan@example.com').fill(TEST_EMAIL);
      await page.getByPlaceholder('Tối thiểu 6 ký tự').fill('Password123!');
      await page.getByPlaceholder('Nhập lại mật khẩu').fill('Password123!');
    });

    await visualStep(page, testInfo, 'Bước 5: Gửi form đăng ký -> tự động vào Cổng Bệnh nhân (/patient)', '02-register-success-patient', async () => {
      await page.getByRole('button', { name: 'Hoàn tất đăng ký' }).click();
      await expect(page).toHaveURL(/\/patient/);
    });
  });
});
