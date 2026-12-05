export function buildWsUrl(path) {
  const configured = import.meta.env.VITE_WS_BASE_URL;
  if (configured) {
    return `${configured.replace(/\/$/, '')}${path}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

export class ReconnectingWebSocket {
  constructor(path, { onMessage, onStatusChange, autoReconnect = true, reconnectDelayMs = 4000 } = {}) {
    this.path = path;
    this.onMessage = onMessage;
    this.onStatusChange = onStatusChange;
    this.autoReconnect = autoReconnect;
    this.reconnectDelayMs = reconnectDelayMs;
    this.socket = null;
    this.reconnectTimer = null;
    this.manuallyClosed = false;
  }

  connect() {
    this.manuallyClosed = false;
    this.onStatusChange?.('connecting');

    try {
      const url = buildWsUrl(this.path);
      this.socket = new WebSocket(url);

      this.socket.onopen = () => {
        this.onStatusChange?.('connected');
      };

      this.socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          this.onMessage?.(parsed);
        } catch {
          this.onMessage?.(event.data);
        }
      };

      this.socket.onerror = () => {
        this.onStatusChange?.('error');
      };

      this.socket.onclose = () => {
        this.onStatusChange?.('disconnected');
        if (this.autoReconnect && !this.manuallyClosed) {
          this.reconnectTimer = window.setTimeout(() => this.connect(), this.reconnectDelayMs);
        }
      };
    } catch {
      this.onStatusChange?.('error');
    }
  }

  send(payload) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    }
  }

  close() {
    this.manuallyClosed = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}
