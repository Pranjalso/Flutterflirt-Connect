import nodemailer from 'nodemailer';

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendInviteEmail(opts: {
  to: string;
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  role: string;
}): Promise<boolean> {
  const transporter = getTransporter();
  if (!transporter) return false;

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transporter.sendMail({
    from,
    to: opts.to,
    subject: `${opts.inviterName} invited you to join ${opts.workspaceName} on FlutterFlirt Connect`,
    text: `${opts.inviterName} invited you to join ${opts.workspaceName} as a ${opts.role}.\n\nAccept your invite here:\n${opts.inviteUrl}\n\nThis link expires in 7 days.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="margin: 0 0 12px; color: #0f172a;">You're invited to ${opts.workspaceName}</h2>
        <p style="color: #475569; line-height: 1.5;">
          <strong>${opts.inviterName}</strong> has invited you to join <strong>${opts.workspaceName}</strong> on FlutterFlirt Connect as a <strong>${opts.role}</strong>.
        </p>
        <a href="${opts.inviteUrl}" style="display: inline-block; margin: 20px 0; padding: 12px 24px; background-color: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; border-radius: 8px;">
          Join ${opts.workspaceName}
        </a>
        <p style="color: #64748b; font-size: 12px;">Or copy and paste this link: <a href="${opts.inviteUrl}">${opts.inviteUrl}</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">This invite link expires in 7 days.</p>
      </div>
    `,
  });
  return true;
}
