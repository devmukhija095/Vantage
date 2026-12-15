/**
 * Resolves the Graviton Pulse API HTTP and WebSocket base URLs across local dev ports
 * and production origins.
 */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return 'http://localhost:4000';
  }
  const { hostname, port, origin } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port !== '4000') {
    return 'http://localhost:4000';
  }
  return origin;
}

export function getWsBaseUrl(): string {
  if (typeof window === 'undefined') {
    return 'ws://localhost:4000';
  }
  const { hostname, port, protocol, host } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port !== '4000') {
    return 'ws://localhost:4000';
  }
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}`;
}
