/* Film d'ouverture : deux maisons au choix. Les films (très lourds) restent sur le site immo déjà en ligne. */
(function () {
  var L = 'https://azztheck.github.io/immo/', FILMS = {
    foret: { mention: 'Maison neuve de démonstration, imaginée et rendue par nous dans Unreal Engine.',
      film: { nombre: 1800, dossier: '', vhParImage: 1.75, nombreMobile: 900, dossierMobile: '', vhParImageMobile: 3.5, lissage: 3.6, paquets: 64, paquetsDossier: L + 'v3/media/vol/pd/', paquetsMobile: 32, paquetsDossierMobile: L + 'v3/media/vol/pm/' },
      textes: [
      [0.135, 0.22, 'Une clairière dans la forêt', 'Piscine, terrasse en bois'],
      [0.24, 0.29, 'Terrasse plein sud', "Le soleil jusqu'au soir"],
      [0.32, 0.39, 'Séjour traversant', 'Baies vitrées toute hauteur'],
      [0.405, 0.46, 'Cuisine ouverte', 'Îlot en marbre'],
      [0.47, 0.53, 'Escalier suspendu', ''],
      [0.61, 0.7, "Trois chambres à l'étage", 'Chacune ouvre sur la forêt'],
      [0.88, 1.05, 'Vue sur le massif du Mont-Blanc', 'Depuis la troisième chambre']
    ] },
    ferme: { mention: 'Ferme imaginaire, construite et rendue par nous dans Unreal Engine.',
      film: { nombre: 900, dossier: '', vhParImage: 3.4, nombreMobile: 900, dossierMobile: '', vhParImageMobile: 3.4, lissage: 3.6, paquets: 32, paquetsDossier: L + 'ferme/media/vol/pd/', paquetsMobile: 32, paquetsDossierMobile: L + 'ferme/media/vol/pm/' },
      textes: [
      [0.08, 0.15, 'Entre la cour et le lac', 'Prés tout autour'],
      [0.2, 0.29, 'Pisé et pierre', 'Comme les fermes du Dauphiné'],
      [0.33, 0.385, 'La terrasse', 'Dalles de pierre, vigne et lavande'],
      [0.4, 0.475, "L'ancienne grange", 'Séjour cathédrale, sept mètres sous le faîte'],
      [0.55, 0.62, 'La cuisine', 'Tomettes et table de ferme'],
      [0.72, 0.78, "L'étage", 'Deux chambres côté lac'],
      [0.83, 0.89, 'Par-dessus le séjour', "Une fenêtre s'ouvre dans la grange"],
      [0.95, 1.05, 'Le lac', 'Depuis la terrasse']
    ] }
  };
  var boite = document.querySelector('.film-textes'), boutons = document.querySelectorAll('[data-maison]'), encours = null, film = null;
  function montre(id) {
    if (id === encours) return; encours = id; if (film) film.detruire();
    boite.querySelectorAll('.ht:not(.une)').forEach(function (e) { e.remove(); });
    FILMS[id].textes.forEach(function (t) {
      var d = document.createElement('div'); d.className = 'ht'; d.dataset.de = t[0]; d.dataset.a = t[1]; d.setAttribute('aria-hidden', 'true');
      var h = document.createElement('h2'); h.textContent = t[2]; d.appendChild(h);
      if (t[3]) { var p = document.createElement('p'); p.textContent = t[3]; d.appendChild(p); }
      boite.appendChild(d);
    });
    document.querySelector('.film-mention').textContent = FILMS[id].mention;
    boutons.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.maison === id); });
    film = V3.film(FILMS[id].film);
  }
  boutons.forEach(function (b) { b.onclick = function () { montre(b.dataset.maison); }; });
  montre(new URLSearchParams(location.search).get('maison') === 'ferme' ? 'ferme' : 'foret');
})();
