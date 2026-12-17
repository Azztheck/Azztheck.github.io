/* Tableau des projets Noé + Alexis.
   La page ne contient aucune donnée : elle lit les dépôts privés par l'API GitHub avec le jeton de chacun (gardé dans son navigateur),
   seulement quand elle est ouverte (ouverture, retour sur l'onglet, bouton). Cocher / prendre / ajouter = un vrai commit sur main. */

const PROJETS = [
  {id:'sites', n:1, nom:'Sites web', repo:'Azztheck/sites-web', col:'#9EE6FF', sub:'Sites vitrines + maintenance pour petites entreprises'},
  {id:'immo', n:2, nom:'Immo 3D', repo:'Azztheck/immo-3d', col:'#FFBA5C', sub:'Visites 360° et 3D pour agences immo'},
  {id:'ticketing', n:3, nom:'Ticketing', repo:'Azztheck/ticketing', col:'#7EE787', sub:'IA pour les tickets support IT'},
];
const FILES = ['TODO.md','PLAN.md','DECISIONS.md','etat/noe.md','etat/alexis.md','JOURNAL.md'];
const NOMS = {N:'Noé', A:'Alexis'};
const LOGINS = {Azztheck:'N', 'hades-x':'A'};
const TABS = [['todo','To-do'],['plan','Plan'],['docs','Docs'],['dec','Décisions'],['etat','Où on en est'],['journal','Journal']];
const DOCS = new Map(); // sha -> texte (chargé à la demande)

const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let CFG = ls('tab-cfg', {});
let CACHE = ls('tab-cache', {});
let SEEN = ls('tab-seen', 0);
const save = () => { localStorage.setItem('tab-cache', JSON.stringify(CACHE)); localStorage.setItem('tab-cfg', JSON.stringify(CFG)); };
const P = id => PROJETS.find(p => p.id === id);

/* ======================= GitHub ======================= */
async function api(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, {...opt, cache:'no-store', headers:{
    Authorization:'Bearer ' + CFG.token, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28',
    ...(opt.body ? {'Content-Type':'application/json'} : {})}});
  if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
const dec64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
const enc64 = s => { const by = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(bin); };
async function getFile(repo, path) {
  try { const j = await api(`/repos/${repo}/contents/${path}?ref=main`); return {text:dec64(j.content), sha:j.sha}; }
  catch (e) { if (e.status === 404) return null; throw e; }
}

/* ======================= synchro (seulement quand la page est ouverte) ======================= */
let syncing = false, lastSync = 0, PROBLEMES = [];
async function sync(force = false) {
  if (syncing || !CFG.token) return;
  if (!force && Date.now() - lastSync < 15000) return;
  syncing = true; setSync('busy', 'Mise à jour…');
  let maj = 0, rendre = false;
  try {
    const res = await Promise.allSettled(PROJETS.map(async p => {
      const commits = await api(`/repos/${p.repo}/commits?sha=main&per_page=20`);
      const c = CACHE[p.id] || (CACHE[p.id] = {files:{}});
      c.commits = commits.map(x => ({sha:x.sha, msg:x.commit.message.split('\n')[0], who:x.author?.login || x.commit.author.name, date:x.commit.author.date}));
      const head = commits[0]?.sha;
      if (head !== c.head || !c.docs) {
        const fs = await Promise.all(FILES.map(f => getFile(p.repo, f)));
        let diff = false;
        FILES.forEach((f, i) => { if ((c.files[f]?.text ?? null) !== (fs[i]?.text ?? null)) diff = true; c.files[f] = fs[i]; });
        const tr = await api(`/repos/${p.repo}/git/trees/${head}?recursive=1`);
        const docs = tr.tree.filter(x => x.type === 'blob' && /\.md$/i.test(x.path)).map(x => ({path:x.path, sha:x.sha, size:x.size}));
        if (JSON.stringify(docs) !== JSON.stringify(c.docs || [])) diff = true;
        c.docs = docs;
        if (diff) { rendre = true; if (c.head) maj++; }
        c.head = head;
      }
    }));
    save(); lastSync = Date.now();
    const ko = PROJETS.map((p, i) => [p, res[i]]).filter(([, r]) => r.status === 'rejected');
    if (ko.some(([, r]) => r.reason?.status === 401)) throw ko.find(([, r]) => r.reason?.status === 401)[1].reason;
    PROBLEMES = ko.map(([p, r]) => [p, r.reason?.status === 404 || r.reason?.status === 403 ? 'ton jeton n\'a pas accès à ce dépôt' : r.reason?.message || 'erreur']);
    if (ko.length) { setSync('err', `${PROJETS.length - ko.length}/${PROJETS.length} projets à jour`); toast(ko.map(([p]) => p.nom).join(', ') + ' : ' + PROBLEMES[0][1], true); rendre = true; }
    else setSync('ok', 'À jour · ' + hhmm(new Date()));
    if (maj) toast(maj + ' projet' + (maj > 1 ? 's' : '') + ' mis à jour');
    majNav();
    if (!$('#main').children.length) render(true); else if (rendre) render(false);
  } catch (e) {
    if (e.status === 401) { setSync('err', 'Jeton refusé'); toast('Jeton refusé par GitHub : change-le en bas à gauche', true); }
    else setSync('err', navigator.onLine ? 'Erreur GitHub' : 'Hors ligne');
    console.error(e);
  } finally { syncing = false; }
}
function setSync(st, t) { const s = $('#sync'); s.classList.toggle('busy', st === 'busy'); s.classList.toggle('err', st === 'err'); $('#synct').textContent = t; }
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
window.addEventListener('focus', () => sync());

/* ======================= lecture des fichiers ======================= */
const fileText = (p, f) => CACHE[p.id]?.files?.[f]?.text ?? null;

