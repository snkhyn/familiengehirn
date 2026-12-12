// ---------------------------------------------------------------------------
// WebUntis: Stundenpläne der Kinder, Ausfall und Vertretung.
//
// In "Einstellungen.gs" ganz unten:
//
//   var UNTIS_SERVER   = 'gymnasium-osterholz-scharmbeck.webuntis.com';
//   var UNTIS_SCHULE   = '';          // leer lassen, der Schulname kommt aus der Adresse
//   var UNTIS_NACHNAME = 'Hayen';     // Nachname der Kinder, so wie er in der Schule steht
//   var UNTIS_KINDER = [
//     { name: 'Tammo', benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' },
//     { name: 'Meta',  benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' }
//   ];
//
// Geht ein Kind auf eine andere Schule, bekommt es seine eigene Adresse dazu.
// UNTIS_SERVER und UNTIS_SCHULE gelten dann nur für die Kinder ohne eigene Angabe:
//
//   { name: 'Meta', benutzer: '...', passwort: '...',
//     server: 'xyz.webuntis.com', schule: 'igs-osterholz-scharmbeck' }
//
// Abgerufen wird der Wochenplan, so wie ihn die WebUntis-Seite selbst anzeigt.
// Namen von Fächern, Räumen und Lehrkräften kommen dabei mit, es müssen also
// keine schulweiten Listen geholt werden.
//
// Geschrieben wird bei WebUntis nichts, nur gelesen.
// ---------------------------------------------------------------------------

var UNTIS_KUNDE = 'Familiengehirn';     // Name, mit dem wir uns bei WebUntis melden
var UNTIS_WOCHE_CACHE = 1500;           // Wochenplan 25 Minuten zwischenspeichern
var UNTIS_SITZUNG_CACHE = 900;          // Anmeldung 15 Minuten weiterbenutzen
var UNTIS_SPERRE_CACHE = 21600;         // nach falschem Passwort 6 Stunden Ruhe
var UNTIS_MAX_WOCHEN = 8;
var SCHULE_AB = '08:00';                // alles, was vorher zu Ende ist, zeigen wir nicht
var UNTIS_MITBRINGEN = 'untisMitbringen';
var UNTIS_KENNUNGEN = 'untisKennungen';

// Was muss zu welchem Fach mit? Wird in der App gepflegt.
var UNTIS_MITBRINGEN_START = [
  { fach: 'Sport', text: 'Sportzeug' },
  { fach: 'Schwimm', text: 'Badesachen' }
];

// ---------------------------------------------------------------------------
// Das, was die App abfragt
// ---------------------------------------------------------------------------

function schule_(von, bis) {
  var mitbringen = mitbringenLesen_();
  var kinder = untisKinderListe_();
  var feste = planFesteListe_();
  if (!kinder.length && !feste.length) {
    return { ok: true, eingerichtet: false, kinder: [], mitbringen: mitbringen };
  }
  var a = untisTagAus_(von) || untisHeute_();
  var b = untisTagAus_(bis) || a;
  if (b.getTime() < a.getTime()) { b = a; }

  var ergebnis = kinder.map(function (kind) {
    try {
      return { name: kind.name, stunden: schulTagFiltern_(untisStunden_(kind, a, b)) };
    } catch (err) {
      return { name: kind.name, stunden: [], fehler: untisFehlerText_(err && err.message) };
    }
  });
  feste.forEach(function (plan) {
    ergebnis.push({ name: plan.name, stunden: schulTagFiltern_(planFesteStunden_(plan, a, b)), fest: true });
  });
  return { ok: true, eingerichtet: true, kinder: ergebnis, mitbringen: mitbringen };
}

// ---------------------------------------------------------------------------
// Feste Stundenpläne: für Schulen ohne WebUntis, von Hand in den Einstellungen
// ---------------------------------------------------------------------------

var PLAN_TAGE = ['', 'Mo', 'Di', 'Mi', 'Do', 'Fr'];

function planFesteListe_() {
  if (typeof PLAN_FEST === 'undefined' || !PLAN_FEST || !PLAN_FEST.length) { return []; }
  return PLAN_FEST.filter(function (p) { return p && p.name; }).slice(0, 4);
}

