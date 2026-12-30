import * as store from './store.js';
import { parseBook, BookError } from './parse.js';
import * as reader from './reader.js';
const $ = id => document.getElementById(id);
const shelf = $('shelf'), msg = $('msg'), books = $('books'), del = $('del');
let covers = [], doomed = null;

const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };

async function draw() {
  const all = (await store.list()).sort((a, b) => Math.max(b.opened || 0, b.added) - Math.max(a.opened || 0, a.added));
  covers.forEach(u => URL.revokeObjectURL(u)); covers = [];
  books.replaceChildren(...all.map(m => {
    const li = el('li'), open = el('button', 'open'), cov = el('span', 'cov');
    open.type = 'button';
    if (m.cover) { const i = el('img'); i.alt = ''; i.src = URL.createObjectURL(new Blob([m.cover], { type: 'image/jpeg' })); covers.push(i.src); cov.append(i); } else cov.append(el('span', '', m.title));
    const p = store.pref.get('pos:' + m.id, null);
    open.append(cov, el('span', 'bt', m.title), el('span', 'bs', [m.author, p ? `${Math.round(p.f * 100)}%` : 'まだ読んでない'].filter(Boolean).join('　')));
    open.addEventListener('click', () => { location.hash = '#' + encodeURIComponent(m.id); });
    const more = el('button', 'more', '⋯'); more.type = 'button'; more.setAttribute('aria-label', `「${m.title}」を消す`);
    more.addEventListener('click', () => { doomed = m; $('deltitle').textContent = `「${m.title}」を本棚から消す？`; del.showModal(); });
    li.append(open, more); return li;
  }));
  $('empty').hidden = all.length > 0;
}

// 本棚用に、表紙を小さくしておく
async function thumb(blob) {
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  try {
    const i = new Image(); i.src = u; await i.decode();
    const c = document.createElement('canvas'), k = Math.min(1, 480 / i.naturalWidth);
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
    return b && await b.arrayBuffer();
  } catch { return null; } finally { URL.revokeObjectURL(u); }
}

async function add(files) {
  const said = [];
  for (const f of files) {
    msg.textContent = `「${f.name}」を入れているよ…`;
    try {
      const buf = await f.arrayBuffer(), b = await parseBook(buf, f.name), old = await store.getMeta(b.id);
      await store.put({ id: b.id, title: b.title, author: b.author, name: f.name, cover: await thumb(b.cover), added: Date.now(), opened: old?.opened || 0 }, buf);
      said.push(old ? `「${b.title}」を新しくしたよ。しおりはそのまま。` : `「${b.title}」を入れたよ。`);
    } catch (e) {
      said.push(e instanceof BookError ? `「${f.name}」：${e.message}。` : e?.name === 'QuotaExceededError' ? '端末の空きが足りなくて、入れられなかったよ。' : `「${f.name}」を入れられなかったよ。`);
    }
  }
  msg.textContent = said.join(' ');
  navigator.storage?.persist?.().catch(() => {});
  await draw();
}

let turn = 0;
async function route() {
  const my = ++turn;
  let id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* 本棚を出す */ }
  if (id) {
    try {
      const [m, buf] = await Promise.all([store.getMeta(id), store.getData(id)]);
      if (m && buf) {
        const urls = [], b = await parseBook(buf, m.name, urls);
        if (my !== turn) { urls.forEach(u => URL.revokeObjectURL(u)); return; }
        if (!b.sections.length) throw new BookError('中身がからっぽみたい');
        shelf.hidden = true; reader.show(b, urls);
        store.put({ ...m, opened: Date.now() }, buf).catch(() => {});
        return;
      }
    } catch (e) { msg.textContent = e instanceof BookError ? e.message : '本を開けなかったよ。もう一度入れてみてね。'; }
    history.replaceState(null, '', location.pathname);
  }
  if (my !== turn) return;
  reader.close(); shelf.hidden = false; document.title = 'ブックリーダー';
  await draw();
}

$('file').addEventListener('change', async ev => { const f = [...ev.target.files]; ev.target.value = ''; if (f.length) await add(f); });
$('back').addEventListener('click', () => { history.pushState(null, '', location.pathname); route(); });
$('delno').addEventListener('click', () => del.close());
$('delyes').addEventListener('click', async () => {
  del.close(); if (!doomed) return;
  await store.remove(doomed.id); store.pref.del('pos:' + doomed.id); store.pref.del('mode:' + doomed.id);
  msg.textContent = `「${doomed.title}」を消したよ。`; doomed = null; await draw();
});
addEventListener('popstate', route);
addEventListener('dragover', ev => { if (!shelf.hidden) { ev.preventDefault(); shelf.classList.add('drop'); } });
addEventListener('dragleave', ev => { if (!ev.relatedTarget) shelf.classList.remove('drop'); });
addEventListener('drop', ev => { ev.preventDefault(); shelf.classList.remove('drop'); if (!shelf.hidden && ev.dataTransfer.files.length) add([...ev.dataTransfer.files]); });

const ios = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('ioshint').hidden = !(ios && !navigator.standalone);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
route();
