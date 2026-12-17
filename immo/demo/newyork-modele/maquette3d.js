// Maquette 3D (modele Blender, lumiere cuite) pour visite3d.html : charge le glb de scene.json ("glb"), pose la lightmap (2e jeu d'UV), bouton jour / soir.
// Grandes surfaces : lightmap (UV 2). Petits objets : lumiere cuite PAR SOMMETS (COLOR_0 = jour, COLOR_1 = soir) -> MeshBasicMaterial albedo x couleur de sommet x intensite/PI.
// "fichier_m" (glb plus leger, textures 1024) est pris sur telephone s'il existe.
// scene.json : "glb": { "fichier", "lm": { "jour", "soir", "jour_m", "soir_m" }, "intensite": { "jour", "soir" }, "expo": { "jour", "soir" },
//                       "fond": { "jour", "soir" }, "fond_rot", "fond_force", "echelle", "dx", "dz" }
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export function chargerMaquette({ scene, rendu, S, lieu, tactile, progres }) {
  const G = S.glb, tl = new THREE.TextureLoader(), cache = {};
  rendu.toneMapping = THREE.AgXToneMapping;
  const lm = (nom) => cache[nom] ??= tl.loadAsync(lieu + G.lm[nom + (tactile && G.lm[nom + '_m'] ? '_m' : '')]).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1; t.anisotropy = 4; return t; });
  const fond = (nom) => cache['f' + nom] ??= tl.loadAsync(lieu + G.fond[nom]).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t; });
  const matieres = new Set(), lumieres = [], sommets = [], uMix = { value: 0 }, copies = new Map();
  let ambiance = '';
  // materiau "sommets" : meme albedo que l'original, lumiere = couleur de sommet (colorB = l'autre ambiance, mixte par uMix : 0 jour, 1 soir)
  function matSommets(src) {
    let m = copies.get(src); if (m) return m;
    m = new THREE.MeshBasicMaterial({ map: src.map, alphaMap: src.alphaMap, alphaTest: src.alphaTest, side: src.side, vertexColors: true, name: src.name });
    m.userData.base = src.color.clone();
    m.onBeforeCompile = sh => {
      sh.uniforms.uMix = uMix;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 colorB; uniform float uMix;')
        .replace('#include <color_vertex>', '#if defined( USE_COLOR_ALPHA )\nvColor = vec4(mix(color.rgb, colorB.rgb, uMix), 1.0);\n#elif defined( USE_COLOR )\nvColor = mix(color.rgb, colorB.rgb, uMix);\n#endif');
    };
    copies.set(src, m); return m;
  }
  async function regler(nom) {
    ambiance = nom;
    const [carte, ciel] = await Promise.all([lm(nom), fond(nom)]);
    if (ambiance !== nom) return;
    for (const m of matieres) { m.lightMap = carte; m.lightMapIntensity = G.intensite[nom]; m.needsUpdate = true; }
    for (const m of copies.values()) m.color.copy(m.userData.base).multiplyScalar(G.intensite[nom] / Math.PI);
    uMix.value = nom === 'soir' ? 1 : 0;
    for (const m of lumieres) m.color.setRGB(...(nom === 'soir' ? [3.2, 2.3, 1.4] : [.9, .88, .82]));
    rendu.toneMappingExposure = G.expo[nom];
    scene.background = ciel; scene.backgroundRotation.y = G.fond_rot ?? 0; scene.backgroundIntensity = G.fond_force?.[nom] ?? 1;
    if (bouton) bouton.textContent = nom === 'soir' ? 'Jour' : 'Soir';
  }
  let bouton = null;
  const initialized = new Promise((ok, ko) => {
    const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
    L.load(lieu + (tactile && G.fichier_m ? G.fichier_m : G.fichier), async g => {
      const racine = g.scene;
      racine.traverse(o => {
        if (!o.isMesh) return;
        if (o.name.startsWith('lum_')) { const m = new THREE.MeshBasicMaterial(); o.material = m; lumieres.push(m); return; }
        const g = o.geometry;
        if (g.attributes.color && g.attributes.color_1) {   // petit objet : lumiere par sommets
          g.setAttribute('colorB', g.attributes.color_1); g.deleteAttribute('color_1');
          o.material = matSommets(o.material); return;
        }
        const m = o.material; m.metalness = 0; m.roughness = 1; m.envMap = null;
        if (m.map) { m.map.anisotropy = 8; if (m.alphaTest === 0 && m.map.format === THREE.RGBAFormat && m.name.length) { /* feuillage : alpha en decoupe */ } }
        if (m.transparent) { m.transparent = false; m.alphaTest = .5; m.depthWrite = true; }
        matieres.add(m);
      });
      racine.scale.setScalar(G.echelle ?? 1); racine.position.set(G.dx ?? 0, S.sol, G.dz ?? 0);
      scene.add(racine);
      bouton = document.createElement('button'); bouton.id = 'ambiance'; bouton.textContent = 'Soir';
      document.querySelector('.boutons')?.prepend(bouton);
      bouton.onclick = () => regler(ambiance === 'soir' ? 'jour' : 'soir');
      await regler(new URLSearchParams(location.search).get('ambiance') === 'soir' ? 'soir' : 'jour');
      ok();
    }, e => progres?.(e), ko);
  });
  return { initialized, regler };
}
