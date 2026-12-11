// ---------------------------------------------------------------------------
// WebUntis: erst einmal nur prüfen, ob der Stundenplan überhaupt abrufbar ist.
//
// In "Einstellungen.gs" ganz unten ergänzen:
//
//   var UNTIS_SERVER   = 'gymnasium-osterholz-scharmbeck.webuntis.com';
//   var UNTIS_SCHULE   = '';          // leer lassen, der Test sucht den Namen selbst
//   var UNTIS_NACHNAME = 'Hayen';     // Nachname der Kinder, so wie er in der Schule steht
//   var UNTIS_KINDER = [
//     { name: 'Tammo', benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' },
//     { name: 'Meta',  benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' }
//   ];
//
// Dann oben die Funktion "untisTest" auswählen und auf "Ausführen" klicken.
//
// Dieser Test schreibt nur ins Protokoll. Er trägt nichts ein und ändert nichts.
// Namen fremder Kinder landen nicht im Protokoll: gesucht wird nur nach UNTIS_NACHNAME.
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
  if (!untisNachname_()) {
    Logger.log('Hinweis: UNTIS_NACHNAME fehlt in "Einstellungen.gs". Die Schülerliste wird dann nicht durchsucht.');
  }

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

    untisWegeSuchen_(sitzung, kind);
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

function untisNachname_() {
  return typeof UNTIS_NACHNAME !== 'undefined' ? String(UNTIS_NACHNAME || '').trim() : '';
}

