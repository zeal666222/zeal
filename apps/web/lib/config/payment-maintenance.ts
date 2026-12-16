import { NextResponse } from "next/server";

export const PAYMENT_MAINTENANCE_MESSAGE =
  "Payments, wallet credits, and withdrawals are temporarily unavailable for maintenance.";

export function isPaymentMaintenance(): boolean {
  return process.env.PAYMENT_MAINTENANCE?.trim().toLowerCase() === "true";
}

export function paymentMaintenanceResponse() {
  return NextResponse.json(
    { error: PAYMENT_MAINTENANCE_MESSAGE, code: "PAYMENT_MAINTENANCE" },
    { status: 503 },
  );
}
