import ipaddr from 'ipaddr.js';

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
