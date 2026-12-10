// Familiengehirn – Schnittstelle zum Google-Kalender "Familie"
// Version 1: Termine lesen, Vorlagen verwalten, Dienste eintragen.
// Geheimwort und Kalendername stehen in der Datei "Einstellungen.gs".
// Diese Datei (Code.gs) kann bei Updates komplett ersetzt werden.

var VERSION = '1.0';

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
    vorlagen: vorlagenLesen_()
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
  if (roh) { return JSON.parse(roh); }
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
  var erinnerungen = (v.erinnerungen || []).map(Number).filter(function (m) {
    return m > 0 && m <= 40320;
  }).slice(0, 5);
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
      termin.removeAllReminders();
      (v.erinnerungen || []).forEach(function (min) { termin.addPopupReminder(min); });
      ids.push(termin.getId());
    });
  } finally {
    lock.releaseLock();
  }

  var stapel = '';
  if (ids.length) {
    stapel = 's' + new Date().getTime().toString(36);
    PropertiesService.getScriptProperties().setProperty('stapel_' + stapel, JSON.stringify(ids));
    stapelAufraeumen_();
  }
  return { ok: true, eingetragen: ids.length, uebersprungen: uebersprungen, stapel: stapel };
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

// Behält nur die letzten 10 Rückgängig-Listen.
function stapelAufraeumen_() {
  var props = PropertiesService.getScriptProperties();
  var schluessel = props.getKeys().filter(function (s) { return s.indexOf('stapel_') === 0; }).sort();
  while (schluessel.length > 10) { props.deleteProperty(schluessel.shift()); }
}

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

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
