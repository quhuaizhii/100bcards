/**
 * 最小区块链模块（纯 JS 同步 SHA-256 + 轻量工作量证明 PoW）
 * 用于为每张「碎闪卡」铸造可校验的唯一链上防伪编号（BLK#0001·00A7F9C2）。
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = ((w[j - 15] >>> 7) | (w[j - 15] << 25)) ^ ((w[j - 15] >>> 18) | (w[j - 15] << 14)) ^ (w[j - 15] >>> 3);
      const s1 = ((w[j - 2] >>> 17) | (w[j - 2] << 15)) ^ ((w[j - 2] >>> 19) | (w[j - 2] << 13)) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export function blockPayload(b) {
  return `${b.index}|${b.prevHash}|${b.timestamp}|${b.playerId}|${b.cardKey}|${b.nonce}`;
}

export function formatBlockSerial(block) {
  if (!block) return '';
  return `BLK#${String(block.index).padStart(4, '0')}·${String(block.hash || '').slice(0, 8).toUpperCase()}`;
}

/**
 * 铸造一个带轻量 PoW（哈希前缀 '00'）的碎闪卡区块并追加到链尾。
 */
export function mintShatterBlock(chain, { playerId, cardKey, cardName, tier }) {
  const list = Array.isArray(chain) ? chain : [];
  const prev = list.length ? list[list.length - 1] : null;
  const index = prev ? prev.index + 1 : 1;
  const prevHash = prev ? prev.hash : '0000000000000000';
  const timestamp = Date.now();

  let nonce = 0;
  let hash = '';
  for (let guard = 0; guard < 100000; guard++) {
    const candidate = { index, prevHash, timestamp, playerId, cardKey, nonce };
    hash = sha256Hex(blockPayload(candidate));
    if (hash.startsWith('00')) break;
    nonce += 1;
  }

  const block = {
    index,
    prevHash: prevHash.slice(0, 16),
    timestamp,
    playerId,
    cardKey,
    cardName: String(cardName || ''),
    tier: Number(tier) || 0,
    nonce,
    hash: hash.slice(0, 16),
    fullHash: hash,
  };
  list.push(block);
  return block;
}

/**
 * 校验整条微区块链的哈希连续性与工作量证明。
 */
export function verifyMiniChain(chain) {
  if (!Array.isArray(chain) || chain.length === 0) return { valid: true, count: 0 };
  for (let i = 0; i < chain.length; i++) {
    const b = chain[i];
    const expectedPrev = i === 0 ? '0000000000000000' : chain[i - 1].hash;
    if (b.prevHash !== expectedPrev) return { valid: false, brokenAt: b.index, reason: '前块哈希断裂' };
    const recomputed = sha256Hex(blockPayload(b));
    if (!recomputed.startsWith(b.hash) || !recomputed.startsWith('00')) {
      return { valid: false, brokenAt: b.index, reason: '区块哈希篡改或 PoW 无效' };
    }
  }
  return { valid: true, count: chain.length };
}
