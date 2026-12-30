// ZIPの中身を読む小さな道具。無圧縮とdeflateに対応
export function openZip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  }
  if (e < 0) throw new Error('not a zip');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = new Map(), td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('broken zip');
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    files.set(td.decode(u8.subarray(p + 46, p + 46 + nl)), {
      method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true),
    });
    p += 46 + nl + xl + cl;
  }
  async function bytes(name) {
    const f = files.get(name);
    if (!f) return null;
    const s = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true);
    const raw = u8.subarray(s, s + f.size);
    if (f.method === 0) return raw;
    if (f.method !== 8) throw new Error('unsupported compression');
    if (typeof DecompressionStream === 'undefined') throw new Error('old browser');
    const st = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(st).arrayBuffer());
  }
  return { has: n => files.has(n), bytes, text: async n => { const b = await bytes(n); return b && new TextDecoder().decode(b); } };
}
