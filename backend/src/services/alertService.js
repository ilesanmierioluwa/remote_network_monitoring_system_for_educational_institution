const axios = require('axios');
const { ObjectId } = require('mongodb');
const { env } = require('../config/env');
const { getCollection } = require('../config/db');

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const ESCALATION_WINDOW_MS = (Number(env.escalationWindowMinutes) || 30) * 60 * 1000;
const ESCALATION_CHECK_INTERVAL_MS = 10 * 60 * 1000;

function hasApiKey() {
  return Boolean(env.brevoApiKey);
}

async function getAlertRecipients() {
  const users = getCollection('users');
  return users.find({ email: { $ne: null, $ne: '' }, isActive: { $ne: false } }).toArray();
}

const isBrevoIpRestrictionError = (err) =>
  err &&
  err.code === 'BREVO_IP_RESTRICTED';

function describeBrevoError(err) {
  const status = err.response && err.response.status;
  const body = err.response && err.response.data;
  const raw = typeof body === 'string' ? body : JSON.stringify(body || {});
  if (/unrecognised IP address|authorised_ips/i.test(raw)) {
    const ipMatch = raw.match(/(\d{1,3}(\.\d{1,3}){3})/);
    return {
      brevoRestricted: true,
      suggestedIp: ipMatch ? ipMatch[1] : null,
      status,
    };
  }
  return { brevoRestricted: false, status, raw: raw.slice(0, 300) };
}

function toEmailError(err) {
  const d = describeBrevoError(err);
  const wrapped = new Error(
    d.brevoRestricted
      ? `Brevo rejected the request because your server IP is not authorised. Add ${d.suggestedIp || 'your current IP'} at https://app.brevo.com/security/authorised_ips, or disable IP restriction on that page. (HTTP ${d.status})`
      : `Brevo email send failed: ${err.message}`
  );
  if (d.brevoRestricted) wrapped.code = 'BREVO_IP_RESTRICTED';
  return wrapped;
}

