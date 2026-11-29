/* Qui est sur la photo ? — page simple pour identifier les personnes sur des photos.
   Les textes sont gardés sur l'appareil puis envoyés vers une feuille Google Sheets
   (voir config.js et LISEZMOI.md). */
(function () {
  'use strict';

  var PHOTOS = window.PHOTOS || [];
  var URL_SHEET = ((window.CONFIG && window.CONFIG.URL_GOOGLE_SHEET) || '').trim();
  var LS_DONNEES = 'qui-photo-donnees-v1';
  var LS_ENVOIS = 'qui-photo-envois-v1';
  var LS_NOMS_VISIBLES = 'qui-photo-noms-visibles';

  var donnees = lireLocal(LS_DONNEES, {});   // ce que l'on sait (clé -> fiche)
  var envois = lireLocal(LS_ENVOIS, {});     // fiches pas encore envoyées
  var envoiEnCours = false;
  var relance = null;
  var modeAjout = false;
  var minuteries = {};
  var app = document.getElementById('app');

  // ---------------------------------------------------------------- outils
  function lireLocal(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function ecrireLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* rien */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cle(photo, pid) { return photo + '#' + pid; }
  function nombre(v) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  function fiche(photo, pid) { var k = cle(photo, pid); return envois[k] || donnees[k] || null; }
  function numeroPhoto(p) { return PHOTOS.indexOf(p) + 1; }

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
    modeAjout = false;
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

  function afficherPhoto(i) {
    var p = PHOTOS[i - 1];
    if (!p) { location.hash = ''; return; }
    var pers = personnes(p);
    var nomsVisibles = lireLocal(LS_NOMS_VISIBLES, true);
    var grand = Math.max(p.w, p.h);

    var reperes = pers.map(function (pe) {
      var d = (pe.s || 8) / 100 * grand * 1.25;               // diamètre en px de la photo
      var w = d / p.w * 100, h = d / p.h * 100;
      return '<button class="repere" data-repere="' + esc(pe.id) + '" aria-label="Personne ' + pe.n + '" style="left:' + pe.x + '%;top:' + pe.y +
        '%;width:' + w.toFixed(2) + '%;height:' + h.toFixed(2) + '%"><span class="numero">' + pe.n + '</span>' +
        (pe.nom && pe.nom.trim() ? '<span class="nom-sur-photo">' + esc(pe.nom) + '</span>' : '') + '</button>';
    }).join('');

    var fiches = pers.map(function (pe) {
      var k = cle(p.f, pe.id);
      var dejaEnvoye = !(k in envois);
      return '<div class="fiche" id="fiche-' + esc(pe.id) + '" data-fiche="' + esc(pe.id) + '">' +
        '<button class="visage" data-voir="' + esc(pe.id) + '" aria-label="Montrer sur la photo" style="' + styleVisage(p, pe, 130) + '"><span class="numero">' + pe.n + '</span></button>' +
        '<div><h3>Personne n° ' + pe.n + '</h3>' +
        '<label for="nom-' + esc(pe.id) + '">Qui est-ce ? (nom, prénom)</label>' +
        '<input type="text" id="nom-' + esc(pe.id) + '" data-champ="nom" value="' + esc(pe.nom) + '" autocomplete="off" autocorrect="off" spellcheck="false">' +
        '<label for="texte-' + esc(pe.id) + '">Ce que vous savez sur cette personne</label>' +
        '<textarea id="texte-' + esc(pe.id) + '" data-champ="texte" placeholder="Par exemple : lien de parenté, métier, où elle habitait…">' + esc(pe.texte) + '</textarea>' +
        '<div class="actions-fiche"><button class="bouton vert" data-enregistrer>Enregistrer</button>' +
        '<span class="statut' + (dejaEnvoye ? '' : ' attente') + '" data-statut="' + esc(k) + '">' + (dejaEnvoye ? '' : '⏳ Sera envoyé plus tard') + '</span>' +
        '<button class="bouton discret retirer" data-retirer>Retirer ce cercle</button></div></div></div>';
    }).join('');

    var rp = fiche(p.f, 'photo') || {};
    var kp = cle(p.f, 'photo');
    var fichePhoto = '<div class="fiche fiche-photo" data-fiche="photo"><div>' +
      '<label for="texte-photo">Où et quand a été prise cette photo ? (lieu, année, occasion…)</label>' +
      '<textarea id="texte-photo" data-champ="texte">' + esc(rp.texte || '') + '</textarea>' +
      '<div class="actions-fiche"><button class="bouton vert" data-enregistrer>Enregistrer</button>' +
      '<span class="statut" data-statut="' + esc(kp) + '"></span></div></div></div>';

    app.innerHTML = bandeaux() +
      '<div class="barre"><a class="bouton" href="#">◀ Toutes les photos</a><span class="titre-photo">Photo ' + i + ' sur ' + PHOTOS.length + '</span></div>' +
      '<div class="page">' +
      '<div class="zone-photo"><div class="cadre-photo' + (nomsVisibles ? '' : ' cacher-noms') + '" id="cadre">' +
      '<img src="photos/' + esc(p.f) + '" width="' + p.w + '" height="' + p.h + '" alt="Photo ' + i + '" draggable="false">' + reperes + '</div>' +
      '<div id="zone-consigne-ajout"></div>' +
      '<p class="aide-photo">' + (pers.length ? 'Touchez un <strong>numéro jaune</strong> pour écrire qui c\'est.' : 'Aucune personne n\'est repérée sur cette photo.') + '</p>' +
      '<div class="outils-photo">' +
      '<button class="bouton" data-ajouter>➕ Il manque quelqu\'un</button>' +
      (pers.length ? '<button class="bouton discret" data-noms>' + (nomsVisibles ? 'Cacher les noms sur la photo' : 'Montrer les noms sur la photo') + '</button>' : '') +
      '</div></div>' +
      (pers.length ? '<h2 class="titre-section">Les personnes sur la photo</h2><div class="fiches">' + fiches + '</div>' : '') +
      '<h2 class="titre-section">La photo</h2><div class="fiches">' + fichePhoto + '</div>' +
      '<div class="navigation">' +
      '<a class="bouton" href="#photo-' + (i - 1) + '"' + (i > 1 ? '' : ' style="visibility:hidden"') + '>◀ Photo précédente</a>' +
      '<a class="bouton principal" href="#photo-' + (i + 1) + '"' + (i < PHOTOS.length ? '' : ' style="visibility:hidden"') + '>Photo suivante ▶</a>' +
      '</div></div>';
    majBandeau();
    majConsigneAjout();
  }

  function photoCourante() {
    var m = /^#photo-(\d+)$/.exec(location.hash);
    return m ? PHOTOS[parseInt(m[1], 10) - 1] : null;
  }

  function eclairer(el) {
    if (!el) return;
    el.classList.remove('eclaire');
    void el.offsetWidth;
    el.classList.add('eclaire');
    setTimeout(function () { el.classList.remove('eclaire'); }, 2500);
  }

  function majConsigneAjout() {
    var z = document.getElementById('zone-consigne-ajout');
    var cadre = document.getElementById('cadre');
    if (!z || !cadre) return;
    cadre.classList.toggle('mode-ajout', modeAjout);
    z.innerHTML = modeAjout
      ? '<div class="consigne-ajout"><span>👆 Touchez maintenant le visage de la personne sur la photo.</span><button class="bouton discret" data-annuler-ajout>Annuler</button></div>'
      : '';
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

    if ((el = t.closest('[data-annuler-ajout]'))) { modeAjout = false; majConsigneAjout(); return; }

    if ((el = t.closest('[data-ajouter]'))) {
      modeAjout = true; majConsigneAjout();
      document.getElementById('cadre').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (modeAjout && t.closest('#cadre')) {
      var p = photoCourante();
      var img = document.querySelector('#cadre img');
      var rect = img.getBoundingClientRect();
      var x = (e.clientX - rect.left) / rect.width * 100;
      var y = (e.clientY - rect.top) / rect.height * 100;
      if (x < 0 || x > 100 || y < 0 || y > 100) return;
      var tailles = personnes(p).map(function (q) { return q.s; }).sort(function (a, b) { return a - b; });
      var s = tailles.length ? tailles[Math.floor(tailles.length / 2)] : 8;
      var pid = 'm' + Date.now();
      enregistrer(p.f, pid, { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, taille: s, nom: '', texte: '', supprime: false });
      modeAjout = false;
      afficherPhoto(numeroPhoto(p));
      var f = document.getElementById('fiche-' + pid);
      if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); eclairer(f); }
      return;
    }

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

    if ((el = t.closest('[data-retirer]'))) {
      var fe = el.closest('[data-fiche]');
      var num = fe.querySelector('h3').textContent;
      if (!window.confirm('Retirer le cercle de la « ' + num + ' » ?\n(À faire seulement si ce n\'est pas une personne, ou si elle est en double.)')) return;
      var ph = photoCourante();
      var nomActuel = fe.querySelector('[data-champ="nom"]').value;
      var texteActuel = fe.querySelector('[data-champ="texte"]').value;
      enregistrer(ph.f, fe.getAttribute('data-fiche'), { nom: nomActuel, texte: texteActuel, supprime: true });
      var y0 = window.scrollY;
      afficherPhoto(numeroPhoto(ph));
      window.scrollTo(0, y0);
      return;
    }

    if ((el = t.closest('[data-noms]'))) {
      var vis = !lireLocal(LS_NOMS_VISIBLES, true);
      ecrireLocal(LS_NOMS_VISIBLES, vis);
      document.getElementById('cadre').classList.toggle('cacher-noms', !vis);
      el.textContent = vis ? 'Cacher les noms sur la photo' : 'Montrer les noms sur la photo';
    }
  });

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
    var m = /^#photo-(\d+)$/.exec(location.hash);
    if (m) afficherPhoto(parseInt(m[1], 10)); else afficherAccueil();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () {
    var ancien = hashPrecedent; hashPrecedent = location.hash;
    var mm = /^#photo-(\d+)$/.exec(ancien);
    if (mm) {               // enregistrer les frappes de la photo qu'on quitte
      var pa = PHOTOS[parseInt(mm[1], 10) - 1];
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
    var m = /^#photo-(\d+)$/.exec(location.hash);
    if (m) afficherPhoto(parseInt(m[1], 10)); else afficherAccueil();
  }

  router();
  chargerServeur().then(function (ok) { if (ok) rafraichir(); envoyer(); });
})();
