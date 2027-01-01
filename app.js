"use strict";
const CATS = {
  "lanches-salgados": "Lanches e salgados",
  "pratos-principais": "Pratos principais",
  massas: "Massas",
  "sopas-caldos": "Sopas e caldos",
  "doces-sobremesas": "Doces e sobremesas",
  bebidas: "Bebidas",
  "molhos-acompanhamentos": "Molhos e acompanhamentos",
};
const DIFF = { facil: "Fácil", media: "Média", complexa: "Complexa" };
const state = {
  recipes: [],
  pages: [],
  cur: 0,
  portions: {},
  variations: {},
  deferredInstall: null,
};
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

/* ---------- porções: escala a primeira quantidade do ingrediente ---------- */
function parseAmount(tok) {
  tok = tok.trim().replace(",", ".");
  let m = tok.match(/^(\d+)\s+e\s+(\d+)\/(\d+)$/);
  if (m) return +m[1] + +m[2] / +m[3];
  m = tok.match(/^(\d+)\/(\d+)$/);
  if (m) return +m[1] / +m[2];
  m = tok.match(/^(\d+(?:\.\d+)?)$/);
  if (m) return +m[1];
  return null;
}
function fmtAmount(v) {
  if (v >= 20) return String(Math.round(v / 5) * 5);
  const whole = Math.floor(v + 1e-9),
    frac = v - whole;
  const fr = [
    [0, ""],
    [0.25, "1/4"],
    [1 / 3, "1/3"],
    [0.5, "1/2"],
    [2 / 3, "2/3"],
    [0.75, "3/4"],
    [1, ""],
  ];
  let best = fr[0];
  for (const f of fr)
    if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f;
  if (best[0] === 1) return String(whole + 1);
  if (whole === 0) return best[1] || "0";
  return best[1] ? `${whole} e ${best[1]}` : String(whole);
}
function scaleIngredient(text, factor) {
  if (factor === 1) return text;
  // Escala todas as quantidades da linha, menos temperatura e porcentagem.
  return text.replace(
    /(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(\s+a\s+)(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)|(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)/g,
    (m, a1, sep, b1, single, offset, whole) => {
      const after = whole.slice(offset + m.length, offset + m.length + 4);
      if (/^\s*(°|%)/.test(after)) return m;
      if (single !== undefined) {
        const v = parseAmount(single);
        return v === null ? m : fmtAmount(v * factor);
      }
      const va = parseAmount(a1),
        vb = parseAmount(b1);
      return va === null || vb === null
        ? m
        : fmtAmount(va * factor) + sep + fmtAmount(vb * factor);
    },
  );
}
/* Quantidades citadas no preparo acompanham a porção (tempo e temperatura, não). */
function scaleStep(text, factor) {
  if (factor === 1) return text;
  return text.replace(
    /(\d+\s+e\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)(\s*(?:ml|litros?|kg|g|xícaras?|colheres?|fatias?|unidades?|ovos?|dentes?|latas?|medidas?|bolinhas?)\b)/g,
    (m, amount, unit) => {
      const v = parseAmount(amount);
      return v === null ? m : fmtAmount(v * factor) + unit;
    },
  );
}
/* Receita efetiva: variação escolhida muda ingredientes e preparo de verdade. */
function effectiveRecipe(r) {
  const sel = state.variations[r.id] ?? -1;
  const v = sel >= 0 ? r.variations[sel] : null;
  if (!v) return { ingredients: r.ingredients || [], steps: r.steps || [] };
  let ingredients = [...(r.ingredients || [])];
  for (const term of v.removeIngredients || [])
    ingredients = ingredients.filter(
      (i) => !i.toLowerCase().includes(term.toLowerCase()),
    );
  for (const [match, replacement] of v.replaceIngredients || [])
    ingredients = ingredients.map((i) => (i === match ? replacement : i));
  ingredients.push(...(v.addIngredients || []));
  let steps = [...(r.steps || [])];
  for (const term of v.removeSteps || [])
    steps = steps.filter((s) => !s.toLowerCase().includes(term.toLowerCase()));
  for (const [match, replacement] of v.replaceSteps || [])
    steps = steps.map((s) => (s.includes(match) ? replacement : s));
  // Passos extras da variação entram logo antes do passo final de servir/fechar,
  // ou no começo quando são preparo prévio ("Antes de montar...").
  for (const extra of v.addSteps || []) {
    if (/^antes/i.test(extra)) steps.unshift(extra);
    else steps.splice(Math.max(0, steps.length - 1), 0, extra);
  }
  return { ingredients, steps };
}
function portionNote(r) {
  const f = factorOf(r);
  if (f === 1 || !r.portionNotes) return "";
  return f < 1 ? r.portionNotes.smaller || "" : r.portionNotes.larger || "";
}
function portionOptions(r) {
  if (r.portionKind === "volume")
    return [r.baseAmount, 300, 500, 1000]
      .filter((v, i, a) => a.indexOf(v) === i)
      .sort((x, y) => x - y)
      .map((v) => ({ value: v, label: v === 1000 ? "1 L" : v + " ml" }));
  if (r.portionKind === "unidades")
    return [4, 8, 12, 16].map((v) => ({ value: v, label: v + " un." }));
  return [1, 2, 3, 4, 6, 8].map((v) => ({
    value: v,
    label: v + (v === 1 ? " pessoa" : " pessoas"),
  }));
}
function factorOf(r) {
  const sel = state.portions[r.id] ?? r.baseAmount;
  return r.baseAmount ? sel / r.baseAmount : 1;
}

/* ---------- páginas do livro ---------- */
function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out.length ? out : [[]];
}

