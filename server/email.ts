import { ENV } from "./_core/env";

export type ReviewNotification = {
  date: string;
  score: number;
  traits: string[];
  note: string;
  reviewerName?: string;
  createdAt?: Date;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTraits(traits: string[]): string {
  return traits.length > 0 ? traits.join("، ") : "لم يتم اختيار صفات";
}

export async function sendReviewNotification(review: ReviewNotification): Promise<void> {
  if (!ENV.resendApiKey) {
    console.info("[Email] RESEND_API_KEY is not configured; skipping review notification.");
    return;
  }

  const traits = formatTraits(review.traits);
  const note = review.note || "بدون ملاحظة";
  const reviewer = review.reviewerName || "مستخدم مسجل";
  const submittedAt = review.createdAt ? review.createdAt.toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }) : new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" });
  const subject = `تقييم جديد لمرام — ${review.score}/10 — ${review.date}`;
  const text = [
    "تم حفظ تقييم جديد لمرام.",
    `من: ${reviewer}`,
    `التاريخ: ${review.date}`,
    `وقت الإرسال: ${submittedAt}`,
    `التقييم: ${review.score}/10`,
    `الصفات: ${traits}`,
    `الملاحظة: ${note}`,
  ].join("\n");
  const html = `
    <div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">
      <h2>تم حفظ تقييم جديد لمرام</h2>
      <p><strong>من:</strong> ${escapeHtml(reviewer)}</p>
      <p><strong>التاريخ:</strong> ${escapeHtml(review.date)}</p>
      <p><strong>وقت الإرسال:</strong> ${escapeHtml(submittedAt)}</p>
      <p><strong>التقييم:</strong> ${review.score}/10</p>
      <p><strong>الصفات:</strong> ${escapeHtml(traits)}</p>
      <p><strong>الملاحظة:</strong> ${escapeHtml(note)}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ENV.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: ENV.emailFrom,
        to: [ENV.notificationEmail],
        subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      const details = await response.text().catch(() => "");
      console.error(`[Email] Resend rejected notification (${response.status}): ${details}`);
      return;
    }

    console.info(`[Email] Review notification sent for ${review.date}.`);
  } catch (error) {
    console.error("[Email] Failed to send review notification:", error);
  }
}
