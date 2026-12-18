// Visite 3D de la maison : lumière cuite (lightmaps UV1 / sommets) en fondu jour -> coucher -> nuit (+ pluie), orbite, points d'intérêt, marche, mini-plan, configurateur cuisine.
// Contrat des fichiers : G:\immo3d-blender\maison\web\FORMAT.md. Repère scene.json = Blender (X est, Y nord, Z haut) ; three = (X, Z, -Y).
// Sans maison.glb : maquette de secours construite depuis scene.json.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Q = new URLSearchParams(location.search);
const EMBED = Q.get('embed') === '1';
const TACTILE = matchMedia('(pointer: coarse)').matches;
const MOBILE = Q.get('mobile') === '1' || (TACTILE && Math.min(innerWidth, innerHeight) <= 820);
document.body.classList.toggle('embed', EMBED);
document.body.classList.toggle('mobile', MOBILE);
const $ = (s) => document.querySelector(s);
const AMBS = ['jour', 'coucher', 'nuit', 'pluie'];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const V3 = THREE.Vector3;
const b2t = (p) => new V3(p[0], p[2], -p[1]);               // Blender -> three
const angDiff = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

// ------------------------------------------------------------------ chargement / progression
const taches = {};
const barre = $('#chargement .barre i'), pctEl = $('#chargement .pct'), msgEl = $('#chargement .msg');
let pctAff = 0;
function progres(cle, poids, f) {
  taches[cle] = taches[cle] || { w: poids, f: 0 }; taches[cle].f = f;
  let w = 0, s = 0; for (const t of Object.values(taches)) { w += t.w; s += t.w * t.f; }
  pctAff = Math.max(pctAff, Math.round(100 * s / w));
  barre.style.width = pctAff + '%'; pctEl.textContent = pctAff + ' %';
}
let octets = 0;
async function dl(url, cle, poids) {
  progres(cle, poids, 0);
  let r; try { r = await fetch(url); } catch (e) { r = null; }
  if (!r || !r.ok) { progres(cle, poids, 1); return null; }
  const tot = +r.headers.get('content-length') || 0;
  const lec = r.body.getReader(), morceaux = []; let n = 0;
  for (;;) { const { done, value } = await lec.read(); if (done) break; morceaux.push(value); n += value.length; if (tot) progres(cle, poids, n / tot); }
  octets += n; progres(cle, poids, 1);
  return new Blob(morceaux);
}
async function essayer(urls, cle, poids) { for (const u of urls) { const b = await dl(u, cle, poids); if (b) return { blob: b, url: u }; } return null; }
function imageDe(blob) {
  const u = URL.createObjectURL(blob);
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = ko; i.src = u; });
}
async function texture(noms, cle, poids, { srgb, flipY, mip = true, aniso = 4 }) {
  const r = await essayer(noms, cle, poids); if (!r) return null;
  let img; try { img = await imageDe(r.blob); } catch (e) { console.warn('image illisible', noms[0]); return null; }
  const t = new THREE.Texture(img);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flipY; t.anisotropy = aniso;
  t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true; return t;
}
const nomsM = (base, ext = 'webp') => MOBILE ? [`${base}_m.${ext}`, `${base}.${ext}`] : [`${base}.${ext}`];

// ------------------------------------------------------------------ scene.json (+ valeurs de dev si les 4 ambiances sont identiques)
let S;
try { S = await (await fetch('scene.json')).json(); } catch (e) { msgEl.textContent = 'scene.json introuvable'; throw e; }
const A = S.ambiances;
const identiques = AMBS.every((a) => JSON.stringify(A[a].soleil) === JSON.stringify(A.jour.soleil) && JSON.stringify(A[a].ciel) === JSON.stringify(A.jour.ciel));
if (identiques) {
  Object.assign(A.jour, { soleil: [.35, -.55, .75], soleil_couleur: [1, .96, .88], soleil_force: 3.2, ciel: [.55, .68, .95], sol: [.3, .38, .22], brouillard: [.72, .8, .9], lampes: 0 });
  Object.assign(A.coucher, { soleil: [.9, -.25, .18], soleil_couleur: [1, .55, .25], soleil_force: 2.4, ciel: [.85, .5, .35], sol: [.28, .22, .15], brouillard: [.8, .55, .45], lampes: .5 });
  Object.assign(A.nuit, { soleil: [-.3, .3, .4], soleil_couleur: [.4, .5, .9], soleil_force: .25, ciel: [.04, .07, .17], sol: [.04, .06, .05], brouillard: [.04, .06, .12], lampes: 1 });
  Object.assign(A.pluie, { soleil: [.2, -.3, .6], soleil_couleur: [.8, .85, .9], soleil_force: .6, ciel: [.38, .42, .48], sol: [.2, .25, .2], brouillard: [.5, .55, .6], lampes: .3 });
}
// la cuisson livre le même ciel/sol/brouillard pour les 4 ambiances : on met nos valeurs (lumière des arbres, eau, brume) tant que ce n'est pas différencié
if (AMBS.every((a) => JSON.stringify(A[a].ciel) === JSON.stringify(A.jour.ciel))) {
  Object.assign(A.jour, { ciel: [.55, .68, .95], sol: [.30, .38, .22], brouillard: [.72, .80, .90] });
  Object.assign(A.coucher, { ciel: [.62, .42, .42], sol: [.30, .21, .13], brouillard: [.85, .55, .42] });
  Object.assign(A.nuit, { ciel: [.07, .10, .24], sol: [.03, .04, .05], brouillard: [.03, .045, .09], soleil_couleur: [.42, .52, .95], soleil_force: .35 });
  Object.assign(A.pluie, { ciel: [.36, .40, .46], sol: [.18, .22, .18], brouillard: [.48, .53, .58] });
}
// luminosité générale de chaque ambiance (eau, sol de secours, reflets) : jour, coucher, nuit, pluie
const LUM = { jour: 1, coucher: .55, nuit: .035, pluie: .42 };
const NIV = S.niveaux, EYE = S.marche?.hauteur_yeux ?? 1.6;
const zNiv = (n) => NIV[n].z;
const niveauDeZ = (z) => z >= NIV.etage.z - 0.6 ? 'etage' : 'rdc';
const HEURES = S.heures || { jour: 13, coucher: 19, nuit: 22 };

// ------------------------------------------------------------------ rendu
const canvas = $('#c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let PR = Math.min(devicePixelRatio || 1, MOBILE ? 2 : 1.5); const PR_MAX = PR;
R.setPixelRatio(PR); R.outputColorSpace = THREE.SRGBColorSpace;
const TM = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping }[Q.get('tm') || 'agx'] || THREE.AgXToneMapping;
R.toneMapping = TM;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(MOBILE ? 62 : 58, 1, 0.05, 3000);
scene.fog = new THREE.FogExp2(0xbfcde0, 0.004);

// lumières temps réel (arbres seulement : la maison est cuite)
const soleil = new THREE.DirectionalLight(0xffffff, 1); scene.add(soleil, soleil.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, Math.PI * 0.8); scene.add(hemi);

// uniformes partagés par tous les matériaux cuits
const gris = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1); gris.needsUpdate = true;
const U = {
  tLm0: { value: gris }, tLm1: { value: gris }, tLm2: { value: gris }, tLm3: { value: gris },
  uW: { value: new THREE.Vector4(1, 0, 0, 0) },
  uScale: { value: new THREE.Vector4(...AMBS.map((a) => A[a].echelle ?? 4)) },
  uHasLm: { value: 0 },
  uFlat: { value: [new V3(), new V3(), new V3(), new V3()] },
  uTime: { value: 0 },
};
const flatDe = (a) => { const c = A[a].ciel, s = A[a].soleil_couleur, f = A[a].soleil_force; return new V3(.35 * c[0] + .12 * s[0] * f, .35 * c[1] + .12 * s[1] * f, .35 * c[2] + .12 * s[2] * f); };
AMBS.forEach((a, i) => U.uFlat.value[i].copy(flatDe(a)));

