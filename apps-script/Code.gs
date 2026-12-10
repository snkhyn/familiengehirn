// Familiengehirn – Schnittstelle zum Google-Kalender "Familie"
// Version 1.1: Termine lesen und eintragen, Kategorien, Vorlagen, Dienste eintragen, Abfuhrtermine.
// Geheimwort, Kalendername und Adresse für die Abfuhrtermine stehen in der Datei "Einstellungen.gs".
// Diese Datei (Code.gs) kann bei Updates komplett ersetzt werden.

var VERSION = '1.1';

// Googles Terminfarben (Nummer -> Farbwert wie im Google Kalender)
var FARBEN = {
  '1': '#7986cb', '2': '#33b679', '3': '#8e24aa', '4': '#e67c73',
  '5': '#f6bf26', '6': '#f4511e', '7': '#039be5', '8': '#616161',
  '9': '#3f51b5', '10': '#0b8043', '11': '#d50000'
};

// Steht in der Beschreibung jedes Termins, den die App anlegt.
// Nur solche Termine darf "Rückgängig" wieder löschen.
var MARKE = 'Eingetragen mit Familiengehirn';

var TAG_MS = 24 * 60 * 60 * 1000;
var MAX_EINTRAEGE = 62;
var MAX_TAGE = 62;

// ---------------------------------------------------------------------------
// Einstieg: jede Anfrage der App kommt hier an
// ---------------------------------------------------------------------------

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (typeof SCHLUESSEL === 'undefined' || !SCHLUESSEL) {
      return antwort_({ ok: false, fehler: 'Die Datei "Einstellungen.gs" fehlt oder enthält kein Geheimwort.' });
    }
    if (p.key !== SCHLUESSEL) {
      return antwort_({ ok: false, fehler: 'Falscher oder fehlender Schlüssel' });
    }

    var aktion = p.aktion || 'termine';
    if (aktion === 'start') { return antwort_(start_()); }
    if (aktion === 'termine') { return antwort_(termine_(p.von, p.bis)); }
    if (aktion === 'vorlagen') { return antwort_({ ok: true, vorlagen: vorlagenLesen_() }); }
    if (aktion === 'vorlageSpeichern') { return antwort_(vorlageSpeichern_(JSON.parse(p.daten || '{}'))); }
    if (aktion === 'vorlageLoeschen') { return antwort_(vorlageLoeschen_(p.id)); }
    if (aktion === 'eintragen') { return antwort_(eintragen_(p.daten || '')); }
    if (aktion === 'rueckgaengig') { return antwort_(rueckgaengig_(p.stapel)); }
    if (aktion === 'terminEintragen') { return antwort_(terminEintragen_(JSON.parse(p.daten || '{}'))); }
    if (aktion === 'kategorien') { return antwort_({ ok: true, kategorien: kategorienLesen_() }); }
    if (aktion === 'kategorienSpeichern') { return antwort_(kategorienSpeichern_(JSON.parse(p.daten || '[]'))); }
    if (aktion === 'kategorienAusKalender') { return antwort_(kategorienAusKalender_()); }

    return antwort_({ ok: false, fehler: 'Unbekannte Aktion: ' + aktion });
  } catch (err) {
    return antwort_({ ok: false, fehler: String((err && err.message) || err) });
  }
}

// Zum einmaligen Einrichten im Editor ausführen (Funktion "einrichten" wählen, dann "Ausführen").
// Fragt die Berechtigung ab, sucht den Kalender und legt die Standard-Vorlagen an.
function einrichten() {
  var info = start_();
  Logger.log('Kalender gefunden: ' + info.kalender);
  Logger.log('Vorlagen: ' + info.vorlagen.map(function (v) { return v.titel; }).join(', '));
  Logger.log('Kategorien: ' + info.kategorien.map(function (k) { return k.name + ' (' + (k.farbe || 'Kalenderfarbe') + ')'; }).join(', '));
}

// ---------------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------------

function start_() {
  var k = kalender_();
  return {
    ok: true,
    version: VERSION,
    kalender: k.getName(),
    kalenderFarbe: k.getColor(),
    farben: FARBEN,
    vorlagen: vorlagenLesen_(),
    kategorien: kategorienLesen_()
  };
}