function planFesteStunden_(plan, a, b) {
  var liste = [];
  var zeiten = (plan.zeiten || []).map(planZeit_);
  var tag = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  var sicher = 0;
  while (tag.getTime() <= b.getTime() && sicher < 70) {
    sicher++;
    var kuerzel = PLAN_TAGE[tag.getDay()];
    // Wochenende, Ferien und Feiertage fallen weg
    if (kuerzel && !planFrei_(tag)) {
      var datum = untisIso_(tag);
      (plan[kuerzel] || []).forEach(function (fach, i) {
        var text = String(fach || '').trim();
        if (!text || !zeiten[i]) { return; }
        liste.push(planStunde_(datum, zeiten[i], text));
      });
      (plan.immer || []).forEach(function (e) {
        if (!e || !e.fach) { return; }
        liste.push(planStunde_(datum, { von: e.von, bis: e.bis }, e.fach));
      });
    }
    tag = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1);
  }
  liste.sort(function (x, y) { return (x.datum + x.von) < (y.datum + y.von) ? -1 : 1; });
  return liste;
}

function planStunde_(datum, zeit, fach) {
  return {
    datum: datum, von: zeit.von, bis: zeit.bis,
    fach: fach, raum: '', lehrer: '', zustand: 'normal', text: ''
  };
}

// '8:00-8:45' wird zu { von: '08:00', bis: '08:45' }
function planZeit_(roh) {
  var teile = String(roh || '').split('-');
  if (teile.length !== 2) { return null; }
  function sauber(x) {
    var m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(x);
    return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
  }
  var von = sauber(teile[0]), bis = sauber(teile[1]);
  return von && bis ? { von: von, bis: bis } : null;
}

function planFrei_(tag) {
  if (typeof schulfrei_ !== 'function') { return false; }
  try { return !!schulfrei_(tag); } catch (err) { return false; }
}

// Betreuung und offener Anfang vor Schulbeginn interessieren an der Wand niemanden
function schulTagFiltern_(liste) {
  return (liste || []).filter(function (s) { return String(s.bis || '') > SCHULE_AB; });
}

function schuleMitbringenSpeichern_(liste) {
  var sauber = (liste || []).map(function (x) {
    return { fach: String(x.fach || '').trim(), text: String(x.text || '').trim() };
  }).filter(function (x) { return x.fach && x.text; }).slice(0, 20);
  PropertiesService.getScriptProperties().setProperty(UNTIS_MITBRINGEN, JSON.stringify(sauber));
  return { ok: true, mitbringen: sauber };
}

function mitbringenLesen_() {
  var roh = PropertiesService.getScriptProperties().getProperty(UNTIS_MITBRINGEN);
  if (roh === null) { return UNTIS_MITBRINGEN_START; }
  try { return JSON.parse(roh) || []; } catch (err) { return []; }
}

// ---------------------------------------------------------------------------
// Stunden holen
// ---------------------------------------------------------------------------

function untisStunden_(kind, a, b) {
  var alle = [];
  var woche = untisMontag_(a);
  var letzte = untisMontag_(b);
  var zaehler = 0;
  while (woche.getTime() <= letzte.getTime() && zaehler < UNTIS_MAX_WOCHEN) {
    alle = alle.concat(untisWocheGespeichert_(kind, woche));
    woche = new Date(woche.getFullYear(), woche.getMonth(), woche.getDate() + 7);
    zaehler++;
  }
  var vonText = untisIso_(a);
  var bisText = untisIso_(b);
  return alle.filter(function (s) { return s.datum >= vonText && s.datum <= bisText; });
}

function untisWocheGespeichert_(kind, montag) {
  var cache = CacheService.getScriptCache();
  var schl = 'untis_w_' + untisSchluessel_(kind.benutzer) + '_' + untisIso_(montag);
  var roh = cache.get(schl);
  if (roh) {
    try { return JSON.parse(roh); } catch (err) { /* abgelaufen, neu holen */ }
  }
  var liste = untisMitSitzung_(kind, function (sitzung) {
    return untisWoche_(sitzung, untisKennung_(sitzung, kind), montag);
  });
  try { cache.put(schl, JSON.stringify(liste), UNTIS_WOCHE_CACHE); } catch (err) { /* zu groß, egal */ }
  return liste;
}

// Holt den Wochenplan und macht daraus eine einfache Liste
function untisWoche_(sitzung, id, montag) {
  var a = untisHolen_(sitzung, '/WebUntis/api/public/timetable/weekly/data' +
    '?elementType=5&elementId=' + encodeURIComponent(id) +
    '&date=' + untisIso_(montag) + '&formatId=1');
  return untisStundenAus_(a.daten);
}

