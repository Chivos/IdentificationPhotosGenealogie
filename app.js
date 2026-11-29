/* Qui est sur la photo ? — page simple pour identifier les personnes sur des photos.
   Les textes sont gardés sur l'appareil puis envoyés vers une feuille Google Sheets
   (voir config.js et LISEZMOI.md). */
(function () {
  'use strict';

  var PHOTOS = window.PHOTOS || [];
  var URL_SHEET = ((window.CONFIG && window.CONFIG.URL_GOOGLE_SHEET) || '').trim();
  var LS_DONNEES = 'qui-photo-donnees-v1';
  var LS_ENVOIS = 'qui-photo-envois-v1';

  var donnees = lireLocal(LS_DONNEES, {});   // ce que l'on sait (clé -> fiche)
  var envois = lireLocal(LS_ENVOIS, {});     // fiches pas encore envoyées
  var envoiEnCours = false;
  var relance = null;
  var minuteries = {};
  var app = document.getElementById('app');

  // ---------------------------------------------------------------- outils
  function lireLocal(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function ecrireLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* rien */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cle(photo, pid) { return photo + '#' + pid; }
  function nombre(v) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  function fiche(photo, pid) { var k = cle(photo, pid); return envois[k] || donnees[k] || null; }

  // Personnes visibles sur une photo : visages repérés + ajoutés à la main, sauf retirés.
  function personnes(p) {
    var liste = [];
    p.faces.forEach(function (f) {
      var r = fiche(p.f, f.id);
      if (r && r.supprime) return;
      liste.push({ id: f.id, x: f.x, y: f.y, s: f.s, nom: r ? r.nom : '', texte: r ? r.texte : '' });
    });
    var ajouts = [];
    var tout = Object.assign({}, donnees, envois);
    Object.keys(tout).forEach(function (k) {
      var r = tout[k];
      if (r.photo !== p.f || r.personne.charAt(0) !== 'm' || r.supprime) return;
      ajouts.push({ id: r.personne, x: r.x, y: r.y, s: r.taille || 8, nom: r.nom, texte: r.texte });
    });
    ajouts.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    liste = liste.concat(ajouts);
    liste.forEach(function (pe, i) { pe.n = i + 1; });
    return liste;
  }

  // ---------------------------------------------------------------- échanges avec Google Sheets
  function chargerServeur() {
    if (!URL_SHEET) return Promise.resolve(false);
    var url = URL_SHEET + (URL_SHEET.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error('réponse');
      var nouv = {};
      (j.rows || []).forEach(function (row) {
        if (!row.photo || row.personne === '' || row.personne == null) return;
        var r = {
          photo: String(row.photo), personne: String(row.personne),
          x: nombre(row.x), y: nombre(row.y), taille: nombre(row.taille),
          nom: String(row.nom == null ? '' : row.nom), texte: String(row.texte == null ? '' : row.texte),
          supprime: row.supprime === 'oui' || row.supprime === true
        };
        nouv[cle(r.photo, r.personne)] = r;
      });
      donnees = nouv;
      ecrireLocal(LS_DONNEES, donnees);
      return true;
    }).catch(function () { return false; });
  }

  function envoyer() {
    if (!URL_SHEET || envoiEnCours) return;
    var cles = Object.keys(envois);
    if (!cles.length) { majBandeau(); return; }
    envoiEnCours = true;
    var k = cles[0];
    var r = envois[k];
    fetch(URL_SHEET, { method: 'POST', body: JSON.stringify(r) })
      .then(function (res) { return res.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error('refus');
        donnees[k] = r;
        if (envois[k] === r) delete envois[k];
        ecrireLocal(LS_DONNEES, donnees);
        ecrireLocal(LS_ENVOIS, envois);
        envoiEnCours = false;
        if (!envois[k]) statut(k, 'ok');
        majBandeau();
        envoyer();
      })
      .catch(function () {
        envoiEnCours = false;
        Object.keys(envois).forEach(function (kk) { statut(kk, 'attente'); });
        majBandeau(true);
        clearTimeout(relance);
        relance = setTimeout(envoyer, 20000);
      });
  }

  function enregistrer(photo, pid, champs) {
    var k = cle(photo, pid);
    var base = fiche(photo, pid);
    if (!base) {
      var p = PHOTOS.filter(function (q) { return q.f === photo; })[0];
      var f = p && p.faces.filter(function (q) { return q.id === pid; })[0];
      base = { x: f ? f.x : '', y: f ? f.y : '', taille: f ? f.s : '', nom: '', texte: '', supprime: false };
    }
    var r = Object.assign({}, base, champs, { photo: photo, personne: pid });
    if (!URL_SHEET) {           // mode essai : seulement sur l'appareil
      donnees[k] = r;
      ecrireLocal(LS_DONNEES, donnees);
      statut(k, 'ok');
      return;
    }
    envois[k] = r;
    ecrireLocal(LS_ENVOIS, envois);
    statut(k, 'envoi');
    envoyer();
  }

  function statut(k, etat) {
    var el = document.querySelector('[data-statut="' + CSS.escape(k) + '"]');
    if (!el) return;
    var t = {
      ok: ['ok', '✔ Enregistré'],
      envoi: ['modifie', 'Enregistrement…'],
      modifie: ['modifie', 'Pas encore enregistré…'],
      attente: ['attente', '⏳ Gardé sur la tablette, sera envoyé plus tard']
    }[etat];
    el.className = 'statut ' + t[0];
    el.textContent = t[1];
  }

  function majBandeau(echec) {
    var b = document.getElementById('bandeau-reseau');
    if (!b) return;
    var enAttente = Object.keys(envois).length > 0;
    b.hidden = !(enAttente && (echec || !envoiEnCours));
  }

  // ---------------------------------------------------------------- affichage : accueil
  function bandeaux() {
    var h = '';
    if (!URL_SHEET) h += '<div class="bandeau-essai">Mode essai : les textes restent sur cet appareil uniquement (voir LISEZMOI, étape 2).</div>';
    h += '<div class="bandeau-reseau" id="bandeau-reseau" hidden>⏳ Pas de connexion internet pour l\'instant. Vos textes sont gardés et seront envoyés tout seuls.</div>';
    return h;
  }

  function afficherAccueil() {
    var totalNoms = 0, totalPers = 0;
    var cartes = PHOTOS.map(function (p, i) {
      var pers = personnes(p);
      var nommes = pers.filter(function (x) { return x.nom && x.nom.trim(); }).length;
      totalNoms += nommes; totalPers += pers.length;
      var complete = pers.length > 0 && nommes === pers.length;
      var etat = pers.length === 0 ? 'Aucune personne repérée'
        : complete ? '✔ Tout le monde a un nom'
        : nommes === 0 ? 'À identifier (' + pers.length + (pers.length > 1 ? ' personnes)' : ' personne)')
        : nommes + ' sur ' + pers.length + (pers.length > 1 ? ' personnes ont' : ' personne a') + ' un nom';
      return '<button class="vignette' + (complete ? ' complete' : '') + '" data-aller="' + (i + 1) + '">' +
        '<span class="cadre-vignette"><img loading="lazy" src="photos/petites/' + esc(p.f) + '" alt="Photo ' + (i + 1) + '"></span>' +
        '<span class="titre">Photo ' + (i + 1) + '</span><span class="etat">' + etat + '</span></button>';
    }).join('');
    app.innerHTML = bandeaux() +
      '<div class="page"><div class="entete"><h1>Qui est sur la photo ?</h1></div>' +
      '<div class="consigne">👉 <strong>Touchez une photo</strong> pour l\'ouvrir en grand, puis écrivez le nom des personnes que vous reconnaissez.</div>' +
      '<p class="avancement">' + (totalNoms === 0 ? 'Personne n\'a encore été reconnu.' :
        'Déjà ' + totalNoms + ' personne' + (totalNoms > 1 ? 's' : '') + ' reconnue' + (totalNoms > 1 ? 's' : '') + ' sur ' + totalPers + '. Merci !') + '</p>' +
      '<div class="grille">' + cartes + '</div></div>';
    majBandeau();
  }

  // ---------------------------------------------------------------- affichage : une photo
  function styleVisage(p, pe, C) {
    var D = Math.max(p.w, p.h) * (pe.s || 8) / 100;
    var z = Math.min(C * 0.6 / D, 4);
    var bw = p.w * z, bh = p.h * z;
    var px = pe.x / 100 * bw - C / 2, py = pe.y / 100 * bh - C / 2;
    return 'background-image:url(\'photos/' + p.f + '\');background-size:' + bw.toFixed(1) + 'px ' + bh.toFixed(1) +
      'px;background-position:' + (-px).toFixed(1) + 'px ' + (-py).toFixed(1) + 'px';
  }

  // Cercles numérotés posés sur la photo (boutons sur la page, simple décor dans la visionneuse).
  function htmlReperes(p, pers, cliquables) {
    var grand = Math.max(p.w, p.h);
    var balise = cliquables ? 'button' : 'div';
    return pers.map(function (pe) {
      var d = (pe.s || 8) / 100 * grand * 1.25;               // diamètre en px de la photo
      var w = d / p.w * 100, h = d / p.h * 100;
      return '<' + balise + ' class="repere"' + (cliquables ? ' data-repere="' + esc(pe.id) + '" aria-label="Personne ' + pe.n + '"' : '') +
        ' style="left:' + pe.x + '%;top:' + pe.y + '%;width:' + w.toFixed(2) + '%;height:' + h.toFixed(2) + '%"><span class="numero">' + pe.n + '</span>' +
        (pe.nom && pe.nom.trim() ? '<span class="nom-sur-photo">' + esc(pe.nom) + '</span>' : '') + '</' + balise + '>';
    }).join('');
  }

  function afficherPhoto(i) {
    var p = PHOTOS[i - 1];
    if (!p) { location.hash = ''; return; }
    var pers = personnes(p);
    var reperes = htmlReperes(p, pers, true);

    var fiches = pers.map(function (pe) {
      var k = cle(p.f, pe.id);
      var dejaEnvoye = !(k in envois);
      return '<div class="fiche" id="fiche-' + esc(pe.id) + '" data-fiche="' + esc(pe.id) + '">' +
        '<button class="visage" data-voir="' + esc(pe.id) + '" aria-label="Montrer sur la photo" style="' + styleVisage(p, pe, 130) + '"><span class="numero">' + pe.n + '</span></button>' +
        '<div><h3>Personne n° ' + pe.n + '</h3>' +
        '<label for="nom-' + esc(pe.id) + '">Qui est-ce ? (nom, prénom)</label>' +
        '<input type="text" id="nom-' + esc(pe.id) + '" data-champ="nom" maxlength="200" value="' + esc(pe.nom) + '" autocomplete="off" autocorrect="off" spellcheck="false">' +
        '<label for="texte-' + esc(pe.id) + '">Ce que vous savez sur cette personne</label>' +
        '<textarea id="texte-' + esc(pe.id) + '" data-champ="texte" maxlength="5000" placeholder="Par exemple : lien de parenté, métier, où elle habitait…">' + esc(pe.texte) + '</textarea>' +
        '<div class="actions-fiche"><button class="bouton vert" data-enregistrer>Enregistrer</button>' +
        '<span class="statut' + (dejaEnvoye ? '' : ' attente') + '" data-statut="' + esc(k) + '">' + (dejaEnvoye ? '' : '⏳ Sera envoyé plus tard') + '</span>' +
        '</div></div></div>';
    }).join('');

    app.innerHTML = bandeaux() +
      '<div class="barre"><a class="bouton" href="#">◀ Toutes les photos</a><span class="titre-photo">Photo ' + i + ' sur ' + PHOTOS.length + '</span></div>' +
      '<div class="page page-photo">' +
      '<div class="zone-photo"><div class="cadre-photo" id="cadre">' +
      '<img src="photos/' + esc(p.f) + '" width="' + p.w + '" height="' + p.h + '" alt="Photo ' + i + '" draggable="false">' + reperes + '</div>' +
      '<p class="aide-photo">' + (pers.length ? 'Touchez un <strong>numéro jaune</strong> pour écrire qui c\'est.' : 'Aucune personne n\'est repérée sur cette photo.') + '</p>' +
      '<p class="outil-grand"><button class="bouton" data-grand>🔍 Voir la photo en grand</button></p>' +
      '</div>' +
      (pers.length ? '<h2 class="titre-section">Les personnes sur la photo</h2><div class="fiches">' + fiches + '</div>' : '') +
      '</div>' +
      (i > 1 ? '<a class="nav-flottant gauche" href="#photo-' + (i - 1) + '" aria-label="Photo précédente">' +
        '<span class="fleche">◀</span><span class="libelle">Photo<br>précédente</span></a>' : '') +
      (i < PHOTOS.length ? '<a class="nav-flottant droite" href="#photo-' + (i + 1) + '" aria-label="Photo suivante">' +
        '<span class="fleche">▶</span><span class="libelle">Photo<br>suivante</span></a>' : '');
    majBandeau();
  }

  // "#photo-12" = page de la photo 12 ; "#photo-12-grand" = la même, ouverte en grand.
  function lireHash(h) {
    var m = /^#photo-(\d+)(-grand)?$/.exec(h || '');
    return m ? { n: parseInt(m[1], 10), grand: !!m[2] } : null;
  }

  function photoCourante() {
    var h = lireHash(location.hash);
    return h ? PHOTOS[h.n - 1] : null;
  }

  function eclairer(el) {
    if (!el) return;
    el.classList.remove('eclaire');
    void el.offsetWidth;
    el.classList.add('eclaire');
    setTimeout(function () { el.classList.remove('eclaire'); }, 2500);
  }

  // ---------------------------------------------------------------- actions
  function sauverFiche(ficheEl, immediat) {
    var p = photoCourante();
    if (!p || !ficheEl) return;
    var pid = ficheEl.getAttribute('data-fiche');
    var champs = {};
    ficheEl.querySelectorAll('[data-champ]').forEach(function (c) { champs[c.getAttribute('data-champ')] = c.value; });
    var k = cle(p.f, pid);
    clearTimeout(minuteries[k]);
    delete minuteries[k];
    if (immediat) { enregistrer(p.f, pid, champs); majNomSurPhoto(pid, champs.nom); return; }
    statut(k, 'modifie');
    minuteries[k] = setTimeout(function () { delete minuteries[k]; enregistrer(p.f, pid, champs); majNomSurPhoto(pid, champs.nom); }, 1500);
  }

  function majNomSurPhoto(pid, nom) {
    if (pid === 'photo' || nom == null) return;
    var rep = document.querySelector('[data-repere="' + CSS.escape(pid) + '"]');
    if (!rep) return;
    var etiquette = rep.querySelector('.nom-sur-photo');
    if (nom.trim()) {
      if (!etiquette) { etiquette = document.createElement('span'); etiquette.className = 'nom-sur-photo'; rep.appendChild(etiquette); }
      etiquette.textContent = nom;
    } else if (etiquette) { etiquette.remove(); }
  }

  app.addEventListener('click', function (e) {
    var t = e.target;
    var el;

    if ((el = t.closest('[data-aller]'))) { location.hash = 'photo-' + el.getAttribute('data-aller'); return; }

    if ((el = t.closest('[data-repere]'))) {
      var fiche_ = document.getElementById('fiche-' + el.getAttribute('data-repere'));
      if (fiche_) { fiche_.scrollIntoView({ behavior: 'smooth', block: 'start' }); eclairer(fiche_); }
      return;
    }

    if ((el = t.closest('[data-voir]'))) {
      var rep = document.querySelector('[data-repere="' + CSS.escape(el.getAttribute('data-voir')) + '"]');
      document.getElementById('cadre').scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(function () { eclairer(rep); }, 350);
      return;
    }

    if ((el = t.closest('[data-enregistrer]'))) { sauverFiche(el.closest('[data-fiche]'), true); return; }

    if (t.closest('[data-grand]') || t.closest('#cadre')) {
      var hc = lireHash(location.hash);
      if (hc) { visionneuseParClic = true; location.hash = 'photo-' + hc.n + '-grand'; }
    }
  });

  // ---------------------------------------------------------------- visionneuse plein écran
  var vis = null;                 // visionneuse ouverte : { el, scene, n, w, h, k, tx, ty }
  var visionneuseParClic = false; // ouverte depuis la page (on referme avec "retour")
  var K_MAX = 8;

  function ouvrirVisionneuse(n) {
    var p = PHOTOS[n - 1];
    if (!p || (vis && vis.n === n)) return;
    fermerVisionneuse();
    var el = document.createElement('div');
    el.className = 'visionneuse';
    el.innerHTML =
      '<div class="v-cadre"><div class="scene"><img src="photos/' + esc(p.f) + '" alt="Photo ' + n + ' en grand" draggable="false">' +
      htmlReperes(p, personnes(p), false) + '</div></div>' +
      '<button class="bouton v-fermer" data-v="fermer">✕ Fermer</button>' +
      '<div class="v-zoom"><button class="bouton" data-v="moins" aria-label="Dézoomer">−</button>' +
      '<button class="bouton" data-v="plus" aria-label="Zoomer">+</button></div>' +
      '<p class="v-aide">Écartez deux doigts pour agrandir, glissez pour vous déplacer.</p>';
    document.body.appendChild(el);
    document.body.classList.add('sans-defilement');
    vis = { el: el, scene: el.querySelector('.scene'), n: n, p: p, k: 1, tx: 0, ty: 0, w: 0, h: 0 };
    ajusterVisionneuse();

    // Version haute définition, chargée en arrière-plan.
    var hd = new Image();
    hd.onload = function () { if (vis && vis.n === n) vis.scene.querySelector('img').src = hd.src; };
    hd.src = 'photos/grandes/' + p.f;

    brancherGestes(el);
  }

  function fermerVisionneuse() {
    if (!vis) return;
    vis.el.remove();
    vis = null;
    visionneuseParClic = false;
    document.body.classList.remove('sans-defilement');
  }

  function quitterVisionneuse() {
    if (!vis) return;
    if (visionneuseParClic) { history.back(); return; }   // le "hashchange" la refermera
    var n = vis.n;
    fermerVisionneuse();
    history.replaceState(null, '', '#photo-' + n);
    hashPrecedent = location.hash;
  }

  // Taille "photo entière visible", puis zoom remis à 1.
  function ajusterVisionneuse() {
    if (!vis) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    var r = Math.min(vw / vis.p.w, vh / vis.p.h);
    vis.w = vis.p.w * r; vis.h = vis.p.h * r;
    vis.scene.style.width = vis.w + 'px';
    vis.scene.style.height = vis.h + 'px';
    vis.k = 1;
    appliquer();
  }

  function appliquer() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var W = vis.w * vis.k, H = vis.h * vis.k;
    vis.tx = W <= vw ? (vw - W) / 2 : Math.min(0, Math.max(vw - W, vis.tx));
    vis.ty = H <= vh ? (vh - H) / 2 : Math.min(0, Math.max(vh - H, vis.ty));
    vis.scene.style.transform = 'translate(' + vis.tx + 'px,' + vis.ty + 'px) scale(' + vis.k + ')';
    vis.scene.style.setProperty('--inv', 1 / vis.k);
    var moins = vis.el.querySelector('[data-v="moins"]');
    var plus = vis.el.querySelector('[data-v="plus"]');
    moins.disabled = vis.k <= 1.001;
    plus.disabled = vis.k >= K_MAX - 0.001;
  }

  // Zoom en gardant le point (x, y) de l'écran immobile.
  function zoomerEn(x, y, k) {
    k = Math.max(1, Math.min(K_MAX, k));
    vis.tx = x - (x - vis.tx) * (k / vis.k);
    vis.ty = y - (y - vis.ty) * (k / vis.k);
    vis.k = k;
    appliquer();
  }

  function brancherGestes(el) {
    var doigts = {};
    var dernierTap = 0, departTap = null;

    // Safari (iPad) : empêcher le zoom de toute la page pendant qu'on pince la photo.
    el.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    el.addEventListener('gesturechange', function (e) { e.preventDefault(); });

    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v]');
      if (!b) return;
      var a = b.getAttribute('data-v');
      var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      if (a === 'fermer') quitterVisionneuse();
      else if (a === 'plus') zoomerEn(cx, cy, vis.k * 1.6);
      else if (a === 'moins') zoomerEn(cx, cy, vis.k / 1.6);
    });

    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('[data-v]')) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* sans importance */ }
      doigts[e.pointerId] = { x: e.clientX, y: e.clientY };
      departTap = Object.keys(doigts).length === 1 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null;
    });

    el.addEventListener('pointermove', function (e) {
      var d = doigts[e.pointerId];
      if (!d || !vis) return;
      var ids = Object.keys(doigts);
      if (ids.length === 1) {
        vis.tx += e.clientX - d.x; vis.ty += e.clientY - d.y;
        appliquer();
      } else if (ids.length === 2) {
        var autre = doigts[ids[0] == e.pointerId ? ids[1] : ids[0]];
        var avant = Math.hypot(d.x - autre.x, d.y - autre.y);
        var apres = Math.hypot(e.clientX - autre.x, e.clientY - autre.y);
        var mx = (e.clientX + autre.x) / 2, my = (e.clientY + autre.y) / 2;
        vis.tx += (e.clientX - d.x) / 2; vis.ty += (e.clientY - d.y) / 2;
        if (avant > 10) zoomerEn(mx, my, vis.k * apres / avant); else appliquer();
      }
      if (departTap && Math.hypot(e.clientX - departTap.x, e.clientY - departTap.y) > 12) departTap = null;
      d.x = e.clientX; d.y = e.clientY;
    });

    function relacher(e) {
      if (!doigts[e.pointerId]) return;
      delete doigts[e.pointerId];
      // Double toucher : agrandir à cet endroit, ou revenir à la photo entière.
      if (departTap && e.type === 'pointerup' && Date.now() - departTap.t < 300) {
        var maintenant = Date.now();
        if (maintenant - dernierTap < 350) {
          if (vis.k > 1.2) zoomerEn(e.clientX, e.clientY, 1); else zoomerEn(e.clientX, e.clientY, 3);
          dernierTap = 0;
        } else dernierTap = maintenant;
      }
      departTap = null;
    }
    el.addEventListener('pointerup', relacher);
    el.addEventListener('pointercancel', relacher);

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomerEn(e.clientX, e.clientY, vis.k * Math.exp(-e.deltaY * 0.002));
    }, { passive: false });
  }

  window.addEventListener('resize', ajusterVisionneuse);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') quitterVisionneuse(); });

  app.addEventListener('input', function (e) {
    if (e.target.matches('[data-champ]')) sauverFiche(e.target.closest('[data-fiche]'), false);
  });
  app.addEventListener('focusout', function (e) {
    if (!e.target.matches('[data-champ]')) return;
    var fe = e.target.closest('[data-fiche]');
    var p = photoCourante();
    if (p && fe && minuteries[cle(p.f, fe.getAttribute('data-fiche'))]) sauverFiche(fe, true);
  });

  // Avant de changer de page : enregistrer ce qui est en cours de frappe.
  function viderMinuteries() {
    document.querySelectorAll('[data-fiche]').forEach(function (fe) {
      var p = photoCourante();
      if (p && minuteries[cle(p.f, fe.getAttribute('data-fiche'))]) sauverFiche(fe, true);
    });
    minuteries = {};
  }

  // ---------------------------------------------------------------- navigation
  var hashPrecedent = location.hash;
  function router() {
    var h = lireHash(location.hash);
    if (h) {
      afficherPhoto(h.n);
      if (h.grand) ouvrirVisionneuse(h.n); else fermerVisionneuse();
    } else {
      fermerVisionneuse();
      afficherAccueil();
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () {
    var ancien = lireHash(hashPrecedent); hashPrecedent = location.hash;
    var nouveau = lireHash(location.hash);
    if (ancien && nouveau && ancien.n === nouveau.n) {   // même photo : ouvrir / fermer en grand
      if (nouveau.grand) ouvrirVisionneuse(nouveau.n); else fermerVisionneuse();
      return;
    }
    if (ancien) {           // enregistrer les frappes de la photo qu'on quitte
      var pa = PHOTOS[ancien.n - 1];
      document.querySelectorAll('[data-fiche]').forEach(function (fe) {
        var k = pa && cle(pa.f, fe.getAttribute('data-fiche'));
        if (k && minuteries[k]) {
          clearTimeout(minuteries[k]);
          var champs = {};
          fe.querySelectorAll('[data-champ]').forEach(function (c) { champs[c.getAttribute('data-champ')] = c.value; });
          enregistrer(pa.f, fe.getAttribute('data-fiche'), champs);
        }
      });
      minuteries = {};
    }
    router();
    chargerServeur().then(function (ok) { if (ok && !document.activeElement.matches('[data-champ]')) { var y = window.scrollY; rafraichir(); window.scrollTo(0, y); } });
  });
  window.addEventListener('pagehide', viderMinuteries);
  window.addEventListener('online', envoyer);

  function rafraichir() {
    var h = lireHash(location.hash);
    if (h) afficherPhoto(h.n); else afficherAccueil();
  }

  router();
  chargerServeur().then(function (ok) { if (ok) rafraichir(); envoyer(); });
})();
