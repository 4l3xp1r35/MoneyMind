import nodemailer from "nodemailer";

/**
 * Sends an email via SMTP (configured through SMTP_* env vars).
 * If SMTP is not configured, the email is logged to the server console instead
 * so the flow still works in local development.
 */
export async function sendMail({ to, subject, text, html }: { to: string; subject: string; text: string; html: string }) {
  const host = process.env.SMTP_HOST;

  if (!host) {
    console.warn(`[mail] SMTP_HOST not set — email not sent. To: ${to}\nSubject: ${subject}\n${text}`);
    return;
  }

  const port = Number(process.env.SMTP_PORT ?? 587);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });
}