const GL_F = `
uniform sampler2D tLm0; uniform sampler2D tLm1; uniform sampler2D tLm2; uniform sampler2D tLm3;
uniform vec4 uW; uniform vec4 uScale; uniform vec3 uFlat[4]; uniform float uHasLm;
vec3 lmE(vec2 uv){ vec3 e = vec3(0.);
  if(uW.x > .002) e += uW.x * pow(texture2D(tLm0, uv).rgb, vec3(2.2)) * uScale.x;
  if(uW.y > .002) e += uW.y * pow(texture2D(tLm1, uv).rgb, vec3(2.2)) * uScale.y;
  if(uW.z > .002) e += uW.z * pow(texture2D(tLm2, uv).rgb, vec3(2.2)) * uScale.z;
  if(uW.w > .002) e += uW.w * pow(texture2D(tLm3, uv).rgb, vec3(2.2)) * uScale.w;
  return e; }
vec3 flatE(){ return uW.x * uFlat[0] + uW.y * uFlat[1] + uW.z * uFlat[2] + uW.w * uFlat[3]; }
`;
const cacheBake = new Map(), emissifs = [];
// matériau « albédo net x lumière cuite » ; kind : lm (lightmap UV1), vx (sommets), flat (éclairement moyen), mock (maquette ombrée)
function bake(src, kind) {
  const cle = src.uuid + kind; let m = cacheBake.get(cle); if (m) return m;
  m = new THREE.MeshBasicMaterial({
    map: src.map || null, color: src.color ? src.color.clone() : new THREE.Color(1, 1, 1), side: src.side ?? THREE.FrontSide,
    alphaMap: src.alphaMap || null, alphaTest: src.alphaTest || 0, transparent: !!src.transparent, opacity: src.opacity ?? 1, name: src.name || '',
  });
  if (m.map) m.map.anisotropy = Math.max(m.map.anisotropy, MOBILE ? 4 : 8);
  const emi = src.emissive, emap = src.emissiveMap || null;
  const hasE = !!emi && (emi.r + emi.g + emi.b > 0.001 || emap);
  let uEmi = null;
  if (hasE) { uEmi = { value: new THREE.Color() }; emissifs.push({ u: uEmi, base: emi.clone().multiplyScalar(src.emissiveIntensity ?? 1) }); }
  let vdecl = 'varying vec2 vUvE;', vset = 'vUvE = uv;', fdecl = GL_F + 'varying vec2 vUvE;', expr = 'flatE()';
  if (kind === 'lm') { vdecl += 'attribute vec2 lmuv; varying vec2 vLm;'; vset += 'vLm = lmuv;'; fdecl += 'varying vec2 vLm;'; expr = 'mix(flatE(), lmE(vLm), uHasLm)'; }
  if (kind === 'vx') {
    vdecl += 'attribute vec4 vl0; attribute vec4 vl1; attribute vec4 vl2; attribute vec4 vl3; varying vec3 vV0; varying vec3 vV1; varying vec3 vV2; varying vec3 vV3;';
    vset += 'vV0 = vl0.rgb; vV1 = vl1.rgb; vV2 = vl2.rgb; vV3 = vl3.rgb;';
    fdecl += 'varying vec3 vV0; varying vec3 vV1; varying vec3 vV2; varying vec3 vV3;';
    expr = '(uW.x * vV0 + uW.y * vV1 + uW.z * vV2 + uW.w * vV3)';
  }
  if (kind === 'mock') {
    vdecl += 'varying vec3 vN;'; vset += 'vN = normalize(mat3(modelMatrix) * normal);'; fdecl += 'varying vec3 vN;';
    expr = 'flatE() * (.5 + .3 * max(vN.y, 0.) + .4 * max(dot(vN, normalize(vec3(.4, .5, -.6))), 0.))';
  }
  m.onBeforeCompile = (sh) => {
    for (const k of ['tLm0', 'tLm1', 'tLm2', 'tLm3', 'uW', 'uScale', 'uFlat', 'uHasLm']) sh.uniforms[k] = U[k];
    let fs = sh.fragmentShader;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vdecl).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vset);
    fs = fs.replace('#include <common>', '#include <common>\n' + fdecl).replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= ' + expr + ';');
    if (hasE) {
      sh.uniforms.uEmi = uEmi; let lect = '1.0';
      if (emap) { sh.uniforms.tEmi = { value: emap }; lect = 'texture2D(tEmi, vUvE).rgb'; fs = fs.replace('#include <common>', '#include <common>\nuniform sampler2D tEmi;'); }
      fs = fs.replace('#include <common>', '#include <common>\nuniform vec3 uEmi;').replace('#include <opaque_fragment>', 'outgoingLight += uEmi * ' + lect + ';\n#include <opaque_fragment>');
    }
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'bk' + kind + (hasE ? 'e' + (emap ? 'm' : '') : '');
  cacheBake.set(cle, m); return m;
}
const faux = (hex, side) => ({ uuid: 'mq' + hex + (side ?? 0), color: new THREE.Color(hex), side: side ?? THREE.FrontSide });

// sol proche : 4 images (sol_<amb>.webp) en fondu, sans tonemapping (rendu « combined » déjà fini)
const US = { tS0: { value: gris }, tS1: { value: gris }, tS2: { value: gris }, tS3: { value: gris }, uHasSol: { value: 0 }, uFade: { value: 42 / 140 }, uSolCol: { value: new THREE.Color(.3, .35, .25) } };
const matSol = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });   // bord fondu vers le panorama
matSol.toneMapped = false;
matSol.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, { uW: U.uW }, US, { tP0: UP.tP0, tP1: UP.tP1, tP2: UP.tP2, tP3: UP.tP3, uHasP: UP.uHasP, uBrume: UP.uBrume });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vUvS; varying vec3 vWpS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUvS = uv; vWpS = (modelMatrix * vec4(position, 1.)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GL_PANO + 'varying vec2 vUvS; varying vec3 vWpS; uniform sampler2D tS0; uniform sampler2D tS1; uniform sampler2D tS2; uniform sampler2D tS3; uniform float uHasSol; uniform vec3 uSolCol; uniform float uFade; uniform float uHasP; uniform vec3 uBrume;')
    .replace('#include <map_fragment>', `vec3 sc = uW.x * texture2D(tS0, vUvS).rgb + uW.y * texture2D(tS1, vUvS).rgb + uW.z * texture2D(tS2, vUvS).rgb + uW.w * texture2D(tS3, vUvS).rgb;
      sc = mix(uSolCol, sc, uHasSol);
      // bord du carré : on glisse vers la couleur de prairie du panorama (sous l'horizon) puis on devient transparent, sans marche visible
      float dBord = min(min(vUvS.x, 1. - vUvS.x), min(vUvS.y, 1. - vUvS.y));
      float f = smoothstep(0., uFade, dBord);
      vec3 dv = normalize(vWpS - cameraPosition); vec3 gp = mix(uBrume * .6, pano(normalize(vec3(dv.x, -.55, dv.z))), uHasP);
      sc = mix(sc, gp, (1. - f) * (1. - f) * .95);
      diffuseColor.rgb = sc; diffuseColor.a *= smoothstep(0., uFade * .45, dBord);`);
};

// ciel : sphère qui mélange les 4 panoramas (ou dégradé de secours)
const UP = { tP0: { value: gris }, tP1: { value: gris }, tP2: { value: gris }, tP3: { value: gris }, uHasP: { value: 0 }, uCiel: { value: new V3(.6, .7, .9) }, uBrume: { value: new V3(.75, .8, .85) } };
const GL_PANO = `
uniform sampler2D tP0; uniform sampler2D tP1; uniform sampler2D tP2; uniform sampler2D tP3; uniform vec4 uW;
vec3 pano(vec3 d){ vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1., 1.)) * 0.31830989 + 0.5);
  return uW.x * texture2D(tP0, uv).rgb + uW.y * texture2D(tP1, uv).rgb + uW.z * texture2D(tP2, uv).rgb + uW.w * texture2D(tP3, uv).rgb; }
`;
const matCiel = new THREE.ShaderMaterial({
  uniforms: { uW: U.uW, ...UP }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: GL_PANO + `varying vec3 vD; uniform float uHasP; uniform vec3 uCiel; uniform vec3 uBrume;
    void main(){ vec3 d = normalize(vD); vec3 fond = mix(uBrume, uCiel, smoothstep(-.05, .6, d.y));
      gl_FragColor = vec4(mix(fond, pano(d), uHasP), 1.);
      #include <colorspace_fragment>
    }`,
});
const ciel = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), matCiel);
ciel.frustumCulled = false; ciel.renderOrder = -1000; scene.add(ciel);

// eau de la piscine : reflet du panorama + vaguelettes animées
const UE = { uSun: { value: new V3(0, 1, 0) }, uSunCol: { value: new V3(1, 1, 1) }, uLum: { value: 1 } };
const matEau = new THREE.ShaderMaterial({
  uniforms: { uW: U.uW, uTime: U.uTime, ...UP, ...UE }, transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: GL_PANO + `varying vec3 vW; uniform float uTime; uniform float uHasP; uniform vec3 uCiel; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uLum;
    void main(){ vec2 p = vW.xz; float t = uTime; vec2 g = vec2(0.);
      g += vec2(cos(p.x * 1.7 + t * 1.1), cos(p.y * 1.9 - t * .9)) * .035;
      g += vec2(cos(p.x * 3.9 - p.y * 2.3 + t * 1.7), cos(p.y * 4.3 + p.x * 1.1 - t * 1.5)) * .02;
      g += vec2(cos(p.x * 8.3 + p.y * 5.1 + t * 2.3), cos(p.y * 7.7 - p.x * 6.1 + t * 2.7)) * .008;
      vec3 n = normalize(vec3(-g.x, 1., -g.y)); vec3 v = normalize(cameraPosition - vW);
      vec3 r = reflect(-v, n); r.y = abs(r.y);
      float F = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.);
      vec3 refl = mix(uCiel, pano(r), uHasP);
      vec3 prof = vec3(.01, .30, .36) * (.12 + .88 * uLum);
      vec3 col = mix(prof, refl, clamp(F + .10, 0., 1.));
      col += uSunCol * pow(max(dot(r, uSun), 0.), 500.) * .6;
      gl_FragColor = vec4(col, mix(.82, .96, F));
      #include <colorspace_fragment>
    }`,
});

