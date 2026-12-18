// Visites immersives v2 : tout est léger au démarrage, la 3D ne se charge qu'au clic.
(() => {
'use strict';
const doc = document.documentElement;
doc.classList.add('js');
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- apparition au défilement ---------- */
const vus = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('vu'); vus.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
$$('.apparait').forEach((el, i) => { el.style.transitionDelay = (el.parentElement.children.length > 2 ? (i % 3) * 70 : 0) + 'ms'; vus.observe(el); });

/* ---------- arrivée : pause hors écran ---------- */
const hero = $('.hero');
new IntersectionObserver(es => hero.classList.toggle('cache', !es[0].isIntersecting)).observe(hero);

/* ---------- arrivée : curseur d'heure (jour → soir) ---------- */
const heure = $('#heure'), heureVal = $('#heure-val'), couches = $$('.hero-fond .ambiance[data-de]');   // chaque couche apparaît entre data-de et data-a heures
let heureAuto = !calme, h0 = performance.now();
function poserHeure(h) {
  heure.value = h; const hh = Math.floor(h), mm = Math.round((h - hh) * 6) * 10;
  heureVal.textContent = hh + ' h' + (mm ? ' ' + String(mm % 60).padStart(2, '0') : '');
  for (const c of couches) { const t = Math.min(1, Math.max(0, (h - c.dataset.de) / (c.dataset.a - c.dataset.de))); c.style.opacity = (t * t * (3 - 2 * t)).toFixed(3); }
}
heure.addEventListener('input', () => { heureAuto = false; poserHeure(+heure.value); });
function boucleHeure(t) {
  if (!heureAuto) return;
  if (!hero.classList.contains('cache')) poserHeure(13 + 8.5 * (0.5 - 0.5 * Math.cos((t - h0) / 9000 * Math.PI)));
  requestAnimationFrame(boucleHeure);
}
poserHeure(13); requestAnimationFrame(boucleHeure);

/* ---------- boutons : gel + lueur qui part du point d'appui ---------- */
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn'); if (!b) return;
  b.classList.add('gel');
  const r = b.getBoundingClientRect(), l = document.createElement('span');
  l.className = 'lueur'; l.style.left = (e.clientX - r.left) + 'px'; l.style.top = (e.clientY - r.top) + 'px';
  b.append(l); requestAnimationFrame(() => l.classList.add('va'));
  setTimeout(() => l.remove(), 800);
  const fin = () => { b.classList.remove('gel'); document.removeEventListener('pointerup', fin); document.removeEventListener('pointercancel', fin); };
  document.addEventListener('pointerup', fin); document.addEventListener('pointercancel', fin);
});

/* ---------- goutte de sélection (menu et bascule) ---------- */
function goutte(conteneur, cible) {
  const g = $('.goutte', conteneur); if (!g) return;
  if (!cible) { g.style.opacity = 0; return; }
  const rc = conteneur.getBoundingClientRect(), r = cible.getBoundingClientRect();
  g.style.width = r.width + 'px'; g.style.transform = `translateX(${r.left - rc.left}px)`; g.style.opacity = 1;
}

/* ---------- barre du haut : section active ---------- */
const barre = $('#barre'), menu = $('.menu'), liens = $$('.menu a');
const sections = liens.map(a => $(a.getAttribute('href'))).filter(Boolean);
const zones = { visites: ['v360', 'jumeau', 'maquette'] };
let actif = null;
function majMenu() {
  const y = innerHeight * .4;
  let ici = null;
  for (const a of liens) {
    const id = a.getAttribute('href').slice(1);
    const ids = zones[id] || [id];
    for (const z of ids) { const el = document.getElementById(z); if (!el) continue; const r = el.getBoundingClientRect(); if (r.top < y && r.bottom > y) ici = a; }
  }
  if (ici !== actif) { liens.forEach(a => a.classList.toggle('actif', a === ici)); actif = ici; goutte(menu, ici); }
  barre.classList.toggle('basse', scrollY > innerHeight * .6);
}

