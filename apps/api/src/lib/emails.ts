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

export function newRequestEmail(opts: {
  labName: string;
  requestNo: string;
  doctorName: string;
  source: 'electronic' | 'scanned';
  urgent: boolean;
  link: string;
}) {
  const href = `${env.APP_URL}${opts.link}`;
  const kind = opts.source === 'scanned' ? 'a scanned request form' : 'an electronic request';
  return {
    subject: `${opts.urgent ? 'URGENT: ' : ''}New test request ${opts.requestNo} from ${opts.doctorName}`,
    html: layout(
      `New test request ${opts.requestNo}`,
      `<p>${escape(opts.doctorName)} sent ${kind} to ${escape(opts.labName)}.</p>
${opts.urgent ? '<p style="color:#b91c1c"><strong>Marked urgent.</strong></p>' : ''}
<p>${opts.source === 'scanned' ? 'The form needs to be captured before the sample can be collected.' : 'Review the request and continue to patient capture.'}</p>
${button(href, 'Open request')}`,
    ),
    text: `${opts.doctorName} sent ${kind} (${opts.requestNo}) to ${opts.labName}. Open: ${href}`,
  };
}

export function doctorLinkedEmail(opts: { name: string; labName: string }) {
  const href = `${env.APP_URL}/doctor`;
  return {
    subject: `${opts.labName} has added you on Lab System`,
    html: layout(
      'New laboratory linked',
      `<p>Hello ${escape(opts.name)},</p><p>${escape(opts.labName)} has added you as a referring doctor. You can now send them test requests from your existing Lab System account.</p>${button(href, 'Open Lab System')}`,
    ),
    text: `${opts.labName} added you as a referring doctor. Open ${href}`,
  };
}

export function samplesRejectedEmail(opts: {
  labName: string;
  requestNo: string;
  patientName: string;
  rejected: { sampleId: string; name: string; reason: string }[];
  link: string;
}) {
  const href = `${env.APP_URL}${opts.link}`;
  const rows = opts.rejected
    .map(
      (s) =>
        `<li><strong>${escape(s.name)}</strong> (${escape(s.sampleId)}): ${escape(s.reason)}</li>`,
    )
    .join('');
  return {
    subject: `Sample rejected for ${opts.requestNo}: recollection needed`,
    html: layout(
      `Sample rejected: ${opts.requestNo}`,
      `<p>${escape(opts.labName)} could not accept the following sample(s) for ${escape(opts.patientName)}:</p>
<ul>${rows}</ul>
<p>Please arrange for the patient to give a new sample. The lab will contact the patient if they collect samples themselves.</p>
${button(href, 'View request')}`,
    ),
    text: `${opts.labName} rejected sample(s) for ${opts.requestNo} (${opts.patientName}): ${opts.rejected.map((s) => `${s.name} ${s.sampleId}: ${s.reason}`).join('; ')}. ${href}`,
  };
}

export function requestCancelledEmail(opts: {
  labName: string;
  requestNo: string;
  reason: string;
  link: string;
}) {
  const href = `${env.APP_URL}${opts.link}`;
  return {
    subject: `Request ${opts.requestNo} was cancelled`,
    html: layout(
      `Request ${opts.requestNo} cancelled`,
      `<p>${escape(opts.labName)} cancelled this request.</p><p><strong>Reason:</strong> ${escape(opts.reason)}</p>${button(href, 'View request')}`,
    ),
    text: `${opts.labName} cancelled request ${opts.requestNo}. Reason: ${opts.reason}. ${href}`,
  };
}
