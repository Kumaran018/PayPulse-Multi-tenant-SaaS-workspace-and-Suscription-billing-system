const RAW_ENV_API = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
const IS_LOCAL_ONLY_ENV = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
  RAW_ENV_API
);
const API_BASE_URL = IS_LOCAL_ONLY_ENV ? '' : RAW_ENV_API;

export class ApiError extends Error {
  constructor(message, status, code = null, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = sessionStorage.getItem('paypulse-session-token');
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    throw new ApiError(
      'Unable to reach PayPulse API. Ensure the backend server is running on port 8000.',
      0,
      'NETWORK_ERROR',
      networkErr
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    let message = 'Request failed';
    let code = null;

    if (payload && typeof payload === 'object') {
      const detail = payload.detail;
      if (typeof detail === 'string') {
        message = detail;
      } else if (detail && typeof detail === 'object') {
        message = detail.message || message;
        code = detail.code || null;
      } else if (Array.isArray(detail) && detail.length > 0) {
        message = detail.map((d) => d.msg || JSON.stringify(d)).join(', ');
      }
    }

    throw new ApiError(message, response.status, code, payload);
  }

  return payload;
}

async function uploadFormData(path, formData) {
  const token = sessionStorage.getItem('paypulse-session-token');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: formData,
    });
  } catch (networkErr) {
    throw new ApiError(
      'Unable to reach PayPulse API. Ensure the backend server is running on port 8000.',
      0,
      'NETWORK_ERROR',
      networkErr
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const detail = payload?.detail;
    const message =
      (typeof detail === 'object' ? detail?.message : detail) ||
      'Unable to upload files';
    const code = typeof detail === 'object' ? detail?.code : null;
    throw new ApiError(message, response.status, code, payload);
  }

  return payload;
}