/* ---------- plans : coupe au défilement (toutes les sections .plans) ---------- */
const coupes = $$('.plans').map(sec => ({ sec, calques: $$('.calque', sec), etapes: $$('.etapes-plan li', sec), ligne: $('.ligne-coupe', sec), vue: 0 }));
function majPlans() {
  if (calme) return;
  for (const C of coupes) {
    const r = C.sec.getBoundingClientRect(), total = r.height - innerHeight;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const p = Math.min(1, Math.max(0, -r.top / total));          // 0 → 1 sur la hauteur de la section
    const n = C.calques.length - 1, x = p * n * 1.15;              // un peu de pause sur la dernière vue
    let ligneY = 0, ligneO = 0;
    C.calques.forEach((c, i) => {
      if (i === 0) return;
      const t = Math.min(1, Math.max(0, (x - (i - 1)) / .75));   // chaque vue descend comme une coupe
      const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      c.style.setProperty('--c', (e * 100).toFixed(2) + '%');
      c.style.setProperty('--z', (1.04 - .04 * e).toFixed(4));
      if (t > 0 && t < 1) { ligneY = e * 100; ligneO = 1; }
    });
    if (C.ligne) { C.ligne.style.setProperty('--ligne', ligneY + '%'); C.ligne.style.setProperty('--ligne-o', ligneO); }
    const k = Math.min(n, Math.floor(x + .35));
    if (k !== C.vue) { C.etapes.forEach((li, i) => li.classList.toggle('actif', i === k)); C.vue = k; }
  }
}
// un clic sur une étape fait défiler jusqu'à elle
coupes.forEach(C => C.etapes.forEach((li, i) => { li.style.cursor = 'pointer'; const t = li.firstElementChild; t.tabIndex = 0; t.setAttribute('role', 'button');   // le rôle va sur le titre : un <li> doit rester un élément de liste
  t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.onclick(); } };
  li.onclick = () => {
  const r = C.sec.getBoundingClientRect(), total = r.height - innerHeight, n = C.calques.length - 1;
  const p = i ? Math.min(1, (i - .2) / (n * 1.15)) : 0;
  scrollTo({ top: scrollY + r.top + p * total + 2, behavior: calme ? 'auto' : 'smooth' });
}; }));

let attente = false;
function auDefilement() { if (attente) return; attente = true; requestAnimationFrame(() => { attente = false; majMenu(); majPlans(); }); }
addEventListener('scroll', auDefilement, { passive: true });
addEventListener('resize', () => { actif = null; auDefilement(); goutte($('.bascule'), $('.bascule [aria-selected="true"]')); });
requestAnimationFrame(auDefilement);   // après le premier affichage (évite une mise en page forcée au chargement)

/* ---------- public : agence ou particulier ---------- */
function choisirPublic(p, defiler) {
  document.body.dataset.public = p;
  $$('.bascule button').forEach(b => b.setAttribute('aria-selected', b.dataset.public === p));
  goutte($('.bascule'), $(`.bascule [data-public="${p}"]`));
  const sel = $('#form-contact select[name="public"]'); if (sel) sel.value = p;
  $$('.pour-agence .apparait, .pour-particulier .apparait').forEach(el => el.classList.add('vu'));
  if (defiler) $('#offres').scrollIntoView({ behavior: calme ? 'auto' : 'smooth' });
}
$$('.choix-public button').forEach(b => b.onclick = () => choisirPublic(b.dataset.public, true));
$$('.bascule button').forEach(b => b.onclick = () => choisirPublic(b.dataset.public, false));
requestAnimationFrame(() => goutte($('.bascule'), $('.bascule [aria-selected="true"]')));
if (document.fonts) document.fonts.ready.then(() => goutte($('.bascule'), $('.bascule [aria-selected="true"]')));