async function sendBrevoEmail({ to, subject, htmlContent }) {
  if (!hasApiKey()) {
    const err = new Error('BREVO_API_KEY not configured');
    err.code = 'NO_API_KEY';
    throw err;
  }
  try {
    const res = await axios.post(
      BREVO_API_URL,
      {
        sender: { email: env.brevoSenderEmail, name: 'CampusWatch' },
        to: to.map((email) => ({ email })),
        subject,
        htmlContent,
      },
      {
        headers: {
          'api-key': env.brevoApiKey,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );
    return res.data;
  } catch (err) {
    throw toEmailError(err);
  }
}

async function logNotification({ incidentId, recipientUserId, status, errorMessage }) {
  const logs = getCollection('notificationLogs');
  await logs.insertOne({
    incidentId: new ObjectId(incidentId),
    channel: 'email',
    recipientUserId: recipientUserId ? new ObjectId(recipientUserId) : null,
    sentAt: new Date(),
    status,
    errorMessage: errorMessage || null,
  });
}

async function notifyRecipients(incidentId, subject, htmlContent) {
  const recipients = await getAlertRecipients();
  if (recipients.length === 0) {
    await logNotification({
      incidentId,
      recipientUserId: null,
      status: 'failed',
      errorMessage: 'No alert recipients configured (no users with email).',
    });
    return;
  }

  for (const user of recipients) {
    try {
      await sendBrevoEmail({ to: [user.email], subject, htmlContent });
      await logNotification({ incidentId, recipientUserId: user._id, status: 'sent' });
    } catch (err) {
      await logNotification({
        incidentId,
        recipientUserId: user._id,
        status: 'failed',
        errorMessage: err.message,
      });
      if (err.code === 'BREVO_IP_RESTRICTED') {
        console.warn('[alertService] Alert blocked by Brevo IP restriction. Authorise this server IP (or disable IP restriction) at https://app.brevo.com/security/authorised_ips');
      }
    }
  }
}

function buildIncidentSubject(incident, device, extra = '') {
  return `[CampusWatch] ${device.type.toUpperCase()} ${device.name} is down${extra}`;
}

function buildIncidentHtml(incident, device) {
  return `
    <h2>CampusWatch Alert</h2>
    <p><strong>Device:</strong> ${device.name} (${device.ipAddress})</p>
    <p><strong>Type:</strong> ${device.type}</p>
    <p><strong>Status:</strong> ${device.currentStatus || 'down'}</p>
    <p><strong>Detected at:</strong> ${incident.detectedAt ? new Date(incident.detectedAt).toISOString() : '-'}</p>
    <p><strong>Severity:</strong> ${incident.severity}</p>
  `;
}

async function groupAlertAlreadySent(incidentId) {
  const logs = getCollection('notificationLogs');
  const existing = await logs.findOne({
    incidentId: new ObjectId(incidentId),
    groupAlert: true,
  });
  return Boolean(existing);
}

async function sendGroupAlert(parentIncident, childrenIncidents) {
  const incidents = getCollection('incidents');
  const devices = getCollection('devices');

  if (await groupAlertAlreadySent(parentIncident._id)) {
    return;
  }

  const parentDevice = await devices.findOne({ _id: parentIncident.deviceId });
  const childDevices = [];
  for (const child of childrenIncidents) {
    const dev = await devices.findOne({ _id: child.deviceId });
    if (dev) childDevices.push(dev);
  }

  const subject = `[CampusWatch] Root cause: ${parentDevice ? parentDevice.name : 'device'} down (${childrenIncidents.length} correlated)`;
  const childList = childDevices
    .map((d) => `<li>${d.name} (${d.ipAddress})</li>`)
    .join('');

  const htmlContent = `
    <h2>CampusWatch — Correlated Outage Alert</h2>
    <p>Multiple devices failed within the correlation window. The following root cause was identified:</p>
    <p><strong>Root cause device:</strong> ${parentDevice ? `${parentDevice.name} (${parentDevice.ipAddress})` : '-'}</p>
    <p><strong>Detected at:</strong> ${new Date(parentIncident.detectedAt).toISOString()}</p>
    <p><strong>Correlated child incidents (${childrenIncidents.length}):</strong></p>
    <ul>${childList}</ul>
    <p>One alert is sent for this group rather than one per affected device.</p>
  `;

  await notifyRecipients(parentIncident._id, subject, htmlContent);

  const logs = getCollection('notificationLogs');
  await logs.insertOne({
    incidentId: new ObjectId(parentIncident._id),
    channel: 'email',
    groupAlert: true,
    recipientUserId: null,
    sentAt: new Date(),
    status: 'sent',
    errorMessage: null,
  });
}

async function handleIncidentOpened({ incident, device }) {
  if (!hasApiKey()) {
    return;
  }
  if (incident.parentIncidentId) {
    return;
  }
  await notifyRecipients(incident._id, buildIncidentSubject(incident, device), buildIncidentHtml(incident, device));
}

async function handleIncidentCorrelated({ parentIncident }) {
  if (!hasApiKey()) {
    return;
  }
  const incidents = getCollection('incidents');
  const freshParent = await incidents.findOne({ _id: parentIncident._id });
  if (!freshParent) {
    return;
  }
  const childIds = freshParent.correlatedChildIncidentIds || [];
  const children = await incidents
    .find({ _id: { $in: childIds } })
    .toArray();
  await sendGroupAlert(freshParent, children);
}

async function handleIncidentResolved({ incident, device }) {
  if (!hasApiKey()) {
    return;
  }
  if (incident.parentIncidentId) {
    return;
  }
  const subject = `[CampusWatch] RESOLVED: ${device.type.toUpperCase()} ${device.name}`;
  const htmlContent = `
    <h2>CampusWatch — Incident Resolved</h2>
    <p><strong>Device:</strong> ${device.name} (${device.ipAddress})</p>
    <p><strong>Resolved at:</strong> ${new Date(incident.resolvedAt).toISOString()}</p>
    <p><strong>Downtime:</strong> ${incident.downtimeDurationSeconds || 0} seconds</p>
  `;
  await notifyRecipients(incident._id, subject, htmlContent);
}

async function checkEscalations() {
  if (!hasApiKey()) {
    return;
  }
  const incidents = getCollection('incidents');
  const threshold = new Date(Date.now() - ESCALATION_WINDOW_MS);
  const stale = await incidents
    .find({ status: 'open', acknowledgedAt: null, detectedAt: { $lt: threshold } })
    .toArray();

  for (const incident of stale) {
    const device = await getCollection('devices').findOne({ _id: incident.deviceId });
    if (!device) continue;
    const subject = `[CampusWatch] ESCALATION: ${device.name} still unresolved`;
    const htmlContent = `
      <h2>CampusWatch — Escalation</h2>
      <p>Incident for <strong>${device.name}</strong> has not been acknowledged within the configured window.</p>
      <p><strong>Detected at:</strong> ${new Date(incident.detectedAt).toISOString()}</p>
      <p>Please acknowledge and investigate.</p>
    `;
    await notifyRecipients(incident._id, subject, htmlContent);
  }
}

let escalationTimer = null;

function startEscalationChecker() {
  if (escalationTimer) {
    return escalationTimer;
  }
  escalationTimer = setInterval(() => {
    checkEscalations().catch((err) => {
      console.error('[alertService] escalation check failed:', err.message);
    });
  }, ESCALATION_CHECK_INTERVAL_MS);
  escalationTimer.unref && escalationTimer.unref();
  return escalationTimer;
}

module.exports = {
  hasApiKey,
  handleIncidentOpened,
  handleIncidentCorrelated,
  handleIncidentResolved,
  checkEscalations,
  startEscalationChecker,
  sendBrevoEmail,
  notifyRecipients,
};