// vitres : reflet seul (fusion "ajout" : la vitre reste claire, le reflet ne s'estompe pas avec l'opacité)
const matVerre = new THREE.MeshPhysicalMaterial({
  color: 0x000000, roughness: 0.04, metalness: 0, envMapIntensity: 1.1, transparent: true, opacity: 0.12, side: THREE.DoubleSide,
  depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
});

// pluie : traits retombant autour de la caméra, calculés dans le shader
const NB_PLUIE = MOBILE ? 2500 : 6000;
const pluie = (() => {
  const pos = new Float32Array(NB_PLUIE * 6), fin = new Float32Array(NB_PLUIE * 2);
  for (let i = 0; i < NB_PLUIE; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); pos.set([x, y, z, x, y, z], i * 6); fin[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aE', new THREE.BufferAttribute(fin, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: U.uTime, uC: { value: new V3() }, uSize: { value: 40 }, uH: { value: 10 }, uOp: { value: 0 }, uLen: { value: .8 } }, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float aE; uniform float uT, uSize, uH, uLen; uniform vec3 uC;
      void main(){ vec3 b = position; float y = fract(b.y - uT * 11. / uH);
        float x = uC.x + (fract(b.x - uC.x / uSize + .5) - .5) * uSize; float z = uC.z + (fract(b.z - uC.z / uSize + .5) - .5) * uSize;
        vec3 p = vec3(x, uC.y + y * uH, z); p.y += aE * uLen; p.x += aE * uLen * .12; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: 'uniform float uOp; void main(){ gl_FragColor = vec4(.78, .85, .95, uOp); }',
  });
  const o = new THREE.LineSegments(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 900; scene.add(o); return o;
})();

// ------------------------------------------------------------------ pièces, collisions
const RECTS = { rdc: [], etage: [] };
for (const [id, p] of Object.entries(S.pieces)) for (const r of p.rect) (RECTS[p.niveau] ||= []).push({ r, id });
const dansRects = (lvl, x, y, d = 0) => RECTS[lvl].some(({ r }) => x >= r[0] - d && x <= r[1] + d && y >= r[2] - d && y <= r[3] + d);
const MAISON = (() => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const l of ['rdc', 'etage']) for (const { r } of RECTS[l]) { a = Math.min(a, r[0]); b = Math.max(b, r[1]); c = Math.min(c, r[2]); d = Math.max(d, r[3]); } return [a, b, c, d]; })();
let EAU = null;                                                  // [x0,x1,y0,y1] en repère Blender
const rdcRects = RECTS.rdc.map(({ r }) => r);
const RDC_BOX = (() => { const a = Math.min(...rdcRects.map((r) => r[0])), b = Math.max(...rdcRects.map((r) => r[1])), c = Math.min(...rdcRects.map((r) => r[2])), d = Math.max(...rdcRects.map((r) => r[3])); return [a - .2, b + .4, c - .4, d + .4]; })();
const PORTE = [RDC_BOX[0] + 1.0, RDC_BOX[1] - 0.8, RDC_BOX[2] - .2, RDC_BOX[2] + 1.0];   // baie du séjour (côté sud)
function pointOk(lvl, x, y) {
  if (dansRects(lvl, x, y, 0.1)) return true;
  if (lvl !== 'rdc') return false;
  if (x >= PORTE[0] && x <= PORTE[1] && y >= PORTE[2] && y <= PORTE[3]) return true;
  if (x < -16 || x > 30 || y < -26 || y > 18) return false;
  if (x >= RDC_BOX[0] && x <= RDC_BOX[1] && y >= RDC_BOX[2] && y <= RDC_BOX[3]) return false;
  if (EAU && x >= EAU[0] - .25 && x <= EAU[1] + .25 && y >= EAU[2] - .25 && y <= EAU[3] + .25) return false;
  return true;
}
const RAYON = 0.22, COURONNE = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * RAYON, Math.sin(i * Math.PI / 4) * RAYON])];
const marchable = (lvl, x, y, k = 1) => COURONNE.every(([dx, dy]) => pointOk(lvl, x + dx * k, y + dy * k));
function plusProche(lvl, x, y, max = 14, k = 1) {
  if (marchable(lvl, x, y, k)) return [x, y];
  for (let r = 0.25; r <= max; r += 0.25) { const n = Math.max(8, r * 16 | 0); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (marchable(lvl, px, py, k)) return [px, py]; } }
  return null;
}