function parseTask(s, body, raw) {
  const st = s === ' ' ? 'todo' : s === '~' ? 'doing' : 'done';
  let txt = body, who = [], note = '';
  const g = body.match(/\s*\(([^()]*)\)\s*$/);
  if (g && /^\s*[NA]\b/.test(g[1])) {
    txt = body.slice(0, g.index);
    who = [...new Set(g[1].match(/\b[NA]\b/g) || [])];
    const m = g[1].match(/^\s*[NA](?:\s*[+&]\s*[NA])*\s*(?:,\s*(.*))?$/);
    note = m ? (m[1] || '') : g[1];
  }
  return {st, txt:txt.trim(), who, note, raw};
}
function parseTodo(text) {
  const out = {intro:[], secs:[]}; let cur = null;
  (text || '').split('\n').forEach(l => {
    if (/^# /.test(l)) return;
    if (/^## /.test(l)) { cur = {name:l.slice(3).trim(), tasks:[], notes:[]}; out.secs.push(cur); return; }
    const m = l.match(/^\s*[-*] \[( |x|X|~)\]\s*(.*)$/);
    if (m) { if (!cur) { cur = {name:'', tasks:[], notes:[]}; out.secs.push(cur); } const t = parseTask(m[1], m[2], l); t.sec = cur.name; cur.tasks.push(t); return; }
    if (/^\s*`\[ \]` à faire/.test(l)) return;
    if (l.trim()) (cur ? cur.notes : out.intro).push(l);
  });
  return out;
}
const estCommun = s => /^commun/i.test(s.name);
function todos(p) { return parseTodo(fileText(p, 'TODO.md')); }
function tachesProjet(p) { return todos(p).secs.filter(s => !estCommun(s)).flatMap(s => s.tasks); }
function tachesCommun() { const p = P('ticketing'); return todos(p).secs.filter(estCommun).flatMap(s => s.tasks); }
function aTrancher(p) {
  const t = fileText(p, 'DECISIONS.md'); if (!t) return [];
  const sec = t.split(/^## /m).find(s => /^à trancher/i.test(s)); if (!sec) return [];
  return sec.split('\n').slice(1).filter(l => /^\s*- /.test(l) && !/^\s*- Réglé/i.test(l)).map(l => l.replace(/^\s*- /, ''));
}
function stats(ts) { return {tot:ts.length, done:ts.filter(t => t.st === 'done').length, doing:ts.filter(t => t.st === 'doing').length}; }

/* ======================= petit markdown ======================= */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function inl(s) {
  const codes = [];
  let h = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
       .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
       .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">lien</a>');
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + codes[i] + '</code>');
}
function md(text) {
  const L = (text || '').split('\n'); let h = '', list = null, para = [];
  const flushP = () => { if (para.length) { h += '<p>' + para.map(inl).join('<br>') + '</p>'; para = []; } };
  const flushL = () => { if (list) { h += `</${list}>`; list = null; } };
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (/^\|/.test(l.trim())) { flushP(); flushL();
      const rows = []; while (i < L.length && /^\|/.test(L[i].trim())) rows.push(L[i++].trim()); i--;
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      h += '<table>' + rows.filter(r => !/^\|[\s\-:|]+\|$/.test(r)).map((r, j) => '<tr>' + cells(r).map(c => j ? `<td>${inl(c)}</td>` : `<th>${inl(c)}</th>`).join('') + '</tr>').join('') + '</table>';
      continue; }
    let m;
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flushP(); flushL(); h += '<hr>'; continue; }
    if ((m = l.match(/^(#{1,3}) (.*)/))) { flushP(); flushL(); h += `<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`; continue; }
    if ((m = l.match(/^(\s*)(?:[-*]|(\d+)\.) (.*)/))) { flushP(); const t = m[2] ? 'ol' : 'ul';
      if (list !== t) { flushL(); h += `<${t}>`; list = t; }
      h += `<li${m[1].length >= 2 ? ' style="margin-left:18px"' : ''}>${inl(m[3])}</li>`; continue; }
    if (!l.trim()) { flushP(); flushL(); continue; }
    flushL(); para.push(l);
  }
  flushP(); flushL(); return h;
}

/* ======================= rendu ======================= */
let V = {v:'accueil'};
const TASKS = new Map(); let tk = 0;
const OPEN = new Set(ls('tab-open', []));

function taskRow(p, t, showProj = false) {
  const k = 't' + (tk++); TASKS.set(k, {p, t});
  const chips = t.who.map(w => `<span class="chip ${w}">${NOMS[w]}</span>`).join('');
  const act = t.st === 'todo' ? `<button class="ib" data-a="prendre" title="Je m'en occupe : passe en cours">Prendre</button>`
            : t.st === 'doing' ? `<button class="ib" data-a="lacher" title="Remettre à faire">Lâcher</button>` : '';
  return `<div class="task ${t.st}" data-k="${k}">
    <button class="ck ${t.st}" data-a="cocher" title="${t.st === 'done' ? 'Rouvrir' : 'Marquer comme fait'}"></button>
    <div class="tt"><span>${inl(t.txt)}</span>${t.note ? `<span class="note">${inl(t.note)}</span>` : ''}${showProj ? `<span class="note">${esc(p.nom)}${t.sec && !estCommun({name:t.sec}) ? ' · ' + esc(t.sec) : ''}</span>` : ''}</div>
    <div class="tr">${t.st === 'doing' ? '<span class="pill">en cours</span>' : ''}${chips}
      <span class="acts">${act}<button class="ib" data-a="modifier" title="Modifier le texte">✎</button><button class="ib" data-a="suppr" title="Supprimer">✕</button></span></div>
  </div>`;
}
function addRow(p, sec) {
  return `<div class="add lg light" data-p="${p.id}" data-sec="${esc(sec)}"><input placeholder="Ajouter une tâche…" maxlength="300">
    <select title="Qui"><option value="${CFG.moi}">${NOMS[CFG.moi]}</option><option value="${CFG.moi === 'N' ? 'A' : 'N'}">${NOMS[CFG.moi === 'N' ? 'A' : 'N']}</option><option value="N+A">Les deux</option></select>
    <button class="btn blue" data-a="ajouter">Ajouter</button></div>`;
}
const ordre = {doing:0, todo:1, done:2};
const prochaines = ts => ts.filter(t => t.st !== 'done').sort((a, b) => ordre[a.st] - ordre[b.st]);

function vAccueil() {
  const all = PROJETS.flatMap(tachesProjet).concat(tachesCommun());
  const ouvertes = all.filter(t => t.st !== 'done');
  const trancher = PROJETS.flatMap(p => aTrancher(p).map(x => [p, x]));
  const appel = ouvertes.find(t => /\bappel\b/i.test(t.txt) && /\*\*/.test(t.txt));
  const appelTxt = appel ? appel.txt.match(/\*\*([^*]+)\*\*/)[1] : '—';
  let h = `<div class="kpis">
    <div class="kpi lg big-glass"><div class="k">À faire</div><div class="v">${ouvertes.length}</div><div class="s">sur les trois projets + commun</div></div>
    <div class="kpi lg big-glass"><div class="k">En cours</div><div class="v">${all.filter(t => t.st === 'doing').length}</div><div class="s">${all.filter(t => t.st === 'done').length} déjà faites</div></div>
    <div class="kpi lg big-glass"><div class="k">À trancher</div><div class="v">${trancher.length}</div><div class="s">décisions qui attendent</div></div>
    <div class="kpi lg big-glass"><div class="k">Prochain appel</div><div class="v t">${inl(appelTxt)}</div><div class="s">${appel ? 'dans la to-do commune' : 'rien de prévu'}</div></div>
  </div><div class="grid3">`;
  for (const p of PROJETS) {
    const ts = tachesProjet(p), s = stats(ts), pct = s.tot ? s.done / s.tot * 100 : 0;
    // toutes les tâches ouvertes, groupées par partie de la to-do (en cours d'abord)
    const secs = todos(p).secs.filter(x => !estCommun(x)).map(x => ({name:x.name, ts:prochaines(x.tasks)})).filter(x => x.ts.length);
    h += `<div class="card lg big-glass pc" style="--pcol:${p.col}">
      <h3><span class="n">${p.n}</span>${esc(p.nom)}<a class="mini" href="#p/${p.id}/plan" title="Plan détaillé">Plan</a><a class="mini" href="#p/${p.id}/docs" title="Documents">Docs ${(CACHE[p.id]?.docs || []).length}</a></h3>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="barl"><span>${s.tot - s.done} à faire · ${s.done}/${s.tot} faites</span><span>${s.doing ? s.doing + ' en cours' : ''}</span></div>
      ${secs.length ? secs.map(x => `${x.name ? `<div class="ssec">${inl(x.name)}</div>` : ''}<div class="tasks">${x.ts.map(t => taskRow(p, t)).join('')}</div>`).join('') : '<div class="empty">Rien à faire 🎉</div>'}
    </div>`;
  }
  h += `</div><div class="grid3">`;
  const com = tachesCommun(), tp = P('ticketing');
  h += `<div class="card lg big-glass"><div class="k">Commun aux trois · ${prochaines(com).length} à faire</div><div class="tasks">${prochaines(com).map(t => taskRow(tp, t)).join('') || '<div class="empty">Rien en commun à faire</div>'}</div></div>`;
  h += `<div class="card lg big-glass"><div class="k">À trancher ensemble · ${trancher.length}</div>${trancher.map(([p, x]) => `<div class="atr"><span class="chip pr" style="background:${p.col};color:#06247a">${esc(p.nom)}</span> ${inl(x)}</div>`).join('') || '<div class="empty">Rien à trancher</div>'}</div>`;
  h += `<div class="card lg big-glass"><div class="k" style="margin-bottom:6px">Derniers changements</div>${evs(8)}<div style="margin-top:10px"><a class="btn lg int light" href="#activite">Tout voir</a></div></div></div>`;
  return h;
}
function evs(n) {
  const all = PROJETS.flatMap(p => (CACHE[p.id]?.commits || []).map(c => ({...c, p}))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);
  return all.map(c => `<div class="ev ${Date.parse(c.date) > SEEN ? 'new' : ''}" style="--pcol:${c.p.col}"><i></i>
    <div class="m">${inl(c.msg)}<span class="note" style="color:var(--l2);font-size:12px;display:block;font-weight:400">${esc(c.p.nom)} · ${esc(c.who)}</span></div>
    <div class="w"><a href="https://github.com/${c.p.repo}/commit/${c.sha}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">${rel(c.date)}</a></div></div>`).join('') || '<div class="empty">Pas encore chargé</div>';
}
function vActivite() { const h = `<div class="card lg big-glass">${evs(60)}</div>`; return h; }
function vMoi() {
  const me = CFG.moi; let h = '';
  const groupes = PROJETS.map(p => [p, tachesProjet(p)]).concat([[P('ticketing'), tachesCommun(), 'Commun aux trois']]);
  let n = 0;
  for (const [p, ts, titre] of groupes) {
    const mine = prochaines(ts.filter(t => t.who.includes(me))); if (!mine.length) continue; n += mine.length;
    h += `<div class="card lg big-glass" style="--pcol:${p.col}"><div class="k">${esc(titre || p.n + ' · ' + p.nom)} · ${mine.length}</div><div class="tasks">${mine.map(t => taskRow(p, t)).join('')}</div></div>`;
  }
  return (n ? `<p class="intro">Les tâches où il y a ton nom (${NOMS[me]}), en cours d'abord. Tu peux changer de personne en bas à gauche.</p>` : '') + (h || `<div class="card lg big-glass"><div class="empty">Aucune tâche pour ${NOMS[me]} 🎉</div></div>`);
}
function vProjet(p, tab) {
  let h = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div class="tabs lg int">${TABS.map(([id, t]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
    <a class="btn lg int light" style="margin-bottom:14px" href="https://github.com/${p.repo}" target="_blank" rel="noopener">GitHub ↗</a></div>`;
  if (tab === 'todo') {
    const td = todos(p);
    if (td.intro.length) h += `<div class="intro">${td.intro.map(inl).join('<br>')}</div>`;
    for (const s of td.secs) {
      const st = stats(s.tasks);
      h += `<div class="card lg big-glass" style="--pcol:${p.col}"><div class="tsec"><div class="k"><span>${s.name ? inl(s.name) : 'Pour commencer'}</span><span>${s.tasks.length ? st.done + '/' + st.tot : ''}</span></div>
        ${s.notes.length ? `<div class="tnote md">${md(s.notes.join('\n'))}</div>` : ''}
        <div class="tasks">${s.tasks.map(t => taskRow(p, t)).join('')}</div>${s.tasks.length || !s.notes.length ? addRow(p, s.name) : ''}</div></div>`;
    }
    if (!td.secs.length) h += `<div class="card lg big-glass"><div class="empty">Pas encore de TODO.md dans ce dépôt.</div></div>`;
  }
  if (tab === 'plan') h += vPlan(p);
  if (tab === 'docs') h += vDocs(p);
  if (tab === 'dec') h += vDec(p);
  if (tab === 'etat') h += `<div class="grid2">${['noe', 'alexis'].map(w => `<div class="card lg big-glass md"><div class="k" style="margin-bottom:8px">${w === 'noe' ? 'Noé' : 'Alexis'}</div>${md(fileText(p, `etat/${w}.md`)?.replace(/^# .*\n/, '') || '_Rien encore._')}</div>`).join('')}</div>`;
  if (tab === 'journal') {
    const L = (fileText(p, 'JOURNAL.md') || '').split('\n').filter(l => /^\s*- /.test(l)).reverse();
    h += `<div class="card lg big-glass">${L.map(l => { const m = l.replace(/^\s*- /, '').match(/^(\d{1,2}\/\d{1,2})\s+(.*)$/);
      return `<div class="dec"><span class="d">${m ? m[1] : ''}</span><span>${inl(m ? m[2] : l.replace(/^\s*- /, ''))}</span></div>`; }).join('') || '<div class="empty">Journal vide</div>'}</div>`;
  }
  return h;
}
const NOM_DOSSIER = {'':'À la racine', a_voir:'Docs à jour (a_voir)', transcriptions:'Transcriptions des appels', import:'Travail importé', etat:'Où en est chacun', lab:'Lab', outils:'Outils'};
const prettyNom = f => f.split('/').pop().replace(/\.md$/i, '').replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase());
function trouverDoc(p, chemin) {
  let q = P(p.id); chemin = chemin.replace(/^\.?\//, '');
  const m = chemin.match(/^(projet-alexis|ticketing|sites-web|sites-clients|immo-3d|visites360)\/(.*)$/);
  if (m) { q = P({'projet-alexis':'ticketing', ticketing:'ticketing', 'sites-web':'sites', 'sites-clients':'sites', 'immo-3d':'immo', visites360:'immo'}[m[1]]); chemin = m[2]; }
  const docs = CACHE[q.id]?.docs || [];
  const d = docs.find(x => x.path === chemin) || (docs.filter(x => x.path.endsWith('/' + chemin)).length === 1 ? docs.find(x => x.path.endsWith('/' + chemin)) : null);
  return d ? [q, d] : null;
}
function lierDocs(html, p) {
  return html.replace(/<code>([^<]+?\.md)<\/code>/g, (all, c) => { const t = trouverDoc(p, c); return t ? `<a class="doclink" href="#p/${t[0].id}/docs/${encodeURIComponent(t[1].path)}"><code>${c}</code></a>` : all; });
}
function vDocs(p) {
  const docs = CACHE[p.id]?.docs || [];
  if (V.doc) {
    const d = docs.find(x => x.path === V.doc);
    if (!d) return `<div class="card lg big-glass"><div class="empty">Ce doc n'existe plus dans le dépôt.</div></div>`;
    const t = DOCS.get(d.sha);
    if (t == null) { chargerDoc(p, d); return `<div class="card lg big-glass"><div class="empty">Chargement de ${esc(d.path)}…</div></div>`; }
    return `<div style="margin-bottom:12px"><a class="btn lg int light" href="#p/${p.id}/docs">← Tous les docs</a> <a class="btn lg int light" href="https://github.com/${p.repo}/blob/main/${d.path}" target="_blank" rel="noopener">Sur GitHub ↗</a> <span class="small">${esc(d.path)} · ${Math.max(1, Math.round(d.size / 1024))} Ko</span></div>
      <div class="card lg big-glass md doc">${md(t)}</div>`;
  }
  if (!docs.length) return `<div class="card lg big-glass"><div class="empty">Pas encore chargé : clique sur « À jour » en haut à droite.</div></div>`;
  const groupes = {};
  docs.forEach(d => { const dir = d.path.includes('/') ? d.path.split('/')[0] : ''; (groupes[dir] = groupes[dir] || []).push(d); });
  const ordreD = ['a_voir', 'transcriptions', '', 'import', 'etat'];
  const cles = Object.keys(groupes).sort((a, b) => ((ordreD.indexOf(a) + 1) || 99) - ((ordreD.indexOf(b) + 1) || 99) || a.localeCompare(b));
  return `<p class="intro">Tous les documents du dépôt (${docs.length}). Clique pour lire.</p>` + cles.map(k => `<div class="card lg big-glass"><div class="k" style="margin-bottom:6px">${esc(NOM_DOSSIER[k] ?? k)} · ${groupes[k].length}</div>
    <div class="docs">${groupes[k].sort((a, b) => k === 'transcriptions' ? b.path.localeCompare(a.path) : a.path.localeCompare(b.path)).map(d => `<a class="docl" href="#p/${p.id}/docs/${encodeURIComponent(d.path)}"><span>📄</span><span><b>${esc(prettyNom(d.path))}</b><small>${esc(d.path)}</small></span><small>${Math.max(1, Math.round(d.size / 1024))} Ko</small></a>`).join('')}</div></div>`).join('');
}
async function chargerDoc(p, d) {
  try { const j = await api(`/repos/${p.repo}/git/blobs/${d.sha}`); DOCS.set(d.sha, dec64(j.content)); }
  catch (e) { DOCS.set(d.sha, '_Impossible de charger ce doc : ' + e.message + '_'); }
  if (V.v === 'projet' && V.doc === d.path) render(false);
}
function vPlan(p) {
  const t = fileText(p, 'PLAN.md');
  if (!t) return `<div class="card lg big-glass"><div class="empty">Pas encore de PLAN.md dans ce dépôt.</div></div>`;
  const parts = t.split(/^## /m); const head = parts.shift();
  const titre = (head.match(/^# (.*)$/m) || [, p.nom])[1], intro = head.replace(/^# .*$/m, '').trim();
  let h = `<div class="card lg big-glass md"><h1>${inl(titre)}</h1>${intro ? `<div class="intro" style="margin:0">${md(intro)}</div>` : ''}
    <div style="margin-top:12px"><button class="btn lg int light" data-a="tout">Tout déplier</button></div></div>`;
  for (const part of parts) {
    const nl = part.indexOf('\n'), nom = part.slice(0, nl < 0 ? undefined : nl).trim(), body = nl < 0 ? '' : part.slice(nl + 1);
    const lines = body.split('\n');
    if (!lines.some(l => /^\*\*\d+\.\s/.test(l))) { h += `<div class="card lg big-glass md"><h2 style="margin-top:0">${inl(nom)}</h2>${md(body)}</div>`; continue; }
    h += `<h2 style="margin:22px 6px 10px;font:700 17px/22px -apple-system,'SF Pro Display','Segoe UI Variable Display',sans-serif">${inl(nom)}</h2>`;
    let pre = [], steps = [], cur = null;
    for (const l of lines) {
      const m = l.match(/^\*\*(\d+)\.\s+(.+?)\*\*\s*$/);
      if (m) { cur = {n:m[1], t:m[2], b:[]}; steps.push(cur); continue; }
      (cur ? cur.b : pre).push(l);
    }
    if (pre.join('').trim()) h += `<div class="card lg big-glass md">${md(pre.join('\n'))}</div>`;
    for (const s of steps) {
      const g = s.t.match(/\s*\(([^()]*)\)\s*$/), tt = g ? s.t.slice(0, g.index) : s.t;
      const id = p.id + '-' + s.n;
      const fin = s.b.filter(l => /Fini quand\s*:/i.test(l)), reste = s.b.filter(l => !/Fini quand\s*:/i.test(l));
      h += `<details class="step lg light" data-id="${id}" ${OPEN.has(id) ? 'open' : ''}><summary><span class="num">${s.n}</span><span class="st">${inl(tt)}</span>
        <span class="tr">${g ? `<span class="chip pr">${esc(g[1])}</span>` : ''}</span><span class="chev">›</span></summary>
        <div class="body md">${md(reste.join('\n'))}${fin.map(l => `<div class="fin"><b>Fini quand :</b> ${inl(l.replace(/^\s*-\s*Fini quand\s*:\s*/i, ''))}</div>`).join('')}</div></details>`;
    }
  }
  return h;
}
function vDec(p) {
  const t = fileText(p, 'DECISIONS.md');
  if (!t) return `<div class="card lg big-glass"><div class="empty">Pas encore de DECISIONS.md.</div></div>`;
  const secs = t.split(/^## /m).slice(1).map(s => { const nl = s.indexOf('\n'); return {nom:s.slice(0, nl).trim(), b:s.slice(nl + 1)}; });
  secs.sort((a, b) => (/^à trancher/i.test(b.nom) ? 1 : 0) - (/^à trancher/i.test(a.nom) ? 1 : 0));
  return secs.map(s => {
    const items = s.b.split('\n').filter(l => /^\s*- /.test(l)).map(l => l.replace(/^\s*- /, ''));
    if (/^à trancher/i.test(s.nom)) return `<div class="card lg big-glass"><div class="k" style="margin-bottom:6px">${inl(s.nom)}</div>${items.map(x => `<div class="atr">${inl(x)}</div>`).join('') || '<div class="empty">Rien</div>'}</div>`;
    return `<div class="card lg big-glass"><div class="k" style="margin-bottom:6px">${inl(s.nom)}</div>${items.map(x => {
      const m = x.match(/^(\d{1,2}\/\d{1,2})\s*·\s*(.*?)(\s*\(([^()]*)\))?$/);
      return m ? `<div class="dec"><span class="d">${m[1]}</span><span>${inl(m[2])}${m[4] ? ` <span class="src">· ${esc(m[4])}</span>` : ''}</span></div>` : `<div class="dec"><span class="d"></span><span>${inl(x)}</span></div>`;
    }).join('')}</div>`;
  }).join('');
}
function vRecherche(q) {
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), mark = h => h.replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![^<]*>)', 'gi'), '<mark>$1</mark>');
  let h = '', n = 0;
  for (const p of PROJETS) {
    const ts = todos(p).secs.flatMap(s => s.tasks).filter(t => re.test(t.txt + ' ' + t.note));
    const plan = (fileText(p, 'PLAN.md') || '').split('\n').filter(l => re.test(l) && l.trim());
    const decs = (fileText(p, 'DECISIONS.md') || '').split('\n').filter(l => /^\s*- /.test(l) && re.test(l));
    const dd = (CACHE[p.id]?.docs || []).filter(d => re.test(d.path));
    if (!ts.length && !plan.length && !decs.length && !dd.length) continue; n += ts.length + plan.length + decs.length + dd.length;
    h += `<div class="card lg big-glass hit" style="--pcol:${p.col}"><div class="k">${p.n} · ${esc(p.nom)}</div>
      ${ts.length ? `<div class="tasks">${mark(ts.map(t => taskRow(p, t)).join(''))}</div>` : ''}
      ${plan.length ? `<div class="k" style="margin-top:14px">Dans le plan</div>${plan.slice(0, 12).map(l => `<div class="dec"><span class="d"></span><a href="#p/${p.id}/plan" style="color:inherit;text-decoration:none">${mark(inl(l.replace(/^\s*[-*]\s*/, '').replace(/^\*\*|\*\*$/g, '')))}</a></div>`).join('')}` : ''}
      ${dd.length ? `<div class="k" style="margin-top:14px">Docs</div>${dd.map(d => `<div class="dec"><span class="d">📄</span><a href="#p/${p.id}/docs/${encodeURIComponent(d.path)}">${mark(esc(d.path))}</a></div>`).join('')}` : ''}
      ${decs.length ? `<div class="k" style="margin-top:14px">Dans les décisions</div>${decs.map(l => `<div class="dec"><span class="d"></span><span>${mark(inl(l.replace(/^\s*- /, '')))}</span></div>`).join('')}` : ''}</div>`;
  }
  return h || `<div class="card lg big-glass"><div class="empty">Rien trouvé pour « ${esc(q)} »</div></div>`;
}

/* ---- rendu général : animé quand on navigue, discret quand les données changent ---- */
function nettoyer(root) { root.querySelectorAll('.lg').forEach(el => { ro.unobserve(el); if (el._fid) document.getElementById(el._fid)?.remove(); }); }
function initQuiet(root) {
  root.querySelectorAll('.lg').forEach(el => { if (el._init) return; el._init = 1; ro.observe(el); glass(el);
    el._mat = new Spring(1, {response:.55, damping:.8}, v => { setLens(el, v); el.style.opacity = Math.min(1, v * 2.2); }); setLens(el, 1);
    if (el.classList.contains('int')) interactive(el); });
}
function render(anime = true) {
  const main = $('#main'), y = main.scrollTop, q = $('#q').value.trim();
  TASKS.clear(); nettoyer(main);
  let titre = 'Accueil', h = '';
  if (q) { titre = 'Recherche'; h = vRecherche(q); }
  else if (V.v === 'accueil') h = vAccueil();
  else if (V.v === 'moi') { titre = 'Mes tâches · ' + NOMS[CFG.moi]; h = vMoi(); }
  else if (V.v === 'activite') { titre = 'Activité'; h = vActivite(); }
  else if (V.v === 'projet') { const p = P(V.p); titre = p.n + ' · ' + p.nom; h = lierDocs(vProjet(p, V.tab), p); }
  if (V.v === 'accueil' && !q) h = lierDocs(h, P('ticketing'));
  if (PROBLEMES.length) h = PROBLEMES.map(([p, m]) => `<div class="atr" style="margin:0 0 12px"><b>${esc(p.nom)}</b> : ${esc(m)}. Avec un jeton classique (case « repo »), il faut avoir été invité sur le dépôt ${esc(p.repo)}.</div>`).join('') + h;
  $('#title').textContent = titre; document.title = titre + ' · Tableau';
  main.innerHTML = h;
  if (anime) { initGlass(main); main.scrollTop = 0; } else { initQuiet(main); main.scrollTop = y; }
  $$('.mi').forEach(e => e.classList.toggle('on', !q && (V.v === 'projet' ? e.dataset.v === 'p:' + V.p : e.dataset.v === V.v)));
  moveDrop(); majNav();
  if (V.v === 'activite' && !q) { SEEN = Date.now(); localStorage.setItem('tab-seen', SEEN); setTimeout(majNav, 0); }
}
function majNav() {
  for (const p of PROJETS) { const s = stats(tachesProjet(p)); const e = $(`.mi[data-v="p:${p.id}"] small`); if (e) e.textContent = s.tot ? s.done + '/' + s.tot : ''; }
  const me = CFG.moi, mine = PROJETS.flatMap(tachesProjet).concat(tachesCommun()).filter(t => t.st !== 'done' && t.who.includes(me)).length;
  $('#nbmoi').textContent = mine || '';
  const nv = PROJETS.flatMap(p => CACHE[p.id]?.commits || []).filter(c => Date.parse(c.date) > SEEN).length;
  $('#nbact').innerHTML = nv && V.v !== 'activite' ? `<span class="nb">${nv > 19 ? '20+' : nv}</span>` : '';
}

/* ---- navigation ---- */
const drop = $('#drop');
const dy = new Spring(0, {response:.45, damping:.62}, (v, vel) => { const s = Math.min(.35, Math.abs(vel) / 2600); drop.style.transform = `translateY(${v}px) scale(${1 - s * .35},${1 + s})`; });
function moveDrop(jump) { const on = $('.mi.on'); drop.style.opacity = on ? '' : 0; if (!on) return; const y = on.offsetTop; if (jump || !dy.v) { dy.v = dy.t = y; dy.vel = 0; dy.on(y, 0); } else dy.to(y); }
function lireHash() {
  const h = location.hash.slice(1).split('/');
  if (h[0] === 'p' && P(h[1])) V = {v:'projet', p:h[1], tab:TABS.some(t => t[0] === h[2]) ? h[2] : 'todo', doc:h[2] === 'docs' && h[3] ? decodeURIComponent(h.slice(3).join('/')) : null};
  else if (['moi', 'activite'].includes(h[0])) V = {v:h[0]}; else V = {v:'accueil'};
}
window.addEventListener('hashchange', () => { lireHash(); $('#q').value = ''; render(true); });
function buildNav() {
  $('#navp').innerHTML = PROJETS.map(p => `<div class="mi" data-v="p:${p.id}"><span><span class="dot" style="background:${p.col};color:${p.col}"></span>${p.n} · ${esc(p.nom)}</span><small></small></div>`).join('');
  $$('.mi').forEach(e => e.onclick = () => { const v = e.dataset.v; location.hash = v.startsWith('p:') ? `p/${v.slice(2)}/${V.v === 'projet' ? V.tab : 'todo'}` : v; });
}
let qt; $('#q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => render(false), 180); });
$('#sync').onclick = () => sync(true);
$$('.who button').forEach(b => b.onclick = () => { CFG.moi = b.dataset.w; save(); $$('.who button').forEach(x => x.classList.toggle('on', x === b)); render(false); });
$('#logout').onclick = () => { if (!confirm('Oublier le jeton GitHub de ce navigateur ?')) return; CFG = {}; CACHE = {}; localStorage.removeItem('tab-cfg'); localStorage.removeItem('tab-cache'); location.reload(); };

/* ======================= actions : un vrai commit par action ======================= */
const RE_CK = /\[( |x|X|~)\]/;
function avecMoi(t, raw) {
  const me = CFG.moi; if (t.who.includes(me)) return raw;
  const g = raw.match(/\s*\(([^()]*)\)\s*$/);
  if (!g || !/^\s*[NA]\b/.test(g[1])) return raw.replace(/\s*$/, '') + ` (${me})`;
  const m = g[1].match(/^\s*([NA](?:\s*[+&]\s*[NA])*)(.*)$/);
  return raw.slice(0, g.index) + ` (${m[1]}+${me}${m[2]})`;
}
function court(t) { const s = t.txt.replace(/\*\*|`/g, ''); return s.length > 70 ? s.slice(0, 68) + '…' : s; }
async function ecrireTodo(p, mut, msg) {
  for (let essai = 0; essai < 3; essai++) {
    const f = await getFile(p.repo, 'TODO.md'); if (!f) throw new Error('TODO.md introuvable');
    const lines = f.text.split('\n'), out = mut(lines);
    if (!out) throw new Error('La tâche a changé entre-temps : recharge');
    const txt = out.join('\n');
    try {
      await api(`/repos/${p.repo}/contents/TODO.md`, {method:'PUT', body:JSON.stringify({message:`Tableau (${NOMS[CFG.moi]}) : ${msg}`, content:enc64(txt), sha:f.sha, branch:'main'})});
      const c = CACHE[p.id]; c.files['TODO.md'] = {text:txt, sha:null}; c.head = null; save();
      setTimeout(() => { lastSync = 0; sync(true); }, 1500);
      return;
    } catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
  }
  throw new Error('Conflit avec une autre modif, réessaie');
}
const remplacer = (raw, nouv) => lines => { const i = lines.indexOf(raw); if (i < 0) return null; if (nouv === null) lines.splice(i, 1); else lines[i] = nouv; return lines; };
async function agir(k, a, extra) {
  const {p, t} = TASKS.get(k) || {}; if (!t) return;
  let nouv, msg;
  if (a === 'cocher') { const st = t.st === 'done' ? 'todo' : 'done'; nouv = t.raw.replace(RE_CK, st === 'done' ? '[x]' : '[ ]'); msg = (st === 'done' ? 'fait' : 'rouvert') + ` « ${court(t)} »`; }
  if (a === 'prendre') { nouv = avecMoi(t, t.raw.replace(RE_CK, '[~]')); msg = `en cours « ${court(t)} »`; }
  if (a === 'lacher') { nouv = t.raw.replace(RE_CK, '[ ]'); msg = `remis à faire « ${court(t)} »`; }
  if (a === 'suppr') { if (!confirm('Supprimer cette tâche ?\n\n' + t.txt)) return; nouv = null; msg = `supprimé « ${court(t)} »`; }
  if (a === 'texte') { const g = t.raw.match(/\s*\(([^()]*)\)\s*$/), garde = g && /^\s*[NA]\b/.test(g[1]) ? t.raw.slice(g.index) : '';
    nouv = t.raw.match(/^(\s*[-*] \[.\]\s*)/)[1] + extra.trim() + garde; msg = `modifié « ${extra.trim().slice(0, 60)} »`; }
  if (nouv === t.raw) return;
  // affichage immédiat, annulé si GitHub refuse
  const avant = {...t};
  if (nouv === null) t.st = 'suppr'; else { const m = nouv.match(/^\s*[-*] \[( |x|X|~)\]\s*(.*)$/); Object.assign(t, parseTask(m[1], m[2], nouv)); }
  majLignes(t, avant.raw);
  try { await ecrireTodo(p, remplacer(avant.raw, nouv), msg); toast('Envoyé sur GitHub ✓'); render(false); }
  catch (e) { Object.assign(t, avant); if (nouv === null) render(false); else majLignes(t, nouv); toast(e.message, true); console.error(e); }
}
function majLignes(t, ancienRaw) {
  for (const [k, v] of [...TASKS]) {
    if (v.t !== t && v.t.raw !== ancienRaw) continue;
    const el = $(`.task[data-k="${k}"]`); if (!el) continue;
    if (t.st === 'suppr') { el.remove(); continue; }
    if (v.t !== t) Object.assign(v.t, t);
    const tmp = document.createElement('div'); tmp.innerHTML = taskRow(v.p, t, false); const nw = tmp.firstElementChild;
    TASKS.delete(k); el.replaceWith(nw);
  }
  // le texte de la ligne GitHub (cache) suit l'action, pour que les compteurs bougent tout de suite
  majNav();
}
async function ajouter(row) {
  const p = P(row.dataset.p), sec = row.dataset.sec, inp = row.querySelector('input'), txt = inp.value.trim(); if (!txt) { inp.focus(); return; }
  const who = row.querySelector('select').value, ligne = `- [ ] ${txt} (${who})`;
  inp.disabled = true;
  try {
    await ecrireTodo(p, lines => {
      let i = sec ? lines.findIndex(l => l.trim() === '## ' + sec) : 0; if (i < 0) return null;
      let j = i + 1, last = -1;
      for (; j < lines.length && !/^## /.test(lines[j]); j++) if (/^\s*[-*] \[( |x|X|~)\]/.test(lines[j])) last = j;
      if (last >= 0) lines.splice(last + 1, 0, ligne);
      else { let k = i + 1; while (k < lines.length && lines[k].trim() && !/^## /.test(lines[k])) k++; lines.splice(k, 0, ligne); }
      return lines;
    }, `ajouté « ${txt.slice(0, 60)} »`);
    toast('Ajouté et envoyé sur GitHub ✓'); inp.value = ''; render(false);
    const r2 = $(`.add[data-p="${p.id}"][data-sec="${CSS.escape(sec)}"] input`); r2?.focus();
  } catch (e) { toast(e.message, true); }
  finally { inp.disabled = false; }
}
$('#main').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'tout') { const ds = $$('#main details.step'), ouvrir = ds.some(d => !d.open); ds.forEach(d => { d.open = ouvrir; ouvrir ? OPEN.add(d.dataset.id) : OPEN.delete(d.dataset.id); }); localStorage.setItem('tab-open', JSON.stringify([...OPEN])); b.textContent = ouvrir ? 'Tout replier' : 'Tout déplier'; return; }
  if (a === 'ajouter') return ajouter(b.closest('.add'));
  const row = b.closest('.task'); if (!row) return;
  if (a === 'modifier') {
    const {t} = TASKS.get(row.dataset.k), tt = row.querySelector('.tt');
    tt.innerHTML = `<input class="edit" value="${esc(t.txt)}">`; const inp = tt.querySelector('input'); inp.focus(); inp.select();
    let fini = false; const fin = ok => { if (fini) return; fini = true; if (ok && inp.value.trim() && inp.value.trim() !== t.txt) agir(row.dataset.k, 'texte', inp.value); else majLignes(t, t.raw); };
    inp.onkeydown = ev => { if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); };
    inp.onblur = () => fin(true); return;
  }
  agir(row.dataset.k, a);
});
$('#main').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.add input')) ajouter(e.target.closest('.add')); });
$('#main').addEventListener('toggle', e => { const d = e.target; if (!d.matches?.('details.step')) return; d.open ? OPEN.add(d.dataset.id) : OPEN.delete(d.dataset.id); localStorage.setItem('tab-open', JSON.stringify([...OPEN])); }, true);
$('#main').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) location.hash = `p/${V.p}/${b.dataset.tab}`; });

/* ======================= divers ======================= */
const hhmm = d => d.toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'});
function rel(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return "à l'instant"; if (s < 3600) return `il y a ${Math.round(s / 60)} min`; if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  if (s < 172800) return 'hier ' + hhmm(d); return d.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit'});
}
let tt0; function toast(t, bad = false) { const e = $('#toast'); e.textContent = t; e.classList.toggle('bad', bad); e.classList.add('on'); clearTimeout(tt0); tt0 = setTimeout(() => e.classList.remove('on'), bad ? 5000 : 2200); }

/* ======================= connexion ======================= */
function ecranConnexion(err = '') {
  $('#app').hidden = true; const s = $('#setup'); s.hidden = false;
  s.innerHTML = `<div class="setup lg big-glass"><h1>Tableau des projets</h1>
    <p class="intro">Les dépôts sont privés : pour les lire et cocher des tâches, la page a besoin d'un jeton GitHub. Il reste dans ce navigateur, il n'est envoyé qu'à GitHub.</p>
    <ol><li>Ouvre <a href="https://github.com/settings/tokens/new?scopes=repo&description=Tableau%20projets%20faillite" target="_blank" rel="noopener"><b>cette page GitHub</b></a> (case « repo » déjà cochée), choisis une durée, puis « Generate token ».</li>
    <li>Copie le jeton (il commence par <code>ghp_</code>) et colle-le ici.</li></ol>
    <label class="field lg light"><input id="tok" type="password" placeholder="ghp_…" autocomplete="off"><button class="btn blue" id="go">Entrer</button></label>
    <div class="err" id="err">${esc(err)}</div>
    <p class="small" style="padding:0">Ce jeton donne accès à tes dépôts : ne le partage pas. Pour le retirer : « Changer de jeton » en bas à gauche, ou le supprimer sur GitHub.</p></div>`;
  initGlass(s);
  const go = async () => {
    const tok = $('#tok').value.trim(); if (!tok) return;
    CFG.token = tok; $('#err').textContent = 'Vérification…';
    try {
      const u = await api('/user');
      const acc = await Promise.allSettled(PROJETS.map(p => api('/repos/' + p.repo)));
      const non = PROJETS.filter((p, i) => acc[i].status === 'rejected');
      if (non.length === PROJETS.length) { const e = new Error('aucun'); e.status = 404; throw e; }
      if (non.length) toast('Pas accès à : ' + non.map(p => p.repo).join(', '), true);
      CFG.login = u.login; CFG.moi = CFG.moi || LOGINS[u.login] || 'N'; save(); demarrer();
    } catch (e) { CFG = {}; $('#err').textContent = e.status === 401 ? 'GitHub refuse ce jeton.' : e.status === 404 ? "Ce jeton n'a accès à aucun des 3 dépôts. Prends un jeton classique avec la case « repo »." : 'Erreur : ' + e.message; }
  };
  $('#go').onclick = go; $('#tok').onkeydown = e => { if (e.key === 'Enter') go(); };
}
function demarrer() {
  $('#setup').hidden = true; $('#app').hidden = false;
  $$('.who button').forEach(x => x.classList.toggle('on', x.dataset.w === CFG.moi));
  $('#footinfo').textContent = 'Connecté : ' + (CFG.login || '?');
  if (localStorage.getItem('tab-seen') === null) { SEEN = Date.now() - 86400000; localStorage.setItem('tab-seen', SEEN); }
  buildNav(); lireHash(); initGlass($('#app'));
  if (CACHE.ticketing) render(true);
  requestAnimationFrame(() => moveDrop(true));
  sync(true);
}
CFG.token ? demarrer() : ecranConnexion();