function termine_(von, bis) {
  var k = kalender_();
  var start = datumLesen_(von) || heute_();
  var ende = datumLesen_(bis) || new Date(start.getTime() + 7 * TAG_MS);
  if (ende <= start) { throw new Error('Zeitraum ungültig'); }
  if (ende.getTime() - start.getTime() > MAX_TAGE * TAG_MS) { throw new Error('Zeitraum zu lang'); }

  var kalFarbe = k.getColor();
  var liste = k.getEvents(start, ende).map(function (t) {
    var f = t.getColor();
    return {
      titel: t.getTitle(),
      start: t.getStartTime().toISOString(),
      ende: t.getEndTime().toISOString(),
      ganztags: t.isAllDayEvent(),
      ort: t.getLocation() || '',
      farbe: (f && FARBEN[f]) ? FARBEN[f] : kalFarbe
    };
  });
  return { ok: true, termine: liste };
}

// ---------------------------------------------------------------------------
// Vorlagen (gespeichert in den Skript-Eigenschaften)
// ---------------------------------------------------------------------------

function vorlagenLesen_() {
  var props = PropertiesService.getScriptProperties();
  var roh = props.getProperty('vorlagen');
  if (roh) {
    var vorhanden = JSON.parse(roh);
    var geaendert = false;
    vorhanden.forEach(function (v) {
      v.erinnerungen = (v.erinnerungen || []).map(function (m) {
        if (m === 'v9') { geaendert = true; return 1440; }
        if (m === 'w9') { geaendert = true; return 10080; }
        return m;
      });
    });
    if (geaendert) { props.setProperty('vorlagen', JSON.stringify(vorhanden)); }
    return vorhanden;
  }
  var liste = standardVorlagen_();
  props.setProperty('vorlagen', JSON.stringify(liste));
  return liste;
}

function vorlagenSchreiben_(liste) {
  PropertiesService.getScriptProperties().setProperty('vorlagen', JSON.stringify(liste));
}

function standardVorlagen_() {
  var farbe = farbeBisherigerDienste_(['N', 'V', 'S', 'Pepe Nacht']) || '5';
  function v(id, titel, name, beginn, ende) {
    return { id: id, titel: titel, name: name, person: 'Eike', beginn: beginn, ende: ende,
      farbe: farbe, erinnerungen: [1440, 60] };
  }
  return [
    v('v', 'V', 'Frühdienst', '06:00', '14:00'),
    v('s', 'S', 'Spätdienst', '12:00', '21:00'),
    v('n', 'N', 'Nachtdienst', '20:00', '07:00'),
    v('pepe', 'Pepe Nacht', 'Pepe-Nachtdienst', '20:00', '06:00'),
    v('f', 'F', 'Fortbildung / Klausurtag', '08:00', '16:00')
  ];
}

// Übernimmt die Farbe, die die bisherigen Dienst-Einträge im Kalender haben.
function farbeBisherigerDienste_(titel) {
  var k = kalender_();
  var heute = heute_();
  var termine = k.getEvents(new Date(heute.getTime() - 60 * TAG_MS), new Date(heute.getTime() + 60 * TAG_MS));
  for (var i = 0; i < termine.length; i++) {
    if (titel.indexOf(termine[i].getTitle()) >= 0 && termine[i].getColor()) {
      return termine[i].getColor();
    }
  }
  return null;
}

function vorlageSpeichern_(v) {
  var sauber = vorlagePruefen_(v);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var liste = vorlagenLesen_();
    var gefunden = false;
    for (var i = 0; i < liste.length; i++) {
      if (liste[i].id === sauber.id) { liste[i] = sauber; gefunden = true; }
    }
    if (!gefunden) { liste.push(sauber); }
    vorlagenSchreiben_(liste);
    return { ok: true, vorlagen: liste, id: sauber.id };
  } finally {
    lock.releaseLock();
  }
}

function vorlageLoeschen_(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var liste = vorlagenLesen_().filter(function (v) { return v.id !== id; });
    vorlagenSchreiben_(liste);
    return { ok: true, vorlagen: liste };
  } finally {
    lock.releaseLock();
  }
}

function vorlagePruefen_(v) {
  if (!v || typeof v !== 'object') { throw new Error('Vorlage fehlt'); }
  var titel = String(v.titel || '').trim();
  if (!titel) { throw new Error('Bitte einen Titel für den Kalender angeben.'); }
  if (titel.length > 60) { throw new Error('Der Titel ist zu lang.'); }
  if (!zeitGueltig_(v.beginn) || !zeitGueltig_(v.ende)) { throw new Error('Bitte Beginn und Ende als Uhrzeit angeben.'); }
  var farbe = String(v.farbe || '');
  if (farbe && !FARBEN[farbe]) { farbe = ''; }
  var erinnerungen = erinnerungenPruefen_(v.erinnerungen);
  var id = String(v.id || '');
  if (!/^[a-z0-9]{1,24}$/i.test(id)) { id = 'v' + new Date().getTime().toString(36); }
  return {
    id: id,
    titel: titel,
    name: String(v.name || '').trim().slice(0, 60),
    person: String(v.person || '').trim().slice(0, 40),
    beginn: v.beginn,
    ende: v.ende,
    farbe: farbe,
    erinnerungen: erinnerungen
  };
}

