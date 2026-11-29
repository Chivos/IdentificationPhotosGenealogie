/**
 * Script à coller dans Google Sheets (Extensions > Apps Script).
 * Il reçoit les textes saisis sur la page « Qui est sur la photo ? »
 * et les range dans l'onglet « Annotations » : une ligne par personne et par photo.
 */
var NOM_ONGLET = 'Annotations';
var COLONNES = ['cle', 'photo', 'personne', 'x', 'y', 'taille', 'nom', 'texte', 'supprime', 'modifie_le'];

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
    if (!d.photo || !d.personne) return reponse_({ ok: false, erreur: 'photo ou personne manquante' });
    var feuille = onglet_();
    var cle = d.photo + '#' + d.personne;
    var ligne = [
      cle, String(d.photo), String(d.personne),
      d.x === '' || d.x == null ? '' : Number(d.x),
      d.y === '' || d.y == null ? '' : Number(d.y),
      d.taille === '' || d.taille == null ? '' : Number(d.taille),
      texte_(d.nom), texte_(d.texte), d.supprime ? 'oui' : '', new Date()
    ];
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
    return reponse_({ ok: false, erreur: String(err) });
  } finally {
    verrou.releaseLock();
  }
}