// ------------------------------------------------------------------ classification des objets du glb
const racineDecor = new THREE.Group(); scene.add(racineDecor);
const CFG = {
  facades: { titre: 'Façades', choix: [['blanc', 'Blanc', '#f2f0eb'], ['sauge', 'Vert sauge', '#9caf88'], ['chene', 'Chêne', '#b98d5b']] },
  plan: { titre: 'Plan de travail', choix: [['marbre', 'Marbre', '#e6e3dd'], ['beton', 'Béton ciré', '#8d8f91'], ['granit', 'Granit noir', '#3b3d40']] },
  credence: { titre: 'Crédence', choix: [['zellige', 'Zellige', '#a08a6e'], ['marbre', 'Marbre', '#d9d6d0'], ['terrazzo', 'Terrazzo', '#c9b5a0']] },
};
const cfgSel = { facades: 'blanc', plan: 'marbre', credence: 'zellige' };
const cfgNoeuds = {}; for (const e of Object.keys(CFG)) cfgNoeuds[e] = {};
const RX_CFG = /^(?:lm_|vx_)?cfg_(facades|plan|credence)_(blanc|sauge|chene|marbre|beton|granit|zellige|terrazzo)/i;
const bilan = { lm: 0, vx: 0, flat: 0, verre: 0, eau: 0, sol: 0, cfg: 0, mock: 0 };
function noms(o) { const l = []; for (let n = o; n && n !== racineDecor; n = n.parent) { l.push((n.name || '').toLowerCase()); } return l; }
const mats = (o) => Array.isArray(o.material) ? o.material : [o.material];
function traiter(racine, mock = false) {
  racine.updateMatrixWorld(true);
  racine.traverse((o) => {
    o.matrixAutoUpdate = false; o.updateMatrix();
    const m = RX_CFG.exec(o.name || ''); if (m) { (cfgNoeuds[m[1].toLowerCase()][m[2].toLowerCase()] ||= []).push(o); bilan.cfg++; }
    if (!o.isMesh) return;
    const ns = noms(o), mn = mats(o).map((x) => (x?.name || '').toLowerCase());
    const tous = [...ns, ...mn], g = o.geometry;
    const a = (rx) => tous.some((n) => rx.test(n));
    if (a(/^verre/)) { o.material = matVerre; o.renderOrder = 20; bilan.verre++; return; }
    if (a(/^eau/)) { o.material = matEau; o.renderOrder = 21; bilan.eau++; o.geometry.computeBoundingBox(); const bb = new THREE.Box3().setFromObject(o); EAU = [bb.min.x, bb.max.x, -bb.max.z, -bb.min.z]; return; }
    if (ns[0] === 'sol' || /^sol($|[^a-z])/.test(ns[0] || '') || mn.some((n) => n === 'sol')) { o.material = matSol; o.renderOrder = -10; bilan.sol++; const bb = new THREE.Box3().setFromObject(o); US.uFade.value = 42 / Math.max(bb.max.x - bb.min.x, 1); return; }
    let kind = 'flat';
    if (mock) kind = 'mock';
    else if (g.attributes.uv1) { g.setAttribute('lmuv', g.attributes.uv1); kind = 'lm'; }
    else if (g.attributes._l0 || g.attributes._L0 || g.attributes.l0) {
      for (let i = 0; i < 4; i++) { const at = g.attributes['_l' + i] || g.attributes['_L' + i] || g.attributes['l' + i]; if (at) g.setAttribute('vl' + i, at); }
      kind = 'vx';
    }
    bilan[kind]++;
    const conv = (s) => bake(s, kind);
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

// ------------------------------------------------------------------ maquette de secours (depuis scene.json)
function maquette() {
  const g = new THREE.Group(), groupes = new Map();
  const boite = (x0, x1, y0, y1, z0, z1) => { const b = new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0); b.translate((x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2); return b; };
  const ajoute = (hex, geo) => { if (!groupes.has(hex)) groupes.set(hex, []); groupes.get(hex).push(geo); };
  const res = 0.1, e = 0.2;
  for (const lvl of ['rdc', 'etage']) {
    const z = zNiv(lvl), h = NIV[lvl].h, cells = new Set(), K = (i, j) => (i + 2000) * 10000 + (j + 2000);
    for (const { r } of RECTS[lvl]) {
      for (let i = Math.round(r[0] / res); i < Math.round(r[1] / res); i++) for (let j = Math.round(r[2] / res); j < Math.round(r[3] / res); j++) cells.add(K(i, j));
      ajoute(0x9a6e4a, boite(r[0], r[1], r[2], r[3], z - 0.3, z));
      ajoute(0x3b3f45, boite(r[0] - e, r[1] + e, r[2] - e, r[3] + e, z + h, z + h + 0.3));
    }
    const runs = { S: new Map(), N: new Map(), W: new Map(), E: new Map() };
    const push = (dir, ligne, v) => { const m = runs[dir]; if (!m.has(ligne)) m.set(ligne, []); m.get(ligne).push(v); };
    for (const { r } of RECTS[lvl]) for (let i = Math.round(r[0] / res); i < Math.round(r[1] / res); i++) for (let j = Math.round(r[2] / res); j < Math.round(r[3] / res); j++) {
      if (!cells.has(K(i, j - 1))) push('S', j, i); if (!cells.has(K(i, j + 1))) push('N', j + 1, i);
      if (!cells.has(K(i - 1, j))) push('W', i, j); if (!cells.has(K(i + 1, j))) push('E', i + 1, j);
    }
    for (const [dir, m] of Object.entries(runs)) for (const [ligne, vals] of m) {
      const u = [...new Set(vals)].sort((a, b) => a - b); let d = u[0], p = u[0];
      const fin = (a, b) => {
        const t0 = a * res - e, t1 = (b + 1) * res + e, L = ligne * res;
        const mur = (x0, x1) => { if (x1 - x0 < 0.01) return; if (dir === 'S') ajoute(0xe9e6df, boite(x0, x1, L - e, L, z, z + h)); else ajoute(0xe9e6df, boite(x0, x1, L, L + e, z, z + h)); };
        if (dir === 'S' || dir === 'N') {
          if (lvl === 'rdc' && dir === 'S' && L < 1 && t1 > PORTE[0]) {                                           // baie vitrée du séjour
            const v0 = Math.max(t0, PORTE[0]), v1 = Math.min(t1, PORTE[1]);
            mur(t0, v0); mur(v1, t1);
            const gl = new THREE.PlaneGeometry(v1 - v0, h - 0.3); gl.translate((v0 + v1) / 2, z + 0.1 + (h - 0.3) / 2, -L); const o = new THREE.Mesh(gl); o.name = 'verre_baie'; g.add(o); return;
          }
          mur(t0, t1);
        } else dir === 'W' ? ajoute(0xe9e6df, boite(L - e, L, t0, t1, z, z + h)) : ajoute(0xe9e6df, boite(L, L + e, t0, t1, z, z + h));
      };
      for (let k = 1; k < u.length; k++) { if (u[k] !== p + 1) { fin(d, p); d = u[k]; } p = u[k]; }
      fin(d, p);
    }
  }
  for (const [hex, geos] of groupes) { const m = new THREE.Mesh(mergeGeometries(geos.map((x) => x.toNonIndexed())), bake(faux(hex), 'mock')); m.name = 'mq_' + hex.toString(16); g.add(m); }
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), matSol); sol.rotation.x = -Math.PI / 2; sol.position.set(7, -0.05, -2); sol.name = 'sol'; g.add(sol);
  const eau = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), matEau); eau.rotation.x = -Math.PI / 2; eau.position.set(7, -0.04, 8); eau.name = 'eau'; g.add(eau);
  const bord = new THREE.Mesh(mergeGeometries([boite(1.4, 12.6, -10.6, -10, -.2, .05), boite(1.4, 12.6, -6, -5.4, -.2, .05), boite(1.4, 2, -10, -6, -.2, .05), boite(12, 12.6, -10, -6, -.2, .05)].map((x) => x.toNonIndexed())), bake(faux(0xcfc7b8), 'mock')); bord.name = 'mq_bord'; g.add(bord);
  // terrasse
  const ter = new THREE.Mesh(boite(0, 14.4, -5.2, -0.2, -.2, 0.02), bake(faux(0x8a6a4c), 'mock')); ter.name = 'mq_terrasse'; g.add(ter);
  // cuisine témoin (objets cfg_ pour essayer le configurateur)
  const cu = S.points.find((p) => /cuisine/i.test(p.nom));
  const cx = cu ? cu.cible[0] : 12, cy = cu ? cu.cible[1] : 3;
  const coul = { blanc: 0xf2f0eb, sauge: 0x9caf88, chene: 0xb98d5b, marbre: 0xe6e3dd, beton: 0x8d8f91, granit: 0x3b3d40, zellige: 0x2f7f86, terrazzo: 0xc9b5a0 };
  for (const [el, def] of Object.entries(CFG)) for (const [ch] of def.choix) {
    const gr = new THREE.Group(); gr.name = `cfg_${el}_${ch}`;
    const geos = el === 'facades' ? [boite(cx + 0.4, cx + 1.9, cy - 1.8, cy + 1.8, 0, 0.88), boite(cx - 2.4, cx - 0.3, cy - 1.0, cy - 0.2, 0, 0.88)]
      : el === 'plan' ? [boite(cx + 0.4, cx + 2.0, cy - 1.85, cy + 1.85, 0.88, 0.94), boite(cx - 2.5, cx - 0.2, cy - 1.1, cy - 0.1, 0.88, 0.94)]
        : [boite(cx + 1.9, cx + 2.0, cy - 1.8, cy + 1.8, 0.94, 1.6)];
    const mm = new THREE.Mesh(mergeGeometries(geos.map((x) => x.toNonIndexed())), bake(faux(coul[ch]), 'mock')); mm.name = 'cfg_mesh'; gr.add(mm); g.add(gr);
  }
  // arbres témoins (éclairés en temps réel)
  const tronc = new THREE.CylinderGeometry(.15, .22, 2.2, 8), cone = new THREE.ConeGeometry(1.5, 4.5, 10);
  const mt = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }), mf = new THREE.MeshStandardMaterial({ color: 0x2f6b34, roughness: 1 });
  const ar = new THREE.Group(); ar.name = 'arbres_mock';
  [[-8, 12], [-12, 2], [-6, -14], [22, 10], [24, -4], [20, -16], [0, 18], [10, 20], [-14, -6], [26, 4], [17, 22], [4, -22]].forEach(([x, y]) => {
    const t = new THREE.Mesh(tronc, mt); t.position.set(x, 1.1, -y); const f = new THREE.Mesh(cone, mf); f.position.set(x, 4.4, -y); ar.add(t, f);
  });
  g.add(ar);
  return g;
}

// ------------------------------------------------------------------ chargement des fichiers
let mode3d = 'glb';
const lm_prets = [false, false, false, false], pm = new THREE.PMREMGenerator(R), envPano = [null, null, null, null];
async function chargerDecor() {
  const r = await essayer(nomsM('maison', 'glb').map((u) => u.replace('.webp', '')), 'glb', 50);
  const jourLm = texture(nomsM('lm_jour'), 'lm_jour', 8, { srgb: false, flipY: false });
  const jourSol = texture(nomsM('sol_jour'), 'sol_jour', 5, { srgb: true, flipY: false, aniso: 8 });
  const jourPano = texture(nomsM('pano_jour'), 'pano_jour', 8, { srgb: true, flipY: true, mip: false });
  const arbresP = essayer(MOBILE ? ['arbres_m.glb', 'arbres.glb'] : ['arbres.glb'], 'arbres', 6).then((x) => x && x.blob);
  let rootDecor = null;
  if (r) {
    try {
      const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await L.parseAsync(await r.blob.arrayBuffer(), './'); rootDecor = gltf.scene; racineDecor.add(rootDecor); traiter(rootDecor);
    } catch (e) { console.error('maison.glb illisible, maquette de secours', e); rootDecor = null; }
  }
  if (!rootDecor) { mode3d = 'maquette'; rootDecor = maquette(); racineDecor.add(rootDecor); traiter(rootDecor, true); }
  const [lm, sol, pano, arb] = await Promise.all([jourLm, jourSol, jourPano, arbresP]);
  if (lm) { U.tLm0.value = lm; U.tLm1.value = U.tLm2.value = U.tLm3.value = lm; U.uHasLm.value = 1; lm_prets[0] = true; }
  if (sol) { US.tS0.value = US.tS1.value = US.tS2.value = US.tS3.value = sol; US.uHasSol.value = 1; }
  if (pano) { poserPano(0, pano); }
  if (arb) {
    try {
      const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
      const ga = await L.parseAsync(await arb.arrayBuffer(), './');
      ga.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of mats(o)) { if (m.map?.format === THREE.RGBAFormat || m.alphaMap || m.transparent) { m.alphaTest = .5; m.transparent = false; m.depthWrite = true; m.side = THREE.DoubleSide; } m.metalness = 0; m.roughness = Math.max(m.roughness ?? 1, .85); }
      });
      ga.scene.name = 'arbres_racine'; scene.add(ga.scene); bilan.arbres = true;
    } catch (e) { console.error('arbres.glb illisible', e); }
  }
}
function poserPano(i, t) {
  UP['tP' + i].value = t; if (i === 0) { UP.tP1.value = UP.tP2.value = UP.tP3.value = t; UP.uHasP.value = 1; }
  t.mapping = THREE.EquirectangularReflectionMapping;
  envPano[i] = pm.fromEquirectangular(t).texture; envActif = -1;
}
// les 3 autres ambiances arrivent après la première image
async function chargerAutres() {
  for (let i = 1; i < 4; i++) {
    const a = AMBS[i];
    const [lm, sol, pano] = await Promise.all([
      texture(nomsM('lm_' + a), 'lm_' + a, 0.001, { srgb: false, flipY: false }),
      texture(nomsM('sol_' + a), 'sol_' + a, 0.001, { srgb: true, flipY: false, aniso: 8 }),
      texture(nomsM('pano_' + a), 'pano_' + a, 0.001, { srgb: true, flipY: true, mip: false }),
    ]);
    if (lm) { U['tLm' + i].value = lm; lm_prets[i] = true; }
    if (sol) US['tS' + i].value = sol;
    if (pano) { UP['tP' + i].value = pano; pano.mapping = THREE.EquirectangularReflectionMapping; envPano[i] = pm.fromEquirectangular(pano).texture; envActif = -1; }
    dirtyAmb = true;
  }
}