/* Empacota o máximo de itens que couber na altura real da tela. */
function fitsOnPage(html) {
  const book = $("#book");
  const probe = document.createElement("section");
  probe.className = "page";
  probe.style.cssText = `visibility:hidden;z-index:-1;width:${book.clientWidth}px;height:${book.clientHeight}px`;
  probe.innerHTML = html + '<div class="page-num">0</div>';
  book.appendChild(probe);
  const fits = probe.scrollHeight <= probe.clientHeight + 2;
  probe.remove();
  return fits;
}
function packItems(items, makeHtml) {
  const groups = [];
  let cur = [],
    start = 0;
  items.forEach((item, i) => {
    if (cur.length && !fitsOnPage(makeHtml([...cur, item], start))) {
      groups.push({ items: cur, start });
      cur = [];
      start = i;
    }
    cur.push(item);
  });
  if (cur.length || !groups.length) groups.push({ items: cur, start });
  return groups;
}
function buildPages() {
  const pages = [{ type: "cover" }, { type: "index" }];
  const sorted = [...state.recipes].sort((a, b) => {
    const ca = Object.keys(CATS).indexOf(a.category),
      cb = Object.keys(CATS).indexOf(b.category);
    return ca - cb || a.id - b.id;
  });
  state.sorted = sorted;
  for (const r of sorted) {
    r._firstPage = pages.length;
    pages.push({ type: "opening", r });
    if (r.classicNote && !(r.variations && r.variations.length))
      pages.push({ type: "variations", r });
    packItems(
      effectiveRecipe(r).ingredients,
      (items, start) =>
        `<h3 class="sec">Ingredientes</h3><p class="cont">${esc(r.title)}${start ? " (continuação)" : ""}</p><ul class="ings">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`,
    ).forEach((g, i) =>
      pages.push({ type: "ingredients", r, items: g.items, part: i }),
    );
    const stepGroups = packItems(
      effectiveRecipe(r).steps,
      (items, start) =>
        `<h3 class="sec">Modo de preparo</h3><p class="cont">${esc(r.title)}${start ? " (continuação)" : ""}</p><ol class="steps" style="counter-reset:st ${start}">${items.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`,
    );
    stepGroups.forEach((g, i) =>
      pages.push({
        type: "steps",
        r,
        items: g.items,
        part: i,
        last: i === stepGroups.length - 1,
        offset: g.start,
      }),
    );
  }
  pages.push({ type: "back" });
  state.pages = pages;
}
function favMade(r) {
  const fav = JSON.parse(localStorage.getItem("fav") || "[]").includes(r.id);
  const made = JSON.parse(localStorage.getItem("made") || "[]").includes(r.id);
  return `<div class="toggles">
    <button type="button" data-toggle="fav" class="${fav ? "on" : ""}">${fav ? "★ Favorita" : "☆ Favorita"}</button>
    <button type="button" data-toggle="made" class="${made ? "on" : ""}">${made ? "✓ Já fiz" : "Já fiz"}</button></div>`;
}
function renderInto(el, idx) {
  const p = state.pages[idx];
  el.className = "page";
  let html = "";
  if (p.type === "cover") {
    el.classList.add("cover");
    html = `<div class="checker top"></div><div class="leaf">❦ ❦ ❦</div>
      <div class="kicker">Receitas da casa</div><h1>Caderno de<br>Receitas</h1>
      <div class="leaf">❦ ❦ ❦</div><div class="medal">🍴</div><div class="hint">← arraste para folhear</div><div class="checker bottom"></div>`;
  } else if (p.type === "index") {
    const cats = Object.keys(CATS).filter((c) =>
      state.sorted.some((r) => r.category === c),
    );
    html =
      `<h2 class="page-title">Índice</h2>` +
      (cats.length
        ? cats
            .map((c) => {
              const first = state.sorted.find((r) => r.category === c);
              const count = state.sorted.filter((r) => r.category === c).length;
              return `<button type="button" class="index-cat" data-goto="${first._firstPage}"><span>${esc(CATS[c])}</span><span class="dots"></span><span class="n">${count} · pág. ${first._firstPage + 1}</span></button>`;
            })
            .join("")
        : '<p class="index-empty">Ainda não há receitas guardadas.</p>');
  } else if (p.type === "opening") {
    const r = p.r,
      sel = state.portions[r.id] ?? r.baseAmount;
    html = `${r.image ? `<img class="recipe-img" src="${r.image}" alt="${esc(r.title)}">` : ""}
      <div class="recipe-cat">${esc(CATS[r.category] || r.category)}</div>
      <h2 class="recipe-title">${esc(r.title)}</h2>
      <p class="recipe-desc">${esc(r.description)}</p>
      <div class="meta"><span>${esc(DIFF[r.difficulty] || r.difficulty)}</span><span>Custo ${esc(r.cost)}</span>
      <span>${r.totalMinutes} min</span><span>${esc(r.servings)}</span></div>
      <div class="portions"><span class="lbl">Porção:</span>${portionOptions(r)
        .map(
          (o) =>
            `<button type="button" data-portion="${o.value}" class="${o.value === sel ? "on" : ""}">${o.label}</button>`,
        )
        .join("")}</div>
      ${portionNote(r) ? `<p class="var-text">${esc(portionNote(r))}</p>` : ""}
      ${favMade(r)}
      ${
        r.variations && r.variations.length
          ? `<div class="var-chips"><span class="lbl">Variação:</span>${r.variations
              .map(
                (v, i) =>
                  `<button type="button" class="var-btn ${(state.variations[r.id] ?? -1) === i ? "on" : ""}" data-variation="${i}">${esc(v.name)}</button>`,
              )
              .join("")}</div>
      ${(state.variations[r.id] ?? -1) >= 0 ? `<p class="var-text">${esc(r.variations[state.variations[r.id]].changes)}</p>` : ""}`
          : ""
      }`;
  } else if (p.type === "variations") {
    const r = p.r;
    if (r.classicNote && !(r.variations && r.variations.length)) {
      html = `<h3 class="sec">${esc(r.title)}</h3><div class="seal"><div class="badge">Clássico<br>intocável</div></div>
        <p class="var-text" style="margin-top:1.6rem">${esc(r.classicNote)}</p>`;
    } else {
      const sel = state.variations[r.id] ?? -1;
      html =
        `<h3 class="sec">Variações</h3><p class="cont">${esc(r.title)}</p>` +
        r.variations
          .map(
            (v, i) =>
              `<button type="button" class="var-btn ${i === sel ? "on" : ""}" data-variation="${i}">${esc(v.name)}</button>`,
          )
          .join("") +
        (sel >= 0
          ? `<p class="var-text">${esc(r.variations[sel].changes)}</p>`
          : "");
    }
  } else if (p.type === "ingredients") {
    const r = p.r,
      f = factorOf(r);
    html = `<h3 class="sec">Ingredientes</h3><p class="cont">${esc(r.title)}${p.part ? " (continuação)" : ""}</p>
      <ul class="ings">${p.items.map((i) => `<li>${esc(scaleIngredient(i, f))}</li>`).join("")}</ul>`;
  } else if (p.type === "steps") {
    const r = p.r;
    html = `<h3 class="sec">Modo de preparo</h3><p class="cont">${esc(r.title)}${p.part ? " (continuação)" : ""}</p>
      <ol class="steps" style="counter-reset:st ${p.offset}">${p.items.map((s) => `<li>${esc(scaleStep(s, factorOf(r)))}</li>`).join("")}</ol>
      ${p.last && r.tip ? `<div class="tip"><strong>Dica:</strong> ${esc(r.tip)}</div>` : ""}`;
  } else if (p.type === "back") {
    el.classList.add("back");
    html = `<h2>Bom apetite!</h2><div class="medal">🍴</div>`;
  }
  if (p.type !== "cover" && p.type !== "back")
    html += `<div class="page-num">${idx + 1}</div>`;
  el.innerHTML = html;
  el.querySelectorAll("[data-goto]").forEach(
    (b) =>
      (b.onclick = () => {
        state.cur = +b.dataset.goto;
        render();
      }),
  );
  el.querySelectorAll("[data-portion]").forEach(
    (b) =>
      (b.onclick = () => {
        state.portions[p.r.id] = +b.dataset.portion;
        rebuildKeepingPlace();
      }),
  );
  el.querySelectorAll("[data-variation]").forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.variation;
        state.variations[p.r.id] = state.variations[p.r.id] === i ? -1 : i;
        rebuildKeepingPlace();
      }),
  );
  el.querySelectorAll("[data-toggle]").forEach(
    (b) =>
      (b.onclick = () => {
        const key = b.dataset.toggle,
          arr = JSON.parse(localStorage.getItem(key) || "[]");
        const i = arr.indexOf(p.r.id);
        if (i >= 0) arr.splice(i, 1);
        else arr.push(p.r.id);
        localStorage.setItem(key, JSON.stringify(arr));
        render();
      }),
  );
}
function rebuildKeepingPlace() {
  const curPage = state.pages[state.cur];
  buildPages();
  if (curPage && curPage.r) {
    const idx = state.pages.findIndex(
      (p) => p.r === curPage.r && p.type === curPage.type,
    );
    state.cur = idx >= 0 ? idx : Math.min(state.cur, state.pages.length - 1);
  }
  render();
}
function render() {
  const under = $("#page-under");
  under.innerHTML = "";
  under.className = "page";
  const el = $("#page");
  el.style.transform = "";
  el.style.transition = "";
  el.style.boxShadow = "";
  el.style.filter = "";
  $("#flip-shade").style.opacity = "0";
  under.style.setProperty("--under-shade", "0");
  renderInto(el, state.cur);
}