// ---------------------------------------------------------------------------
// Dienste eintragen und rückgängig machen
// ---------------------------------------------------------------------------

// daten: "vorlagenId:JJJJMMTT,vorlagenId:JJJJMMTT,..."
function eintragen_(daten) {
  var teile = String(daten).split(',').filter(function (s) { return s; });
  if (!teile.length) { throw new Error('Keine Tage ausgewählt.'); }
  if (teile.length > MAX_EINTRAEGE) { throw new Error('Zu viele Einträge auf einmal.'); }

  var vorlagen = {};
  vorlagenLesen_().forEach(function (v) { vorlagen[v.id] = v; });
  var k = kalender_();

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var ids = [];
  var uebersprungen = [];
  try {
    teile.forEach(function (teil) {
      var m = /^([a-z0-9]+):(\d{4})(\d{2})(\d{2})$/i.exec(teil);
      if (!m) { throw new Error('Ungültiger Eintrag: ' + teil); }
      var v = vorlagen[m[1]];
      if (!v) { throw new Error('Vorlage nicht gefunden.'); }

      var jahr = +m[2], monat = +m[3] - 1, tag = +m[4];
      var b = v.beginn.split(':'), e = v.ende.split(':');
      var start = new Date(jahr, monat, tag, +b[0], +b[1]);
      var ende = new Date(jahr, monat, tag, +e[0], +e[1]);
      if (ende <= start) { ende = new Date(jahr, monat, tag + 1, +e[0], +e[1]); }

      // Schon vorhanden? Gleicher Titel, gleicher Beginn.
      var doppelt = k.getEvents(start, ende).some(function (t) {
        return t.getTitle() === v.titel && t.getStartTime().getTime() === start.getTime();
      });
      if (doppelt) {
        uebersprungen.push(m[2] + '-' + m[3] + '-' + m[4] + ' ' + v.titel);
        return;
      }

      var beschreibung = MARKE + (v.person ? '\nFür: ' + v.person : '');
      var termin = k.createEvent(v.titel, start, ende, { description: beschreibung });
      if (v.farbe) { termin.setColor(v.farbe); }
      erinnerungenSetzen_(termin, v.erinnerungen, start, false);
      ids.push(termin.getId());
    });
  } finally {
    lock.releaseLock();
  }

  return { ok: true, eingetragen: ids.length, uebersprungen: uebersprungen, stapel: stapelSpeichern_(ids) };
}

function rueckgaengig_(stapel) {
  if (!/^s[a-z0-9]+$/.test(String(stapel || ''))) { throw new Error('Nichts zum Rückgängigmachen.'); }
  var props = PropertiesService.getScriptProperties();
  var roh = props.getProperty('stapel_' + stapel);
  if (!roh) { throw new Error('Diese Einträge lassen sich nicht mehr rückgängig machen.'); }
  var k = kalender_();
  var geloescht = 0;
  JSON.parse(roh).forEach(function (id) {
    var t = k.getEventById(id);
    if (t && String(t.getDescription() || '').indexOf(MARKE) === 0) {
      t.deleteEvent();
      geloescht++;
    }
  });
  props.deleteProperty('stapel_' + stapel);
  return { ok: true, geloescht: geloescht };
}

function stapelSpeichern_(ids) {
  if (!ids.length) { return ''; }
  var stapel = 's' + new Date().getTime().toString(36);
  PropertiesService.getScriptProperties().setProperty('stapel_' + stapel, JSON.stringify(ids));
  stapelAufraeumen_();
  return stapel;
}

// ---------------------------------------------------------------------------
// Einzelnen Termin eintragen
// ---------------------------------------------------------------------------