// ------------------------------------------------------------------ heure, météo : poids des 4 éclairages
const etat = { heure: HEURES.jour, heureC: HEURES.jour, pluie: 0, pluieC: 0 };
const W4 = [1, 0, 0, 0];
function poids(h, r) {
  const w = [0, 0, 0, 0];
  if (h <= HEURES.jour) w[0] = 1;
  else if (h <= HEURES.coucher) { const t = ss((h - HEURES.jour) / (HEURES.coucher - HEURES.jour)); w[0] = 1 - t; w[1] = t; }
  else { const t = ss((h - HEURES.coucher) / (HEURES.nuit - HEURES.coucher)); w[1] = 1 - t; w[2] = t; }
  const rp = r * (1 - w[2]);                                     // la nuit, la pluie n'a pas son propre éclairage : nuit + traits de pluie
  return [w[0] * (1 - rp), w[1] * (1 - rp), w[2] * (1 - rp), rp];
}
let dirtyAmb = true, envActif = -1;
const mixN = (k) => AMBS.reduce((s, a, i) => s + W4[i] * (A[a][k] ?? 0), 0);
const mixC = (k, f) => { const c = [0, 0, 0]; AMBS.forEach((a, i) => { const v = A[a][k], m = W4[i] * (f ? f(a) : 1); c[0] += m * v[0]; c[1] += m * v[1]; c[2] += m * v[2]; }); return c; };
function appliquerAmbiance() {
  W4.splice(0, 4, ...poids(etat.heureC, etat.pluieC));
  // slots dont l'image n'est pas encore arrivée : on lit celle du jour
  const wl = [...W4]; for (let i = 1; i < 4; i++) if (!lm_prets[i]) { wl[0] += wl[i]; wl[i] = 0; }
  U.uW.value.set(...W4);
  const ech = AMBS.map((a, i) => A[lm_prets[i] ? a : 'jour'].echelle ?? 4); U.uScale.value.set(...ech);
  R.toneMappingExposure = mixN('expo') || 1;
  const sc = mixC('soleil_couleur', (a) => A[a].soleil_force);
  soleil.color.setRGB(sc[0], sc[1], sc[2]); soleil.intensity = 1;
  const sd = mixC('soleil', (a) => 1 / Math.hypot(...A[a].soleil)); const sv = b2t(sd).normalize();
  soleil.position.copy(sv).multiplyScalar(60).add(new V3(7, 0, -3)); soleil.target.position.set(7, 0, -3); soleil.target.updateMatrixWorld();
  const ci = mixC('ciel'), so = mixC('sol'), br = mixC('brouillard');
  // arbres : lumière temps réel qui suit l'ambiance (hémisphère = ciel/sol de l'ambiance, soleil = couleur x force du fondu)
  hemi.color.setRGB(...ci); hemi.groundColor.setRGB(...so); hemi.intensity = Math.PI * 0.8;
  soleil.intensity = 1;
  scene.fog.color.setRGB(...br); scene.fog.density = 0.0035 + 0.011 * W4[3];
  R.setClearColor(scene.fog.color);
  UP.uCiel.value.set(...ci); UP.uBrume.value.set(...br);
  const lamp = mixN('lampes'); for (const e of emissifs) e.u.value.copy(e.base).multiplyScalar(lamp);
  const lum = AMBS.reduce((s, a, i) => s + W4[i] * LUM[a], 0);
  UE.uLum.value = lum; UE.uSun.value.copy(sv); UE.uSunCol.value.set(...sc).multiplyScalar(0.35);
  US.uSolCol.value.setRGB(so[0] * lum * 1.5, so[1] * lum * 1.5, so[2] * lum * 1.5);
  // reflets des vitres : panorama de l'éclairage dominant
  let dom = 0; for (let i = 1; i < 4; i++) if (W4[i] > W4[dom] + 0.02 && envPano[i]) dom = i;
  if (!envPano[dom]) dom = envPano[0] ? 0 : -1;
  if (dom !== envActif && dom >= 0) { envActif = dom; matVerre.envMap = envPano[dom]; matVerre.needsUpdate = true; }
  matVerre.envMapIntensity = 0.5 + 0.8 * lum;
  pluie.visible = etat.pluieC > 0.01;
  dirtyAmb = false;
}

// ------------------------------------------------------------------ caméra : orbite / marche / vol
// départ : vue 3/4 sud, maison + terrasse + piscine (angle choisi pour que les grands arbres du premier plan ne masquent rien)
const orbDef = { min: 12, max: 90, ...(S.orbite || {}), cible: [7, -2, 2], distance: 32 };
const YAW0 = 0.32, PITCH0 = -0.3;
const O = { target: b2t(orbDef.cible), dist: orbDef.distance, yaw: YAW0, pitch: PITCH0 };
const Wk = { lvl: 'rdc', X: 0, Y: 0, yaw: 0, pitch: 0, goto: null };
let mode = 'orbit', fly = null;
const pose = { p: new V3(), yaw: 0, pitch: 0 };
function poseOrbite(o, out = { p: new V3(), yaw: 0, pitch: 0 }) {
  const d = new V3(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), -Math.cos(o.yaw) * Math.cos(o.pitch));
  out.p.copy(o.target).addScaledVector(d, -o.dist); out.p.y = Math.max(out.p.y, 0.9); out.yaw = o.yaw; out.pitch = o.pitch; return out;
}
const poseMarche = () => ({ p: new V3(Wk.X, zNiv(Wk.lvl) + EYE, -Wk.Y), yaw: Wk.yaw, pitch: Wk.pitch });
function voler(b, fin, opts = {}) {
  const a = { p: pose.p.clone(), yaw: pose.yaw, pitch: pose.pitch }, d = a.p.distanceTo(b.p);
  fly = { a, b, k: 0, dur: opts.dur ?? clamp(0.9 + d * 0.035, 1.0, 2.6), fin, arc: opts.arc ?? clamp(d * 0.07, 0, 5) };
  Wk.goto = null;
}
function majPose(dt) {
  if (fly) {
    fly.k += dt / fly.dur; const t = Math.min(1, fly.k), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    pose.p.lerpVectors(fly.a.p, fly.b.p, e); pose.p.y += Math.sin(Math.PI * e) * fly.arc;
    pose.yaw = fly.a.yaw + angDiff(fly.a.yaw, fly.b.yaw) * e; pose.pitch = lerp(fly.a.pitch, fly.b.pitch, e);
    if (t >= 1) { const f = fly; fly = null; f.fin?.(); }
  } else if (mode === 'orbit') poseOrbite(O, pose);
  else { const m = poseMarche(); pose.p.copy(m.p); pose.yaw = m.yaw; pose.pitch = m.pitch; }
  cam.position.copy(pose.p); cam.rotation.set(pose.pitch, -pose.yaw, 0, 'YXZ');
}
function fixerModeMarche(lvl, X, Y, yaw, pitch = 0) { Object.assign(Wk, { lvl, X, Y, yaw, pitch, goto: null }); mode = 'walk'; majUI(); }
function entrer() {
  if (fly) return; fermerFiche();
  const d = S.marche?.depart || [7, -4, 0], cap = ((S.marche?.cap ?? 0) * Math.PI) / 180;
  const b = { p: new V3(d[0], zNiv('rdc') + EYE, -d[1]), yaw: cap, pitch: -0.05 };
  voler(b, () => fixerModeMarche('rdc', d[0], d[1], cap, -0.05));
}
function sortir() {
  if (fly) return; fermerFiche(); fermerCfg();
  const o = { ...O, target: b2t(orbDef.cible), dist: orbDef.distance, yaw: pose.yaw, pitch: -0.3 };
  voler(poseOrbite(o), () => { Object.assign(O, o); mode = 'orbit'; majUI(); });
}
function vueEnsemble() {
  if (fly || mode !== 'orbit') return; fermerFiche();
  const o = { target: b2t(orbDef.cible), dist: orbDef.distance, yaw: YAW0, pitch: PITCH0 };
  voler(poseOrbite(o), () => { Object.assign(O, o); majUI(); });
}
function allerPosition(lvl, X, Y, yaw) {                   // glisse jusqu'à un point marchable (plan, pièce)
  if (fly) return; const p = plusProche(lvl, X, Y, 2.5, 3) || plusProche(lvl, X, Y, 2.5); if (!p) return;   // de préférence loin des murs
  const y = yaw ?? (mode === 'walk' ? Wk.yaw : pose.yaw);
  voler({ p: new V3(p[0], zNiv(lvl) + EYE, -p[1]), yaw: y, pitch: 0 }, () => fixerModeMarche(lvl, p[0], p[1], y, 0), { dur: mode === 'walk' && lvl === Wk.lvl ? clamp(0.5 + Math.hypot(p[0] - Wk.X, p[1] - Wk.Y) * 0.05, .5, 1.4) : undefined, arc: mode === 'walk' ? 0 : undefined });
}

