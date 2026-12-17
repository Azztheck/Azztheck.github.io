// Panorama plein cadre en WebGL pur (un seul triangle, une seule texture).
// La vue passe de la « petite planète » à la vue à hauteur d'yeux en changeant la projection :
//   theta = k * atan(r / k)   k = 2 : stéréographique (planète)   k = 1 : perspective normale
const SOMMETS = `attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;
const PIXELS = `
precision highp float;
varying vec2 v;
uniform sampler2D a, b;
uniform float fondu, ratio, zoom, k, lacet, tangage;
const float PI = 3.14159265;
vec3 lire(sampler2D t, vec2 uv){ return texture2D(t, uv).rgb; }
void main(){
  vec2 q = vec2(v.x * ratio, v.y) * zoom;
  float r = length(q);
  float th = min(k * atan(r / k), PI - .0001);
  vec2 d = r > 1e-5 ? q / r : vec2(0.);
  vec3 u = vec3(d * sin(th), cos(th));                       // x droite, y haut, z devant
  float c = cos(tangage), s = sin(tangage);
  u = vec3(u.x, u.y * c + u.z * s, u.z * c - u.y * s);
  c = cos(lacet); s = sin(lacet);
  u = vec3(u.x * c + u.z * s, u.y, u.z * c - u.x * s);
  vec2 uv = vec2(fract(atan(u.x, u.z) / (2. * PI) + .5), .5 - asin(clamp(u.y, -1., 1.)) / PI);
  vec3 col = lire(a, uv);
  if (fondu > 0.) col = mix(col, lire(b, uv), fondu);
  gl_FragColor = vec4(col, 1.);
}`;

const RAD = Math.PI / 180;
const lisse = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const entre = (a, b, t) => a + (b - a) * t;

export function planete(canvas, { lieux, depart, surChange }) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, PIXELS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); gl.useProgram(prog);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['a', 'b', 'fondu', 'ratio', 'zoom', 'k', 'lacet', 'tangage'].map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.uniform1i(U.a, 0); gl.uniform1i(U.b, 1);

  const petit = Math.min(screen.width, screen.height) < 700 || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096;
  const textures = {};
  const charger = id => textures[id] ??= new Promise((ok, ko) => {
    const img = new Image();
    img.onload = async () => {
      try { await img.decode(); } catch { /* déjà décodée */ }
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      // pas de mipmaps : la couture du panorama ferait un trait vertical
      for (const [n, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, n, v);
      ok(t);
    };
    img.onerror = () => { delete textures[id]; ko(new Error(id)); };
    img.src = petit ? lieux[id].image.replace('.webp', '-m.webp') : lieux[id].image;
  });

  // plongee : 0 = planète, 1 = dans la pièce
  const etat = { plongee: 0, lacet: 0, tangage: 0, vLacet: 0, vTangage: 0, fondu: 0 };
  let courant = null, saisi = false, touche = false, visible = true, anim = null, derniere = 0, sale = true;

  const poser = (unite, t) => { gl.activeTexture(gl.TEXTURE0 + unite); gl.bindTexture(gl.TEXTURE_2D, t); };
  function taille() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); sale = true; }
  }
  new ResizeObserver(taille).observe(canvas);

  function dessiner() {
    const p = etat.plongee, ratio = canvas.width / canvas.height, portrait = ratio < 1;
    const zoomPiece = portrait ? 1.0 : .72;                  // tan du demi-angle vertical
    const zoomPlanete = portrait ? 3.9 / ratio / 1.5 : 3.3;
    gl.uniform1f(U.fondu, etat.fondu);
    gl.uniform1f(U.ratio, ratio);
    gl.uniform1f(U.zoom, Math.exp(entre(Math.log(zoomPlanete), Math.log(zoomPiece), p)));
    gl.uniform1f(U.k, entre(2, 1, p));
    gl.uniform1f(U.lacet, etat.lacet * RAD + (1 - p) * 1.6);
    gl.uniform1f(U.tangage, entre(-Math.PI / 2, etat.tangage * RAD, p));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function image(t) {
    requestAnimationFrame(image);
    if (!visible || !courant) { derniere = t; return; }
    const dt = Math.min(.05, (t - derniere) / 1000); derniere = t;
    if (anim) {
      const x = Math.min(1, (t - anim.debut) / anim.duree);
      anim.pas(x); sale = true;
      if (x === 1) { const f = anim.fin; anim = null; f?.(); }
    } else if (!saisi && etat.plongee === 1) {
      const frein = Math.exp(-dt * 3.2);
      etat.vLacet *= frein; etat.vTangage *= frein;
      const derive = touche || calme ? 0 : 1.6;              // degrés par seconde, tant que personne n'a touché
      if (derive || Math.abs(etat.vLacet) + Math.abs(etat.vTangage) > .02) {
        etat.lacet += (etat.vLacet + derive) * dt;
        etat.tangage = Math.max(-70, Math.min(70, etat.tangage + etat.vTangage * dt));
        sale = true;
      }
    }
    if (sale) { sale = false; dessiner(); }
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: .02 }).observe(canvas);

  const animer = (duree, pas) => new Promise(fin => { anim = { debut: performance.now(), duree: calme ? 1 : duree, pas, fin }; });
  const viser = id => { etat.lacet = lieux[id].lacet; etat.tangage = lieux[id].tangage ?? 0; etat.vLacet = etat.vTangage = 0; };

  let occupe = false;
  async function aller(id) {
    if (occupe || id === courant) return;
    occupe = true;
    try {
      const t = await charger(id);
      surChange?.(id);
      if (!courant) {                                        // arrivée : planète -> pièce
        poser(0, t); viser(id); courant = id; dessiner();
        canvas.classList.add('pret');
        if (!calme) await new Promise(r => setTimeout(r, 500));
        await animer(2600, x => { etat.plongee = lisse(x); });
      } else {                                               // on ressort, on change de lieu là-haut, on replonge
        await animer(900, x => { etat.plongee = 1 - lisse(x); });
        poser(1, t);
        await animer(420, x => { etat.fondu = x; });
        poser(0, t); etat.fondu = 0; viser(id); courant = id;
        await animer(1500, x => { etat.plongee = lisse(x); });
      }
      etat.plongee = 1; sale = true;
    } catch (e) { console.warn('panorama indisponible', e); }
    occupe = false;
  }

  // Saisie : horizontal = tourner ; sur téléphone le défilement vertical de la page reste libre (touch-action: pan-y)
  let x0 = 0, y0 = 0, t0 = 0;
  canvas.addEventListener('pointerdown', e => {
    if (etat.plongee < 1) return;
    saisi = touche = true; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp;
    etat.vLacet = etat.vTangage = 0; canvas.setPointerCapture(e.pointerId); canvas.classList.add('saisi');
  });
  canvas.addEventListener('pointermove', e => {
    if (!saisi) return;
    const g = 2 * Math.atan(canvas.width / canvas.height < 1 ? 1 : .72) / RAD / canvas.clientHeight;   // degrés par pixel
    const dx = -(e.clientX - x0) * g, dy = e.pointerType === 'touch' ? 0 : (e.clientY - y0) * g;
    const dt = Math.max(1, e.timeStamp - t0) / 1000;
    etat.lacet += dx; etat.tangage = Math.max(-70, Math.min(70, etat.tangage + dy));
    etat.vLacet = entre(etat.vLacet, dx / dt, .4); etat.vTangage = entre(etat.vTangage, dy / dt, .4);
    x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp; sale = true;
  });
  for (const f of ['pointerup', 'pointercancel']) canvas.addEventListener(f, e => {
    if (e.timeStamp - t0 > 80) etat.vLacet = etat.vTangage = 0;
    saisi = false; canvas.classList.remove('saisi');
  });
  canvas.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (!d) return;
    e.preventDefault(); touche = true; etat.vLacet += d[0]; etat.vTangage += d[1];
  });

  taille(); requestAnimationFrame(image);
  aller(depart).then(() => setTimeout(() => Object.keys(lieux).forEach(id => charger(id).catch(() => {})), 1500));
  return { aller, etat };
}
