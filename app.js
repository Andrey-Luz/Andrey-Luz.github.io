'use strict';
const CATS = {
  'lanches-salgados': 'Lanches e salgados',
  'pratos-principais': 'Pratos principais',
  'massas': 'Massas',
  'sopas-caldos': 'Sopas e caldos',
  'doces-sobremesas': 'Doces e sobremesas',
  'bebidas': 'Bebidas',
  'molhos-acompanhamentos': 'Molhos e acompanhamentos'
};
const DIFF = { facil: 'Fácil', media: 'Média', complexa: 'Complexa' };
const state = { recipes: [], pages: [], cur: 0, portions: {}, variations: {}, deferredInstall: null };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- porções: escala a primeira quantidade do ingrediente ---------- */
function parseAmount(tok) {
  tok = tok.trim().replace(',', '.');
  let m = tok.match(/^(\d+)\s+e\s+(\d+)\/(\d+)$/); if (m) return +m[1] + (+m[2] / +m[3]);
  m = tok.match(/^(\d+)\/(\d+)$/); if (m) return +m[1] / +m[2];
  m = tok.match(/^(\d+(?:\.\d+)?)$/); if (m) return +m[1];
  return null;
}
function fmtAmount(v) {
  if (v >= 20) return String(Math.round(v / 5) * 5);
  const whole = Math.floor(v + 1e-9), frac = v - whole;
  const fr = [[0, ''], [0.25, '1/4'], [1 / 3, '1/3'], [0.5, '1/2'], [2 / 3, '2/3'], [0.75, '3/4'], [1, '']];
  let best = fr[0]; for (const f of fr) if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f;
  if (best[0] === 1) return String(whole + 1);
  if (whole === 0) return best[1] || '0';
  return best[1] ? `${whole} e ${best[1]}` : String(whole);
}
function scaleIngredient(text, factor) {
  if (factor === 1) return text;
  const re = /(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(\s+a\s+)(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)/;
  let m = text.match(re);
  if (m && m.index < 30) {
    const a = parseAmount(m[1]), b = parseAmount(m[3]);
    if (a !== null && b !== null) return text.slice(0, m.index) + fmtAmount(a * factor) + m[2] + fmtAmount(b * factor) + text.slice(m.index + m[0].length);
  }
  m = text.match(/(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)/);
  if (m && m.index < 30) {
    const a = parseAmount(m[1]);
    if (a !== null) return text.slice(0, m.index) + fmtAmount(a * factor) + text.slice(m.index + m[0].length);
  }
  return text;
}
function portionOptions(r) {
  if (r.portionKind === 'volume') return [r.baseAmount, 300, 500, 1000].filter((v, i, a) => a.indexOf(v) === i).sort((x, y) => x - y)
    .map((v) => ({ value: v, label: v === 1000 ? '1 L' : v + ' ml' }));
  if (r.portionKind === 'unidades') return [4, 8, 12, 16].map((v) => ({ value: v, label: v + ' un.' }));
  return [1, 2, 3, 4, 6, 8].map((v) => ({ value: v, label: v + (v === 1 ? ' pessoa' : ' pessoas') }));
}
function factorOf(r) {
  const sel = state.portions[r.id] ?? r.baseAmount;
  return r.baseAmount ? sel / r.baseAmount : 1;
}

/* ---------- páginas do livro ---------- */
function chunk(arr, size) { const out = []; for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size)); return out.length ? out : [[]]; }
function buildPages() {
  const pages = [{ type: 'cover' }, { type: 'index' }];
  const sorted = [...state.recipes].sort((a, b) => {
    const ca = Object.keys(CATS).indexOf(a.category), cb = Object.keys(CATS).indexOf(b.category);
    return ca - cb || a.id - b.id;
  });
  state.sorted = sorted;
  for (const r of sorted) {
    r._firstPage = pages.length;
    pages.push({ type: 'opening', r });
    if ((r.variations && r.variations.length) || r.classicNote) pages.push({ type: 'variations', r });
    chunk(r.ingredients || [], 6).forEach((items, i) => pages.push({ type: 'ingredients', r, items, part: i }));
    const stepChunks = chunk(r.steps || [], 3);
    stepChunks.forEach((items, i) => pages.push({ type: 'steps', r, items, part: i, last: i === stepChunks.length - 1, offset: i * 3 }));
  }
  pages.push({ type: 'back' });
  state.pages = pages;
}
function favMade(r) {
  const fav = JSON.parse(localStorage.getItem('fav') || '[]').includes(r.id);
  const made = JSON.parse(localStorage.getItem('made') || '[]').includes(r.id);
  return `<div class="toggles">
    <button type="button" data-toggle="fav" class="${fav ? 'on' : ''}">${fav ? '★ Favorita' : '☆ Favorita'}</button>
    <button type="button" data-toggle="made" class="${made ? 'on' : ''}">${made ? '✓ Já fiz' : 'Já fiz'}</button></div>`;
}
function render() {
  const p = state.pages[state.cur];
  const el = $('#page');
  el.className = 'page';
  let html = '';
  if (p.type === 'cover') {
    el.classList.add('cover');
    html = `<div class="checker top"></div><div class="leaf">❦ ❦ ❦</div>
      <div class="kicker">Receitas da casa</div><h1>Caderno de<br>Receitas</h1>
      <div class="leaf">❦ ❦ ❦</div><div class="medal">🍴</div><div class="checker bottom"></div>`;
  } else if (p.type === 'index') {
    const cats = Object.keys(CATS).filter((c) => state.sorted.some((r) => r.category === c));
    html = `<h2 class="page-title">Índice</h2>` + (cats.length ? cats.map((c) => {
      const first = state.sorted.find((r) => r.category === c);
      const count = state.sorted.filter((r) => r.category === c).length;
      return `<button type="button" class="index-cat" data-goto="${first._firstPage}"><span>${esc(CATS[c])}</span><span class="dots"></span><span class="n">${count} · pág. ${first._firstPage + 1}</span></button>`;
    }).join('') : '<p class="index-empty">Ainda não há receitas guardadas.</p>');
  } else if (p.type === 'opening') {
    const r = p.r, sel = state.portions[r.id] ?? r.baseAmount;
    html = `${r.image ? `<img class="recipe-img" src="${r.image}" alt="${esc(r.title)}">` : ''}
      <div class="recipe-cat">${esc(CATS[r.category] || r.category)}</div>
      <h2 class="recipe-title">${esc(r.title)}</h2>
      <p class="recipe-desc">${esc(r.description)}</p>
      <div class="meta"><span>${esc(DIFF[r.difficulty] || r.difficulty)}</span><span>Custo ${esc(r.cost)}</span>
      <span>${r.totalMinutes} min</span><span>${esc(r.servings)}</span></div>
      <div class="portions"><span class="lbl">Porção:</span>${portionOptions(r).map((o) =>
        `<button type="button" data-portion="${o.value}" class="${o.value === sel ? 'on' : ''}">${o.label}</button>`).join('')}</div>
      ${favMade(r)}`;
  } else if (p.type === 'variations') {
    const r = p.r;
    if (r.classicNote && !(r.variations && r.variations.length)) {
      html = `<h3 class="sec">${esc(r.title)}</h3><div class="seal"><div class="badge">Clássico<br>intocável</div></div>
        <p class="var-text" style="margin-top:1.6rem">${esc(r.classicNote)}</p>`;
    } else {
      const sel = state.variations[r.id] ?? -1;
      html = `<h3 class="sec">Variações</h3><p class="cont">${esc(r.title)}</p>` +
        r.variations.map((v, i) => `<button type="button" class="var-btn ${i === sel ? 'on' : ''}" data-variation="${i}">${esc(v.name)}</button>`).join('') +
        (sel >= 0 ? `<p class="var-text">${esc(r.variations[sel].changes)}</p>` : '');
    }
  } else if (p.type === 'ingredients') {
    const r = p.r, f = factorOf(r);
    html = `<h3 class="sec">Ingredientes</h3><p class="cont">${esc(r.title)}${p.part ? ' (continuação)' : ''}</p>
      <ul class="ings">${p.items.map((i) => `<li>${esc(scaleIngredient(i, f))}</li>`).join('')}</ul>`;
  } else if (p.type === 'steps') {
    const r = p.r;
    html = `<h3 class="sec">Modo de preparo</h3><p class="cont">${esc(r.title)}${p.part ? ' (continuação)' : ''}</p>
      <ol class="steps" style="counter-reset:st ${p.offset}">${p.items.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${p.last && r.tip ? `<div class="tip"><strong>Dica:</strong> ${esc(r.tip)}</div>` : ''}`;
  } else if (p.type === 'back') {
    el.classList.add('back');
    html = `<h2>Bom apetite!</h2><div class="medal">🍴</div>`;
  }
  if (p.type !== 'cover' && p.type !== 'back') html += `<div class="page-num">${state.cur + 1}</div>`;
  el.innerHTML = html;
  $('#corner-prev').hidden = state.cur === 0;
  $('#corner-next').hidden = state.cur === state.pages.length - 1;
  $('#corner-home').hidden = state.cur === 0;
  el.querySelectorAll('[data-goto]').forEach((b) => b.onclick = () => { state.cur = +b.dataset.goto; render(); });
  el.querySelectorAll('[data-portion]').forEach((b) => b.onclick = () => { state.portions[p.r.id] = +b.dataset.portion; render(); });
  el.querySelectorAll('[data-variation]').forEach((b) => b.onclick = () => {
    const i = +b.dataset.variation;
    state.variations[p.r.id] = state.variations[p.r.id] === i ? -1 : i; render();
  });
  el.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = () => {
    const key = b.dataset.toggle, arr = JSON.parse(localStorage.getItem(key) || '[]');
    const i = arr.indexOf(p.r.id);
    if (i >= 0) arr.splice(i, 1); else arr.push(p.r.id);
    localStorage.setItem(key, JSON.stringify(arr)); render();
  });
}
function go(delta) {
  state.cur = Math.min(state.pages.length - 1, Math.max(0, state.cur + delta));
  render();
}
$('#corner-next').onclick = () => go(1);
$('#corner-prev').onclick = () => go(-1);
$('#corner-home').onclick = () => { state.cur = 0; render(); };
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') go(1);
  if (e.key === 'ArrowLeft') go(-1);
});