// ------------------------------------------------------------------ points d'intérêt
const POINTS = S.points || [];
const idxCuisine = POINTS.findIndex((p) => /cuisine/i.test(p.nom));
function viseurInterieur(lvl, c) {
  let meilleur = null;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2; let d = 0.4;
    while (d < 6 && marchable(lvl, c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d)) d += 0.25;
    if (!meilleur || d > meilleur.d) meilleur = { d, a };
  }
  const dist = clamp(meilleur.d - 0.5, 1.2, 4.2);
  return [c[0] + Math.cos(meilleur.a) * dist, c[1] + Math.sin(meilleur.a) * dist];
}
function allerPoint(i) {
  if (fly) return; const p = POINTS[i]; if (!p) return; fermerCfg(); fermerFiche(); fermerListe();
  const c = p.cible, lvl = niveauDeZ(c[2]), interieur = dansRects(lvl, c[0], c[1], 0.1) && c[2] < zNiv(lvl) + NIV[lvl].h;
  const ouvrir = () => ouvrirFiche(p, i);
  if (interieur) {
    const cp = p.camera ? [p.camera[0], p.camera[1]] : viseurInterieur(lvl, c), ez = zNiv(lvl) + EYE;
    const dx = c[0] - cp[0], dy = c[1] - cp[1], yaw = Math.atan2(dx, dy), pitch = clamp(Math.atan2(c[2] - ez, Math.hypot(dx, dy)), -.5, .5);
    voler({ p: new V3(cp[0], ez, -cp[1]), yaw, pitch }, () => { fixerModeMarche(lvl, cp[0], cp[1], yaw, pitch); ouvrir(); });
  } else {
    const t = b2t(c); let o;
    if (p.camera) {
      const cp = b2t(p.camera), d = t.clone().sub(cp);
      o = { target: t, dist: Math.max(cp.distanceTo(t), 3), yaw: Math.atan2(d.x, -d.z), pitch: Math.asin(clamp(d.y / d.length(), -1, 1)) };
    } else {
      const centre = b2t([(MAISON[0] + MAISON[1]) / 2, (MAISON[2] + MAISON[3]) / 2, 0]);
      let dir = new V3(t.x - centre.x, 0, t.z - centre.z); if (dir.length() < 6) dir = new V3(0.25, 0, 1); dir.normalize();   // près du centre (toit) : on regarde depuis le sud
      o = { target: t, dist: c[2] > 5 ? 15 : 11, yaw: Math.atan2(-dir.x, dir.z), pitch: -0.22 };
    }
    voler(poseOrbite(o), () => { Object.assign(O, o); mode = 'orbit'; majUI(); ouvrir(); });
  }
}
function allerPiece(id) {
  const p = S.pieces[id]; if (!p || fly) return; fermerFiche(); fermerListe();
  const r = p.rect.slice().sort((a, b) => (b[1] - b[0]) * (b[3] - b[2]) - (a[1] - a[0]) * (a[3] - a[2]))[0];
  const X = (r[0] + r[1]) / 2, Y = (r[2] + r[3]) / 2;
  allerPosition(p.niveau, X, Y, mode === 'walk' ? Wk.yaw : 0);
}
function changerNiveau(lvl) {
  planNiveau = lvl; dessinerPlan();
  if (mode !== 'walk' || fly || Wk.lvl === lvl) return;
  if (lvl === 'etage') {                                    // on arrive dans une chambre du côté sud, face à la baie (jamais face à un mur)
    const X = clamp(Wk.X, 2.8, 13.2), Y = 1.9;
    allerPosition('etage', X, Y, Math.PI);
  } else allerPosition(lvl, Wk.X, Wk.Y, Wk.yaw);
}

// ------------------------------------------------------------------ interface : fiche, liste, configurateur, plan
const fiche = $('#fiche'), cfgEl = $('#cfg'), listeEl = $('#liste');
let ficheIdx = -1, cfgIgnore = false;
function ouvrirFiche(p, i) {
  ficheIdx = i; $('#fTitre').textContent = p.nom; $('#fTexte').textContent = p.texte || '';
  const ph = $('#fPhoto'); if (p.photo) { ph.src = p.photo; ph.alt = p.nom; ph.hidden = false; ph.onerror = () => { ph.hidden = true; }; } else ph.hidden = true;
  $('#fCuisine').hidden = i !== idxCuisine; fiche.hidden = false; document.body.classList.add('fiche-ouverte');
  if (matchMedia('(max-width: 760px)').matches) fermerCfg();
}
function fermerFiche() { fiche.hidden = true; ficheIdx = -1; document.body.classList.remove('fiche-ouverte'); }
function fermerListe() { listeEl.hidden = true; $('#bListe').setAttribute('aria-expanded', 'false'); }
function ouvrirCfg() { cfgEl.hidden = false; document.body.classList.add('cfg-ouvert'); if (matchMedia('(max-width: 760px)').matches) fermerFiche(); }
function fermerCfg() { cfgEl.hidden = true; document.body.classList.remove('cfg-ouvert'); }
$('#fFermer').onclick = fermerFiche; $('#cFermer').onclick = () => { fermerCfg(); cfgIgnore = true; };
$('#fCuisine').onclick = () => { ouvrirCfg(); };
$('#bEntrer').onclick = () => (mode === 'walk' ? sortir() : entrer());
$('#bVue').onclick = vueEnsemble;
$('#bListe').onclick = () => { const o = listeEl.hidden; listeEl.hidden = !o; $('#bListe').setAttribute('aria-expanded', String(o)); if (o) fermerFiche(); };