function untisStundenAus_(daten) {
  var d = daten && daten.data && daten.data.result && daten.data.result.data;
  if (!d) { throw new Error('WebUntis antwortet anders als erwartet.'); }

  var namen = {};
  (d.elements || []).forEach(function (e) {
    if (!e || !e.id) { return; }
    var roh = e.longName || e.displayname || e.name || '';
    // Lehrkräfte kommen als Kürzel ("SEE"), die bleiben, wie sie sind
    namen[e.type + '/' + e.id] = Number(e.type) === 2 ? String(roh).trim() : untisSchoen_(roh);
  });
  function teile(stunde, typ) {
    return (stunde.elements || []).filter(function (e) { return Number(e.type) === typ; })
      .map(function (e) { return namen[typ + '/' + e.id] || ''; })
      .filter(function (x) { return x; }).join(', ');
  }

  var roh = [];
  var topf = d.elementPeriods || {};
  Object.keys(topf).forEach(function (s) {
    if (Array.isArray(topf[s])) { roh = roh.concat(topf[s]); }
  });

  var liste = [];
  roh.forEach(function (p) {
    var zustand = untisZustand_(p.cellState);
    if (zustand === 'frei') { return; }
    // Die drei Textfelder enthalten oft dasselbe, das soll nicht dreimal dastehen
    var hinweise = [];
    [p.substText, p.lessonText, p.periodText].forEach(function (x) {
      var t = String(x || '').trim();
      if (t && hinweise.indexOf(t) < 0) { hinweise.push(t); }
    });
    // Ausflüge und Projekttage haben kein Fach. Dann ist der Hinweis der Name.
    var fach = teile(p, 3);
    if (!fach && hinweise.length) { fach = hinweise.shift(); }
    liste.push({
      datum: untisIsoAusZahl_(p.date),
      von: untisUhrzeit_(p.startTime),
      bis: untisUhrzeit_(p.endTime),
      fach: fach,
      raum: teile(p, 4),
      lehrer: teile(p, 2),
      zustand: zustand,
      text: hinweise.join(' · ')
    });
  });
  liste.sort(function (x, y) {
    return (x.datum + x.von) < (y.datum + y.von) ? -1 : 1;
  });
  return liste;
}

function untisZustand_(roh) {
  var s = String(roh || '').toUpperCase();
  if (s === 'CANCEL' || s === 'EXAM_CANCEL') { return 'aus'; }
  if (s === 'SUBSTITUTION') { return 'vertretung'; }
  if (s === 'ROOMSUBSTITUTION') { return 'raum'; }
  if (s === 'ADDITIONAL') { return 'zusatz'; }
  if (s === 'SHIFT') { return 'verlegt'; }
  if (s === 'EXAM') { return 'pruefung'; }
  if (s === 'FREE') { return 'frei'; }
  return 'normal';
}

// Die Schule schreibt Fächer groß. "DEUTSCH" wird zu "Deutsch".
// Kurze Namen sind Kürzel wie "TH1" oder "06.5" und bleiben unverändert.
function untisSchoen_(text) {
  var s = String(text || '').trim();
  if (s.length < 5 || s !== s.toUpperCase()) { return s; }
  return s.toLowerCase().replace(/(^|[\s\-\/.])([a-zäöüß])/g, function (ganz, vor, buchstabe) {
    return vor + buchstabe.toUpperCase();
  });
}

// ---------------------------------------------------------------------------
// Anmeldung und Kennung des Kindes
// ---------------------------------------------------------------------------

// Führt etwas mit einer angemeldeten Sitzung aus. Läuft die Sitzung ab, einmal neu anmelden.
function untisMitSitzung_(kind, fn) {
  try {
    return fn(untisSitzung_(kind, false));
  } catch (err) {
    if (untisZugangFalsch_(err && err.message)) { throw err; }
    return fn(untisSitzung_(kind, true));
  }
}

