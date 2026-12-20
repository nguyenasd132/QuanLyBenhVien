-- Thu hồi phiên đăng nhập: tăng token_version khi đăng xuất / đổi mật khẩu
ALTER TABLE "tai_khoan" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;