function puces() {
  const lp = $('#listePoints'); POINTS.forEach((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = p.nom; b.onclick = () => allerPoint(i); lp.appendChild(b); });
  for (const [id, p] of Object.entries(S.pieces)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = p.titre || id; b.onclick = () => allerPiece(id); $(p.niveau === 'etage' ? '#listeEtage' : '#listeRdc').appendChild(b); }
}
const pastEls = [];
function pastilles() {
  const c = $('#pastilles');
  POINTS.forEach((p, i) => {
    const b = document.createElement('button'); b.className = 'pastille'; b.type = 'button'; b.setAttribute('aria-label', p.nom);
    b.innerHTML = `${i + 1}<span>${p.nom}</span>`; b.onclick = () => allerPoint(i); c.appendChild(b);
    pastEls.push({ b, p3: b2t(p.cible), lvl: niveauDeZ(p.cible[2]) });
  });
}
const tmp = new V3();
function majPastilles() {
  const w = innerWidth, h = innerHeight;
  pastEls.forEach(({ b, p3, lvl }) => {
    tmp.copy(p3).project(cam);
    let vis = tmp.z < 1 && tmp.z > -1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05 && !fly;
    if (vis && mode === 'walk') vis = lvl === Wk.lvl && p3.distanceTo(cam.position) < 16 && p3.distanceTo(cam.position) > 1.2;
    if (vis && mode === 'orbit') vis = p3.distanceTo(cam.position) > 2.5;
    if (!vis) { if (!b._cache) { b.style.display = 'none'; b._cache = 1; } return; }
    if (b._cache) { b.style.display = ''; b._cache = 0; }
    b.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px, ${((1 - tmp.y) / 2 * h).toFixed(1)}px)`;
  });
}

// configurateur
function construireCfg() {
  const g = $('#cfgGroupes');
  for (const [el, def] of Object.entries(CFG)) {
    const d = document.createElement('div'); d.className = 'groupe'; d.innerHTML = `<h3>${def.titre}</h3><div class="choix"></div>`;
    for (const [id, nom, hex] of def.choix) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.el = el; b.dataset.ch = id; b.innerHTML = `<i style="background:${hex}"></i>${nom}`;
      b.setAttribute('aria-pressed', String(cfgSel[el] === id)); b.onclick = () => { cfgSel[el] = id; appliquerCfg(); }; d.lastChild.appendChild(b);
    }
    g.appendChild(d);
  }
  appliquerCfg();
}
function appliquerCfg() {
  for (const el of Object.keys(CFG)) for (const [ch, nodes] of Object.entries(cfgNoeuds[el])) for (const n of nodes) n.visible = cfgSel[el] === ch;
  cfgEl.querySelectorAll('button[data-el]').forEach((b) => b.setAttribute('aria-pressed', String(cfgSel[b.dataset.el] === b.dataset.ch)));
}
const PETIT = matchMedia('(max-width: 760px)');
function majCuisine() {
  const chip = $('#bCuisine');
  if (idxCuisine < 0 || mode !== 'walk' || fly) { chip.hidden = true; return; }
  const c = POINTS[idxCuisine].cible, d = Math.hypot(c[0] - Wk.X, c[1] - Wk.Y), ici = niveauDeZ(c[2]) === Wk.lvl;
  if (ici && d < 4.2) {
    if (cfgEl.hidden && !cfgIgnore && !PETIT.matches) ouvrirCfg();          // sur grand écran le panneau s'ouvre tout seul ; sur mobile, une pastille
    chip.hidden = !cfgEl.hidden || !fiche.hidden;
  } else { chip.hidden = true; if (!ici || d > 6) { cfgIgnore = false; if (!cfgEl.hidden) fermerCfg(); } }
}
$('#bCuisine').onclick = () => { ouvrirCfg(); };
// mini-plan
const svg = $('#svgPlan'); let planNiveau = 'rdc';
const PV = { x0: -1, x1: 15.2, y0: -3.6, y1: 7.8 };
const sx = (X) => X - PV.x0, sy = (Y) => PV.y1 - Y;
function dessinerPlan() {
  const l = planNiveau;
  let h = l === 'rdc' ? `<rect class="terrasse" x="${sx(0)}" y="${sy(-0.2)}" width="14.6" height="3.2" rx=".3"/>` : '';
  if (l === 'rdc') h += `<text x="${sx(1.1)}" y="${sy(-3)}" style="font-size:.5px;text-anchor:start">Terrasse</text>`;
  if (EAU && l === 'rdc') h += `<rect class="eau" x="${sx(EAU[0])}" y="${sy(EAU[3])}" width="${EAU[1] - EAU[0]}" height="${EAU[3] - EAU[2]}" rx=".2"/>`;
  if (l === 'etage') for (const { r } of RECTS.rdc) h += `<rect x="${sx(r[0])}" y="${sy(r[3])}" width="${r[1] - r[0]}" height="${r[3] - r[2]}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width=".05" stroke-dasharray=".2 .15"/>`;
  for (const [id, p] of Object.entries(S.pieces)) if (p.niveau === l) {
    p.rect.forEach((r) => { h += `<rect class="salle" data-id="${id}" x="${sx(r[0])}" y="${sy(r[3])}" width="${r[1] - r[0]}" height="${r[3] - r[2]}"/>`; });
    const gr = p.rect.slice().sort((a, b) => (b[1] - b[0]) * (b[3] - b[2]) - (a[1] - a[0]) * (a[3] - a[2]))[0], w = gr[1] - gr[0];
    const lib = (p.titre || id).split(',')[0];
    h += `<text x="${sx((gr[0] + gr[1]) / 2)}" y="${sy((gr[2] + gr[3]) / 2) + .2}" style="font-size:${clamp(w / (lib.length * .36), .3, .62).toFixed(2)}px">${lib}</text>`;
  }
  h += `<g id="moi"><circle r=".5" fill="rgba(10,132,255,.35)"/><path d="M0,-1.9 L.95,-.1 L-.95,-.1 Z" fill="rgba(10,132,255,.55)"/><circle r=".3" fill="#0a84ff" stroke="#fff" stroke-width=".1"/></g>`;
  svg.setAttribute('viewBox', `0 0 ${PV.x1 - PV.x0} ${PV.y1 - PV.y0}`); svg.innerHTML = h;
  moi = null; moiVu = '';
  $('#nRdc').classList.toggle('actif', l === 'rdc'); $('#nEtage').classList.toggle('actif', l === 'etage');
}
svg.addEventListener('click', (e) => {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(svg.getScreenCTM().inverse());
  allerPosition(planNiveau, q.x + PV.x0, PV.y1 - q.y);
});
$('#nRdc').onclick = () => changerNiveau('rdc'); $('#nEtage').onclick = () => changerNiveau('etage');
$('#bPlan').onclick = () => { const r = $('#plan').classList.toggle('reduit'); $('#bPlan').textContent = r ? '+' : '\u2212'; $('#bPlan').setAttribute('aria-expanded', String(!r)); };
let moi = null, moiVu = '';
function majPlan() {
  moi = moi || svg.querySelector('#moi'); if (!moi) return;
  if (mode === 'walk' && planNiveau !== Wk.lvl && !fly) { planNiveau = Wk.lvl; dessinerPlan(); moi = svg.querySelector('#moi'); }
  const X = pose.p.x, Y = -pose.p.z, haut = mode !== 'walk' ? 0.55 : 1;
  const s = `translate(${sx(X).toFixed(2)} ${sy(Y).toFixed(2)}) rotate(${(pose.yaw * 180 / Math.PI).toFixed(1)})`;
  if (s !== moiVu) { moi.setAttribute('transform', s); moi.style.opacity = haut; moiVu = s; }
}
const reperePlan = () => { moi = null; moiVu = ''; };
const dessinerPlanEtReinit = dessinerPlan;

let aideMode = '';
function majUI() {
  if (aideMode !== mode) {
    aideMode = mode; const a = $('#aide');
    a.textContent = mode === 'walk' ? (TACTILE ? 'Glisser pour regarder · toucher le sol pour avancer' : 'ZQSD / WASD ou flèches pour marcher · glisser pour regarder · cliquer le sol') : 'Glisser pour tourner · molette pour zoomer · cliquer une pastille';
    a.classList.remove('cache'); clearTimeout(majUI.t); majUI.t = setTimeout(() => a.classList.add('cache'), 7000);
  }
  $('#bEntrer').innerHTML = mode === 'walk' ? '<span class="long">Sortir de la maison</span><span class="court">Sortir</span>' : '<span class="long">Entrer dans la maison</span><span class="court">Entrer</span>';
  $('#bEntrer').classList.toggle('principal', mode !== 'walk');
  $('#bVue').hidden = mode === 'walk';
  if (mode !== 'walk') fermerCfg();
}

// heure / pluie
const curseur = $('#curseur'), lheure = $('#lheure');
function libHeure(h) { const H = Math.floor(h), M = Math.round((h - H) * 60); return M === 0 ? `${H} h` : M === 60 ? `${H + 1} h` : `${H} h ${String(M).padStart(2, '0')}`; }
curseur.min = HEURES.jour; curseur.max = HEURES.nuit; curseur.value = HEURES.jour;
curseur.addEventListener('input', () => { etat.heure = +curseur.value; lheure.textContent = libHeure(etat.heure); });
curseur.addEventListener('change', () => curseur.blur());
$('#bPluie').onclick = () => { etat.pluie = etat.pluie ? 0 : 1; $('#bPluie').setAttribute('aria-pressed', String(!!etat.pluie)); $('#bPluie').blur(); };

// ------------------------------------------------------------------ entrées : souris, tactile, clavier
const ptrs = new Map(); let pincement = 0;
const touches = new Set();
canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {} ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), bouge: 0 });
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pincement = Math.hypot(a.x - b.x, a.y - b.y); }
  $('#aide').classList.add('cache'); fermerListe();
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.bouge += Math.abs(dx) + Math.abs(dy);
  if (fly) return;
  if (ptrs.size === 2 && mode === 'orbit') {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pincement) O.dist = clamp(O.dist * pincement / d, 3, orbDef.max); pincement = d; return;
  }
  if (ptrs.size > 1) return;
  if (mode === 'orbit') { O.yaw -= dx * 0.0055; O.pitch = clamp(O.pitch - dy * 0.0042, -1.45, -0.02); }
  else { Wk.yaw -= dx * 0.0035; Wk.pitch = clamp(Wk.pitch + dy * 0.0035, -1.2, 1.2); }
});
function finPointeur(e) {
  const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); if (ptrs.size < 2) pincement = 0;
  if (e.type === 'pointerup' && p.bouge < 8 && performance.now() - p.t < 600 && mode === 'walk' && !fly) toucherSol(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', finPointeur); canvas.addEventListener('pointercancel', finPointeur);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault(); if (fly) return; $('#aide').classList.add('cache');
  if (mode === 'orbit') O.dist = clamp(O.dist * Math.exp(e.deltaY * 0.0012), 3, orbDef.max);
  else tenter(Math.sin(Wk.yaw) * -e.deltaY * 0.004, Math.cos(Wk.yaw) * -e.deltaY * 0.004);
}, { passive: false });
const touchesOn = new Set();
addEventListener('keydown', (e) => {
  if (e.target?.tagName === 'INPUT' && e.key !== 'Escape') return;
  const k = e.key.toLowerCase(); touchesOn.add(k);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k) && mode === 'walk') e.preventDefault();
  if (k === 'escape') { fermerFiche(); fermerListe(); }
});
addEventListener('keyup', (e) => touchesOn.delete(e.key.toLowerCase()));
addEventListener('blur', () => touchesOn.clear());
const rayon = new THREE.Raycaster(), ndc = new THREE.Vector2();
const marqueur = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.2, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, toneMapped: false }));
marqueur.rotation.x = -Math.PI / 2; marqueur.visible = false; marqueur.renderOrder = 950; scene.add(marqueur); let marqueurT = 0;
function toucherSol(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1); rayon.setFromCamera(ndc, cam);
  const z = zNiv(Wk.lvl), o = rayon.ray.origin, d = rayon.ray.direction; if (d.y > -0.01) return;
  const t = (z - o.y) / d.y, X = o.x + d.x * t, Y = -(o.z + d.z * t);
  if (t > 40) return; const p = plusProche(Wk.lvl, X, Y, 1.5); if (!p) return;
  Wk.goto = { X: p[0], Y: p[1] }; marqueur.position.set(p[0], z + 0.03, -p[1]); marqueur.visible = true; marqueurT = 1;
}
function tenter(dx, dy) {
  if (marchable(Wk.lvl, Wk.X + dx, Wk.Y)) Wk.X += dx; if (marchable(Wk.lvl, Wk.X, Wk.Y + dy)) Wk.Y += dy;
}
function majMarche(dt) {
  if (mode !== 'walk' || fly) return;
  const T = touchesOn; let av = 0, la = 0, tour = 0;
  if (T.has('z') || T.has('w') || T.has('arrowup')) av += 1; if (T.has('s') || T.has('arrowdown')) av -= 1;
  if (T.has('d')) la += 1; if (T.has('q') || T.has('a')) la -= 1;
  if (T.has('arrowright')) tour += 1; if (T.has('arrowleft')) tour -= 1;
  Wk.yaw += tour * 1.9 * dt;
  const v = (T.has('shift') ? 4.4 : 2.2) * dt; let mx = 0, my = 0;
  if (av || la) { Wk.goto = null; mx = (Math.sin(Wk.yaw) * av + Math.cos(Wk.yaw) * la) * v; my = (Math.cos(Wk.yaw) * av - Math.sin(Wk.yaw) * la) * v; }
  else if (Wk.goto) {
    const dx = Wk.goto.X - Wk.X, dy = Wk.goto.Y - Wk.Y, d = Math.hypot(dx, dy);
    if (d < 0.12) Wk.goto = null; else { const s = Math.min(d, 2.6 * dt); mx = dx / d * s; my = dy / d * s; const a = Wk.X, b = Wk.Y; tenter(mx, my); if (Math.hypot(Wk.X - a, Wk.Y - b) < s * 0.2) Wk.goto = null; mx = my = 0; }
  }
  if (mx || my) tenter(mx, my);
  if (marqueurT > 0) { marqueurT -= dt * 0.9; marqueur.visible = marqueurT > 0; marqueur.material.opacity = Math.max(marqueurT, 0); marqueur.scale.setScalar(1 + (1 - marqueurT) * 1.2); }
}

