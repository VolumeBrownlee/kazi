/* Kazi — the browser side of the token inbox.
   The token is generated here and stays in localStorage. Pulling is manual:
   Kazi never polls a mailbox and never asks for an email password. */

const REQUEST_TIMEOUT = 12_000;

export function generateInboxToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `kzi_${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function maskInboxToken(value) {
  const token = String(value || '');
  if (!token) return '';
  return `${token.slice(0, 4)}••••••••${token.slice(-4)}`;
}

export function unseenInboxItems(items, seen = []) {
  const known = new Set(Array.isArray(seen) ? seen : []);
  return (Array.isArray(items) ? items : [])
    .filter(item => item && typeof item.id === 'string' && !known.has(item.id));
}

export function mergeSeenIds(seen, items, limit = 300) {
  const next = [...new Set([
    ...(Array.isArray(seen) ? seen : []),
    ...(Array.isArray(items) ? items.map(item => item?.id).filter(Boolean) : [])
  ])];
  return next.slice(-limit);
}

const EMAIL_NOISE = /^(unsubscribe|manage (?:email )?preferences|update (?:your )?preferences|view (?:this email )?in (?:your )?browser|privacy policy)(?:\s*[:|-]|\s*$)/i;

function cleanEmailBody(value) {
  const lines = String(value || '').split('\n');
  const kept = [];
  let skipUrl = false;

  for (const line of lines) {
    const text = line.trim();
    if (skipUrl && /^https?:\/\//i.test(text)) {
      skipUrl = false;
      continue;
    }
    skipUrl = false;
    if (EMAIL_NOISE.test(text)) {
      if (!/https?:\/\//i.test(text)) skipUrl = true;
      continue;
    }
    kept.push(line);
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function emailTextForCapture(items = []) {
  const ordered = [...(Array.isArray(items) ? items : [])]
    .filter(item => item && item.text)
    .sort((a, b) => {
      const left = new Date(a.receivedAt || 0).getTime() || 0;
      const right = new Date(b.receivedAt || 0).getTime() || 0;
      return left - right;
    });

  return ordered.map((item, index) => [
    `Email ${index + 1}${item.subject ? ` — ${item.subject}` : ''}`,
    `From: ${item.from || 'unknown sender'}`,
    `Received: ${item.receivedAt || 'unknown time'}`,
    '',
    cleanEmailBody(item.text)
  ].join('\n')).join('\n\n---\n\n');
}

async function inboxRequest(method, token, { signal } = {}) {
  if (!token) {
    return {
      ok: false,
      status: 0,
      error: 'missing_token',
      message: 'Create an inbox token first.'
    };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT);
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const response = await fetch('/api/inbox', {
      method,
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'same-origin',
      signal: controller.signal
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload?.ok) {
      return {
        ok: false,
        status: response.status,
        error: payload?.error || 'request_failed',
        message: payload?.message || 'The email inbox could not be reached.'
      };
    }

    return {
      ok: true,
      status: response.status,
      items: Array.isArray(payload.items) ? payload.items : [],
      count: Number(payload.count) || 0,
      cleared: Number(payload.cleared) || 0,
      id: typeof payload.id === 'string' ? payload.id : ''
    };
  } catch (error) {
    if (timedOut) {
      return {
        ok: false,
        status: 0,
        error: 'timeout',
        message: 'The email inbox took too long to answer. Try again.'
      };
    }
    if (error?.name === 'AbortError') {
      return {
        ok: false,
        status: 0,
        error: 'aborted',
        message: 'Checking was stopped.'
      };
    }
    return {
      ok: false,
      status: 0,
      error: 'network',
      message: 'Kazi could not reach the server. Check your connection and try again.'
    };
  } finally {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', forwardAbort);
  }
}

export function pullInbox(token, options = {}) {
  return inboxRequest('GET', token, options);
}

export function clearInbox(token, options = {}) {
  return inboxRequest('DELETE', token, options);
}
