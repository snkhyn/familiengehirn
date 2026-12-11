// ---------------------------------------------------------------------------
// WebUntis: erst einmal nur prüfen, ob der Stundenplan überhaupt abrufbar ist.
//
// In "Einstellungen.gs" ganz unten ergänzen:
//
//   var UNTIS_SERVER = 'gymnasium-osterholz-scharmbeck.webuntis.com';
//   var UNTIS_SCHULE = '';            // leer lassen, der Test sucht den Namen selbst
//   var UNTIS_KINDER = [
//     { name: 'Tammo', benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' },
//     { name: 'Meta',  benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' }
//   ];
//
// Dann oben die Funktion "untisTest" auswählen und auf "Ausführen" klicken.
//
// Dieser Test schreibt nur ins Protokoll. Er trägt nichts ein und ändert nichts.
// ---------------------------------------------------------------------------

var UNTIS_KUNDE = 'Familiengehirn';   // Name, mit dem wir uns bei WebUntis melden
var UNTIS_TAGE = 7;                   // so viele Tage voraus wird im Test abgefragt

function untisTest() {
  var server = typeof UNTIS_SERVER !== 'undefined' ? String(UNTIS_SERVER || '') : '';
  var kinder = typeof UNTIS_KINDER !== 'undefined' ? UNTIS_KINDER : null;
  if (!server || !kinder || !kinder.length) {
    Logger.log('In "Einstellungen.gs" fehlen UNTIS_SERVER und UNTIS_KINDER. Siehe oben in dieser Datei.');
    return;
  }
  server = server.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  var namen = untisSchulnamen_(server);
  Logger.log('Server: ' + server);

  kinder.forEach(function (kind) {
    Logger.log('');
    Logger.log('--- ' + kind.name + ' ---');
    var sitzung = null;
    for (var i = 0; i < namen.length && !sitzung; i++) {
      try {
        sitzung = untisAnmelden_(server, namen[i], kind.benutzer, kind.passwort);
        Logger.log('Anmeldung hat geklappt. Schulname: "' + namen[i] + '"' +
          ', Art: ' + untisArt_(sitzung.personType) + ', Nummer: ' + sitzung.personId);
      } catch (err) {
        Logger.log('Schulname "' + namen[i] + '": ' + err.message);
        // Stimmen Benutzername oder Passwort nicht, hören wir sofort auf:
        // mehrere Fehlversuche hintereinander können das Konto sperren.
        if (untisZugangFalsch_(err.message)) {
          Logger.log('Benutzername oder Passwort stimmt nicht. Weitere Versuche könnten das Konto sperren, daher Abbruch.');
          break;
        }
      }
    }
    if (!sitzung) { Logger.log('Keine Anmeldung möglich.'); return; }

    Logger.log('Antwort der Anmeldung: ' + JSON.stringify(sitzung.anmeldung));
    untisWegeSuchen_(sitzung);
    untisAbmelden_(sitzung);
  });
}

// Mögliche Schulnamen: erst der aus den Einstellungen, dann der aus der Adresse
function untisSchulnamen_(server) {
  var namen = [];
  if (typeof UNTIS_SCHULE !== 'undefined' && UNTIS_SCHULE) { namen.push(String(UNTIS_SCHULE)); }
  var ausAdresse = server.split('.')[0];
  if (namen.indexOf(ausAdresse) < 0) { namen.push(ausAdresse); }
  if (namen.indexOf('') < 0) { namen.push(''); }
  return namen;
}

