// Verre à lentille (repris du style validé « liquid glass » : profil squircle + Snell n = 1,5, bord qui plie, centre net).
// Seulement sur PC sous Chrome/Edge (backdrop-filter: url()), sinon le flou CSS simple reste en place.
(() => {
'use strict';
const chromium = !!(navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand)));
if (!chromium || !matchMedia('(pointer: fine) and (min-width: 901px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

const N = 1.5, PROFIL = (() => {
  const h = x => Math.pow(1 - Math.pow(1 - x, 4), .25), out = []; let mx = 0;
  for (let i = 0; i <= 127; i++) {
    const x = Math.max(.002, i / 127), e = .001, d = (h(Math.min(1, x + e)) - h(Math.max(0, x - e))) / (2 * e);
    const a = Math.atan(d * .6), b = Math.asin(Math.sin(a) / N), dep = Math.tan(a - b) * (h(x) + .15);
    out.push(dep); mx = Math.max(mx, dep);
  }
  return out.map(v => v / mx);
})();
const prof = t => t >= 1 ? 0 : PROFIL[Math.round(t * 127)];
const cache = {};
function carte(w, h, r, biseau) {
  const cle = [w, h, r, biseau].join('x'); if (cache[cle]) return cache[cle];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h), D = img.data; r = Math.min(r, w / 2, h / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x + .5 - w / 2, dy = y + .5 - h / 2, px = Math.abs(dx) - (w / 2 - r), py = Math.abs(dy) - (h / 2 - r);
    let d, nx = 0, ny = 0;
    if (px > 0 && py > 0) { const L = Math.hypot(px, py) || 1; d = r - L; nx = Math.sign(dx) * px / L; ny = Math.sign(dy) * py / L; }
    else { const ex = w / 2 - Math.abs(dx), ey = h / 2 - Math.abs(dy); if (ex < ey) { d = ex; nx = Math.sign(dx); } else { d = ey; ny = Math.sign(dy); } }
    const m = d < 0 ? 0 : prof(d / biseau), i = (y * w + x) * 4;
    D[i] = 128 + 127 * nx * m; D[i + 1] = 128 + 127 * ny * m; D[i + 2] = 128; D[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return cache[cle] = c.toDataURL();
}
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
svg.setAttribute('width', 0); svg.setAttribute('height', 0); svg.style.position = 'absolute';
svg.innerHTML = '<defs></defs>'; document.body.append(svg);
const defs = svg.firstChild;
let n = 0;
function verre(el) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); if (!w || !h) return;
  const taille = w + 'x' + h; if (el._taille === taille) return; el._taille = taille;
  const grand = h > 70, r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 20;
  const biseau = Math.min(grand ? 30 : 16, h / 2, w / 2), force = Math.min(grand ? 80 : 44, biseau * 2.8);
  const id = el._fid || (el._fid = 'lentille' + (n++));
  let f = document.getElementById(id);
  if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = id; defs.append(f); }
  for (const [k, v] of Object.entries({ filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', x: 0, y: 0, width: w, height: h })) f.setAttribute(k, v);
  f.innerHTML = `<feImage href="${carte(w, h, r, biseau)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>
    <feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feColorMatrix in="d" type="saturate" values="1.5"/>`;
  el._dm = f.querySelector('feDisplacementMap');
  el.style.backdropFilter = el.style.webkitBackdropFilter = `url(#${id}) ${el.dataset.flou || 'blur(2px)'}`;
  el.classList.add('lentille-ok');
  materialiser(el);
}
// apparition : la réfraction monte de 0 à sa valeur (ressort), pas de fondu
function materialiser(el) {
  const cible = -Math.min(el.offsetHeight > 70 ? 80 : 44, Math.min(el.offsetHeight > 70 ? 30 : 16, el.offsetHeight / 2) * 2.8);
  let v = 0, vit = 0, t0 = performance.now();
  const k = Math.pow(2 * Math.PI / .55, 2), c = 4 * Math.PI * .8 / .55;
  function pas(t) {
    const dt = Math.min(.032, (t - t0) / 1000); t0 = t;
    for (let i = 0; i < 4; i++) { const f = -k * (v - 1) - c * vit; vit += f * dt / 4; v += vit * dt / 4; }
    el._dm.setAttribute('scale', (cible * v).toFixed(2));
    if (Math.abs(v - 1) > .001 || Math.abs(vit) > .001) requestAnimationFrame(pas); else el._dm.setAttribute('scale', cible.toFixed(2));
  }
  requestAnimationFrame(pas);
}
const ro = new ResizeObserver(es => es.forEach(e => verre(e.target)));
const demarrer = () => document.querySelectorAll('[data-lentille]').forEach(el => ro.observe(el));
(window.requestIdleCallback || (f => setTimeout(f, 300)))(demarrer, { timeout: 1500 });   // les cartes de lentille se calculent quand la page est au repos
})();