async function downloadBinary(path, fallbackFilename = 'download') {
  const token = sessionStorage.getItem('paypulse-session-token');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${API_BASE_URL}${path}`, { headers });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    const message =
      (typeof detail === 'object' ? detail?.message : detail) ||
      'Unable to download file';
    const code = typeof detail === 'object' ? detail?.code : null;
    throw new ApiError(message, response.status, code, payload);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disposition.match(/filename="([^"]+)"/i);
  let filename = fallbackFilename;
  if (utf8Match?.[1]) {
    try {
      filename = decodeURIComponent(utf8Match[1].trim());
    } catch {
      filename = utf8Match[1].trim();
    }
  } else if (asciiMatch?.[1]) {
    filename = asciiMatch[1];
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function downloadCsv(path) {
  const token = sessionStorage.getItem('paypulse-session-token');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${API_BASE_URL}${path}`, { headers });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    const message =
      (typeof detail === 'object' ? detail?.message : detail) ||
      'Unable to export CSV';
    const code = typeof detail === 'object' ? detail?.code : null;
    throw new ApiError(message, response.status, code, payload);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : 'paypulse-tasks.csv';

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const api = {
  health: () => request('/api/health'),
  register: (body) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  registerMember: (body) =>
    request('/api/auth/register-member', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),

  // Single & Multi-Workspace
  getWorkspace: () => request('/api/workspace'),
  getWorkspaces: () => request('/api/workspaces'),
  createWorkspace: (companyName) =>
    request('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ companyName }),
    }),
  switchWorkspace: (orgId) =>
    request(`/api/workspaces/switch/${orgId}`, { method: 'POST' }),

  // Tasks & CSV Export
  getTasks: (statusFilter = '') =>
    request(`/api/tasks${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`),
  createTask: (body) =>
    request('/api/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (taskId, body) =>
    request(`/api/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteTask: (taskId) =>
    request(`/api/tasks/${taskId}`, { method: 'DELETE' }),
  exportTasksCsv: () => downloadCsv('/api/tasks/export/csv'),

  // Team & Tokenized Invites
  getTeam: () => request('/api/team'),
  addMember: (body) =>
    request('/api/team', { method: 'POST', body: JSON.stringify(body) }),
  updateMemberRole: (memberId, role, accessLevel = null) =>
    request(`/api/team/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify(accessLevel ? { role, accessLevel } : { role }),
    }),
  getTeamRoles: () => request('/api/team/roles'),
  createCustomRole: (body) =>
    request('/api/team/roles', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteCustomRole: (roleId) =>
    request(`/api/team/roles/${roleId}`, { method: 'DELETE' }),
  getInvites: () => request('/api/team/invites'),
  createInvite: (body) =>
    request('/api/team/invites', { method: 'POST', body: JSON.stringify(body) }),
  resendInviteEmail: (inviteId) =>
    request(`/api/team/invites/${inviteId}/resend`, { method: 'POST' }),
  deleteInvite: (inviteId) =>
    request(`/api/team/invites/${inviteId}`, { method: 'DELETE' }),
  getSmtpConfig: () => request('/api/team/smtp-config'),
  saveSmtpConfig: (body) =>
    request('/api/team/smtp-config', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getInviteInfo: (token) => request(`/api/team/invites/info/${token}`),
  acceptInvite: (token, body = {}) =>
    request(`/api/team/invites/accept/${token}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Private Vault
  getVaultNotes: () => request('/api/vault'),
  createVaultNote: (body) =>
    request('/api/vault', { method: 'POST', body: JSON.stringify(body) }),
  deleteVaultNote: (noteId) =>
    request(`/api/vault/${noteId}`, { method: 'DELETE' }),

  // Audit Logs
  getAuditLogs: ({ action = '', search = '' } = {}) => {
    const params = new URLSearchParams();
    if (action && action !== 'ALL') params.set('action', action);
    if (search) params.set('search', search);
    const qs = params.toString();
    return request(`/api/audit-logs${qs ? `?${qs}` : ''}`);
  },

  // Billing (3-Step Payment Gateway + Idempotency + Smart Downgrade)
  createBillingOrder: ({ plan = 'PRO', idempotencyKey = null } = {}) =>
    request('/api/billing/create-order', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({
        plan,
        idempotencyKey: idempotencyKey || null,
      }),
    }),
  verifyPayment: ({
    orderId,
    paymentId = null,
    signature = null,
    utrNumber = null,
    isDemoSimulation = false,
    paymentMethod,
    paymentDetails = '',
    idempotencyKey = null,
  }) =>
    request('/api/billing/verify-payment', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({
        orderId,
        paymentId,
        signature,
        utrNumber,
        isDemoSimulation,
        paymentMethod,
        paymentDetails,
        idempotencyKey: idempotencyKey || null,
      }),
    }),
  upgradePlan: (idempotencyKey, targetPlan = 'PRO') =>
    request('/api/billing/upgrade', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({
        idempotencyKey: idempotencyKey || null,
        targetPlan,
      }),
    }),
  downgradePlan: (targetPlan = 'FREE') =>
    request('/api/billing/downgrade', {
      method: 'POST',
      body: JSON.stringify({ targetPlan }),
    }),
  getInvoices: () => request('/api/billing/invoices'),

  // Direct Personal Messages (1-on-1 Team Chat)
  getMessageThreads: () => request('/api/messages/threads'),
  getUnreadMessageCount: () => request('/api/messages/unread-count'),
  getDirectMessages: (peerId) => request(`/api/messages/${peerId}`),
  sendDirectMessage: (peerId, content) =>
    request(`/api/messages/${peerId}`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  // Demo Seed & Developer API Keys / Webhook Tester
  seedDemoData: () =>
    request('/api/workspace/seed-demo', { method: 'POST' }),
  getApiKeys: () => request('/api/developers/keys'),
  createApiKey: (body) =>
    request('/api/developers/keys', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  revokeApiKey: (keyId) =>
    request(`/api/developers/keys/${keyId}`, { method: 'DELETE' }),
  testWebhook: (body) =>
    request('/api/developers/webhooks/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // File Transfers (Office, PDF, ZIP & Universal Formats)
  getTransfers: ({ scope = 'all', format = 'ALL' } = {}) => {
    const params = new URLSearchParams();
    if (scope && scope !== 'all') params.set('scope', scope);
    if (format && format !== 'ALL') params.set('fmt', format);
    const qs = params.toString();
    return request(`/api/transfers${qs ? `?${qs}` : ''}`);
  },
  getUnreadTransferCount: () => request('/api/transfers/unread-count'),
  markTransferSeen: (transferId) =>
    request(`/api/transfers/${transferId}/seen`, { method: 'POST' }),
  markAllTransfersSeen: () =>
    request('/api/transfers/mark-all-seen', { method: 'POST' }),
  uploadTransfer: (formData) => uploadFormData('/api/transfers/upload', formData),
  downloadTransferFile: (transferId, fileId, fallbackName) =>
    downloadBinary(
      `/api/transfers/${transferId}/files/${fileId}`,
      fallbackName || 'file'
    ),
  downloadTransferZip: (transferId, fallbackZipName) =>
    downloadBinary(
      `/api/transfers/${transferId}/download-zip`,
      fallbackZipName || 'paypulse-transfer.zip'
    ),
  deleteTransfer: (transferId) =>
    request(`/api/transfers/${transferId}`, { method: 'DELETE' }),
};