// d: { titel, datum: "JJJJ-MM-TT", ganztags, bis: "JJJJ-MM-TT", beginn: "HH:MM", ende: "HH:MM",
//      ort, kategorie, erinnerungen: ['v9', 60, ...] }
function terminEintragen_(d) {
  var titel = String(d.titel || '').trim();
  if (!titel) { throw new Error('Bitte angeben, was ansteht.'); }
  if (titel.length > 120) { throw new Error('Der Titel ist zu lang.'); }
  var datum = datumLesen_(d.datum);
  if (!datum) { throw new Error('Bitte ein Datum angeben.'); }

  var kat = null;
  kategorienLesen_().forEach(function (x) { if (x.id === d.kategorie) { kat = x; } });
  var beschreibung = MARKE + (kat ? '\nKategorie: ' + kat.name : '');
  var optionen = { description: beschreibung };
  var ort = String(d.ort || '').trim().slice(0, 200);
  if (ort) { optionen.location = ort; }

  var k = kalender_();
  var termin, start;
  if (d.ganztags) {
    var bis = datumLesen_(d.bis) || datum;
    if (bis < datum) { bis = datum; }
    if (bis.getTime() - datum.getTime() > 60 * TAG_MS) { throw new Error('Zeitraum zu lang.'); }
    start = datum;
    termin = bis.getTime() === datum.getTime()
      ? k.createAllDayEvent(titel, datum, optionen)
      : k.createAllDayEvent(titel, datum, new Date(bis.getFullYear(), bis.getMonth(), bis.getDate() + 1), optionen);
  } else {
    if (!zeitGueltig_(d.beginn) || !zeitGueltig_(d.ende)) { throw new Error('Bitte Beginn und Ende angeben.'); }
    var b = d.beginn.split(':'), e = d.ende.split(':');
    start = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +b[0], +b[1]);
    var ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +e[0], +e[1]);
    if (ende <= start) { ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate() + 1, +e[0], +e[1]); }
    termin = k.createEvent(titel, start, ende, optionen);
  }
  if (kat && kat.farbe) { termin.setColor(kat.farbe); }
  erinnerungenSetzen_(termin, erinnerungenPruefen_(d.erinnerungen), start, !!d.ganztags);
  return { ok: true, stapel: stapelSpeichern_([termin.getId()]) };
}

// ---------------------------------------------------------------------------
// Erinnerungen: Minuten vor Beginn, wie bei Google.
// Bei ganztägigen Terminen zählt der Beginn ab 0 Uhr: 900 = am Vortag um 9 Uhr.
// ('v9' und 'w9' aus einer Vorabversion werden noch verstanden.)
// ---------------------------------------------------------------------------

function erinnerungenPruefen_(liste) {
  return (liste || []).map(function (m) {
    return (m === 'v9' || m === 'w9') ? m : Number(m);
  }).filter(function (m) {
    return m === 'v9' || m === 'w9' || (m > 0 && m <= 40320);
  }).slice(0, 5);
}

function erinnerungenSetzen_(termin, liste, start, ganztags) {
  termin.removeAllReminders();
  (liste || []).forEach(function (m) {
    var minuten;
    if (m === 'v9' || m === 'w9') {
      var tage = m === 'v9' ? 1 : 7;
      var zeitpunkt = new Date(start.getFullYear(), start.getMonth(), start.getDate() - tage, 9, 0);
      minuten = Math.round((start.getTime() - zeitpunkt.getTime()) / 60000);
    } else {
      minuten = m;
    }
    if (minuten > 0 && minuten <= 40320) { termin.addPopupReminder(minuten); }
  });
}

// ---------------------------------------------------------------------------
// Kategorien (bestimmen die Farbe eines Termins)
// ---------------------------------------------------------------------------

var KATEGORIEN_START = [
  { id: 'familie', name: 'Familie', farbe: '' },
  { id: 'soenke', name: 'Sönke', farbe: '7' },
  { id: 'bjarne', name: 'Bjarne', farbe: '2' },
  { id: 'tammo', name: 'Tammo', farbe: '9' },
  { id: 'meta', name: 'Meta', farbe: '4' },
  { id: 'dienste', name: 'Dienste', farbe: '5' },
  { id: 'kinderfeuerwehr', name: 'Kinderfeuerwehr', farbe: '6' },
  { id: 'jugendfeuerwehr', name: 'Jugendfeuerwehr', farbe: '11' },
  { id: 'feuerwehr', name: 'Feuerwehr', farbe: '11' },
  { id: 'geburtstage', name: 'Geburtstage', farbe: '3' }
];

function kategorienLesen_() {
  var props = PropertiesService.getScriptProperties();
  var roh = props.getProperty('kategorien');
  if (roh) { return JSON.parse(roh); }
  var liste = kategorienErmitteln_();
  props.setProperty('kategorien', JSON.stringify(liste));
  return liste;
}

