// Responsive HTML + plain-text templates. Pure functions: no database, no network.
const ROLE_LABELS = { admin: "School Administrator", teacher: "Teacher", student: "Student", parent: "Parent / Guardian" };
export const roleLabel = (role) => ROLE_LABELS[role] || "User";

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fmtDate = (d) => (d ? new Date(d).toUTCString().replace(/:\d\d GMT$/, " UTC") : "");

export const accountCredentialsEmail = ({
  fullName, schoolName, role, email, tempPassword, loginUrl, expiresAt, platformName = "School Management Platform",
}) => {
  const e = { fullName: escapeHtml(fullName), schoolName: escapeHtml(schoolName), email: escapeHtml(email),
    pw: escapeHtml(tempPassword), url: escapeHtml(loginUrl), platform: escapeHtml(platformName), role: escapeHtml(roleLabel(role)) };
  const expiry = expiresAt ? fmtDate(expiresAt) : "";
  const subject = `Your ${schoolName} account is ready`;

  const row = (label, value, mono = false) =>
    `<tr><td style="padding:8px 0;color:#64748b;font-size:14px;width:38%;vertical-align:top">${label}</td>` +
    `<td style="padding:8px 0;color:#0f172a;font-size:15px;font-weight:600;word-break:break-all;${mono ? "font-family:Consolas,Menlo,monospace;" : ""}">${value}</td></tr>`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#4f46e5;padding:22px 28px;color:#ffffff"><div style="font-size:13px;opacity:.85">${e.platform}</div><div style="font-size:21px;font-weight:700;margin-top:2px">${e.schoolName}</div></td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 12px;font-size:16px;color:#0f172a">Hello ${e.fullName},</p>
<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155">An account has been created for you at <strong>${e.schoolName}</strong>. Use the details below to sign in.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 16px">
${row("Name", e.fullName)}${row("School", e.schoolName)}${row("Role", e.role)}${row("Email", e.email)}${row("Temporary password", e.pw, true)}
</table>
<p style="text-align:center;margin:24px 0"><a href="${e.url}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:8px;font-weight:600;font-size:15px;display:inline-block">Sign in</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#64748b;word-break:break-all">Login page: ${e.url}</p>
<h3 style="margin:22px 0 6px;font-size:15px;color:#0f172a">Change your password</h3>
<p style="margin:0;font-size:14px;line-height:1.55;color:#334155">This is a temporary password. After you sign in you will be asked to choose your own password before you can use the system.${expiry ? ` The temporary password expires on <strong>${escapeHtml(expiry)}</strong>; after that, ask your school administrator to send new credentials.` : ""}</p>
<h3 style="margin:22px 0 6px;font-size:15px;color:#0f172a">Keep your account safe</h3>
<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;color:#334155">
<li>Never share your password with anyone, including school staff.</li>
<li>Choose a long, unique password that you do not use anywhere else.</li>
<li>Delete this email after you have changed your password.</li>
<li>If you did not expect this email, ignore it and tell your school administrator.</li></ul>
</td></tr>
<tr><td style="background:#f8fafc;padding:16px 28px;font-size:12px;color:#94a3b8;text-align:center">Sent by ${e.platform} on behalf of ${e.schoolName}. Please do not reply to this email.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `Hello ${fullName},`, "",
    `An account has been created for you at ${schoolName}.`, "",
    `Name: ${fullName}`, `School: ${schoolName}`, `Role: ${roleLabel(role)}`, `Email: ${email}`,
    `Temporary password: ${tempPassword}`, `Login page: ${loginUrl}`, "",
    "This is a temporary password. After you sign in you must choose your own password before you can use the system." +
      (expiry ? ` It expires on ${expiry}; after that, ask your school administrator to send new credentials.` : ""), "",
    "Keep your account safe:",
    "- Never share your password with anyone.",
    "- Choose a long, unique password.",
    "- Delete this email after changing your password.",
    "- If you did not expect this email, ignore it and tell your school administrator.", "",
    `-- ${platformName}`,
  ].join("\n");

  return { subject, html, text };
};

export const registrationConfirmationEmail = ({
  adminName, schoolName, planName, amount, currency, billingPeriod = "month", reference, startDate, endDate, loginUrl, platformName = "School Management Platform",
}) => {
  const e = { name: escapeHtml(adminName), school: escapeHtml(schoolName), plan: escapeHtml(planName), ref: escapeHtml(reference), url: escapeHtml(loginUrl), platform: escapeHtml(platformName) };
  const price = `${Number(amount).toFixed(2)} ${currency} / ${billingPeriod}`;
  const subject = `Payment received - ${schoolName} is registered`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#059669;padding:22px 28px;color:#ffffff"><div style="font-size:13px;opacity:.9">${e.platform}</div><div style="font-size:21px;font-weight:700">Registration confirmed</div></td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.6;color:#334155">
<p style="margin:0 0 12px;color:#0f172a">Hello ${e.name},</p>
<p style="margin:0 0 16px">We received your payment and <strong>${e.school}</strong> is now active. Your login details are in a separate email.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 16px">
<tr><td style="padding:7px 0;color:#64748b;width:38%">Plan</td><td style="font-weight:600;color:#0f172a">${e.plan}</td></tr>
<tr><td style="padding:7px 0;color:#64748b">Price</td><td style="font-weight:600;color:#0f172a">${escapeHtml(price)}</td></tr>
<tr><td style="padding:7px 0;color:#64748b">Active from</td><td style="font-weight:600;color:#0f172a">${escapeHtml(fmtDate(startDate))}</td></tr>
<tr><td style="padding:7px 0;color:#64748b">Valid until</td><td style="font-weight:600;color:#0f172a">${escapeHtml(fmtDate(endDate))}</td></tr>
<tr><td style="padding:7px 0;color:#64748b">Payment reference</td><td style="font-weight:600;color:#0f172a;word-break:break-all">${e.ref}</td></tr></table>
<p style="text-align:center;margin:22px 0"><a href="${e.url}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:8px;font-weight:600;display:inline-block">Go to the login page</a></p>
<p style="margin:0;font-size:13px;color:#64748b">Keep your payment reference for your records. Please do not reply to this email.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [`Hello ${adminName},`, "", `We received your payment and ${schoolName} is now active. Your login details are in a separate email.`, "",
    `Plan: ${planName}`, `Price: ${price}`, `Active from: ${fmtDate(startDate)}`, `Valid until: ${fmtDate(endDate)}`, `Payment reference: ${reference}`, "",
    `Login page: ${loginUrl}`, "", `-- ${platformName}`].join("\n");
  return { subject, html, text };
};