function untisSitzung_(kind, frisch) {
  var cache = CacheService.getScriptCache();
  var kurz = untisSchluessel_(kind.benutzer);
  var server = untisServerFuer_(kind);
  if (!frisch) {
    var roh = cache.get('untis_a_' + kurz);
    if (roh) {
      try {
        var alt = JSON.parse(roh);
        alt.server = server;
        return alt;
      } catch (err) { /* neu anmelden */ }
    }
  }
  if (cache.get('untis_sperre_' + kurz)) {
    throw new Error('bad credentials');
  }

  var namen = untisSchulnamen_(server, kind);
  var letzterFehler = 'WebUntis antwortet nicht.';
  for (var i = 0; i < namen.length; i++) {
    try {
      var sitzung = untisAnmelden_(server, namen[i], kind.benutzer, kind.passwort);
      cache.put('untis_a_' + kurz, JSON.stringify({
        schule: sitzung.schule, kekse: sitzung.kekse, personId: sitzung.personId, personType: sitzung.personType
      }), UNTIS_SITZUNG_CACHE);
      return sitzung;
    } catch (err) {
      letzterFehler = err && err.message;
      // Falsches Passwort: nicht weiter probieren, sonst sperrt WebUntis das Konto.
      if (untisZugangFalsch_(letzterFehler)) {
        cache.put('untis_sperre_' + kurz, '1', UNTIS_SPERRE_CACHE);
        throw new Error('bad credentials');
      }
    }
  }
  throw new Error(letzterFehler);
}

// Die Schülernummer des Kindes. Einmal gefunden, bleibt sie gespeichert.
function untisKennung_(sitzung, kind) {
  var props = PropertiesService.getScriptProperties();
  var karte = {};
  try { karte = JSON.parse(props.getProperty(UNTIS_KENNUNGEN) || '{}'); } catch (err) { karte = {}; }
  if (karte[kind.name]) { return karte[kind.name]; }

  var id = null;
  // Die Auswahlliste der Stundenplan-Seite. Bei einem Elternzugang steht dort das eigene Kind.
  try {
    var liste = untisElemente_(untisHolen_(sitzung, '/WebUntis/api/public/timetable/weekly/pageconfig?type=5').daten);
    if (liste.length === 1) {
      id = liste[0].id;
    } else {
      liste.forEach(function (e) {
        if (!id && String(e.name || '').toLowerCase().indexOf(String(kind.name).toLowerCase()) >= 0) { id = e.id; }
      });
    }
  } catch (err) { /* nächster Weg */ }

  // Ersatzweise über den Namen suchen
  if (!id && untisNachname_()) {
    try {
      id = untisRufen_(sitzung, 'getPersonId', {
        type: 5, sn: untisNachname_(), fn: kind.name, dob: 0
      }).ergebnis || null;
    } catch (err) { /* nichts gefunden */ }
  }

  if (!id) { throw new Error('Die Schülernummer von ' + kind.name + ' ist nicht zu finden.'); }
  karte[kind.name] = id;
  props.setProperty(UNTIS_KENNUNGEN, JSON.stringify(karte));
  return id;
}

function untisKinderListe_() {
  if (typeof UNTIS_KINDER === 'undefined' || !UNTIS_KINDER || !UNTIS_KINDER.length) { return []; }
  return UNTIS_KINDER.filter(function (k) {
    return k && k.name && k.benutzer && k.passwort && untisServerFuer_(k);
  }).slice(0, 4);
}

