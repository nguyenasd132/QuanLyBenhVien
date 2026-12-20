-- Thu ngân: lập phiếu thu dịch vụ lẻ tại quầy, hủy hóa đơn chưa thu và hoàn phí hóa đơn đã thu (có lý do, người duyệt).

-- AlterEnum
ALTER TYPE "InvoiceType" ADD VALUE 'SERVICE_FEE';

-- AlterTable
ALTER TABLE "hoa_don"
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "created_by_user_id" TEXT,
  ADD COLUMN "cancelled_at" TIMESTAMP(3),
  ADD COLUMN "cancelled_by_user_id" TEXT,
  ADD COLUMN "cancel_reason" TEXT,
  ADD COLUMN "approved_by" TEXT,
  ADD COLUMN "refund_amount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "refund_method" "PaymentMethod",
  ADD COLUMN "refunded_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "hoa_don_status_refunded_at_idx" ON "hoa_don"("status", "refunded_at");