function kategorienErmitteln_() {
  var gefunden = farbenAusKalender_(KATEGORIEN_START);
  return KATEGORIEN_START.map(function (k) {
    return { id: k.id, name: k.name, farbe: gefunden.hasOwnProperty(k.id) ? gefunden[k.id] : k.farbe };
  });
}

// Für den Knopf "Farben aus dem Kalender übernehmen": gleicht die gespeicherten Kategorien
// mit den aktuellen Farben im Kalender ab. Wo nichts gefunden wird, bleibt die Farbe.
function kategorienAusKalender_() {
  var liste = kategorienLesen_();
  var gefunden = farbenAusKalender_(liste);
  liste.forEach(function (k) { if (gefunden.hasOwnProperty(k.id)) { k.farbe = gefunden[k.id]; } });
  PropertiesService.getScriptProperties().setProperty('kategorien', JSON.stringify(liste));
  return { ok: true, kategorien: liste, gefunden: Object.keys(gefunden).length };
}

// Welche Farbe haben Bjarnes Termine, die Geburtstage usw. im Kalender? (häufigste Farbe der letzten
// und nächsten 4 Monate). Termine in Kalenderfarbe zählen mit, damit "Kalenderfarbe" auch erkannt wird.
function farbenAusKalender_(kategorien) {
  var dienstTitel = {};
  vorlagenLesen_().forEach(function (v) { dienstTitel[v.titel] = true; });
  var feste = [
    { id: 'geburtstage', test: function (t) { return /geburtstag/i.test(t); } },
    { id: 'dienste', test: function (t) { return dienstTitel[t] === true; } },
    { id: 'kinderfeuerwehr', test: function (t) { return /kinderfeuerwehr/i.test(t); } },
    { id: 'jugendfeuerwehr', test: function (t) { return /jugendfeuerwehr|(^|[^a-z])JF([^a-z]|$)/i.test(t); } },
    { id: 'feuerwehr', test: function (t) { return /feuerwehr/i.test(t); } },
    { id: 'soenke', test: function (t) { return /s(ö|oe)nke/i.test(t); } },
    { id: 'bjarne', test: function (t) { return /bjarne/i.test(t); } },
    { id: 'tammo', test: function (t) { return /tammo/i.test(t); } },
    { id: 'meta', test: function (t) { return /(^|[^a-zäöüß])meta([^a-zäöüß]|$)/i.test(t); } }
  ];
  var festeIds = {};
  feste.forEach(function (r) { festeIds[r.id] = true; });
  // Selbst angelegte Kategorien: Name steht im Titel
  var regeln = feste.concat(kategorien.filter(function (k) {
    return !festeIds[k.id] && k.id !== 'familie' && String(k.name || '').length >= 3;
  }).map(function (k) {
    var name = String(k.name).toLowerCase();
    return { id: k.id, test: function (t) { return t.toLowerCase().indexOf(name) >= 0; } };
  }));
  var zaehler = {};
  var heute = heute_();
  var termine = kalender_().getEvents(new Date(heute.getTime() - 120 * TAG_MS), new Date(heute.getTime() + 120 * TAG_MS));
  termine.forEach(function (t) {
    var farbe = t.getColor() || '';
    if (farbe && !FARBEN[farbe]) { return; }
    var titel = t.getTitle();
    for (var i = 0; i < regeln.length; i++) {
      if (regeln[i].test(titel)) {
        var z = zaehler[regeln[i].id] = zaehler[regeln[i].id] || {};
        z[farbe] = (z[farbe] || 0) + 1;
        return;
      }
    }
  });
  var ergebnis = {};
  Object.keys(zaehler).forEach(function (id) {
    var z = zaehler[id], anzahl = 0;
    Object.keys(z).forEach(function (f) { if (z[f] > anzahl) { anzahl = z[f]; ergebnis[id] = f; } });
  });
  return ergebnis;
}

function kategorienSpeichern_(liste) {
  if (!Array.isArray(liste) || !liste.length) { throw new Error('Keine Kategorien.'); }
  if (liste.length > 30) { throw new Error('Zu viele Kategorien.'); }
  var gesehen = {};
  var sauber = liste.map(function (k) {
    var name = String(k.name || '').trim().slice(0, 40);
    if (!name) { throw new Error('Jede Kategorie braucht einen Namen.'); }
    var id = String(k.id || '');
    if (!/^[a-z0-9]{1,24}$/i.test(id) || gesehen[id]) { id = 'k' + new Date().getTime().toString(36) + Object.keys(gesehen).length; }
    gesehen[id] = true;
    var farbe = String(k.farbe || '');
    if (farbe && !FARBEN[farbe]) { farbe = ''; }
    return { id: id, name: name, farbe: farbe };
  });
  PropertiesService.getScriptProperties().setProperty('kategorien', JSON.stringify(sauber));
  return { ok: true, kategorien: sauber };
}