// Probiert der Reihe nach die Wege, über die WebUntis einen Stundenplan herausgibt,
// und schreibt ins Protokoll, welcher antwortet.
function untisWegeSuchen_(sitzung) {
  var heute = new Date();
  var bis = new Date(heute.getTime() + UNTIS_TAGE * 24 * 3600 * 1000);

  // 1. Der klassische Weg mit der Kennung aus der Anmeldung
  untisVersuch_('Stundenplan für die eigene Kennung (Typ ' + sitzung.personType + ')', function () {
    return untisStundenplanZeigen_(untisStundenplan_(sitzung, sitzung.personId, sitzung.personType, heute, bis));
  });

  // 2. Derselbe Weg, aber als Schüler (Typ 5)
  untisVersuch_('Stundenplan als Schüler (Typ 5)', function () {
    return untisStundenplanZeigen_(untisStundenplan_(sitzung, sitzung.personId, 5, heute, bis));
  });

  // 3. Die neueren Adressen, die auch die Webseite selbst benutzt
  var kinder = [];
  untisVersuch_('Angaben zum Konto', function () {
    var a = untisHolen_(sitzung, '/WebUntis/api/rest/view/v1/app/data');
    kinder = untisKinderSuchen_(a.daten);
    return a.kurz + (kinder.length ? '\n    Gefundene Kinder: ' + JSON.stringify(kinder) : '');
  });

  var ziele = [{ id: sitzung.personId, name: 'eigene Kennung' }];
  kinder.forEach(function (k) { ziele.push({ id: k.id, name: k.name || ('Kind ' + k.id) }); });
  ziele.forEach(function (ziel) {
    untisVersuch_('Stundenplan über die neue Adresse, ' + ziel.name + ' (' + ziel.id + ')', function () {
      return untisHolen_(sitzung, '/WebUntis/api/rest/view/v1/timetable/entries' +
        '?start=' + untisIso_(heute) + '&end=' + untisIso_(bis) +
        '&format=2&resourceType=STUDENT&resources=' + encodeURIComponent(ziel.id) +
        '&timetableType=MY&layout=START_TIME').kurz;
    });
  });

  // 4. Die Liste der Schüler, falls das Konto sie sehen darf
  untisVersuch_('Liste der Schüler', function () {
    var a = untisRufen_(sitzung, 'getStudents', {});
    return (a.ergebnis || []).length + ' Einträge: ' + JSON.stringify((a.ergebnis || []).slice(0, 3));
  });
}

function untisVersuch_(was, fn) {
  try {
    Logger.log('[OK] ' + was + ': ' + fn());
  } catch (err) {
    Logger.log('[--] ' + was + ': ' + err.message);
  }
}

function untisStundenplanZeigen_(stunden) {
  if (!stunden.length) { return 'keine Stunden geliefert'; }
  var zeilen = stunden.slice(0, 10).map(function (s) {
    return '\n    ' + s.datum + '  ' + s.von + '-' + s.bis + '  ' + (s.fach || '?') +
      (s.raum ? ' (' + s.raum + ')' : '') +
      (s.ausfall ? '  FÄLLT AUS' : (s.vertretung ? '  VERTRETUNG' : '')) +
      (s.hinweis ? '  [' + s.hinweis + ']' : '');
  });
  return stunden.length + ' Stunden' + zeilen.join('') +
    (stunden.length > 10 ? '\n    … und ' + (stunden.length - 10) + ' weitere' : '');
}

// Sucht in der Antwort nach Kindern, egal wie tief sie stecken
function untisKinderSuchen_(daten) {
  var gefunden = [];
  function schauen(x, tiefe) {
    if (!x || tiefe > 6 || gefunden.length > 6) { return; }
    if (Array.isArray(x)) { x.forEach(function (y) { schauen(y, tiefe + 1); }); return; }
    if (typeof x !== 'object') { return; }
    Object.keys(x).forEach(function (schl) {
      if (/^(children|students|kinder)$/i.test(schl) && Array.isArray(x[schl])) {
        x[schl].forEach(function (k) {
          if (k && k.id) {
            gefunden.push({ id: k.id, name: k.displayName || k.longName || k.name || '' });
          }
        });
      }
      schauen(x[schl], tiefe + 1);
    });
  }
  schauen(daten, 0);
  return gefunden;
}

function untisIso_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

// Eine einfache Abfrage an die neueren Adressen, mit der Sitzung aus der Anmeldung
function untisHolen_(sitzung, pfad) {
  var r = UrlFetchApp.fetch('https://' + sitzung.server + pfad, {
    method: 'get', muteHttpExceptions: true,
    headers: { 'User-Agent': UNTIS_KUNDE, Accept: 'application/json', Cookie: sitzung.kekse }
  });
  var text = r.getContentText();
  if (r.getResponseCode() !== 200) { throw new Error('Fehler ' + r.getResponseCode() + ' – ' + text.slice(0, 160)); }
  var daten = null;
  try { daten = JSON.parse(text); } catch (err) { throw new Error('keine verwertbare Antwort: ' + text.slice(0, 160)); }
  return { daten: daten, kurz: text.length + ' Zeichen: ' + text.slice(0, 500) };
}

function untisZugangFalsch_(meldung) {
  return /-850[45]|credential|password|passwort|benutzer|user|locked|gesperrt/i.test(String(meldung || ''));
}

