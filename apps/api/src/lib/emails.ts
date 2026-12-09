import { env } from '../config/env';

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

function layout(title: string, body: string): string {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2937;max-width:560px;margin:auto;padding:24px">
<h2 style="color:#0f4c81">${escape(title)}</h2>${body}
<p style="color:#6b7280;font-size:12px;margin-top:32px">This email was sent by Lab System. If you did not expect it, you can ignore it.</p>
</body></html>`;
}

const button = (href: string, label: string) =>
  `<p><a href="${href}" style="background:#0f4c81;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escape(label)}</a></p>
<p style="font-size:12px;color:#6b7280">Or copy this link: ${href}</p>`;

export function inviteEmail(opts: {
  name: string;
  token: string;
  inviterOrg: string;
  roleLabel: string;
}) {
  const link = `${env.APP_URL}/accept-invite?token=${encodeURIComponent(opts.token)}`;
  return {
    subject: `You've been invited to ${opts.inviterOrg} on Lab System`,
    html: layout(
      'Set up your account',
      `<p>Hello ${escape(opts.name)},</p>
<p>${escape(opts.inviterOrg)} has created a <strong>${escape(opts.roleLabel)}</strong> account for you. Choose a password to get started. The link is valid for 72 hours.</p>
${button(link, 'Set my password')}`,
    ),
    text: `Hello ${opts.name}, ${opts.inviterOrg} created a ${opts.roleLabel} account for you. Set your password: ${link}`,
  };
}

export function resetEmail(opts: { name: string; token: string }) {
  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(opts.token)}`;
  return {
    subject: 'Reset your Lab System password',
    html: layout(
      'Reset your password',
      `<p>Hello ${escape(opts.name)},</p><p>We received a request to reset your password. The link is valid for 1 hour.</p>${button(link, 'Reset password')}`,
    ),
    text: `Reset your password: ${link}`,
  };
}