// ---------------------------------------------------------------------------
// Teil 1: Welche Kennung gehört zu dem Kind?
// Teil 2: Über welche Adresse kommt der Stundenplan zu dieser Kennung?
// ---------------------------------------------------------------------------
function untisWegeSuchen_(sitzung, kind) {
  var heute = new Date();
  var bis = new Date(heute.getTime() + UNTIS_TAGE * 24 * 3600 * 1000);
  var gefunden = [];

  function merken(id, woher, name) {
    if (!id) { return; }
    for (var i = 0; i < gefunden.length; i++) {
      if (String(gefunden[i].id) === String(id)) { return; }
    }
    gefunden.push({ id: id, woher: woher, name: name || '' });
  }

  Logger.log('Suche nach der Kennung des Kindes:');

  // a) Die Auswahlliste, die die WebUntis-Seite selbst anzeigt.
  //    Bei einem Elternzugang stehen dort genau die eigenen Kinder drin.
  untisVersuch_('  Auswahlliste der Stundenplan-Seite', function () {
    var a = untisHolen_(sitzung, '/WebUntis/api/public/timetable/weekly/pageconfig?type=5');
    var liste = untisElemente_(a.daten);
    liste.forEach(function (e) { merken(e.id, 'Auswahlliste', e.name); });
    return liste.length + ' Einträge' + untisZeigen_(liste);
  });

  // b) Die Kontoangaben, zwei Adressen (je nach WebUntis-Version)
  ['/WebUntis/api/rest/view/v1/app/data', '/WebUntis/api/app/data'].forEach(function (pfad) {
    untisVersuch_('  Kontoangaben ' + pfad, function () {
      var a = untisHolen_(sitzung, pfad);
      var liste = untisKinderSuchen_(a.daten);
      liste.forEach(function (e) { merken(e.id, 'Kontoangaben', e.name); });
      return liste.length ? liste.length + ' Kinder' + untisZeigen_(liste) : 'antwortet, nennt aber keine Kinder';
    });
  });

  // c) Gezielte Suche nach Vor- und Nachname. Liefert nur eine Nummer zurück.
  var nachname = untisNachname_();
  if (nachname) {
    untisVersuch_('  Suche nach "' + kind.name + ' ' + nachname + '"', function () {
      var a = untisRufen_(sitzung, 'getPersonId', { type: 5, sn: nachname, fn: kind.name, dob: 0 });
      if (!a.ergebnis) { throw new Error('nichts gefunden'); }
      merken(a.ergebnis, 'Namenssuche', kind.name);
      return 'Kennung ' + a.ergebnis;
    });

    // d) Notnagel: die Schülerliste durchsuchen. Nur Treffer kommen ins Protokoll,
    //    fremde Namen nicht.
    untisVersuch_('  Schülerliste nach "' + nachname + '" durchsuchen', function () {
      var a = untisRufen_(sitzung, 'getStudents', {});
      var alle = a.ergebnis || [];
      var treffer = alle.filter(function (s) {
        return String(s.longName || '').toLowerCase() === nachname.toLowerCase();
      }).slice(0, 6);
      treffer.forEach(function (s) { merken(s.id, 'Schülerliste', s.foreName + ' ' + s.longName); });
      return alle.length + ' Einträge durchsucht, ' + treffer.length + ' davon mit diesem Nachnamen' +
        untisZeigen_(treffer.map(function (s) { return { id: s.id, name: s.foreName }; }));
    });
  }

  if (!gefunden.length) {
    Logger.log('Keine Kennung gefunden. Ohne sie lässt sich kein Stundenplan abrufen.');
    return;
  }

  // Teil 2: Woher kommen die Namen der Fächer, Räume und Lehrkräfte?
  Logger.log('');
  Logger.log('Verzeichnisse der Schule:');
  [['getSubjects', 'Fächer'], ['getRooms', 'Räume'], ['getKlassen', 'Klassen']].forEach(function (paar) {
    untisVersuch_('  ' + paar[1] + ' (' + paar[0] + ')', function () {
      var liste = untisRufen_(sitzung, paar[0], {}).ergebnis || [];
      return liste.length + ' Einträge, zum Beispiel: ' + JSON.stringify(liste.slice(0, 3));
    });
  });
  untisVersuch_('  Lehrkräfte (getTeachers)', function () {
    var liste = untisRufen_(sitzung, 'getTeachers', {}).ergebnis || [];
    return liste.length + ' Einträge, Felder: ' + Object.keys(liste[0] || {}).join(', ');
  });

  // Teil 3: für jede gefundene Kennung die Wege im Einzelnen ansehen
  gefunden.slice(0, 4).forEach(function (ziel) {
    Logger.log('');
    Logger.log('Stundenplan für Kennung ' + ziel.id +
      (ziel.name ? ' (' + ziel.name + ')' : '') + ', gefunden über: ' + ziel.woher);

    untisVersuch_('  klassischer Weg (getTimetable, Typ 5)', function () {
      var roh = untisRufen_(sitzung, 'getTimetable', untisPlanFrage_(ziel.id, 5, heute, bis)).ergebnis || [];
      if (!roh.length) { return 'keine Stunden geliefert'; }
      return roh.length + ' Stunden. So sieht eine davon aus:\n    ' +
        JSON.stringify(roh[0]).slice(0, 700);
    });

    untisVersuch_('  Weg der Webseite (weekly/data)', function () {
      var a = untisHolen_(sitzung, '/WebUntis/api/public/timetable/weekly/data' +
        '?elementType=5&elementId=' + encodeURIComponent(ziel.id) +
        '&date=' + untisIso_(heute) + '&formatId=1');
      return untisWocheZeigen_(a.daten, ziel.id);
    });
  });
}