// Behält nur die letzten 10 Rückgängig-Listen.
function stapelAufraeumen_() {
  var props = PropertiesService.getScriptProperties();
  var schluessel = props.getKeys().filter(function (s) { return s.indexOf('stapel_') === 0; }).sort();
  while (schluessel.length > 10) { props.deleteProperty(schluessel.shift()); }
}

// ---------------------------------------------------------------------------
// Abfuhrtermine vom ASO Abfall-Service Osterholz
// Die Termine kommen aus demselben Dienst (abfall.io), den der Abfallplan auf aso-ohz.de nutzt.
// Einmal "abfallEinrichten" ausführen. Danach holt "abfallHolen" jeden Sonntag die Termine
// der nächsten 13 Monate. So kommt auch das neue Jahr von selbst, und Verschiebungen
// (z. B. wegen Feiertagen) werden nachgezogen.
// ---------------------------------------------------------------------------

var ABFALL_DIENST = '8b016df0116d1d5094fa339bebea0c65';   // Kennung des ASO bei abfall.io
var ABFALL_SEITE = 'https://www.aso-ohz.de';
var ABFALL_MARKE = 'Abfuhrtermin, eingetragen mit Familiengehirn';
var ABFALL_OHNE = /problemabfall/i;                       // diese Abfallarten nicht eintragen
var ABFALL_TITEL = /^(gelbe s(ä|ae)cke|gelber sack|bioabfall|biotonne|restm(ü|ue)ll|altpapier|blaue tonne|papiertonne|sammlung tannenb(ä|ae)ume|tannenbaumabfuhr|wertstoff\w*|sperrm(ü|ue)ll|\w*problemabfall\w*)\b/i;

function abfallEinrichten() {
  var ort = typeof ABFALL_ORT !== 'undefined' ? ABFALL_ORT : '';
  var ortsteil = typeof ABFALL_ORTSTEIL !== 'undefined' ? ABFALL_ORTSTEIL : '';
  var strasse = typeof ABFALL_STRASSE !== 'undefined' ? ABFALL_STRASSE : '';
  var hausnummer = typeof ABFALL_HAUSNUMMER !== 'undefined' ? String(ABFALL_HAUSNUMMER) : '';
  if (!ort || !strasse) {
    throw new Error('In "Einstellungen.gs" fehlen ABFALL_ORT, ABFALL_ORTSTEIL, ABFALL_STRASSE und ABFALL_HAUSNUMMER.');
  }
  var zugang = abfallZugang_();
  var id = abfallAdresseFinden_(zugang.apiKey, ort, ortsteil, strasse, hausnummer);
  PropertiesService.getScriptProperties().setProperty('abfallHausnummer', String(id));
  Logger.log('Adresse gefunden (Nummer ' + id + ').');

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'abfallHolen') { ScriptApp.deleteTrigger(t); }
  });
  ScriptApp.newTrigger('abfallHolen').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(4).create();
  Logger.log('Wöchentliche Abfrage eingerichtet (sonntags gegen 4 Uhr).');

  abfallHolen();
}