/* ---------- fenêtres d'essai : iframe seulement au clic ---------- */
// les démos s'ouvrent dans une visionneuse plein écran par-dessus la page (iframe créée au clic, détruite à la fermeture)
let ouverte = null;
function ouvrir(essai) {
  const src = essai.dataset.src; if (!src || ouverte) return;
  const v = document.createElement('div'); v.className = 'visionneuse'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
  v.setAttribute('aria-label', essai.dataset.titre || 'Démo');
  v.innerHTML = `<div class="visionneuse-barre"><b></b><a class="btn btn-verre petit" target="_blank" rel="noopener">Nouvel onglet</a><button type="button" class="btn btn-clair petit">Fermer</button></div>`;
  $('b', v).textContent = essai.dataset.titre || 'Démo';
  $('a', v).href = src;
  const f = document.createElement('iframe');
  f.src = src; f.title = essai.dataset.titre || 'Démo'; f.allow = 'fullscreen; gyroscope; accelerometer; xr-spatial-tracking';
  f.addEventListener('load', () => { try { f.contentWindow.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); }); } catch (e) {} });   // Échap marche aussi quand la démo a le focus
  v.append(f);
  $('button', v).onclick = () => fermer();
  document.body.append(v); document.documentElement.classList.add('fige');
  ouverte = { v, essai };
  requestAnimationFrame(() => v.classList.add('la'));
  f.focus();
}
function fermer() {
  if (!ouverte) return;
  const { v, essai } = ouverte; ouverte = null;
  v.remove(); document.documentElement.classList.remove('fige');
  const b = $('.lancer', essai); if (b) b.focus({ preventScroll: true });
}
addEventListener('keydown', e => { if (e.key === 'Escape' && ouverte) fermer(); });
const telephone = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
$$('.essai').forEach(essai => {
  if (telephone && essai.dataset.srcMobile) { essai.dataset.src = essai.dataset.srcMobile; essai.dataset.poids = essai.dataset.poidsMobile || essai.dataset.poids; }
  const b = $('.lancer', essai); if (!b) return;
  if (essai.dataset.poids) b.insertAdjacentHTML('beforeend', ` <small>${essai.dataset.poids}</small>`);
  b.onclick = () => ouvrir(essai);
});
// onglets du jumeau 3D
const essai3d = $('#essai-3d');
$$('#jumeau [role="tab"]').forEach(t => t.onclick = () => {
  $$('#jumeau [role="tab"]').forEach(x => x.setAttribute('aria-selected', x === t));
  essai3d.dataset.src = '../visite3d.html?lieu=' + t.dataset.lieu;
});

/* ---------- comparateurs avant / après ---------- */
function comparateur(c) {
  const poignee = $('.poignee', c);
  let pos = 50;
  const poser = v => { pos = Math.max(0, Math.min(100, v)); c.style.setProperty('--pos', pos + '%'); poignee.setAttribute('aria-valuenow', Math.round(pos)); };
  const depuis = e => { const r = c.getBoundingClientRect(); poser((e.clientX - r.left) / r.width * 100); };
  let tient = false, x0 = 0, y0 = 0, decide = false, touche = false;
  c.addEventListener('pointerdown', e => {
    tient = true; touche = true; decide = e.pointerType !== 'touch'; x0 = e.clientX; y0 = e.clientY;
    if (decide) { c.classList.add('tient'); depuis(e); }
  });
  document.addEventListener('pointermove', e => {
    if (!tient) return;
    if (!decide) {                                   // au doigt : on ne prend la main que si le geste est horizontal
      const dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0);
      if (dx < 6 && dy < 6) return;
      if (dy > dx) { tient = false; return; }
      decide = true; c.classList.add('tient');
    }
    depuis(e);
  }, { passive: true });
  const lacher = e => { if (tient && !decide && e.type === 'pointerup') depuis(e); tient = false; c.classList.remove('tient'); };
  document.addEventListener('pointerup', lacher); document.addEventListener('pointercancel', lacher);
  poignee.addEventListener('keydown', e => {
    touche = true;
    const pas = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { poser(pos - pas); e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { poser(pos + pas); e.preventDefault(); }
    if (e.key === 'Home') { poser(0); e.preventDefault(); }
    if (e.key === 'End') { poser(100); e.preventDefault(); }
  });
  // petite démo à la première apparition : le curseur glisse pour montrer qu'on peut le bouger
  if (!calme) {
    const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { o.disconnect(); balayer(); } }, { threshold: .6 });
    o.observe(c);
  }
  function balayer() {
    const t0 = performance.now(), d = 1800;
    const pas = t => { if (touche) return; const k = Math.min(1, (t - t0) / d); poser(50 + Math.sin(k * Math.PI * 2) * 22 * (1 - k)); if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  }
  return { poser };
}
$$('.comparer').forEach(c => comparateur(c));