// Zeigt die ersten Stunden aus der Antwort der Wochenplan-Adresse, mit Namen
function untisWocheZeigen_(daten, id) {
  var d = daten && daten.data && daten.data.result && daten.data.result.data;
  if (!d) { throw new Error('unerwarteter Aufbau der Antwort'); }

  var namen = {};
  (d.elements || []).forEach(function (e) {
    if (e && e.id) { namen[e.type + '/' + e.id] = e.longName || e.displayname || e.name || ''; }
  });

  var stunden = [];
  var topf = d.elementPeriods || {};
  Object.keys(topf).forEach(function (schl) {
    if (Array.isArray(topf[schl])) { stunden = stunden.concat(topf[schl]); }
  });
  if (!stunden.length) { throw new Error('antwortet, liefert aber keine Stunden'); }

  stunden.sort(function (a, b) {
    return (a.date * 10000 + a.startTime) - (b.date * 10000 + b.startTime);
  });

  function teile(stunde, typ) {
    return (stunde.elements || []).filter(function (e) { return e.type === typ; })
      .map(function (e) { return namen[typ + '/' + e.id] || ('Nr. ' + e.id); }).join(', ');
  }

  var zeilen = stunden.slice(0, 6).map(function (s) {
    return '\n    ' + untisDatumLesbar_(s.date) + '  ' + untisUhrzeit_(s.startTime) + '-' + untisUhrzeit_(s.endTime) +
      '  ' + (teile(s, 3) || '?') +
      (teile(s, 4) ? ' (' + teile(s, 4) + ')' : '') +
      (teile(s, 2) ? ' bei ' + teile(s, 2) : '') +
      '  [' + (s.cellState || '?') + ']' +
      (s.substText ? ' ' + s.substText : '') +
      (s.lessonText ? ' ' + s.lessonText : '');
  });

  return stunden.length + ' Stunden, ' + (d.elements || []).length + ' Namen dazu:' + zeilen.join('') +
    (stunden.length > 6 ? '\n    … und ' + (stunden.length - 6) + ' weitere' : '');
}

function untisVersuch_(was, fn) {
  try {
    Logger.log('[OK] ' + was + ': ' + fn());
  } catch (err) {
    Logger.log('[--] ' + was + ': ' + err.message);
  }
}

function untisZeigen_(liste) {
  if (!liste || !liste.length) { return ''; }
  return ': ' + liste.map(function (e) {
    return (e.name ? e.name + ' ' : '') + '(' + e.id + ')';
  }).join(', ');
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

// Liest die Auswahlliste der Stundenplan-Seite aus
function untisElemente_(daten) {
  var d = daten && daten.data || daten || {};
  var roh = d.elements || (d.result && d.result.elements) || [];
  if (!Array.isArray(roh)) { return []; }
  return roh.filter(function (e) { return e && e.id; }).slice(0, 8).map(function (e) {
    return { id: e.id, name: e.displayname || e.longName || e.name || '' };
  });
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
    headers: {
      'User-Agent': UNTIS_KUNDE, Accept: 'application/json',
      Cookie: untisKekseMitSchule_(sitzung)
    }
  });
  var text = r.getContentText();
  if (r.getResponseCode() !== 200) { throw new Error('Fehler ' + r.getResponseCode() + ' – ' + text.slice(0, 160)); }
  var daten = null;
  try { daten = JSON.parse(text); } catch (err) { throw new Error('keine verwertbare Antwort: ' + text.slice(0, 160)); }
  return { daten: daten, kurz: text.length + ' Zeichen: ' + text.slice(0, 400) };
}

// Die Seite setzt neben der Sitzung noch einen Keks mit dem Schulnamen.
function untisKekseMitSchule_(sitzung) {
  var kekse = sitzung.kekse || '';
  if (sitzung.schule && kekse.indexOf('schoolname=') < 0) {
    kekse += (kekse ? '; ' : '') + 'schoolname="_' + Utilities.base64Encode(sitzung.schule) + '"';
  }
  return kekse;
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

function untisPlanFrage_(id, typ, von, bis) {
  return {
    options: {
      startDate: Number(untisDatum_(von)), endDate: Number(untisDatum_(bis)),
      element: { id: Number(id), type: Number(typ) },
      onlyBaseTimetable: false, showBooking: true, showInfo: true,
      showSubstText: true, showLsText: true, showStudentgroup: true
    }
  };
}

function untisStundenplan_(sitzung, id, typ, von, bis) {
  var antwort = untisRufen_(sitzung, 'getTimetable', untisPlanFrage_(id, typ, von, bis));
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
