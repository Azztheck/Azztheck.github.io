/* Briques communes des pages : barre d'onglets, visionneuse plein écran, boutons de choix,
   comparateur avant/après, jour/nuit, 360, film au scroll, lecteur 3D au clic. Aucune dépendance. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var el = function (t, c, txt) { var e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  var mobile = matchMedia('(max-width: 860px)').matches || matchMedia('(pointer: coarse)').matches;

  /* ---------- barre : opaque dès qu'on quitte le haut (pages avec film) ---------- */
  var barre = $('.barre');
  if (barre && document.body.classList.contains('avec-film')) {
    var filmZone = document.getElementById('film');
    var t = 0, maj = function () { t = 0; barre.classList.toggle('pleine', !filmZone || scrollY > filmZone.offsetHeight - innerHeight * 1.02); };
    addEventListener('scroll', function () { if (!t) t = requestAnimationFrame(maj); }, { passive: true }); maj();
  } else if (barre) barre.classList.add('toujours');

  /* sur téléphone, l'onglet de la page en cours reste visible */
  var ici = $('.onglets [aria-current]'); if (ici) ici.parentNode.scrollLeft = ici.offsetLeft - 60;

  /* ---------- visionneuse plein écran ---------- */
  var lb = null, lbList = [], lbI = 0, lbRetour = null;
  function lbCree() {
    lb = el('div', 'lb'); lb.hidden = true; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', 'Image agrandie');
    lb.innerHTML = '<img alt=""><div class="lb-leg"></div><button class="lb-x" type="button" aria-label="Fermer">✕</button>' +
      '<button class="lb-p" type="button" aria-label="Image précédente">‹</button><button class="lb-n" type="button" aria-label="Image suivante">›</button>';
    document.body.appendChild(lb);
    $('.lb-x', lb).onclick = lbFerme; $('.lb-p', lb).onclick = function () { lbVa(-1); }; $('.lb-n', lb).onclick = function () { lbVa(1); };
    lb.addEventListener('click', function (e) { if (e.target === lb) lbFerme(); });
    addEventListener('keydown', function (e) { if (lb.hidden) return; if (e.key === 'Escape') lbFerme(); if (e.key === 'ArrowLeft') lbVa(-1); if (e.key === 'ArrowRight') lbVa(1); });
    var x0 = null, im = $('img', lb);
    im.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    im.addEventListener('touchend', function (e) { if (x0 == null) return; var d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 50) lbVa(d > 0 ? -1 : 1); x0 = null; });
  }
  function lbOuvre(list, i) { if (!lb) lbCree(); lbList = list; lbI = i; lbRetour = document.activeElement; lb.hidden = false; document.body.style.overflow = 'hidden'; lbMontre(); $('.lb-x', lb).focus(); }
  function lbMontre() { var it = lbList[lbI]; var im = $('img', lb); im.src = it.src; im.alt = it.leg || ''; $('.lb-leg', lb).textContent = it.leg || '';
    $('.lb-p', lb).style.display = $('.lb-n', lb).style.display = lbList.length > 1 ? '' : 'none'; }
  function lbVa(d) { lbI = (lbI + d + lbList.length) % lbList.length; lbMontre(); }
  function lbFerme() { lb.hidden = true; document.body.style.overflow = ''; if (lbRetour) lbRetour.focus(); }
  /* boutons [data-lb="groupe"] avec data-src et data-leg */
  var groupes = {};
  $$('[data-lb]').forEach(function (b) { var g = b.dataset.lb; (groupes[g] = groupes[g] || []).push(b); });
  Object.keys(groupes).forEach(function (g) {
    var list = groupes[g].map(function (b) { return { src: b.dataset.src, leg: b.dataset.leg }; });
    groupes[g].forEach(function (b, i) { b.addEventListener('click', function () { lbOuvre(list, i); }); });
  });

  /* ---------- boutons de choix ---------- */
  function choix(box, noms, surChoix, depart) {
    box.innerHTML = ''; box.setAttribute('role', 'group');
    noms.forEach(function (n, i) {
      var b = el('button', '', n); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      b.onclick = function () { $$('button', box).forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); }); surChoix(i); };
      box.appendChild(b);
    });
    box.hidden = noms.length < 2;
    if (noms.length) box.children[depart || 0].click();
  }

  /* ---------- comparateur avant / après ---------- */
  function comparateur(racine) {
    var av = $('.avant', racine), ap = $('.apres', racine), po = $('.poignee', racine), rg = $('input', racine);
    function pose(p) { p = clamp(p, 0, 100); ap.style.clipPath = 'inset(0 0 0 ' + p + '%)'; po.style.left = p + '%'; rg.value = p; }
    rg.addEventListener('input', function () { pose(+rg.value); });
    var tire = false;
    function bouge(e) { var r = racine.getBoundingClientRect(); pose((e.clientX - r.left) / r.width * 100); }
    racine.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button) return; tire = true; bouge(e); });
    addEventListener('pointermove', function (e) { if (tire) bouge(e); });
    addEventListener('pointerup', function () { tire = false; }); addEventListener('pointercancel', function () { tire = false; });
    pose(50);
    return {
      montre: function (a, b, tagA, tagB, altA, altB) {
        av.src = a; ap.src = b; av.alt = altA || ''; ap.alt = altB || '';
        $('.tag.g', racine).textContent = tagA; $('.tag.d', racine).textContent = tagB; pose(50);
      }
    };
  }

  /* ---------- jour / nuit ---------- */
  function jourNuit(racine, heures, plans) {
    var scene = $('.jn-scene', racine), rg = $('input', racine), hl = $('.jn-heure', racine), gr = $('.jn-grad', racine), imgs = [];
    function maj() {
      if (!imgs.length) return; var x = rg.value / 1000 * (imgs.length - 1), a = Math.floor(x), f = x - a;
      imgs.forEach(function (m, i) { m.style.opacity = i === a ? 1 : (i === a + 1 ? f : 0); });
      var k = Math.round(x); hl.textContent = heures[k] || ''; rg.setAttribute('aria-valuetext', heures[k] || '');
    }
    function charge(i) {
      scene.querySelectorAll('img').forEach(function (m) { m.remove(); });
      imgs = plans[i].images.map(function (s, k) { var m = new Image(); m.decoding = 'async'; m.alt = k === 0 ? plans[i].alt : ''; m.src = s; scene.insertBefore(m, hl); return m; });
      maj();
    }
    gr.innerHTML = '';
    heures.forEach(function (h, k) { var b = el('button', '', h); b.type = 'button'; b.tabIndex = -1; b.onclick = function () { rg.value = Math.round(k / (heures.length - 1) * 1000); maj(); }; gr.appendChild(b); });
    rg.addEventListener('input', function () { requestAnimationFrame(maj); });
    choix($('.choix', racine), plans.map(function (p) { return p.nom; }), charge);
  }

  /* ---------- 360 ---------- */
  function visionneuse360(racine, panos, opts) {
    opts = opts || {};
    var box = $('.pano', racine), cv = $('canvas', box), aide = $('.aide', box), nom = $('.nom', box), pv = null, cur = 0;
    /* rotation automatique (carte de l'accueil) : tourne doucement tant que personne n'y touche, reprend après 8 s */
    var calme = matchMedia('(prefers-reduced-motion: reduce)').matches, vu = false, dernierGeste = -1e9;
    if (opts.auto && !calme) {
      new IntersectionObserver(function (en) { vu = en[0].isIntersecting; }).observe(box);
      var tourne = function () { if (pv && pv.loaded && vu && !pv.drag && performance.now() - dernierGeste > 8000) { pv.yaw -= .0025; pv.dirty(); } requestAnimationFrame(tourne); };
      requestAnimationFrame(tourne);
      ['pointerdown', 'wheel', 'keydown'].forEach(function (t) { box.addEventListener(t, function () { dernierGeste = performance.now(); }, { passive: true }); });
    }
    function init() { if (pv) return; pv = new Pano(cv, $('.repli', box), box); montre(cur); }
    function montre(i) { cur = i; nom.textContent = panos[i].nom; if (pv) { pv.set(panos[i].src); pv.yaw = (panos[i].cap || 0) * Math.PI / 180; pv.pitch = 0; pv.fov = mobile ? 90 : 75; pv.dirty(); } }
    var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { init(); io.disconnect(); } }, { rootMargin: '300px' }); io.observe(box);
    box.addEventListener('pointerdown', function () { box.classList.add('saisi'); if (aide) aide.classList.add('off'); });
    addEventListener('pointerup', function () { box.classList.remove('saisi'); });
    box.addEventListener('keydown', function (e) {
      if (!pv) return; var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
      e.preventDefault(); pv.yaw -= k[0] * .12; pv.pitch = clamp(pv.pitch + k[1] * .1, -1.45, 1.45); pv.dirty(); if (aide) aide.classList.add('off');
    });
    var pl = $('.plein', box);
    if (pl) pl.onclick = function (e) { e.stopPropagation(); if (document.fullscreenElement) document.exitFullscreen(); else (box.requestFullscreen || box.webkitRequestFullscreen || function () {}).call(box); };
    if (pl) pl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    document.addEventListener('fullscreenchange', function () { if (pv) pv.dirty(); });
    choix($('.choix', racine), panos.map(function (p) { return p.nom; }), montre);
  }

  /* ---------- lecteur 3D : l'iframe ne se charge qu'au clic ---------- */
  $$('.lecteur[data-src]').forEach(function (l) {
    var b = $('.entrer', l);
    b.addEventListener('click', function () {
      var f = el('iframe'); f.src = l.dataset.src; f.title = l.dataset.titre || 'Visite 3D'; f.allow = 'fullscreen; xr-spatial-tracking'; f.setAttribute('allowfullscreen', '');
      l.appendChild(f); b.remove(); var im = $('img', l); if (im) setTimeout(function () { im.remove(); }, 1500); f.focus();
    });
  });
  $$('[data-plein-ecran]').forEach(function (b) {
    b.addEventListener('click', function () { var l = document.getElementById(b.dataset.pleinEcran); var e = $('.entrer', l); if (e) e.click();
      (l.requestFullscreen || l.webkitRequestFullscreen || function () {}).call(l); });
  });

  /* ---------- film au scroll (accueil) ---------- */
  function film(o) {
    var zone = $('#film'); if (!zone || !window.Scrub) return;
    var n = mobile ? o.nombreMobile : o.nombre, dossier = mobile ? o.dossierMobile : o.dossier, vhi = mobile ? o.vhParImageMobile : o.vhParImage;
    var reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var pin = $('.film-pin', zone), box = $('.film-textes', zone);
    zone.style.height = Math.round(((n - 1) * vhi + 100) * 10) / 10 + 'vh';
    var T = $$('.ht', box).map(function (e) { return { e: e, de: +e.dataset.de, a: +e.dataset.a }; });
    var sc = new Scrub({
      canvas: $('canvas', zone), zone: zone, count: n, lissage: reduit ? 40 : o.lissage, concurrency: 6,
      url: function (i) { return dossier + 'vol_' + ('000' + i).slice(-4) + '.webp'; },
      paquets: o.paquets ? { nombre: mobile ? o.paquetsMobile : o.paquets, premiere: (mobile ? o.paquetsDossierMobile : o.paquetsDossier) + 'premiere.webp',
        url: function (k) { return (mobile ? o.paquetsDossierMobile : o.paquetsDossier) + 'p' + ('0' + k).slice(-2) + '.bin'; } } : null,
      onProgress: function (p) { $('#film-pct').textContent = Math.round(p * 100) + ' %'; $('#film-barre').style.width = (p * 100) + '%';
        if (p >= 1) setTimeout(function () { $('.film-charge', zone).style.opacity = 0; }, 900); }
    });
    var f = .03, indice = $('.film-indice', zone), passer = $('.film-passer', zone), mention = $('.film-mention', zone);
    sc.onFrame = function (p) {
      $('#film-prog').style.width = (p * 100) + '%';
      if (indice) indice.style.opacity = p < .015 ? 1 : 0;
      if (passer) passer.style.opacity = p > .97 ? 0 : 1;
      if (mention) mention.style.opacity = p > .04 && p < .97 ? .85 : 0;
      T.forEach(function (t) {
        var v = t.de <= 0 ? clamp((t.a - p) / f, 0, 1) : clamp(Math.min((p - t.de) / f, (t.a - p) / f), 0, 1);
        t.e.style.opacity = v; t.e.style.visibility = v > 0 ? 'visible' : 'hidden';
        t.e.style.transform = 'translateY(' + ((1 - v) * 24 * (p < t.de + f ? 1 : -1)) + 'px)';
      });
    };
    sc.onFrame(0);
    if (passer) passer.onclick = function (e) { e.preventDefault(); var cible = document.getElementById('apres-film');
      scrollTo({ top: cible.getBoundingClientRect().top + scrollY - 8, behavior: reduit ? 'auto' : 'smooth' }); };
    $('.film-charge', zone).style.opacity = 1;
    return sc;
  }

  window.V3 = { choix: choix, comparateur: comparateur, jourNuit: jourNuit, visionneuse360: visionneuse360, film: film, lbOuvre: lbOuvre, mobile: mobile };
})();
