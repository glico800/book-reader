// 本のファイル（EPUB・テキスト）を、読む画面で使う形にする
// 返す形: { id, title, author, vertical, cover: Blob|null, sections: [{key, node}], toc: [{label, key, frag}] }
import { openZip } from './zip.js';

export class BookError extends Error {}

const KEEP = new Set('p h1 h2 h3 h4 h5 h6 ruby rb rt rp em strong b i u s small sup sub br span div section article ul ol li dl dt dd blockquote pre code table thead tbody tfoot tr td th figcaption'.split(' '));
const DROP = new Set('script style head title link meta iframe object embed audio video form input button select textarea template noscript math'.split(' '));
const CLASSES = ['d', 'brk', 'end', 'tcy'];
const BLOCK = 'p,h1,h2,h3,h4,h5,h6,ul,ol,dl,blockquote,pre,table,figure';
const TALK = /^[「『（―]/;

const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };

// 2文字までの英数字は、縦書きの中で横にならべる
function putText(out, s, plain) {
  if (plain) { out.append(s); return; }
  s.split(/([A-Za-z0-9]+)/).forEach((t, i) => {
    if (!t) return;
    if (i % 2 && t.length <= 2) out.append(el('span', 'tcy', t)); else out.append(t);
  });
}

function join(base, rel) {
  const out = base.split('/').slice(0, -1);
  let r = rel.split('#')[0].split('?')[0];
  try { r = decodeURIComponent(r); } catch { /* そのまま使う */ }
  for (const s of r.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
  return out.join('/');
}

function xml(s, type = 'application/xml') {
  const d = new DOMParser().parseFromString(s, type);
  return d.getElementsByTagName('parsererror').length ? null : d;
}
const byName = (n, name) => [...n.getElementsByTagNameNS('*', name)];

// 使ってよい要素だけを写し取る。スクリプトや外への読みこみは入らない
function copy(src, out, img, plain) {
  for (const n of src.childNodes) {
    if (n.nodeType === 3 || n.nodeType === 4) { putText(out, n.data, plain); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.localName.toLowerCase();
    if (DROP.has(t)) continue;
    if (t === 'img' || t === 'image') {
      const href = n.getAttribute('src') || n.getAttribute('href') || n.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      const url = href && img(href);
      if (!url) continue;
      const i = el('img');
      i.src = url; i.draggable = false;
      i.alt = n.getAttribute('alt') || n.parentNode?.getAttribute?.('aria-label') || '';
      out.append(i); continue;
    }
    if (t === 'hr') { out.append(el('p', 'brk', '◇')); continue; }
    if (!KEEP.has(t)) { copy(n, out, img, plain); continue; }
    const e = el(t);
    const id = n.getAttribute('id'); if (id) e.dataset.id = id;
    for (const c of CLASSES) if (n.classList.contains(c)) e.classList.add(c);
    copy(n, e, img, plain || t === 'rt' || t === 'pre' || e.classList.contains('tcy'));
    out.append(e);
  }
}

// 1枚だけで置かれた絵は1ページの絵に、文の途中の絵は小さな外字にする
function tidy(sec) {
  for (const i of [...sec.querySelectorAll('img')]) {
    let box = i;
    while (box.parentNode !== sec && !box.parentNode.textContent.trim() && box.parentNode.querySelectorAll('img').length === 1) box = box.parentNode;
    const f = el('figure', 'ill');
    if (box === i && i.parentNode !== sec && i.parentNode.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,span') && i.parentNode.textContent.trim()) { i.className = 'gaiji'; continue; }
    if (box === i && i.parentNode !== sec && i.parentNode.localName === 'p') { i.parentNode.before(f); f.append(i); continue; }
    box.replaceWith(f); f.append(i);
  }
  for (const p of sec.querySelectorAll('p')) if (TALK.test(p.textContent.trim())) p.classList.add('d');
  for (const d of [...sec.querySelectorAll('p,div,section,article,span')]) if (!d.childNodes.length) d.remove();
}

async function epub(buf, urls) {
  const z = openZip(buf);
  const con = z.has('META-INF/container.xml') && xml(await z.text('META-INF/container.xml'));
  const opfPath = con && byName(con, 'rootfile')[0]?.getAttribute('full-path');
  const opf = opfPath && z.has(opfPath) && xml(await z.text(opfPath));
  if (!opf) throw new BookError('EPUBの中身が読めなかったよ');
  if (z.has('META-INF/rights.xml') || z.has('META-INF/sinf.xml')) throw new BookError('コピー防止がついた本は読めないよ');

  const meta = n => byName(opf, n)[0]?.textContent.trim() || '';
  const items = new Map();
  for (const i of byName(opf, 'item')) items.set(i.getAttribute('id'), {
    path: join(opfPath, i.getAttribute('href') || ''), type: i.getAttribute('media-type') || '', props: (i.getAttribute('properties') || '').split(/\s+/),
  });
  const all = [...items.values()];
  const spine = byName(opf, 'spine')[0];
  const uid = opf.documentElement.getAttribute('unique-identifier');
  const id = (byName(opf, 'identifier').find(x => x.getAttribute('id') === uid)?.textContent || meta('identifier')).trim();

  const blobs = new Map(all.filter(i => i.type.startsWith('image/')).map(i => [i.path, i.type]));
  const blob = async p => { const b = await z.bytes(p); return b && new Blob([b], { type: blobs.get(p) }); };
  const cid = byName(opf, 'meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const cov = all.find(i => i.props.includes('cover-image')) || items.get(cid);
  const book = {
    id: 'epub:' + (id || meta('title')), title: meta('title') || '題名なし', author: meta('creator'),
    vertical: spine?.getAttribute('page-progression-direction') === 'rtl',
    cover: cov && blobs.has(cov.path) ? await blob(cov.path) : null, sections: [], toc: [],
  };
  if (!urls) return book;

  for (const p of blobs.keys()) if (z.has(p)) { const u = URL.createObjectURL(await blob(p)); urls.push(u); blobs.set(p, u); } else blobs.delete(p);
  for (const r of byName(spine, 'itemref')) {
    const it = items.get(r.getAttribute('idref'));
    if (!it || r.getAttribute('linear') === 'no' || !z.has(it.path)) continue;
    const s = await z.text(it.path);
    const d = xml(s, 'application/xhtml+xml') || new DOMParser().parseFromString(s, 'text/html');
    const body = byName(d, 'body')[0];
    if (!body) continue;
    const sec = el('section', 'ch');
    copy(body, sec, h => blobs.get(join(it.path, h)));
    tidy(sec);
    if (sec.textContent.trim() || sec.querySelector('img')) book.sections.push({ key: it.path, node: sec });
  }

  const nav = all.find(i => i.props.includes('nav')), ncx = items.get(spine.getAttribute('toc')) || all.find(i => i.type.includes('dtbncx'));
  const add = (base, href, label) => { if (href && label) book.toc.push({ label, key: join(base, href), frag: href.split('#')[1] || '' }); };
  if (nav && z.has(nav.path)) {
    const d = xml(await z.text(nav.path)), navs = d ? byName(d, 'nav') : [];
    const t = navs.find(n => (n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '').includes('toc')) || navs[0];
    if (t) for (const a of byName(t, 'a')) add(nav.path, a.getAttribute('href'), a.textContent.trim());
  } else if (ncx && z.has(ncx.path)) {
    const d = xml(await z.text(ncx.path));
    if (d) for (const p of byName(d, 'navPoint')) add(ncx.path, byName(p, 'content')[0]?.getAttribute('src'), byName(p, 'text')[0]?.textContent.trim());
  }
  return book;
}

// ルビは {漢字|かんじ} と、青空文庫の ｜漢字《かんじ》・漢字《かんじ》
const RUBY = /\{([^|{}]+)\|([^{}]+)\}|[｜|]([^《》｜|]+)《([^》]+)》|([\u3400-\u9fff\uf900-\ufaff々〆ヶ]+)《([^》]+)》/g;
function line(s) {
  const p = el('p');
  let last = 0;
  for (const m of s.matchAll(RUBY)) {
    putText(p, s.slice(last, m.index));
    const r = el('ruby'); r.append(m[1] || m[3] || m[5], el('rt', '', m[2] || m[4] || m[6])); p.append(r);
    last = m.index + m[0].length;
  }
  putText(p, s.slice(last));
  return p;
}

function text(buf, name) {
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {
    try { s = new TextDecoder('shift_jis', { fatal: true }).decode(buf); } catch { throw new BookError('この形のファイルは読めないよ。EPUBかテキストを入れてね'); }
  }
  if (s.includes('\0')) throw new BookError('この形のファイルは読めないよ。EPUBかテキストを入れてね');
  s = s.replace(/\r\n?/g, '\n').replace(/^-{20,}\n[\s\S]*?\n-{20,}\n/m, '');
  const title = name.replace(/\.[^.]+$/, '');
  const book = { id: 'txt:' + title, title, author: '', vertical: /[ぁ-んァ-ヶ]/.test(s), cover: null, sections: [], toc: [] };
  let sec = null;
  const open = () => { sec = el('section', 'ch'); book.sections.push({ key: 's' + book.sections.length, node: sec }); };
  for (let l of s.split('\n')) {
    const big = /［＃[^］]*(大|中)見出し/.test(l);
    l = l.replace(/［＃[^］]*］/g, '').trim();
    if (!l) continue;
    const md = l.match(/^#{1,6}\s+(.+)/);
    if (md || big || /^第[0-9０-９一二三四五六七八九十百]+[章話部回](\s|　|$)/.test(l)) {
      const h = el('h2'); h.append(...line(md ? md[1] : l).childNodes);
      const label = el('i'); label.append(...h.cloneNode(true).childNodes); label.querySelectorAll('rt').forEach(r => r.remove());
      open(); sec.append(h); book.toc.push({ label: label.textContent, key: book.sections.at(-1).key, frag: '' });
      continue;
    }
    if (!sec) open();
    if (/^(-{3,}|\*{3,}|[*＊◇◆]+)$/.test(l)) { sec.append(el('p', 'brk', '◇')); continue; }
    sec.append(line(l));
  }
  if (!book.sections.length) throw new BookError('中身がからっぽみたい');
  book.sections.forEach(x => tidy(x.node));
  return book;
}

// urls に配列を渡すと、本文と絵も用意する（絵のURLはその配列に入る）
export async function parseBook(buf, name, urls) {
  const h = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (h[0] === 0x50 && h[1] === 0x4b) {
    try { return await epub(buf, urls); } catch (e) {
      if (e instanceof BookError) throw e;
      throw new BookError(e.message === 'old browser' ? 'ブラウザが古くて、この本は開けないよ' : 'EPUBの中身が読めなかったよ');
    }
  }
  return text(buf, name);
}
