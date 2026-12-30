// 本は、この端末のブラウザの中（IndexedDB）だけに置く。どこにも送らない
let dbp;
const db = () => dbp ??= new Promise((ok, ng) => {
  const r = indexedDB.open('book-reader', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; ng(r.error); };
});
async function tx(mode, fn) {
  const t = (await db()).transaction(['meta', 'data'], mode);
  const q = fn(t.objectStore('meta'), t.objectStore('data'));
  return new Promise((ok, ng) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ng(t.error); });
}
export const list = () => tx('readonly', m => m.getAll());
export const getMeta = id => tx('readonly', m => m.get(id));
export const getData = id => tx('readonly', (m, d) => d.get(id));
export const put = (meta, buf) => tx('readwrite', (m, d) => { m.put(meta); d.put(buf, meta.id); });
export const remove = id => tx('readwrite', (m, d) => { m.delete(id); d.delete(id); });

const K = 'book-reader:';
export const pref = {
  get(k, d) { try { const v = localStorage.getItem(K + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { /* 覚えられなくても読める */ } },
  del(k) { try { localStorage.removeItem(K + k); } catch { /* 同上 */ } },
};
