import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

export function isLoopbackDatabaseHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || (isIP(host) !== 0 && ipaddr.process(host).range() === 'loopback');
}

export function isPrivateDatabaseHost(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (normalized === 'localhost') {
    return true;
  }

  try {
    return ipaddr.process(normalized).range() !== 'unicast';
  } catch {
    return false;
  }
}
