import nodemailer from "nodemailer";

// Optional email notifications (password reset, etc). If EMAIL_* env vars
// aren't configured, this logs instead of throwing, so auth flows still work
// in dev without a real SMTP account.
// silent: true never prints the message when email is not configured (used for credential emails,
// whose body contains a temporary password).
const sendEmail = async ({ to, subject, html, text, silent = false }) => {
  const isConfigured =
    process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD;

  if (!isConfigured) {
    if (silent) return { simulated: true };
    console.log("[sendEmail] Email not configured. Would have sent:");
    console.log({ to, subject, text: text || html });
    return { simulated: true };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: Number(process.env.EMAIL_PORT) === 465,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });

  const info = await transporter.sendMail({
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to,
    subject,
    text,
    html,
  });

  return info;
};

export default sendEmail;
