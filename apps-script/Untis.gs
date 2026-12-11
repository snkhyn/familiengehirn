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

    try {
      var heute = new Date();
      var bis = new Date(heute.getTime() + UNTIS_TAGE * 24 * 3600 * 1000);
      var stunden = untisStundenplan_(sitzung, sitzung.personId, sitzung.personType, heute, bis);
      Logger.log(stunden.length + ' Stunden in den nächsten ' + UNTIS_TAGE + ' Tagen gefunden.');
      stunden.slice(0, 12).forEach(function (s) {
        Logger.log('  ' + s.datum + '  ' + s.von + '-' + s.bis + '  ' + (s.fach || '?') +
          (s.raum ? ' (' + s.raum + ')' : '') +
          (s.ausfall ? '  FÄLLT AUS' : (s.vertretung ? '  VERTRETUNG' : '')) +
          (s.hinweis ? '  [' + s.hinweis + ']' : ''));
      });
      if (stunden.length > 12) { Logger.log('  … und ' + (stunden.length - 12) + ' weitere'); }
    } catch (err) {
      Logger.log('Stundenplan nicht abrufbar: ' + err.message);
    }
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

function untisZugangFalsch_(meldung) {
  return /-850[45]|credential|password|passwort|benutzer|user|locked|gesperrt/i.test(String(meldung || ''));
}

function untisArt_(typ) {
  return { 1: 'Klasse', 2: 'Lehrkraft', 3: 'Fach', 4: 'Raum', 5: 'Schüler' }[typ] || ('Typ ' + typ);
}

function untisAnmelden_(server, schule, benutzer, passwort) {
  var antwort = untisRufen_({ server: server, schule: schule, kekse: '' }, 'authenticate', {
    user: String(benutzer || ''), password: String(passwort || ''), client: UNTIS_KUNDE
  });
  if (!antwort.ergebnis || !antwort.ergebnis.sessionId) { throw new Error('Keine Sitzung bekommen.'); }
  return {
    server: server, schule: schule, kekse: antwort.kekse,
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