/* ---------- PDF / impressão ---------- */
$('#btn-pdf').onclick = () => {
  const cats = Object.keys(CATS).filter((c) => state.sorted.some((r) => r.category === c));
  $('#print-book').innerHTML =
    `<div class="print-page print-cover"><p>RECEITAS DA CASA</p><h1>Caderno de Receitas</h1></div>
     <div class="print-page"><h1>Índice</h1>${cats.map((c) => `<p>${esc(CATS[c])}</p>`).join('')}</div>` +
    state.sorted.map((r) => `<div class="print-page">
      ${r.image ? `<img src="${r.image}" alt="">` : ''}
      <p>${esc(CATS[r.category] || '')} · ${esc(DIFF[r.difficulty] || '')} · custo ${esc(r.cost)} · ${r.totalMinutes} min · ${esc(r.servings)}</p>
      <h1>${esc(r.title)}</h1><p>${esc(r.description)}</p>
      <h2>Ingredientes</h2><ul>${(r.ingredients || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
      <h2>Modo de preparo</h2><ol>${(r.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.tip ? `<h2>Dica</h2><p>${esc(r.tip)}</p>` : ''}
      ${(r.variations && r.variations.length) ? `<h2>Variações</h2>${r.variations.map((v) => `<p><strong>${esc(v.name)}:</strong> ${esc(v.changes)}</p>`).join('')}` : ''}
      ${r.classicNote ? `<h2>Clássico intocável</h2><p>${esc(r.classicNote)}</p>` : ''}
    </div>`).join('') +
    `<div class="print-page print-cover"><h1>Bom apetite!</h1></div>`;
  window.print();
};