// Jedes Kind kann eine eigene Schuladresse haben. Ohne eigene gilt die allgemeine.
function untisServerFuer_(kind) {
  var server = (kind && kind.server) || (typeof UNTIS_SERVER !== 'undefined' ? UNTIS_SERVER : '');
  return String(server || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

function untisNachname_() {
  return typeof UNTIS_NACHNAME !== 'undefined' ? String(UNTIS_NACHNAME || '').trim() : '';
}

// Mögliche Schulnamen: erst der des Kindes, dann der allgemeine, dann der aus der Adresse
function untisSchulnamen_(server, kind) {
  var namen = [];
  if (kind && kind.schule) { namen.push(String(kind.schule)); }
  // Der allgemeine Schulname passt nur zu Kindern ohne eigene Adresse
  if (!kind || !kind.server) {
    if (typeof UNTIS_SCHULE !== 'undefined' && UNTIS_SCHULE) { namen.push(String(UNTIS_SCHULE)); }
  }
  var ausAdresse = server.split('.')[0];
  if (namen.indexOf(ausAdresse) < 0) { namen.push(ausAdresse); }
  if (namen.indexOf('') < 0) { namen.push(''); }
  return namen;
}

function untisSchluessel_(text) {
  return String(text || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24) + String(text || '').length;
}

function untisFehlerText_(meldung) {
  if (untisZugangFalsch_(meldung)) { return 'Benutzername oder Passwort stimmt nicht.'; }
  if (/Schülernummer/.test(String(meldung || ''))) { return String(meldung); }
  return 'WebUntis ist gerade nicht erreichbar.';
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
    server: server, schule: schule, kekse: antwort.kekse,
    personId: antwort.ergebnis.personId, personType: antwort.ergebnis.personType
  };
}

function untisAbmelden_(sitzung) {
  try { untisRufen_(sitzung, 'logout', {}); } catch (err) { /* nicht schlimm */ }
}

// Liest die Auswahlliste der Stundenplan-Seite aus
function untisElemente_(daten) {
  var d = (daten && daten.data) || daten || {};
  var roh = d.elements || (d.result && d.result.elements) || [];
  if (!Array.isArray(roh)) { return []; }
  return roh.filter(function (e) { return e && e.id; }).slice(0, 8).map(function (e) {
    return { id: e.id, name: e.displayname || e.longName || e.name || '' };
  });
}

// ---------------------------------------------------------------------------
// Datum und Uhrzeit
// ---------------------------------------------------------------------------

function untisHeute_() {
  var j = new Date();
  return new Date(j.getFullYear(), j.getMonth(), j.getDate());
}

function untisTagAus_(text) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function untisMontag_(d) {
  var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function untisIso_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function untisIsoAusZahl_(zahl) {
  var s = String(zahl || '');
  return s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : '';
}

function untisUhrzeit_(zahl) {
  var s = ('0000' + String(zahl || 0)).slice(-4);
  return s.slice(0, 2) + ':' + s.slice(2);
}

// ---------------------------------------------------------------------------
// Verbindung zu WebUntis
// ---------------------------------------------------------------------------

// Eine Abfrage an die Adressen, die auch die Webseite benutzt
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

// ---------------------------------------------------------------------------
// Test: schreibt nur ins Protokoll, ändert nichts
// ---------------------------------------------------------------------------

function untisTest() {
  var heute = untisHeute_();
  var bis = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 7);
  var d = schule_(untisIso_(heute), untisIso_(bis));
  if (!d.eingerichtet) {
    Logger.log('In "Einstellungen.gs" fehlen UNTIS_SERVER und UNTIS_KINDER.');
    return;
  }
  Logger.log('Mitbringen: ' + JSON.stringify(d.mitbringen));
  d.kinder.forEach(function (k) {
    Logger.log('');
    Logger.log('--- ' + k.name + ' ---');
    if (k.fehler) { Logger.log(k.fehler); return; }
    Logger.log(k.stunden.length + ' Stunden in den nächsten 7 Tagen:');
    k.stunden.slice(0, 14).forEach(function (s) {
      Logger.log('  ' + s.datum + '  ' + s.von + '-' + s.bis + '  ' + (s.fach || '?') +
        (s.raum ? ' (' + s.raum + ')' : '') + (s.lehrer ? ' bei ' + s.lehrer : '') +
        (s.zustand === 'normal' ? '' : '  ' + s.zustand.toUpperCase()) +
        (s.text ? '  [' + s.text + ']' : ''));
    });
    if (k.stunden.length > 14) { Logger.log('  … und ' + (k.stunden.length - 14) + ' weitere'); }
  });
}

// Setzt alles zurück, was sich WebUntis gemerkt hat: Schülernummern, Anmeldungen
// und vor allem die Sperre nach einem falschen Passwort. Nach dem Ändern von
// Benutzername oder Passwort diese Funktion einmal ausführen, dann untisTest.
function untisZuruecksetzen() {
  PropertiesService.getScriptProperties().deleteProperty(UNTIS_KENNUNGEN);
  var cache = CacheService.getScriptCache();
  var schluessel = [];
  untisKinderListe_().forEach(function (kind) {
    var kurz = untisSchluessel_(kind.benutzer);
    schluessel.push('untis_a_' + kurz, 'untis_sperre_' + kurz);
    // auch die gespeicherten Wochenpläne der nächsten und letzten Wochen
    var montag = untisMontag_(untisHeute_());
    for (var i = -2; i <= 4; i++) {
      var w = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + i * 7);
      schluessel.push('untis_w_' + kurz + '_' + untisIso_(w));
    }
  });
  if (schluessel.length) { cache.removeAll(schluessel); }
  Logger.log('Zurückgesetzt: gemerkte Schülernummern, Anmeldungen, Sperren und Wochenpläne.');
  Logger.log('Jetzt oben "untisTest" auswählen und ausführen.');
}
