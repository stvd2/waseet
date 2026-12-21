import { and, eq } from "drizzle-orm";
import { merchantNotifications } from "../drizzle/catalog-schema.js";
import { getCatalogDb } from "./catalogDb.js";

type NotificationEvent = {
  merchantId: string;
  merchantEmail?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  orderId: number;
  customerName: string;
  eventType: "order_status" | "shipping_update";
  status: string;
  carrier?: string;
  trackingNumber?: string;
  description?: string;
};

const statusLabels: Record<string, string> = {
  new: "طلب جديد",
  accepted: "تم قبول الطلب",
  processing: "قيد التجهيز",
  ready_to_ship: "جاهز للشحن",
  shipped: "تم شحن الطلب",
  delivered: "تم تسليم الطلب",
  returned: "الطلب مرتجع",
  completed: "اكتمل الطلب",
  cancelled: "تم إلغاء الطلب",
  pending: "بانتظار الشحن",
  label_created: "تم إنشاء بوليصة الشحن",
  picked_up: "استلمت شركة الشحن الطلب",
  in_transit: "الطلب في الطريق",
  out_for_delivery: "الطلب خرج للتسليم",
  exception: "يوجد استثناء في الشحنة",
};

function label(value: string) {
  return statusLabels[value] ?? value;
}

function normalizePhone(value: string) {
  const phone = value.replace(/[\s()-]/g, "");
  return /^\+?[1-9]\d{7,14}$/.test(phone) ? phone : "";
}

function configuredRecipient(channel: "email" | "whatsapp", recipient: string) {
  if (!recipient) return false;
  return channel === "email" ? Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) : Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

async function deliverNotification(id: number) {
  const db = getCatalogDb();
  const [notification] = await db.select().from(merchantNotifications).where(and(eq(merchantNotifications.id, id), eq(merchantNotifications.status, "pending"))).limit(1);
  if (!notification) return;
  await db.update(merchantNotifications).set({ status: "processing", attempts: notification.attempts + 1, updatedAt: new Date() }).where(eq(merchantNotifications.id, id));
  try {
    if (!configuredRecipient(notification.channel as "email" | "whatsapp", notification.recipient)) {
      await db.update(merchantNotifications).set({ status: "skipped", error: "provider_not_configured_or_recipient_missing", updatedAt: new Date() }).where(eq(merchantNotifications.id, id));
      return;
    }
    let providerMessageId = "";
    if (notification.channel === "email") {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [notification.recipient], subject: notification.subject, text: notification.body }),
      });
      const result = await response.json() as { id?: string; message?: string };
      if (!response.ok) throw new Error(result.message || `email_provider_${response.status}`);
      providerMessageId = result.id ?? "";
    } else {
      const response = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: notification.recipient, type: "text", text: { preview_url: false, body: notification.body } }),
      });
      const result = await response.json() as { messages?: Array<{ id?: string }>; error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message || `whatsapp_provider_${response.status}`);
      providerMessageId = result.messages?.[0]?.id ?? "";
    }
    await db.update(merchantNotifications).set({ status: "sent", providerMessageId, sentAt: new Date(), updatedAt: new Date() }).where(eq(merchantNotifications.id, id));
  } catch (error) {
    await db.update(merchantNotifications).set({ status: "failed", error: error instanceof Error ? error.message.slice(0, 500) : "delivery_failed", updatedAt: new Date() }).where(eq(merchantNotifications.id, id));
  }
}

async function enqueueOne(event: NotificationEvent, audience: "merchant" | "customer", channel: "email" | "whatsapp", recipient: string, body: string, subject: string) {
  if (!recipient) return;
  const db = getCatalogDb();
  const eventKey = `${event.merchantId}:${event.orderId}:${event.eventType}:${event.status}:${audience}:${channel}`;
  const [created] = await db.insert(merchantNotifications).values({ merchantId: event.merchantId, orderId: event.orderId, audience, channel, recipient, eventType: event.eventType, eventKey, subject, body, payload: { status: event.status, trackingNumber: event.trackingNumber ?? "" } }).onConflictDoNothing({ target: merchantNotifications.eventKey }).returning({ id: merchantNotifications.id });
  if (created) void deliverNotification(created.id);
}

export async function notifyOrderEvent(event: NotificationEvent) {
  const statusText = label(event.status);
  const tracking = event.trackingNumber ? `\nرقم التتبع: ${event.trackingNumber}${event.carrier ? ` (${event.carrier})` : ""}` : "";
  const detail = event.description ? `\nالتفاصيل: ${event.description}` : "";
  const customerBody = `مرحبًا ${event.customerName}،\n\nتحديث طلبك رقم #${event.orderId}: ${statusText}.${tracking}${detail}\n\nشكرًا لتسوقك من نَسْج.`;
  const merchantBody = `تحديث الطلب #${event.orderId}\nالعميل: ${event.customerName}\nالحالة: ${statusText}.${tracking}${detail}`;
  const merchantEmail = process.env.MERCHANT_NOTIFICATION_EMAIL ?? event.merchantEmail ?? "";
  const merchantPhone = normalizePhone(process.env.MERCHANT_NOTIFICATION_WHATSAPP ?? "");
  const customerPhone = normalizePhone(event.customerPhone ?? "");
  await Promise.all([
    enqueueOne(event, "merchant", "email", merchantEmail, merchantBody, `نَسْج · تحديث الطلب #${event.orderId}`),
    enqueueOne(event, "merchant", "whatsapp", merchantPhone, merchantBody, ""),
    enqueueOne(event, "customer", "email", event.customerEmail?.trim() ?? "", customerBody, `تحديث طلبك من نَسْج #${event.orderId}`),
    enqueueOne(event, "customer", "whatsapp", customerPhone, customerBody, ""),
  ]);
}
