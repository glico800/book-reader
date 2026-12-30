// 本を読む画面。CSSの段組みで1段=1ページにして、めくる
import { pref } from './store.js';
const GAP = 48, $ = id => document.getElementById(id);
const root = $('reader'), book = $('book'), wrap = $('wrap'), slider = $('slider'), count = $('count'), bl = $('bl'), br = $('br'), chsel = $('chsel');
const modeBtns = [...root.querySelectorAll('[data-m]')], rubyBtns = [...root.querySelectorAll('[data-r]')];
let page = 0, at = null, off = 0, pages = 0, cur = null, marks = [], toc = [], urls = [];

const isV = () => book.classList.contains('v');
const step = () => (isV() ? book.clientHeight : book.clientWidth) + GAP;
const total = () => Math.max(1, Math.round(((isV() ? book.scrollHeight : book.scrollWidth) + GAP) / step()));

function layout() {
  // 本の幅と高さは整数にする。端数が残ると、うしろのページほど大きくズレる
  const cs = getComputedStyle(wrap), wr = wrap.getBoundingClientRect();
  const w = wr.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  book.style.height = Math.floor(wr.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) + 'px';
  book.style.width = '';
  book.style.width = Math.floor(isV() ? w : Math.min(w, book.getBoundingClientRect().width)) + 'px';
  const set = (k, v) => book.style.setProperty(k, v + 'px');
  set('--gap', GAP); set('--cw', isV() ? book.clientHeight : book.clientWidth);
  set('--bw', book.clientWidth); set('--bh', book.clientHeight);
}

function pageOf(e) {
  const r = e.getClientRects()[0] || e.getBoundingClientRect(), b = book.getBoundingClientRect();
  return Math.floor(((isV() ? r.top - b.top + book.scrollTop : r.left - b.left + book.scrollLeft) + 2) / step());
}
// 画面の大きさや文字の形が変わっても同じ所にもどれるよう、いまの段落をおぼえる
function markAt() {
  let a = 0, z = marks.length - 1;
  while (a < z) { const m = (a + z) >> 1; if (pageOf(marks[m].e) < page) a = m + 1; else z = m; }
  if (a > 0 && marks[a] && pageOf(marks[a].e) > page) a--;
  at = marks[a] || null; off = at ? page - pageOf(at.e) : 0; pages = total();
}
function markCh() {
  let k = 0;
  toc.forEach((t, i) => { if (pageOf(t.e) <= page) k = i; });
  if (toc.length) chsel.value = String(k);
}
function go(p, save = true) {
  const n = total();
  page = Math.min(n - 1, Math.max(0, p));
  book.scrollTop = isV() ? page * step() : 0;
  book.scrollLeft = isV() ? 0 : page * step();
  slider.max = n; slider.value = page + 1; count.textContent = `${page + 1} / ${n}`;
  markCh();
  if (save) { markAt(); keep(); }
}
function keep() {
  const n = total();
  if (cur) pref.set('pos:' + cur, { key: at?.key, i: at?.i, j: at?.j, off, n, f: n > 1 ? page / (n - 1) : 1 });
}
function relayout() {
  if (root.hidden || !cur) return;
  layout(); place();
}
// おぼえた段落のページへ。段落がページをまたぐときは、組みが同じなら何ページ目かまで合わせる
function place() { go(at ? pageOf(at.e) + (total() === pages ? off : 0) : page, false); }
function setMode(v, save) {
  book.classList.toggle('v', v); book.classList.toggle('h', !v);
  modeBtns.forEach(b => b.setAttribute('aria-pressed', String((b.dataset.m === 'v') === v)));
  bl.textContent = v ? '‹ 次へ' : '‹ 前へ'; br.textContent = v ? '前へ ›' : '次へ ›';
  slider.dir = v ? 'rtl' : 'ltr';
  if (save) { pref.set('mode:' + cur, v ? 'v' : 'h'); relayout(); }
}
function setRuby(on, save) {
  book.classList.toggle('noruby', !on);
  rubyBtns.forEach(b => b.setAttribute('aria-pressed', String((b.dataset.r === 'on') === on)));
  if (save) { pref.set('ruby', on); relayout(); }
}
const next = () => go(page + 1), prev = () => go(page - 1);
const left = () => isV() ? next() : prev(), right = () => isV() ? prev() : next();

export function show(b, u) {
  close();
  urls = u; cur = b.id; page = 0; at = null; off = 0; pages = 0; marks = []; toc = [];
  book.replaceChildren(...b.sections.map(s => s.node));
  book.querySelectorAll('.ill img').forEach(i => i.addEventListener('load', () => i.style.setProperty('--ar', i.naturalWidth / i.naturalHeight || .7), { once: true }));
  for (const s of b.sections) {
    // i=文の数、j=その文のあとの絵の数。あとから絵が足されても、同じ文にもどれる
    let i = 0, j = 0;
    for (const e of s.node.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,td,pre,.ill')) {
      if (e.localName === 'figure') j++; else { i++; j = 0; }
      marks.push({ e, key: s.key, i, j });
    }
  }
  const top = s => s.node.querySelector('h1,h2,h3,h4,h5,h6,p,figure') || s.node;
  for (const t of b.toc) {
    const s = b.sections.find(x => x.key === t.key);
    if (s) toc.push({ label: t.label, e: (t.frag && [...s.node.querySelectorAll('[data-id]')].find(x => x.dataset.id === t.frag)) || top(s) });
  }
  if (!toc.length) toc.push({ label: b.title, e: top(b.sections[0]) });
  chsel.replaceChildren(...toc.map((t, i) => new Option(t.label, String(i))));
  $('rubygroup').hidden = !book.querySelector('rt');
  root.hidden = false; document.title = b.title;
  setMode(pref.get('mode:' + cur, b.vertical ? 'v' : 'h') === 'v');
  setRuby(pref.get('ruby', true));
  layout();
  const p = pref.get('pos:' + cur, null);
  if (p) {
    const same = marks.filter(m => m.key === p.key && m.i === p.i);
    at = same.find(m => m.j === p.j) || same[0] || null; off = p.off || 0; pages = p.n || 0;
    if (at) place(); else { go(Math.round((p.f || 0) * (total() - 1)), false); markAt(); }
  } else go(0, false), markAt();
}
export function close() {
  root.hidden = true; cur = null; at = null; book.replaceChildren();
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
}

modeBtns.forEach(b => b.addEventListener('click', () => setMode(b.dataset.m === 'v', true)));
rubyBtns.forEach(b => b.addEventListener('click', () => setRuby(b.dataset.r === 'on', true)));
for (const [i, f] of [['bl', left], ['br', right], ['zl', left], ['zr', right]]) $(i).addEventListener('click', f);
slider.addEventListener('input', () => go(slider.value - 1));
chsel.addEventListener('change', () => go(pageOf(toc[+chsel.value].e)));
document.addEventListener('keydown', ev => {
  if (root.hidden || ev.target.closest?.('input,select')) return;
  const f = { ArrowLeft: left, ArrowRight: right, PageDown: next, PageUp: prev }[ev.key];
  if (f) { f(); ev.preventDefault(); }
});
let t0 = null;
wrap.addEventListener('touchstart', ev => { t0 = ev.touches.length === 1 ? ev.touches[0] : null; }, { passive: true });
wrap.addEventListener('touchend', ev => {
  if (!t0) return;
  const t = ev.changedTouches[0], dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY; t0 = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) dx > 0 ? left() : right();
}, { passive: true });
new ResizeObserver(relayout).observe(wrap);
document.fonts?.addEventListener?.('loadingdone', relayout);