function abfallHolen() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('abfallHausnummer');
  if (!id) { throw new Error('Bitte zuerst "abfallEinrichten" ausführen.'); }
  var zugang = abfallZugang_();
  var heute = heute_();
  var bis = new Date(heute.getTime() + 400 * TAG_MS);
  var daten = abfallFrage_(zugang.apiKey,
    'query Q($idHouseNumber: ID!, $wasteTypes: [ID], $dateMin: Date, $dateMax: Date, $showInactive: Boolean) {' +
    ' appointments(idHouseNumber: $idHouseNumber, wasteTypes: $wasteTypes, dateMin: $dateMin, dateMax: $dateMax, showInactive: $showInactive) {' +
    ' date wasteType { name } } }',
    { idHouseNumber: id, wasteTypes: zugang.abfallarten.length ? zugang.abfallarten : null,
      dateMin: ymd_(heute), dateMax: ymd_(bis), showInactive: false });

  var neu = {};
  (daten.appointments || []).forEach(function (a) {
    var name = String(a.wasteType && a.wasteType.name || '').trim();
    var tag = datumLesen_(String(a.date || '').slice(0, 10));
    if (!name || !tag || ABFALL_OHNE.test(name)) { return; }
    neu[abfallSchluessel_(name, tag)] = { name: name, tag: tag };
  });
  var anzahl = Object.keys(neu).length;
  if (!anzahl) { throw new Error('Der Abfall-Dienst hat keine Termine geliefert. Es wurde nichts geändert.'); }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var k = kalender_();
    var vorhanden = {};
    var farbZaehler = {};
    var verwaist = [];
    var geloescht = 0, eingetragen = 0, verschoben = 0;
    // Ganztägige und Termine mit Uhrzeit zählen: wer bei einem Abfuhrtermin nur die Uhrzeit
    // ändert, bekommt keinen doppelten Termin. Entscheidend sind Titel und Datum.
    k.getEvents(heute, bis).forEach(function (t) {
      var titel = t.getTitle();
      var schl = abfallSchluessel_(titel, terminTag_(t));
      var unsere = (t.getDescription() || '').indexOf(ABFALL_MARKE) === 0;
      if (ABFALL_TITEL.test(titel) && t.getColor()) { farbZaehler[t.getColor()] = (farbZaehler[t.getColor()] || 0) + 1; }
      if (unsere && !neu[schl]) { verwaist.push(t); return; }   // Abholung wurde verlegt
      vorhanden[schl] = true;
    });
    var farbe = '', meiste = 0;
    Object.keys(farbZaehler).forEach(function (f) { if (farbZaehler[f] > meiste) { meiste = farbZaehler[f]; farbe = f; } });

    // Verlegte Abholungen: eigenen Termin auf das neue Datum schieben (eine geänderte Uhrzeit bleibt erhalten)
    var fehlend = Object.keys(neu).filter(function (schl) { return !vorhanden[schl]; });
    verwaist.forEach(function (t) {
      var alt = terminTag_(t), name = abfallName_(t.getTitle());
      var bester = null, abstand = 8 * TAG_MS;
      fehlend.forEach(function (schl) {
        if (vorhanden[schl] || abfallName_(neu[schl].name) !== name) { return; }
        var d = Math.abs(neu[schl].tag.getTime() - alt.getTime());
        if (d <= 7 * TAG_MS && d < abstand) { abstand = d; bester = schl; }
      });
      if (!bester) { t.deleteEvent(); geloescht++; return; }
      var tag = neu[bester].tag;
      if (t.isAllDayEvent()) {
        t.setAllDayDate(tag);
      } else {
        var s = t.getStartTime(), dauer = t.getEndTime().getTime() - s.getTime();
        var start = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), s.getHours(), s.getMinutes());
        t.setTime(start, new Date(start.getTime() + dauer));
      }
      vorhanden[bester] = true;
      verschoben++;
    });

    fehlend.forEach(function (schl) {
      if (vorhanden[schl]) { return; }
      var t = k.createAllDayEvent(neu[schl].name, neu[schl].tag, { description: ABFALL_MARKE });
      if (farbe) { t.setColor(farbe); }
      eingetragen++;
      Utilities.sleep(150);
    });
    props.setProperty('abfallStand', JSON.stringify({ zeit: new Date().toISOString(), termine: anzahl, neu: eingetragen, verschoben: verschoben, geloescht: geloescht }));
    Logger.log('Abfuhrtermine: ' + anzahl + ' gefunden, ' + eingetragen + ' neu eingetragen, ' + verschoben + ' verlegt, ' + geloescht + ' entfernt.');
  } finally {
    lock.releaseLock();
  }
}

// Titel ohne Größenangabe + Datum, damit z. B. "Restmüll 60-240 Liter" und "Restmüll" als gleich gelten
function abfallName_(titel) {
  return String(titel).toLowerCase().replace(/\d+\s*-\s*\d+\s*liter/g, '').replace(/[^a-z0-9äöüß]/g, '');
}

function abfallSchluessel_(titel, tag) {
  return abfallName_(titel) + '|' + ymd_(tag);
}

