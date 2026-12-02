/* Kazi — URL validation and SSRF guards for the link reader.
   Pure functions so the same rules can be tested without a network. */

import net from 'node:net';

export class EnrichError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'EnrichError';
    this.code = code;
    this.status = status;
  }
}

export const BLOCKED_HOSTS = [
  'linkedin.com',
  'indeed.com',
  'glassdoor.com',
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'youtube.com',
  'wa.me',
  'whatsapp.com'
];

const PRIVATE_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa'
];

const blockList = new net.BlockList();
[
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
].forEach(([address, prefix]) => blockList.addSubnet(address, prefix, 'ipv4'));
[
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10]
].forEach(([address, prefix]) => blockList.addSubnet(address, prefix, 'ipv6'));

function bareHost(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

export function isBlockedHost(hostname) {
  const host = bareHost(hostname).replace(/^www\./, '');
  if (!host) return false;
  return BLOCKED_HOSTS.some(domain => host === domain || host.endsWith(`.${domain}`));
}

function mappedIPv4(address) {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (dotted) return dotted[1];
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (hex) {
    const high = parseInt(hex[1], 16);
    const low = parseInt(hex[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return null;
}

export function isPrivateAddress(address) {
  const value = bareHost(address);
  const family = net.isIP(value);
  if (family === 4) return blockList.check(value, 'ipv4');
  if (family === 6) {
    const mapped = mappedIPv4(value);
    if (mapped) return blockList.check(mapped, 'ipv4');
    return blockList.check(value, 'ipv6');
  }
  return true;
}

export function isPrivateHostname(hostname) {
  const host = bareHost(hostname);
  if (!host) return true;
  if (host === 'localhost' || host === 'metadata.google.internal') return true;
  if (PRIVATE_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return true;
  if (net.isIP(host)) return isPrivateAddress(host);
  return false;
}

export function validateTarget(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) throw new EnrichError('invalid_url', 400, 'Paste a link to read.');
  if (value.length > 2048) throw new EnrichError('invalid_url', 400, 'That link is too long.');

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new EnrichError('invalid_url', 400, 'That does not look like a web link.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EnrichError('invalid_url', 400, 'Only http and https links can be read.');
  }
  if (url.username || url.password) {
    throw new EnrichError('invalid_url', 400, 'Links with a username or password cannot be read.');
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new EnrichError('invalid_url', 400, 'Only standard web ports can be read.');
  }
  if (isPrivateHostname(url.hostname)) {
    throw new EnrichError('blocked_host', 403, 'That address is private and cannot be read.');
  }
  if (isBlockedHost(url.hostname)) {
    throw new EnrichError('blocked_host', 403, 'That site does not allow automatic reading.');
  }

  url.hash = '';
  return url;
}

export function safeHost(value) {
  try {
    return new URL(String(value)).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