// vignettes : changent la paire d'images du comparateur voisin
function changerImage(pic, nom) {
  const s = $('source', pic), i = $('img', pic);
  if (s) s.srcset = `media/${nom}-800.avif 800w, media/${nom}-1600.avif 1393w`;
  i.srcset = `media/${nom}-800.webp 800w, media/${nom}-1600.webp 1393w`;
  i.src = `media/${nom}-1600.webp`;
}
$$('.vignettes').forEach(v => {
  const c = v.previousElementSibling.classList.contains('comparer') ? v.previousElementSibling : $('.comparer', v.parentElement);
  $$('.vig', v).forEach(b => b.onclick = () => {
    $$('.vig', v).forEach(x => x.setAttribute('aria-pressed', x === b));
    changerImage($('.dessus picture', c), b.dataset.a);
    changerImage($(':scope > picture', c), b.dataset.b);
    $('.tag.g', c).textContent = b.dataset.ga; $('.tag.d', c).textContent = b.dataset.db;
    $('.poignee', c).setAttribute('aria-label', `Comparer : ${b.dataset.ga} et ${b.dataset.db}`);
  });
});

/* ---------- vol FPV ---------- */
const fpv = $('#fpv-video'), cadreFpv = $('.video-fpv');
if (innerWidth * devicePixelRatio > 1000) fpv.poster = 'media/vol-maison-1600.webp';
$('.lancer-video').onclick = () => { cadreFpv.classList.add('joue'); fpv.play(); };
fpv.addEventListener('play', () => cadreFpv.classList.add('joue'));

/* ---------- formulaire : prépare un mail, n'envoie rien ---------- */
function lienMail() {
  const f = new FormData($('#form-contact'));
  const qui = { agence: 'une agence immobilière', particulier: 'un particulier qui vend', promoteur: 'un promoteur ou un architecte' }[f.get('public')];
  const prestas = f.getAll('presta');
  const corps = [
    'Bonjour,', '',
    `Je suis ${qui}.`,
    `Ville : ${f.get('ville') || ''}`,
    `Surface : ${f.get('surface') ? f.get('surface') + ' m²' : ''}`,
    `Ce qui m'intéresse : ${prestas.length ? prestas.join(', ') : 'à voir ensemble'}`,
    '', f.get('message') || '', ''
  ].join('\n');
  const sujet = 'Visite immersive pour un bien' + (f.get('ville') ? ' à ' + f.get('ville') : '');
  return `mailto:dagonet.noe@gmail.com?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
}
window.lienMail = lienMail;
$('#form-contact').addEventListener('submit', e => { e.preventDefault(); location.href = lienMail(); });

/* ---------- visite 3D de la maison en plein écran dans l'arrivée (seulement au clic) ---------- */
const boutonVisite = $('#hero-visite'), cadre3d = $('#hero-3d');
if (boutonVisite && cadre3d) {
  if (telephone && boutonVisite.dataset.srcMobile) { boutonVisite.dataset.src = boutonVisite.dataset.srcMobile; const sm = $('small', boutonVisite); if (sm) sm.textContent = boutonVisite.dataset.poidsMobile; }
  boutonVisite.onclick = () => {
    const f = document.createElement('iframe');
    f.src = boutonVisite.dataset.src; f.title = 'Visite 3D de la maison'; f.allow = 'fullscreen; gyroscope; accelerometer';
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn btn-verre petit fermer-3d'; x.textContent = 'Revenir à la page';
    x.onclick = () => { cadre3d.replaceChildren(); cadre3d.hidden = true; hero.classList.remove('en-3d'); boutonVisite.focus({ preventScroll: true }); };
    cadre3d.replaceChildren(f, x); cadre3d.hidden = false; hero.classList.add('en-3d');
    hero.scrollIntoView({ behavior: calme ? 'auto' : 'smooth' });
  };
}
// onglets des fenêtres d'essai (ex. maquette : maison / appartement)
$$('.onglets[data-essai]').forEach(g => {
  const essai = document.getElementById(g.dataset.essai);
  $$('[role="tab"]', g).forEach(t => t.onclick = () => {
    $$('[role="tab"]', g).forEach(x => x.setAttribute('aria-selected', x === t));
    essai.dataset.src = telephone && t.dataset.srcMobile ? t.dataset.srcMobile : t.dataset.src;
    const poids = telephone && t.dataset.poidsMobile ? t.dataset.poidsMobile : t.dataset.poids;
    const b = $('.lancer', essai); if (b) { b.firstChild.textContent = t.dataset.bouton + ' '; const sm = $('small', b); if (sm) sm.textContent = poids; }
    const i = $('img', essai); if (t.dataset.image) { i.removeAttribute('srcset'); i.src = t.dataset.image; i.alt = t.dataset.alt || ''; }
    const e = $('.etiquette', essai); if (e && t.dataset.etiquette) e.textContent = t.dataset.etiquette;
  });
});
})();