// Tag, an dem ein Termin beginnt (ganztägig oder mit Uhrzeit)
function terminTag_(t) {
  var d = t.isAllDayEvent() ? t.getAllDayStartDate() : t.getStartTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function abfallZugang_() {
  var r = UrlFetchApp.fetch('https://api.abfall.io?key=' + ABFALL_DIENST, { muteHttpExceptions: true, headers: abfallKopf_() });
  if (r.getResponseCode() !== 200) { throw new Error('Abfall-Dienst nicht erreichbar (Fehler ' + r.getResponseCode() + ').'); }
  var cfg = JSON.parse(r.getContentText());
  var arten = ((cfg.settings && cfg.settings.PUB_ABFALLTYPEN) || []).filter(function (a) { return a.checked; })
    .map(function (a) { return String(a.wasteType); });
  return { apiKey: cfg.apiKey, abfallarten: arten };
}

function abfallFrage_(apiKey, abfrage, variablen) {
  var kopf = abfallKopf_();
  kopf['x-abfallplus-api-key'] = apiKey;
  var r = UrlFetchApp.fetch('https://widgets.abfall.io/graphql', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: kopf,
    payload: JSON.stringify({ query: abfrage, variables: variablen || {} })
  });
  if (r.getResponseCode() !== 200) { throw new Error('Abfall-Dienst: Fehler ' + r.getResponseCode() + '.'); }
  var d = JSON.parse(r.getContentText());
  if (d.errors && d.errors.length) { throw new Error('Abfall-Dienst: ' + d.errors[0].message); }
  return d.data || {};
}

function abfallKopf_() {
  return { Origin: ABFALL_SEITE, Referer: ABFALL_SEITE + '/' };
}

// Sucht Ort → Ortsteil → Straße → Hausnummer wie im Formular auf aso-ohz.de
function abfallAdresseFinden_(apiKey, ort, ortsteil, strasse, hausnummer) {
  var orte = abfallFrage_(apiKey, 'query Q($query: String) { cities(query: $query) { id name idHouseNumber districtsCount } }',
    { query: ort }).cities || [];
  var o = passend_(orte, ort, 'Ort');
  var id = o.idHouseNumber, bezirk = null;
  if (!id && o.districtsCount > 0) {
    var teile = (abfallFrage_(apiKey, 'query Q($cityId: ID!) { city(id: $cityId) { districts { id name idHouseNumber } } }',
      { cityId: o.id }).city || {}).districts || [];
    var t = passend_(teile, ortsteil, 'Ortsteil');
    id = t.idHouseNumber;
    bezirk = t.id;
  }
  if (!id) {
    var art = bezirk ? 'district' : 'city';
    var strassen = (abfallFrage_(apiKey, 'query Q($id: ID!) { ' + art + '(id: $id) { streets { id name idHouseNumber } } }',
      { id: bezirk || o.id })[art] || {}).streets || [];
    var s = passend_(strassen, strasse, 'Straße');
    id = s.idHouseNumber;
    if (!id) {
      var nummern = (abfallFrage_(apiKey, 'query Q($streetId: ID!, $idDistrict: ID) { street(id: $streetId) { houseNumbers(idDistrict: $idDistrict) { id name } } }',
        { streetId: s.id, idDistrict: bezirk }).street || {}).houseNumbers || [];
      id = (nummern.length === 1 ? nummern[0] : passend_(nummern, hausnummer, 'Hausnummer')).id;
    }
  }
  if (!id) { throw new Error('Adresse nicht eindeutig gefunden.'); }
  return id;
}

function passend_(liste, gesucht, was) {
  function norm(x) {
    return String(x || '').toLowerCase().replace(/ß/g, 'ss').replace(/stra?sse/g, 'str').replace(/[^a-z0-9äöü]/g, '');
  }
  var g = norm(gesucht);
  var treffer = liste.filter(function (x) { return norm(x.name) === g; });
  if (treffer.length !== 1) {
    var teil = liste.filter(function (x) { return g && norm(x.name).indexOf(g) === 0; });
    if (teil.length === 1) { treffer = teil; }
  }
  if (treffer.length !== 1) {
    throw new Error(was + ' "' + gesucht + '" nicht gefunden. Möglich sind: ' +
      liste.slice(0, 40).map(function (x) { return x.name; }).join(', '));
  }
  return treffer[0];
}

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

function ymd_(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function kalender_() {
  var name = (typeof KALENDERNAME !== 'undefined' && KALENDERNAME) || 'Familie';
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('kalenderId');
  var k = id ? CalendarApp.getCalendarById(id) : null;
  if (!k || k.getName() !== name) {
    k = CalendarApp.getCalendarsByName(name)[0];
    if (!k) { throw new Error('Kalender "' + name + '" nicht gefunden'); }
    props.setProperty('kalenderId', k.getId());
  }
  return k;
}

function heute_() {
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// "JJJJ-MM-TT" -> Datum um 0 Uhr (Zeitzone des Skripts)
function datumLesen_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

function zeitGueltig_(s) {
  var m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
  return !!m && +m[1] < 24 && +m[2] < 60;
}

function antwort_(daten) {
  return ContentService
    .createTextOutput(JSON.stringify(daten))
    .setMimeType(ContentService.MimeType.JSON);
}