// ------------------------------------------------------------------ boucle
function redim() { const w = innerWidth, h = innerHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', redim); redim();
let t0 = performance.now(), derniere = t0, frames = 0, premiere = false;
const fps = { n: 0, t: t0, val: 60, bas: 0 };
function boucle(now) {
  requestAnimationFrame(boucle);
  const dt = Math.min(0.1, (now - derniere) / 1000); derniere = now;
  U.uTime.value = now / 1000;
  // fondus (lissage exponentiel)
  const k = 1 - Math.exp(-dt * 7);
  if (Math.abs(etat.heure - etat.heureC) > 1e-3) { etat.heureC += (etat.heure - etat.heureC) * k; dirtyAmb = true; } else if (etat.heureC !== etat.heure) { etat.heureC = etat.heure; dirtyAmb = true; }
  if (Math.abs(etat.pluie - etat.pluieC) > 1e-3) { etat.pluieC += (etat.pluie - etat.pluieC) * (1 - Math.exp(-dt * 2.5)); dirtyAmb = true; } else if (etat.pluieC !== etat.pluie) { etat.pluieC = etat.pluie; dirtyAmb = true; }
  if (dirtyAmb) appliquerAmbiance();
  majMarche(dt); majPose(dt);
  ciel.position.copy(cam.position); ciel.scale.setScalar(800);
  if (pluie.visible) {
    const dedans = mode === 'walk' && (dansRects(Wk.lvl, Wk.X, Wk.Y, 0.05) || (Wk.lvl === 'rdc' && dansRects('etage', Wk.X, Wk.Y, 0.3))), m = pluie.material.uniforms;
    const grand = mode === 'orbit' || fly;
    m.uSize.value = grand ? 70 : 24; m.uH.value = grand ? 18 : 10; m.uLen.value = grand ? 1.4 : .8;
    m.uC.value.set(grand ? O.target.x : cam.position.x, 0, grand ? O.target.z : cam.position.z);
    const cible = dedans ? 0 : 0.42 * etat.pluieC; m.uOp.value += (cible - m.uOp.value) * Math.min(1, dt * 6);
  }
  majPlan(); majCuisine();
  cam.updateMatrixWorld(); majPastilles();
  R.render(scene, cam);
  frames++;
  // résolution adaptative : si ça rame deux secondes de suite, on baisse un peu le pixelRatio
  fps.n++; if (now - fps.t >= 1000) {
    fps.val = fps.n * 1000 / (now - fps.t); fps.n = 0; fps.t = now;
    if (fps.val < 42) fps.bas++; else fps.bas = 0;
    if (fps.bas >= 2 && PR > 0.8 && frames > 400) { PR = Math.max(0.8, PR - 0.25); R.setPixelRatio(PR); redim(); fps.bas = 0; }
  }
  if (!premiere && frames > 2 && fini) { premiere = true; $('#chargement').classList.add('fin'); setTimeout(() => $('#chargement').remove(), 900); requestAnimationFrame(() => { window.pret = true; }); }
}
let fini = false;

// ------------------------------------------------------------------ démarrage
(async () => {
  try {
    await chargerDecor();
    puces(); construireCfg(); pastilles(); dessinerPlan(); majUI();
    const p0 = poseOrbite(O); Object.assign(pose, p0);
    const sc = $('#chargement .titre'); if (mode3d === 'maquette') sc.textContent = 'Maquette de secours (en attendant le modèle cuit)';
    if (Q.get('entrer') === '1') { const d = S.marche?.depart || [7, -4, 0]; fixerModeMarche('rdc', d[0], d[1], 0); }
    appliquerAmbiance(); fini = true;
    requestAnimationFrame(boucle);
    setTimeout(() => $('#aide').classList.add('cache'), 9000);
    chargerAutres();
  } catch (e) {
    console.error(e); msgEl.textContent = 'Erreur de chargement : ' + (e.message || e);
  }
})();
// aide aux captures / tests
window.visite = {
  S, bilan, scene, cam, R, O, get mode() { return mode; }, get mode3d() { return mode3d; }, get fps() { return fps.val; }, get octets() { return octets; }, get pr() { return PR; },
  point: (i) => allerPoint(i), piece: (id) => allerPiece(id), entrer, sortir, vue: vueEnsemble,
  heure: (h) => { etat.heure = h; curseur.value = h; lheure.textContent = libHeure(h); }, pluie: (b) => { etat.pluie = b ? 1 : 0; $('#bPluie').setAttribute('aria-pressed', String(!!b)); },
  instant: () => { etat.heureC = etat.heure; etat.pluieC = etat.pluie; dirtyAmb = true; },
  orbite: (yaw, pitch, dist, cible) => { if (cible) O.target.copy(b2t(cible)); if (yaw != null) O.yaw = yaw; if (pitch != null) O.pitch = pitch; if (dist != null) O.dist = dist; },
  marcher: (lvl, X, Y, yawDeg, pitch = 0) => { fly = null; fixerModeMarche(lvl, X, Y, yawDeg * Math.PI / 180, pitch); },
  enVol: () => !!fly, etat: () => ({ mode, pose: { x: pose.p.x, y: pose.p.y, z: pose.p.z, yaw: pose.yaw }, walk: { ...Wk }, w: [...W4] }),
};
