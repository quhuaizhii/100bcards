/**
 * 零依赖轻量 MQTT 3.1.1 over WebSocket 客户端（专为静态网页房间广播设计）
 * - 支持 CONNECT / CONNACK / SUBSCRIBE / PUBLISH (QoS 0, retain) / PINGREQ
 * - 支持单帧粘包/多包解析（retain 批量下发时不会漏消息）
 * - 主备公共 WSS Broker 自动切换 + 断线指数退避重连
 */

const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const te = new TextEncoder();
const td = new TextDecoder();

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function encodeUtf8Field(str) {
  const b = te.encode(String(str));
  const out = new Uint8Array(2 + b.length);
  out[0] = (b.length >> 8) & 0xff;
  out[1] = b.length & 0xff;
  out.set(b, 2);
  return out;
}

function encodeRemainingLength(len) {
  const bytes = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function buildPacket(headerByte, body) {
  return concatBytes([new Uint8Array([headerByte]), encodeRemainingLength(body.length), body]);
}

export function createMqttClient({
  brokers = DEFAULT_BROKERS,
  clientId = `arc_${Math.random().toString(36).slice(2, 10)}`,
  onStatus = () => {},
  onMessage = () => {},
} = {}) {
  let ws = null;
  let closed = false;
  let connected = false;
  let brokerIdx = 0;
  let retryDelay = 1200;
  let reconnectTimer = 0;
  let pingTimer = 0;
  let pktId = 1;
  const subscriptions = new Set();
  const pendingPubs = [];

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = 0; }
  }

  function sendRaw(bytes) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(bytes); return true; } catch { return false; }
    }
    return false;
  }

  function sendSubscribe(topic) {
    const id = (pktId = (pktId % 65535) + 1);
    const body = concatBytes([
      new Uint8Array([(id >> 8) & 0xff, id & 0xff]),
      encodeUtf8Field(topic),
      new Uint8Array([0]), // QoS 0
    ]);
    sendRaw(buildPacket(0x82, body));
  }

  function sendPublish(topic, payloadText, retain = true) {
    const header = retain ? 0x31 : 0x30; // QoS 0, retain flag bit 0
    const body = concatBytes([encodeUtf8Field(topic), te.encode(payloadText)]);
    return sendRaw(buildPacket(header, body));
  }

  function parseIncomingFrames(buf) {
    let offset = 0;
    while (offset + 2 <= buf.length) {
      const header = buf[offset];
      const type = header >> 4;
      let multiplier = 1;
      let remLen = 0;
      let lenBytes = 0;
      let ok = false;
      for (let i = offset + 1; i < buf.length && i < offset + 5; i++) {
        const digit = buf[i];
        remLen += (digit & 0x7f) * multiplier;
        multiplier *= 128;
        lenBytes += 1;
        if ((digit & 0x80) === 0) { ok = true; break; }
      }
      if (!ok) break;
      const bodyStart = offset + 1 + lenBytes;
      const bodyEnd = bodyStart + remLen;
      if (bodyEnd > buf.length) break;

      if (type === 2 && remLen >= 2) {
        // CONNACK
        const rc = buf[bodyStart + 1];
        if (rc === 0) {
          connected = true;
          retryDelay = 1200;
          onStatus('connected', brokers[brokerIdx]);
          for (const t of subscriptions) sendSubscribe(t);
          while (pendingPubs.length) {
            const item = pendingPubs.shift();
            sendPublish(item.topic, item.payload, item.retain);
          }
          clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            if (connected) sendRaw(new Uint8Array([0xc0, 0x00])); // PINGREQ
          }, 24000);
        }
      } else if (type === 3 && remLen >= 2) {
        // PUBLISH
        const topicLen = (buf[bodyStart] << 8) | buf[bodyStart + 1];
        const qos = (header >> 1) & 0x03;
        const topicStart = bodyStart + 2;
        const topicEnd = topicStart + topicLen;
        const payloadStart = topicEnd + (qos > 0 ? 2 : 0);
        if (payloadStart <= bodyEnd) {
          const topic = td.decode(buf.subarray(topicStart, topicEnd));
          const payload = td.decode(buf.subarray(payloadStart, bodyEnd));
          onMessage(topic, payload);
        }
      }
      offset = bodyEnd;
    }
  }

  function scheduleReconnect() {
    if (closed) return;
    clearTimers();
    brokerIdx = (brokerIdx + 1) % brokers.length;
    onStatus('reconnecting', brokers[brokerIdx]);
    reconnectTimer = setTimeout(() => {
      retryDelay = Math.min(12000, Math.round(retryDelay * 1.6));
      connect();
    }, retryDelay);
  }

  function connect() {
    if (closed) return;
    clearTimers();
    connected = false;
    const url = brokers[brokerIdx];
    onStatus('connecting', url);
    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      scheduleReconnect();
      return;
    }

    const openTimeout = setTimeout(() => {
      if (!connected && ws && ws.readyState !== WebSocket.CLOSED) {
        try { ws.close(); } catch { /* ignore */ }
      }
    }, 6500);

    ws.onopen = () => {
      const vh = concatBytes([encodeUtf8Field('MQTT'), new Uint8Array([4, 2, 0, 35])]);
      const pl = encodeUtf8Field(clientId);
      sendRaw(buildPacket(0x10, concatBytes([vh, pl])));
    };

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        parseIncomingFrames(new Uint8Array(ev.data));
      }
    };

    ws.onclose = () => {
      clearTimeout(openTimeout);
      connected = false;
      if (!closed) scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose 会接管重连
    };
  }

  return {
    connect,
    subscribe(topic) {
      subscriptions.add(topic);
      if (connected) sendSubscribe(topic);
    },
    publish(topic, payload, retain = true) {
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
      if (connected && sendPublish(topic, text, retain)) return true;
      // 保留最新一条待发消息（同一 topic 去重）
      const idx = pendingPubs.findIndex((p) => p.topic === topic);
      if (idx >= 0) pendingPubs.splice(idx, 1);
      pendingPubs.push({ topic, payload: text, retain });
      return false;
    },
    isConnected: () => connected,
    close() {
      closed = true;
      connected = false;
      clearTimers();
      try { ws?.close(); } catch { /* ignore */ }
    },
  };
}