function untisArt_(typ) {
  return { 1: 'Klasse', 2: 'Lehrkraft', 3: 'Fach', 4: 'Raum', 5: 'Schüler' }[typ] || ('Typ ' + typ + ', vermutlich Elternzugang');
}

function untisAnmelden_(server, schule, benutzer, passwort) {
  var antwort = untisRufen_({ server: server, schule: schule, kekse: '' }, 'authenticate', {
    user: String(benutzer || ''), password: String(passwort || ''), client: UNTIS_KUNDE
  });
  if (!antwort.ergebnis || !antwort.ergebnis.sessionId) { throw new Error('Keine Sitzung bekommen.'); }
  return {
    server: server, schule: schule, kekse: antwort.kekse, anmeldung: antwort.ergebnis,
    personId: antwort.ergebnis.personId, personType: antwort.ergebnis.personType,
    klasseId: antwort.ergebnis.klasseId
  };
}

function untisAbmelden_(sitzung) {
  try { untisRufen_(sitzung, 'logout', {}); } catch (err) { /* nicht schlimm */ }
}

function untisStundenplan_(sitzung, id, typ, von, bis) {
  var antwort = untisRufen_(sitzung, 'getTimetable', {
    options: {
      startDate: Number(untisDatum_(von)), endDate: Number(untisDatum_(bis)),
      element: { id: Number(id), type: Number(typ) },
      onlyBaseTimetable: false, showBooking: true, showInfo: true,
      showSubstText: true, showLsText: true, showStudentgroup: true
    }
  });
  var liste = (antwort.ergebnis || []).map(function (s) {
    var code = String(s.code || '');
    return {
      datum: untisDatumLesbar_(s.date),
      sortier: String(s.date) + untisUhrzeit_(s.startTime).replace(':', ''),
      von: untisUhrzeit_(s.startTime),
      bis: untisUhrzeit_(s.endTime),
      fach: untisNamen_(s.su),
      lehrer: untisNamen_(s.te),
      raum: untisNamen_(s.ro),
      ausfall: code === 'cancelled',
      vertretung: code === 'irregular',
      hinweis: [s.substText, s.info, s.lstext].filter(function (x) { return x; }).join(' · ')
    };
  });
  liste.sort(function (a, b) { return a.sortier < b.sortier ? -1 : 1; });
  return liste;
}

function untisNamen_(liste) {
  return (liste || []).map(function (x) { return x.longname || x.name || ''; })
    .filter(function (x) { return x; }).join(', ');
}

function untisDatum_(d) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function untisDatumLesbar_(zahl) {
  var s = String(zahl);
  return s.slice(6, 8) + '.' + s.slice(4, 6) + '.';
}

function untisUhrzeit_(zahl) {
  var s = '0000' + String(zahl || 0);
  s = s.slice(-4);
  return s.slice(0, 2) + ':' + s.slice(2);
}

// Ein Aufruf an WebUntis. Die Sitzung hängt am Keks (JSESSIONID), den wir mitschleppen.
function untisRufen_(sitzung, methode, parameter) {
  var url = 'https://' + sitzung.server + '/WebUntis/jsonrpc.do' +
    (sitzung.schule ? '?school=' + encodeURIComponent(sitzung.schule) : '');
  var kopf = { 'User-Agent': UNTIS_KUNDE };
  if (sitzung.kekse) { kopf.Cookie = sitzung.kekse; }
  var r = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: kopf,
    payload: JSON.stringify({ id: 'fg', method: methode, params: parameter || {}, jsonrpc: '2.0' })
  });
  if (r.getResponseCode() !== 200) { throw new Error('WebUntis antwortet mit Fehler ' + r.getResponseCode() + '.'); }
  var daten;
  try { daten = JSON.parse(r.getContentText()); } catch (err) { throw new Error('Unerwartete Antwort von WebUntis.'); }
  if (daten.error) { throw new Error((daten.error.message || 'Fehler') + ' (Code ' + daten.error.code + ')'); }
  return { ergebnis: daten.result, kekse: untisKekse_(r) || sitzung.kekse };
}

function untisKekse_(r) {
  var kopf = r.getAllHeaders();
  var roh = kopf['Set-Cookie'] || kopf['set-cookie'];
  if (!roh) { return ''; }
  var liste = (typeof roh === 'string') ? [roh] : roh;
  return liste.map(function (k) { return String(k).split(';')[0]; }).join('; ');
}
