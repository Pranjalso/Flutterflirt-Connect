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

async function sendEmail(opts: { to: string; subject: string; text: string; html: string }): Promise<boolean> {
  const brevoKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.SMTP_USER || 'systemnotify00@gmail.com';
  const senderName = 'FlutterFlirt Connect';

  if (brevoKey) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: opts.to }],
        subject: opts.subject,
        textContent: opts.text,
        htmlContent: opts.html,
      }),
    });
    return res.ok;
  }

  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'FlutterFlirt Connect <onboarding@resend.dev>';

  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      }),
    });
    return res.ok;
  }

  const transporter = getTransporter();
  if (!transporter) return false;
  await transporter.sendMail({ from, ...opts });
  return true;
}

export async function sendInviteEmail(opts: {
  to: string;
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  role: string;
}): Promise<boolean> {
  return sendEmail({
    to: opts.to,
    subject: `${opts.inviterName} invited you to join ${opts.workspaceName} on FlutterFlirt Connect`,
    text: `${opts.inviterName} invited you to join ${opts.workspaceName} as a ${opts.role}.\n\nAccept your invite here:\n${opts.inviteUrl}\n\nThis link expires in 7 days.`,
    html: `
      <div style="background-color: #f1f5f9; padding: 36px 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(15, 23, 42, 0.08); border: 1px solid #e2e8f0;">
          <div style="background: linear-gradient(135deg, #1e293b 0%, #312e81 100%); padding: 24px 28px; color: #ffffff;">
            <div style="font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a5b4fc;">FlutterFlirt Connect</div>
            <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 700; color: #ffffff;">You're invited to ${opts.workspaceName}</h1>
          </div>
          <div style="padding: 28px;">
            <p style="margin: 0 0 16px; color: #334155; font-size: 15px; line-height: 1.6;">
              <strong>${opts.inviterName}</strong> has invited you to collaborate in <strong>${opts.workspaceName}</strong> as a <span style="display: inline-block; padding: 2px 8px; background: #eef2ff; color: #4338ca; border-radius: 6px; font-weight: 600; font-size: 12px;">${opts.role}</span>.
            </p>
            <div style="margin: 24px 0;">
              <a href="${opts.inviteUrl}" style="display: inline-block; padding: 13px 28px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 15px; border-radius: 10px; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);">
                Join ${opts.workspaceName} →
              </a>
            </div>
            <p style="margin: 0 0 8px; color: #64748b; font-size: 12px;">Or copy and paste this invite link into your browser:</p>
            <div style="padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; word-break: break-all; font-size: 12px;">
              <a href="${opts.inviteUrl}" style="color: #4f46e5; text-decoration: none;">${opts.inviteUrl}</a>
            </div>
            <p style="margin: 20px 0 0; color: #94a3b8; font-size: 12px;">This invitation link expires in 7 days.</p>
          </div>
        </div>
      </div>
    `,
  });
  return true;
}

export async function sendOtpEmail(opts: { to: string; code: string }): Promise<boolean> {
  return sendEmail({
    to: opts.to,
    subject: `${opts.code} is your FlutterFlirt Connect verification code`,
    text: `Your FlutterFlirt Connect verification code is: ${opts.code}\n\nThis code expires in 10 minutes.`,
    html: `
      <div style="background-color: #f1f5f9; padding: 36px 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(15, 23, 42, 0.08); border: 1px solid #e2e8f0;">
          <div style="background: linear-gradient(135deg, #1e293b 0%, #312e81 100%); padding: 22px 28px; color: #ffffff;">
            <div style="font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a5b4fc;">FlutterFlirt Connect</div>
            <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #ffffff;">Verify your email address</h1>
          </div>
          <div style="padding: 28px; text-align: center;">
            <p style="margin: 0 0 20px; color: #475569; font-size: 14px; line-height: 1.5;">
              Enter the 6-digit verification code below to continue:
            </p>
            <div style="display: inline-block; padding: 14px 28px; background: #f8fafc; border: 2px dashed #c7d2fe; border-radius: 12px; font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #312e81;">
              ${opts.code}
            </div>
            <p style="margin: 20px 0 0; color: #94a3b8; font-size: 12px;">This code expires in 10 minutes. If you didn't request this, you can safely ignore this email.</p>
          </div>
        </div>
      </div>
    `,
  });
  return true;
}