/* ---------- virar a página arrastando ---------- */
let flipping = false,
  drag = null,
  suppressClick = false;
function setFlip(progress, dir) {
  const p = Math.min(1, Math.max(0, progress));
  const angle = dir > 0 ? -180 * p : -180 + 180 * p;
  const bend = Math.sin(Math.PI * p); // 0 nas pontas, 1 no meio da virada
  const el = $("#page");
  // A folha gira na lombada, entorta de leve e levanta no meio, como papel.
  el.style.transform = `rotateY(${angle}deg) rotateZ(${-1.6 * bend * (dir > 0 ? 1 : -1)}deg) scale(${1 + 0.012 * bend})`;
  el.style.filter = `brightness(${1 - 0.16 * bend})`;
  el.style.boxShadow = `inset ${dir > 0 ? "-" : ""}70px 0 70px -35px rgba(43,26,18,${0.5 * bend}), ${-26 * bend}px 10px 36px rgba(43,26,18,${0.38 * bend})`;
  // Brilho correndo pela folha e sombra caindo na página de baixo.
  const shade = $("#flip-shade");
  const edge = dir > 0 ? 100 - p * 100 : p * 100;
  shade.style.opacity = String(bend);
  shade.style.background = `linear-gradient(90deg, transparent ${Math.max(0, edge - 42)}%, rgba(255,250,235,${0.34 * bend}) ${edge}%, rgba(43,26,18,${0.3 * bend}) ${Math.min(100, edge + 16)}%, transparent ${Math.min(100, edge + 44)}%)`;
  $("#page-under").style.setProperty("--under-shade", String(0.42 * bend));
}
function setupFlip(dir, dest) {
  const target = dest ?? state.cur + dir;
  if (target < 0 || target >= state.pages.length) return false;
  if (dest !== undefined) {
    renderInto($("#page-under"), target);
  } else if (dir > 0) {
    renderInto($("#page-under"), target);
  } else {
    renderInto($("#page-under"), state.cur);
    renderInto($("#page"), target);
  }
  setFlip(0, dir);
  return true;
}
function finishFlip(dir, complete, dest) {
  flipping = true;
  const el = $("#page");
  el.style.transition = "transform .42s cubic-bezier(.25,.75,.3,1)";
  setFlip(complete ? 1 : 0, dir);
  setTimeout(() => {
    if (complete) state.cur = dest ?? state.cur + dir;
    flipping = false;
    render();
  }, 440);
}
function go(delta) {
  if (flipping || !state.pages.length) return;
  const dir = delta > 0 ? 1 : -1;
  if (setupFlip(dir)) requestAnimationFrame(() => finishFlip(dir, true));
}
const book = $("#book");
book.addEventListener("pointerdown", (e) => {
  if (flipping || e.button > 0 || !state.pages.length) return;
  const rect = book.getBoundingClientRect();
  const homeZone =
    state.cur > 0 &&
    e.clientX - rect.left < rect.width * 0.28 &&
    e.clientY - rect.top < rect.height * 0.24;
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    dir: 0,
    dead: false,
    progress: 0,
    lastX: e.clientX,
    lastT: performance.now(),
    vel: 0,
    home: homeZone,
  };
});
book.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id || drag.dead) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  const now = performance.now();
  if (now > drag.lastT)
    drag.vel = (e.clientX - drag.lastX) / (now - drag.lastT);
  drag.lastX = e.clientX;
  drag.lastT = now;
  if (!drag.dir) {
    if (Math.abs(dx) < 14 || Math.abs(dx) <= Math.abs(dy)) return;
    drag.dir = drag.home ? 1 : dx < 0 ? 1 : -1;
    if (!setupFlip(drag.dir, drag.home ? 0 : undefined)) {
      drag.dead = true;
      return;
    }
    try {
      book.setPointerCapture(e.pointerId);
    } catch (err) {}
  }
  drag.progress = Math.min(1, Math.abs(dx) / (book.clientWidth * 0.85));
  setFlip(drag.progress, drag.dir);
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (!d.dir) return;
  suppressClick = true;
  const flick = d.home
    ? Math.abs(d.vel) > 0.45
    : d.dir > 0
      ? d.vel < -0.45
      : d.vel > 0.45;
  finishFlip(d.dir, d.progress > 0.32 || flick, d.home ? 0 : undefined);
}
book.addEventListener("pointerup", endDrag);
book.addEventListener("pointercancel", endDrag);
book.addEventListener(
  "click",
  (e) => {
    if (suppressClick) {
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);
document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") go(1);
  if (e.key === "ArrowLeft") go(-1);
});

