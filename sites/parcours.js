/* Parcours par étapes + plongée. Commun aux trois pages. */
const calme=matchMedia('(prefers-reduced-motion:reduce)').matches,borne=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
function parcours(piste,{n,pas=.75,change}){
  const tactile=matchMedia('(pointer:coarse)').matches;if(tactile)pas=1;
  const rail=[...piste.querySelectorAll('.rail button')],tete=document.querySelector('.tete');let act=-1,raf=0;
  piste.style.height=`calc(${(n-1)*pas*100+(tactile?100:135)}svh)`;
  for(let i=0;i<n;i++){const c=document.createElement('i');c.className='cran';c.style.top=`${i*pas*100}svh`;piste.append(c)}
  const crans=[...piste.querySelectorAll('.cran')],haut=i=>crans[i].getBoundingClientRect().top+scrollY;
  function lire(){raf=0;const d=haut(1)-haut(0),x=borne((scrollY-haut(0))/d,0,n-1),i=Math.round(x);
    // la barre du nom actif se remplit jusqu'au changement suivant
    rail.forEach((b,k)=>{const e=+b.dataset.e;b.style.setProperty('--k',e===i?borne(x-i+.5):0)});
    if(i!==act){const p=act;act=i;rail.forEach(b=>b.setAttribute('aria-current',+b.dataset.e===i?'step':'false'));change(i,p)}
    tete.classList.toggle('fond',scrollY>piste.offsetTop+piste.offsetHeight-innerHeight*.98)}
  const go=()=>raf||=requestAnimationFrame(lire);addEventListener('scroll',go,{passive:true});addEventListener('resize',go);
  const aller=(i,doux=true)=>scrollTo({top:haut(i),behavior:doux&&!calme?'smooth':'instant'});
  rail.forEach(b=>b.onclick=()=>aller(+b.dataset.e));
  piste.querySelectorAll('.passer').forEach(b=>b.onclick=()=>scrollTo({top:piste.offsetTop+piste.offsetHeight,behavior:calme?'instant':'smooth'}));
  lire();return{aller,get etape(){return act}};
}
const plongee=(()=>{
  let dl,de,surSortie,occupe=false;const E='cubic-bezier(.22,.8,.2,1)';
  const depart=()=>{const r=de().getBoundingClientRect(),k=r.width/innerWidth;return{transform:`translate(${r.left}px,${r.top}px) scale(${k})`,clipPath:`inset(0 0 ${Math.max(0,innerHeight-r.height/k)}px 0 round ${12/k}px)`}};
  const plein={transform:'none',clipPath:'inset(0 0 0 0 round 0px)'};
  function creer(){dl=document.createElement('dialog');dl.className='plonge';dl.innerHTML='<div class="cadre"><header><strong></strong><div class="outils" style="display:contents"></div><button class="b sortir">Ressortir</button></header><div class="corps"></div></div>';document.body.append(dl);
    dl.querySelector('.sortir').onclick=sortir;dl.addEventListener('cancel',e=>{e.preventDefault();sortir()});addEventListener('popstate',()=>{if(dl.open)fermer()})}
  // si un lien interne a pris l'entrée d'historique, on ferme quand même
  function sortir(){history.back();setTimeout(()=>{if(dl.open&&!occupe)fermer()},200)}
  async function fermer(){if(occupe)return;occupe=true;surSortie?.();const c=dl.querySelector('.cadre');if(!calme)await c.animate([plein,depart()],{duration:480,easing:E,fill:'forwards'}).finished;dl.close();c.getAnimations().forEach(a=>a.cancel());dl.querySelector('.corps').replaceChildren();document.documentElement.style.overflow='';history.scrollRestoration='auto';occupe=false}
  return{sortir,ouvrir({depuis,titre,sous='',remplir,sortie}){if(!dl)creer();if(dl.open||occupe)return;de=depuis;surSortie=sortie;const c=dl.querySelector('.cadre');this.titre(titre,sous);dl.querySelector('.outils').replaceChildren();
      const q=depart();remplir(dl.querySelector('.corps'),dl.querySelector('.outils'));document.documentElement.style.overflow='hidden';dl.showModal();history.scrollRestoration='manual';history.pushState({plongee:1},'');
      if(!calme){occupe=true;c.animate([q,plein],{duration:650,easing:E}).finished.then(()=>occupe=false)}},
    titre(t,s=''){const x=dl.querySelector('strong');x.textContent=t;const m=document.createElement('small');m.textContent=s;x.append(m)}};
})();
const bouton=(t,f,c='b')=>{const b=document.createElement('button');b.className=c;b.textContent=t;b.onclick=f;return b};
document.querySelectorAll('form[data-rappel]').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();f.querySelector('[role=status]').textContent="Maquette : ce formulaire n'est pas encore branché."}));
document.querySelectorAll('[data-jour]').forEach(z=>{const im=[...z.querySelectorAll('img')],r=z.querySelector('input');const f=()=>{const v=r.value/100*(im.length-1);im.forEach((e,i)=>e.style.opacity=i?borne(v-i+1):1)};r.addEventListener('input',f);f()});