/* ---------- instalação ---------- */
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.deferredInstall = e; });
$('#btn-install').onclick = async () => {
  if (state.deferredInstall) {
    state.deferredInstall.prompt();
    await state.deferredInstall.userChoice;
    state.deferredInstall = null;
  } else {
    $('#help').hidden = false;
  }
};
$('#help-close').onclick = () => { $('#help').hidden = true; };
if (window.matchMedia('(display-mode: standalone)').matches || location.protocol === 'file:') $('#btn-install').hidden = true;

/* ---------- dados + receita nova ---------- */
const REMOTE_RECIPES = 'https://andrey-luz.github.io/recipes.json';
async function load() {
  let data = null;
  for (const url of [REMOTE_RECIPES, 'recipes.json']) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) { data = await res.json(); break; }
    } catch (e) { /* offline: tenta a cópia guardada */ }
  }
  if (!data) {
    $('#page').innerHTML = '<h2 class="page-title">Caderno de Receitas</h2><p class="recipe-desc">Sem conexão e sem cópia guardada ainda. Abra uma vez com internet para o livro ficar no aparelho.</p>';
    return;
  }
  state.recipes = data.recipes || [];
  const seen = JSON.parse(localStorage.getItem('seenIds') || 'null');
  const ids = state.recipes.map((r) => r.id);
  if (seen) {
    const fresh = state.recipes.filter((r) => !seen.includes(r.id));
    if (fresh.length) {
      const b = $('#banner');
      b.textContent = '✨ Receita nova no caderno: ' + fresh.map((r) => r.title).join(', ');
      b.hidden = false;
      setTimeout(() => { b.hidden = true; }, 12000);
    }
  }
  localStorage.setItem('seenIds', JSON.stringify(ids));
  buildPages();
  render();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
load();