/* ---------- instalação ---------- */
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstall = e;
});
$("#btn-install").onclick = async () => {
  if (state.deferredInstall) {
    state.deferredInstall.prompt();
    await state.deferredInstall.userChoice;
    state.deferredInstall = null;
  } else {
    $("#help").hidden = false;
  }
};
$("#help-close").onclick = () => {
  $("#help").hidden = true;
};
if (
  window.matchMedia("(display-mode: standalone)").matches ||
  location.protocol === "file:"
) {
  $("#btn-install").hidden = true;
  document.querySelector(".toolbar").hidden = true;
}

/* ---------- dados + receita nova ---------- */
const REMOTE_RECIPES = "https://andrey-luz.github.io/recipes.json";
async function load() {
  let data = null;
  for (const url of [REMOTE_RECIPES, "recipes.json"]) {
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (res.ok) {
        data = await res.json();
        break;
      }
    } catch (e) {
      /* offline: tenta a cópia guardada */
    }
  }
  if (!data) {
    $("#page").innerHTML =
      '<h2 class="page-title">Caderno de Receitas</h2><p class="recipe-desc">Sem conexão e sem cópia guardada ainda. Abra uma vez com internet para o livro ficar no aparelho.</p>';
    return;
  }
  state.recipes = data.recipes || [];
  const seen = JSON.parse(localStorage.getItem("seenIds") || "null");
  const ids = state.recipes.map((r) => r.id);
  if (seen) {
    const fresh = state.recipes.filter((r) => !seen.includes(r.id));
    if (fresh.length) {
      const b = $("#banner");
      b.textContent =
        "✨ Receita nova no caderno: " + fresh.map((r) => r.title).join(", ");
      b.hidden = false;
      setTimeout(() => {
        b.hidden = true;
      }, 12000);
    }
  }
  localStorage.setItem("seenIds", JSON.stringify(ids));
  buildPages();
  render();
}
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register("sw.js")
    .then((r) => {
      r.update();
      // Confere atualização ao voltar pro app, sem precisar reinstalar.
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) r.update();
      });
      window.addEventListener("focus", () => r.update());
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !sessionStorage.getItem("sw-reloaded")) {
      sessionStorage.setItem("sw-reloaded", "1");
      location.reload();
    }
  });
}
let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!state.recipes.length || flipping) return;
    const curPage = state.pages[state.cur];
    buildPages();
    if (curPage && curPage.r) {
      const idx = state.pages.findIndex(
        (p) => p.r === curPage.r && p.type === curPage.type,
      );
      state.cur = idx >= 0 ? idx : Math.min(state.cur, state.pages.length - 1);
    } else {
      state.cur = Math.min(state.cur, state.pages.length - 1);
    }
    render();
  }, 250);
});
load();
