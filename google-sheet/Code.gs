/** @OnlyCurrentDoc */
/*
 * Script à coller dans Google Sheets (Extensions > Apps Script).
 * Il reçoit les textes saisis sur la page « Qui est sur la photo ? »
 * et les range dans l'onglet « Annotations » : une ligne par personne et par photo.
 *
 * Protections :
 *  - la ligne @OnlyCurrentDoc ci-dessus limite le script à CE classeur
 *    (il n'a aucun accès à vos autres feuilles Google) ;
 *  - seuls les photos et numéros de personnes existants sont acceptés ;
 *  - la longueur des textes est limitée ;
 *  - personne ne peut masquer un visage depuis l'extérieur.
 */
var NOM_ONGLET = 'Annotations';
var COLONNES = ['cle', 'photo', 'personne', 'x', 'y', 'taille', 'nom', 'texte', 'supprime', 'modifie_le'];
var MAX_NOM = 200;
var MAX_TEXTE = 5000;

// Photos et numéros de personnes acceptés (repris de donnees/photos.js).
var AUTORISES = {
  "1.jpg": ["v1"],
  "2.jpg": ["v1"],
  "3.jpg": ["v1", "v2", "v3", "v4"],
  "4.jpg": ["v1", "v2", "v3", "v4", "v5", "v6"],
  "5.jpg": ["v1", "v2", "v3"],
  "6.jpg": ["v1", "v2", "v3", "v4", "v5", "v6"],
  "7.jpg": ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11"],
  "8.jpg": ["v1", "v2", "v3", "v4", "v5", "v6", "v7"],
  "9.jpg": ["v1"],
  "10.jpg": ["v1", "v2", "v3", "v4", "v5"],
  "11.jpg": ["v1", "v2"],
  "12.jpg": ["v1", "v2"],
  "13.jpg": ["v1", "v2", "v3"],
  "14.jpg": ["v1"],
  "15.jpg": ["v1", "v2"],
  "16.jpg": ["v1"],
  "17.jpg": ["v1", "v2"],
  "18.jpg": ["v1"],
  "19.jpg": ["v1", "v2", "v3"],
  "20.jpg": ["v1", "v2"],
  "21.jpg": ["v1", "v2", "v3"],
  "22.jpg": ["v1"],
  "23.jpg": ["v1", "v2"],
  "24.jpg": ["v1", "v2", "v3"],
  "25.jpg": ["v1", "v2", "v3"],
  "26.jpg": ["v1"],
  "27.jpg": ["v1", "v2", "v3", "v4"],
  "28.jpg": ["v1", "v2", "v3", "v4", "v5"],
  "29.jpg": ["v1"],
  "30.jpg": ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9"],
  "31.jpg": ["v1", "v2", "v3", "v4", "v5"],
  "32.jpg": ["v1"],
  "33.jpg": ["v1", "v2", "v3", "v4"],
  "34.jpg": ["v1"],
  "35.jpg": ["v1", "v2", "v3", "v4"],
  "36.jpg": ["v1", "v2", "v3", "v4", "v5"],
  "37.jpg": ["v1", "v2", "v3", "v4", "v5", "v6"],
  "38.jpg": ["v1", "v2", "v3", "v4", "v5"],
  "39.jpg": ["v24"],
  "40.jpg": ["v1"],
  "41.jpg": ["v1"],
  "42.jpg": ["v1", "v2", "v3"],
  "43.jpg": ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9"],
  "44.jpg": ["v1"],
  "45.jpg": ["v1"]
};

function onglet_() {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName(NOM_ONGLET);
  if (!feuille) {
    feuille = classeur.insertSheet(NOM_ONGLET);
    feuille.appendRow(COLONNES);
    feuille.setFrozenRows(1);
    feuille.getRange('A:C').setNumberFormat('@'); // texte brut
  }
  return feuille;
}

function reponse_(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

// Empêche Sheets de prendre un texte commençant par = + - @ pour une formule.
function texte_(v) {
  v = v == null ? '' : String(v);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

// Nombre entre 0 et 100, sinon case vide.
function nombre_(v) {
  var n = Number(v);
  return v !== '' && v != null && isFinite(n) && n >= 0 && n <= 100 ? n : '';
}

// Lecture de tout ce qui a été saisi.
function doGet() {
  var valeurs = onglet_().getDataRange().getValues();
  var entetes = valeurs.shift();
  var lignes = valeurs.map(function (ligne) {
    var o = {};
    entetes.forEach(function (h, i) { o[h] = ligne[i]; });
    return o;
  });
  return reponse_({ ok: true, rows: lignes });
}

// Enregistrement (création ou mise à jour) d'une fiche.
function doPost(e) {
  var verrou = LockService.getScriptLock();
  verrou.waitLock(20000);
  try {
    var d = JSON.parse(e.postData.contents);
    var photo = String(d.photo == null ? '' : d.photo);
    var personne = String(d.personne == null ? '' : d.personne);
    var liste = Object.prototype.hasOwnProperty.call(AUTORISES, photo) ? AUTORISES[photo] : null;
    if (!liste || liste.indexOf(personne) < 0) return reponse_({ ok: false, erreur: 'photo ou personne inconnue' });
    var nom = String(d.nom == null ? '' : d.nom);
    var texte = String(d.texte == null ? '' : d.texte);
    if (nom.length > MAX_NOM || texte.length > MAX_TEXTE) return reponse_({ ok: false, erreur: 'texte trop long' });

    var feuille = onglet_();
    var cle = photo + '#' + personne;
    var ligne = [cle, photo, personne, nombre_(d.x), nombre_(d.y), nombre_(d.taille),
      texte_(nom), texte_(texte), '', new Date()];
    var n = feuille.getLastRow() - 1;
    var cles = n > 0 ? feuille.getRange(2, 1, n, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var pos = cles.indexOf(cle);
    if (pos >= 0) {
      feuille.getRange(pos + 2, 1, 1, ligne.length).setValues([ligne]);
    } else {
      feuille.getRange(feuille.getLastRow() + 1, 1, 1, ligne.length).setValues([ligne]);
    }
    return reponse_({ ok: true });
  } catch (err) {
    return reponse_({ ok: false, erreur: 'requête invalide' });
  } finally {
    verrou.releaseLock();
  }
}
