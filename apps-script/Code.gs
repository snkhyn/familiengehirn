// Familiengehirn – Schnittstelle zum Google-Kalender "Familie"
// Version 1.2: Termine lesen, eintragen, ändern und löschen, Kategorien, Vorlagen, Dienste, Abfuhrtermine.
// Geheimwort, Kalendername und Adresse für die Abfuhrtermine stehen in der Datei "Einstellungen.gs".
// Diese Datei (Code.gs) kann bei Updates komplett ersetzt werden.

var VERSION = '1.4';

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
    if (aktion === 'terminDetails') { return antwort_(terminDetails_(p.id, p.datum)); }
    if (aktion === 'terminAendern') { return antwort_(terminAendern_(p.id, p.datum, JSON.parse(p.daten || '{}'), p.umfang)); }
    if (aktion === 'terminLoeschen') { return antwort_(terminLoeschen_(p.id, p.datum, p.umfang)); }
    if (aktion === 'terminWiederherstellen') { return antwort_(terminWiederherstellen_(p.stapel)); }
    if (aktion === 'kategorien') { return antwort_({ ok: true, kategorien: kategorienLesen_() }); }
    if (aktion === 'kategorienSpeichern') { return antwort_(kategorienSpeichern_(JSON.parse(p.daten || '[]'))); }
    if (aktion === 'kategorienAusKalender') { return antwort_(kategorienAusKalender_()); }
    if (aktion === 'busse') { return antwort_(busse_()); }
    if (aktion === 'busAbfahrten') { return antwort_(busAbfahrten_(JSON.parse(p.halt || '{}'))); }
    if (aktion === 'busHaltestellen') { return antwort_(busHaltestellen_(p.suche || '')); }
    if (aktion === 'busseSpeichern') { return antwort_(busseSpeichern_(JSON.parse(p.daten || '[]'))); }
    if (aktion === 'busHeuteAus') { return antwort_(busHeuteAus_(p.an === '1')); }
    if (aktion === 'schule') { return antwort_(schule_(p.von, p.bis)); }
    if (aktion === 'schuleMitbringen') { return antwort_(schuleMitbringenSpeichern_(JSON.parse(p.daten || '[]'))); }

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
      id: t.getId(),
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
  // Ältere Stapel enthalten nur Kennungen, neuere auch den Hinweis, ob es eine Serie war
  JSON.parse(roh).forEach(function (eintrag) {
    var id = typeof eintrag === 'string' ? eintrag : eintrag.id;
    if (typeof eintrag === 'object' && eintrag.serie) {
      var reihe = k.getEventSeriesById(id);
      if (reihe && String(reihe.getDescription() || '').indexOf(MARKE) === 0) {
        reihe.deleteEventSeries();
        geloescht++;
      }
      return;
    }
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
// Wiederholungen
// ---------------------------------------------------------------------------

var WIEDERHOLUNGEN = ['taeglich', 'woechentlich', 'zweiwoechentlich', 'monatlich', 'jaehrlich'];

// Baut die Regel für eine neue Serie. bis ist das letzte Datum, an dem der Termin
// noch stattfindet; leer bedeutet: ohne Ende.
function wiederholungBauen_(art, bis) {
  if (!art) { return null; }
  if (WIEDERHOLUNGEN.indexOf(art) < 0) { throw new Error('Unbekannte Wiederholung.'); }
  var r = CalendarApp.newRecurrence();
  var regel;
  if (art === 'taeglich') { regel = r.addDailyRule(); }
  else if (art === 'woechentlich') { regel = r.addWeeklyRule(); }
  else if (art === 'zweiwoechentlich') { regel = r.addWeeklyRule().interval(2); }
  else if (art === 'monatlich') { regel = r.addMonthlyRule(); }
  else { regel = r.addYearlyRule(); }
  var ende = datumLesen_(bis);
  if (ende) { regel.until(new Date(ende.getFullYear(), ende.getMonth(), ende.getDate() + 1)); }
  return r;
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
  var wdh = wiederholungBauen_(d.wiederholung, d.wiederholungBis);
  var termin, start;
  if (d.ganztags) {
    var bis = datumLesen_(d.bis) || datum;
    if (bis < datum) { bis = datum; }
    if (bis.getTime() - datum.getTime() > 60 * TAG_MS) { throw new Error('Zeitraum zu lang.'); }
    if (wdh && bis.getTime() !== datum.getTime()) {
      throw new Error('Ein mehrtägiger Termin lässt sich nicht wiederholen. Bitte entweder den Zeitraum oder die Wiederholung weglassen.');
    }
    start = datum;
    if (wdh) {
      termin = k.createAllDayEventSeries(titel, datum, wdh, optionen);
    } else {
      termin = bis.getTime() === datum.getTime()
        ? k.createAllDayEvent(titel, datum, optionen)
        : k.createAllDayEvent(titel, datum, new Date(bis.getFullYear(), bis.getMonth(), bis.getDate() + 1), optionen);
    }
  } else {
    if (!zeitGueltig_(d.beginn) || !zeitGueltig_(d.ende)) { throw new Error('Bitte Beginn und Ende angeben.'); }
    var b = d.beginn.split(':'), e = d.ende.split(':');
    start = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +b[0], +b[1]);
    var ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +e[0], +e[1]);
    if (ende <= start) { ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate() + 1, +e[0], +e[1]); }
    termin = wdh ? k.createEventSeries(titel, start, ende, wdh, optionen) : k.createEvent(titel, start, ende, optionen);
  }
  if (kat && kat.farbe) { termin.setColor(kat.farbe); }
  erinnerungenSetzen_(termin, erinnerungenPruefen_(d.erinnerungen), start, !!d.ganztags);
  return { ok: true, stapel: stapelSpeichern_([{ id: termin.getId(), serie: !!wdh }]) };
}

// ---------------------------------------------------------------------------
// Einzelnen Termin ansehen, ändern, löschen
// ---------------------------------------------------------------------------

// Einen Termin holen.
// Wichtig: Über seine Kennung gefragt behauptet ein Termin, er gehöre zu keiner Serie
// (isRecurringEvent liefert dann false). Aus der Tagesliste geholt weiß er es richtig.
// Alle Termine einer Serie teilen sich dieselbe Kennung, deshalb braucht es den Tag dazu.
// Rückgabe: { ev: Termin, ausListe: true, wenn die Auskunft verlässlich ist }
function terminHolen_(id, datum) {
  var kennung = String(id || '').trim();
  if (!kennung) { throw new Error('Kein Termin angegeben.'); }
  var k = kalender_();
  var roh = k.getEventById(kennung);
  var tage = [];
  var gewuenscht = datumLesen_(datum);
  if (gewuenscht) { tage.push(gewuenscht); }
  if (roh) {
    var s = roh.getStartTime();
    var ab = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    if (!gewuenscht || ab.getTime() !== gewuenscht.getTime()) { tage.push(ab); }
  }
  for (var i = 0; i < tage.length; i++) {
    var tag = tage[i];
    var treffer = k.getEvents(tag, new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1))
      .filter(function (x) { return x.getId() === kennung; });
    if (treffer.length) { return { ev: treffer[0], ausListe: true }; }
  }
  if (!roh) { throw new Error('Diesen Termin gibt es nicht mehr. Vielleicht wurde er woanders gelöscht.'); }
  return { ev: roh, ausListe: false };
}

// Gehört der Termin zu einer Serie? Im Zweifel ja, damit nichts aus Versehen verschwindet.
function wiederkehrend_(t, ausListe) {
  if (!ausListe) { return true; }
  try { return !!t.isRecurringEvent(); } catch (e) { return true; }
}

// Unsere eigenen Markierungen stehen am Anfang der Beschreibung und gehören nicht in die Notiz
function notizLesen_(beschreibung) {
  var b = String(beschreibung || '');
  if (b.indexOf(MARKE) === 0) {
    b = b.slice(MARKE.length).replace(/^\s*\n?Kategorie:[^\n]*/, '');
  } else if (b.indexOf(ABFALL_MARKE) === 0) {
    b = b.slice(ABFALL_MARKE.length);
  }
  return b.replace(/^\s+/, '').slice(0, 2000);
}

function terminPacken_(t, ausListe) {
  var beschreibung = String(t.getDescription() || '');
  var start = t.getStartTime();
  return {
    id: t.getId(),
    titel: t.getTitle(),
    start: start.toISOString(),
    ende: t.getEndTime().toISOString(),
    // Der Tag, an dem dieser Termin steht. Gehört zur Kennung dazu, weil sich alle
    // Termine einer Serie dieselbe Kennung teilen.
    datum: ymd_(new Date(start.getFullYear(), start.getMonth(), start.getDate())),
    ganztags: t.isAllDayEvent(),
    ort: t.getLocation() || '',
    notiz: notizLesen_(beschreibung),
    farbe: t.getColor() || '',
    erinnerungen: t.getPopupReminders() || [],
    wiederkehrend: wiederkehrend_(t, ausListe),
    abfall: beschreibung.indexOf(ABFALL_MARKE) === 0,
    // Falsch zugeordnete Termine werden nicht angefasst, die ändert man im Google Kalender.
    aenderbar: !!ausListe
  };
}

function terminDetails_(id, datum) {
  var h = terminHolen_(id, datum);
  return { ok: true, termin: terminPacken_(h.ev, h.ausListe) };
}

// Ändert alles an einer ganzen Reihe außer Datum und Uhrzeit. Die bestehende
// Wiederholungsregel lässt sich über Apps Script nicht auslesen; sie neu zu setzen
// würde das Muster zerstören. Deshalb bleiben Termin und Zeit dem Einzeltermin vorbehalten.
function reiheAendern_(id, d, alt) {
  var reihe = kalender_().getEventSeriesById(String(id));
  if (!reihe) { throw new Error('Die Reihe lässt sich nicht finden.'); }
  var titel = String(d.titel || '').trim();
  if (!titel) { throw new Error('Bitte angeben, was ansteht.'); }
  if (titel.length > 120) { throw new Error('Der Titel ist zu lang.'); }

  var zeitGeaendert = String(d.datum || '') !== alt.datum || !!d.ganztags !== alt.ganztags;
  if (!zeitGeaendert && !alt.ganztags) {
    zeitGeaendert = String(d.beginn || '') !== alt.beginn || String(d.ende || '') !== alt.ende;
  }
  if (zeitGeaendert) {
    throw new Error('Datum und Uhrzeit einer ganzen Reihe kann ich nicht ändern, das geht nur im Google Kalender. Alles andere ändere ich gern für alle Termine.');
  }

  var kat = null;
  kategorienLesen_().forEach(function (x) { if (x.id === d.kategorie) { kat = x; } });
  reihe.setTitle(titel);
  reihe.setLocation(String(d.ort || '').trim().slice(0, 200));
  var beschreibung = String(reihe.getDescription() || '');
  if (beschreibung.indexOf(MARKE) === 0) {
    reihe.setDescription(MARKE + (kat ? '\nKategorie: ' + kat.name : '') +
      (notizLesen_(beschreibung) ? '\n\n' + notizLesen_(beschreibung) : ''));
  }
  erinnerungenSetzen_(reihe, erinnerungenPruefen_(d.erinnerungen), alt.start, !!d.ganztags);
  var warnung = '';
  if (kat && kat.farbe) {
    reihe.setColor(kat.farbe);
  } else if (kat && !kat.farbe) {
    warnung = 'Alles geändert. Nur die Farbe blieb: zurück auf die Kalenderfarbe geht nur im Google Kalender.';
  }
  return { ok: true, reihe: true, warnung: warnung };
}

// d wie bei terminEintragen_; kategorie '' bedeutet: Farbe so lassen, wie sie ist
// umfang: '' bei einem einzelnen Termin, sonst 'einer' oder 'alle'
function terminAendern_(id, datumHer, d, umfang) {
  var h = terminHolen_(id, datumHer);
  var t = h.ev;
  if (!h.ausListe) {
    throw new Error('Diesen Termin kann ich gerade nicht eindeutig zuordnen. Bitte im Google Kalender ändern.');
  }
  if (wiederkehrend_(t, h.ausListe)) {
    if (umfang !== 'einer' && umfang !== 'alle') {
      throw new Error('Bitte angeben, ob nur dieser Termin oder die ganze Reihe geändert werden soll.');
    }
    if (umfang === 'alle') {
      var s0 = t.getStartTime(), e0 = t.getEndTime(), tz = Session.getScriptTimeZone();
      return reiheAendern_(id, d, {
        datum: ymd_(new Date(s0.getFullYear(), s0.getMonth(), s0.getDate())),
        beginn: Utilities.formatDate(s0, tz, 'HH:mm'),
        ende: Utilities.formatDate(e0, tz, 'HH:mm'),
        ganztags: t.isAllDayEvent(),
        start: s0
      });
    }
  }
  var titel = String(d.titel || '').trim();
  if (!titel) { throw new Error('Bitte angeben, was ansteht.'); }
  if (titel.length > 120) { throw new Error('Der Titel ist zu lang.'); }
  var datum = datumLesen_(d.datum);
  if (!datum) { throw new Error('Bitte ein Datum angeben.'); }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var start;
    if (d.ganztags) {
      var bis = datumLesen_(d.bis) || datum;
      if (bis < datum) { bis = datum; }
      if (bis.getTime() - datum.getTime() > 60 * TAG_MS) { throw new Error('Zeitraum zu lang.'); }
      start = datum;
      if (bis.getTime() === datum.getTime()) { t.setAllDayDate(datum); }
      else { t.setAllDayDates(datum, new Date(bis.getFullYear(), bis.getMonth(), bis.getDate() + 1)); }
    } else {
      if (!zeitGueltig_(d.beginn) || !zeitGueltig_(d.ende)) { throw new Error('Bitte Beginn und Ende angeben.'); }
      var b = d.beginn.split(':'), e = d.ende.split(':');
      start = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +b[0], +b[1]);
      var ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), +e[0], +e[1]);
      if (ende <= start) { ende = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate() + 1, +e[0], +e[1]); }
      t.setTime(start, ende);
    }
    t.setTitle(titel);
    t.setLocation(String(d.ort || '').trim().slice(0, 200));

    var kat = null;
    kategorienLesen_().forEach(function (x) { if (x.id === d.kategorie) { kat = x; } });
    // Nur unsere eigene Beschreibung wird umgeschrieben, fremde Notizen bleiben unangetastet
    var beschreibung = String(t.getDescription() || '');
    if (beschreibung.indexOf(MARKE) === 0) {
      t.setDescription(MARKE + (kat ? '\nKategorie: ' + kat.name : '') +
        (notizLesen_(beschreibung) ? '\n\n' + notizLesen_(beschreibung) : ''));
    }
    erinnerungenSetzen_(t, erinnerungenPruefen_(d.erinnerungen), start, !!d.ganztags);

    var warnung = '';
    if (kat && kat.farbe) {
      t.setColor(kat.farbe);
    } else if (kat && !kat.farbe && t.getColor()) {
      // Die Farbe auf die Kalenderfarbe zurückzusetzen geht über diese Schnittstelle nicht
      warnung = 'Alles geändert. Nur die Farbe blieb: zurück auf die Kalenderfarbe geht nur im Google Kalender.';
    }
    return { ok: true, termin: terminPacken_(t), warnung: warnung };
  } finally {
    lock.releaseLock();
  }
}

// umfang: '' bei einem einzelnen Termin, sonst 'einer' oder 'alle'
function terminLoeschen_(id, datum, umfang) {
  var h = terminHolen_(id, datum);
  var t = h.ev;
  if (!h.ausListe) {
    throw new Error('Diesen Termin kann ich gerade nicht eindeutig zuordnen. Bitte im Google Kalender löschen.');
  }
  if (wiederkehrend_(t, h.ausListe)) {
    if (umfang !== 'einer' && umfang !== 'alle') {
      throw new Error('Bitte angeben, ob nur dieser Termin oder die ganze Reihe gelöscht werden soll.');
    }
    var titel = t.getTitle();
    if (umfang === 'alle') {
      var reihe = kalender_().getEventSeriesById(String(id));
      if (!reihe) { throw new Error('Die Reihe lässt sich nicht finden.'); }
      reihe.deleteEventSeries();
    } else {
      t.deleteEvent();
    }
    // Für Serien gibt es kein Rückgängig: zurückholen geht über den Papierkorb des Google Kalenders
    return { ok: true, stapel: '', titel: titel, umfang: umfang };
  }
  var daten = {
    titel: t.getTitle(),
    start: t.getStartTime().getTime(),
    ende: t.getEndTime().getTime(),
    ganztags: t.isAllDayEvent(),
    ort: t.getLocation() || '',
    beschreibung: String(t.getDescription() || ''),
    farbe: t.getColor() || '',
    erinnerungen: t.getPopupReminders() || []
  };
  // Abgesagte Abfuhrtermine darf "abfallHolen" sonntags nicht wieder eintragen
  if (daten.beschreibung.indexOf(ABFALL_MARKE) === 0) {
    abfallAbsagen_(abfallSchluessel_(daten.titel, terminTag_(t)), true);
  }
  t.deleteEvent();
  var stapel = 'w' + new Date().getTime().toString(36);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('wieder_' + stapel, JSON.stringify(daten));
  var alte = props.getKeys().filter(function (x) { return x.indexOf('wieder_') === 0; }).sort();
  while (alte.length > 10) { props.deleteProperty(alte.shift()); }
  return { ok: true, stapel: stapel, titel: daten.titel };
}

function terminWiederherstellen_(stapel) {
  if (!/^w[a-z0-9]+$/.test(String(stapel || ''))) { throw new Error('Nichts zum Wiederherstellen.'); }
  var props = PropertiesService.getScriptProperties();
  var roh = props.getProperty('wieder_' + stapel);
  if (!roh) { throw new Error('Dieser Termin lässt sich nicht mehr wiederherstellen.'); }
  var d = JSON.parse(roh);
  var k = kalender_();
  var optionen = { description: d.beschreibung };
  if (d.ort) { optionen.location = d.ort; }
  var start = new Date(d.start);
  var termin = d.ganztags
    ? k.createAllDayEvent(d.titel, start, new Date(d.ende), optionen)
    : k.createEvent(d.titel, start, new Date(d.ende), optionen);
  if (d.farbe) { termin.setColor(d.farbe); }
  termin.removeAllReminders();
  (d.erinnerungen || []).forEach(function (m) { if (m > 0 && m <= 40320) { termin.addPopupReminder(m); } });
  if (String(d.beschreibung).indexOf(ABFALL_MARKE) === 0) {
    abfallAbsagen_(abfallSchluessel_(d.titel, terminTag_(termin)), false);
  }
  props.deleteProperty('wieder_' + stapel);
  return { ok: true, termin: terminPacken_(termin) };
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
  // Von Hand gelöschte Abfuhrtermine bleiben gelöscht
  abfallAbgesagte_().forEach(function (schl) { delete neu[schl]; });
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
// Abfuhrtermine, die im Familiengehirn gelöscht wurden (Schlüssel: Titel|Datum)
function abfallAbgesagte_() {
  var roh = PropertiesService.getScriptProperties().getProperty('abfallAbgesagt');
  var liste = roh ? JSON.parse(roh) : [];
  var heute = ymd_(heute_());
  return liste.filter(function (s) { return String(s).split('|')[1] >= heute; });
}

function abfallAbsagen_(schluessel, an) {
  var props = PropertiesService.getScriptProperties();
  var liste = abfallAbgesagte_().filter(function (s) { return s !== schluessel; });
  if (an) { liste.push(schluessel); }
  props.setProperty('abfallAbgesagt', JSON.stringify(liste.slice(-200)));
}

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
// Schulbusse: Abfahrt mit Verspätung und Ausfall (VBN, OpenTripPlanner-Schnittstelle)
// Braucht VBN_SCHLUESSEL in "Einstellungen.gs" (kostenlos, Mail an api@vbn.de).
// Angezeigt wird nur an den eingestellten Wochentagen, nicht in den Ferien und an Feiertagen
// (Niedersachsen, Daten von openholidaysapi.org).
// ---------------------------------------------------------------------------

var BUS_BASIS = 'http://gtfsr.vbn.de/api/routers/connect';
var BUS_HALT_START = { name: 'Scharmbeckstotel(OHZ) Schule', lat: 53.204086, lon: 8.7565751, ids: [] };
var BUS_START = [
  { id: 'tammo', name: 'Tammo', halt: BUS_HALT_START, linie: '680', zeit: '07:37', richtung: '', tage: [1, 2, 3, 4, 5] },
  { id: 'meta', name: 'Meta', halt: BUS_HALT_START, linie: '662', zeit: '07:22', richtung: '', tage: [1, 2, 3, 4, 5] }
];
var BUS_ANZEIGE_AB = '06:00';     // ab wann morgens die Busse oben stehen
var BUS_NACHLAUF_MIN = 2;         // so lange nach der Abfahrt bleibt die Zeile stehen
var BUS_TOLERANZ_MIN = 15;        // Fahrplanwechsel: so weit darf die Abfahrt verrutschen

function busMinuten_(hhmm) {
  var t = String(hhmm).split(':');
  return Number(t[0]) * 60 + Number(t[1]);
}

function busSchluessel_() {
  return typeof VBN_SCHLUESSEL !== 'undefined' && VBN_SCHLUESSEL ? String(VBN_SCHLUESSEL) : '';
}

function busseLesen_() {
  var roh = PropertiesService.getScriptProperties().getProperty('busse');
  return roh ? JSON.parse(roh) : JSON.parse(JSON.stringify(BUS_START));
}

function busseSpeichern_(liste) {
  if (!Array.isArray(liste) || liste.length > 8) { throw new Error('Ungültige Bus-Einstellungen.'); }
  var gesehen = {};
  var sauber = liste.map(function (b, i) {
    var name = String(b.name || '').trim().slice(0, 30);
    if (!name) { throw new Error('Bitte einen Namen angeben.'); }
    if (!zeitGueltig_(b.zeit)) { throw new Error('Bitte einen Bus auswählen.'); }
    var id = /^[a-z0-9]{1,24}$/i.test(String(b.id || '')) && !gesehen[b.id] ? String(b.id) : 'b' + new Date().getTime().toString(36) + i;
    gesehen[id] = true;
    var h = b.halt || {};
    return {
      id: id, name: name,
      halt: { name: String(h.name || '').slice(0, 80), lat: Number(h.lat) || 0, lon: Number(h.lon) || 0,
              ids: (h.ids || []).map(String).slice(0, 6) },
      linie: String(b.linie || '').slice(0, 10), zeit: b.zeit, richtung: String(b.richtung || '').slice(0, 80),
      tage: (b.tage || []).map(Number).filter(function (t) { return t >= 0 && t <= 6; })
    };
  });
  PropertiesService.getScriptProperties().setProperty('busse', JSON.stringify(sauber));
  CacheService.getScriptCache().remove('busse');
  return { ok: true, busse: sauber };
}

function busHeuteAus_(an) {
  var props = PropertiesService.getScriptProperties();
  if (an) { props.setProperty('busAusAm', ymd_(heute_())); } else { props.deleteProperty('busAusAm'); }
  CacheService.getScriptCache().remove('busse');
  return busse_();
}

// Stand der Busse für heute. Wird höchstens alle 50 Sekunden wirklich beim VBN abgefragt.
function busse_() {
  var liste = busseLesen_();
  var antwort = { ok: true, busse: liste, schluessel: !!busSchluessel_(), fahrten: [], schulfrei: '' };
  var heute = heute_();
  var frei = schulfrei_(heute);
  if (PropertiesService.getScriptProperties().getProperty('busAusAm') === ymd_(heute)) { frei = 'Heute ausgeblendet'; }
  antwort.schulfrei = frei;
  if (frei || !antwort.schluessel) { return antwort; }

  var cache = CacheService.getScriptCache();
  var alt = cache.get('busse');
  if (alt) { antwort.fahrten = JSON.parse(alt); return antwort; }

  var jetzt = new Date();
  var abfahrtenJeHalt = {};
  antwort.fahrten = liste.filter(function (b) { return b.tage.indexOf(heute.getDay()) >= 0; }).map(function (b) {
    var f = { id: b.id, name: b.name, linie: b.linie, plan: b.zeit, status: 'unbekannt' };
    try {
      var schl = JSON.stringify(b.halt.ids.length ? b.halt.ids : [b.halt.lat, b.halt.lon]);
      if (!abfahrtenJeHalt[schl]) { abfahrtenJeHalt[schl] = busAbfahrtenAm_(b.halt, heute); }
      var alle = abfahrtenJeHalt[schl].filter(function (a) {
        return a.linie === b.linie && a.plan === b.zeit && (!b.richtung || a.richtung === b.richtung);
      });
      // Fahrplanwechsel: gleiche Linie, gleiche Richtung, ein paar Minuten verschoben.
      // Nur mit gemerkter Richtung, sonst koennte es der Bus in die Gegenrichtung sein.
      var verschoben = false;
      if (!alle.length && b.richtung) {
        var ziel = busMinuten_(b.zeit);
        var nah = abfahrtenJeHalt[schl].filter(function (a) {
          return a.linie === b.linie && a.richtung === b.richtung &&
            Math.abs(busMinuten_(a.plan) - ziel) <= BUS_TOLERANZ_MIN;
        });
        if (nah.length) {
          nah.sort(function (x, y) {
            return Math.abs(busMinuten_(x.plan) - ziel) - Math.abs(busMinuten_(y.plan) - ziel);
          });
          alle = [nah[0]];
          verschoben = true;
        }
      }
      if (!alle.length) { f.status = 'nichtImPlan'; return f; }
      // Gleiche Linie zur gleichen Minute in beide Richtungen: nicht raten
      var richtungen = {};
      alle.forEach(function (a) { richtungen[a.richtung] = true; });
      if (Object.keys(richtungen).length > 1) { f.status = 'mehrdeutig'; return f; }
      var treffer = alle[0];
      if (verschoben) { f.verschoben = true; f.geplant = b.zeit; f.plan = treffer.plan; }
      f.richtung = treffer.richtung;
      f.erwartet = treffer.erwartet;
      f.verspaetung = treffer.verspaetung;
      f.status = treffer.ausfall ? 'ausfall' : (treffer.live ? 'live' : 'ohneLive');
      f.weg = jetzt.getTime() > treffer.erwartetMs + BUS_NACHLAUF_MIN * 60000;
    } catch (err) {
      f.status = 'fehler';
      f.fehler = String((err && err.message) || err);
    }
    return f;
  });
  cache.put('busse', JSON.stringify(antwort.fahrten), 50);
  return antwort;
}

// Alle Abfahrten an einer Haltestelle (beide Straßenseiten) an einem Tag, mit Echtzeit
function busAbfahrtenAm_(halt, tag) {
  var ids = busHaltIds_(halt);
  var datum = Utilities.formatDate(tag, Session.getScriptTimeZone(), 'yyyyMMdd');
  var tz = Session.getScriptTimeZone();
  var liste = [];
  ids.forEach(function (id) {
    var linien = busLinienAmHalt_(id);
    var muster = busAnfrage_('/index/stops/' + encodeURIComponent(id) + '/stoptimes/' + datum, { omitNonPickups: 'true' }) || [];
    muster.forEach(function (m) {
      var linie = linien[m.pattern && m.pattern.routeId] || '';
      (m.times || []).forEach(function (t) {
        if (t.scheduledDeparture < 0) { return; }
        var planMs = (t.serviceDay + t.scheduledDeparture) * 1000;
        var echt = t.realtimeDeparture >= 0 ? t.realtimeDeparture : t.scheduledDeparture;
        var erwartetMs = (t.serviceDay + echt) * 1000;
        liste.push({
          linie: linie,
          plan: Utilities.formatDate(new Date(planMs), tz, 'HH:mm'),
          erwartet: Utilities.formatDate(new Date(erwartetMs), tz, 'HH:mm'),
          erwartetMs: erwartetMs,
          verspaetung: t.realtime ? Math.round((echt - t.scheduledDeparture) / 60) : 0,
          live: !!t.realtime,
          ausfall: t.realtimeState === 'CANCELED',
          richtung: String(t.headsign || ''),
          halt: id
        });
      });
    });
  });
  liste.sort(function (a, b) { return a.plan < b.plan ? -1 : (a.plan > b.plan ? 1 : (a.linie < b.linie ? -1 : 1)); });
  return liste;
}

// Für die Einstellungen: Abfahrten am nächsten Schultag
function busAbfahrten_(halt) {
  if (!busSchluessel_()) { throw new Error('Für die Busse fehlt der VBN-Schlüssel in "Einstellungen.gs".'); }
  var tag = heute_();
  for (var i = 0; i < 14 && (schulfrei_(tag) || tag.getDay() === 0 || tag.getDay() === 6); i++) {
    tag = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1);
  }
  var abfahrten = busAbfahrtenAm_(halt, tag).map(function (a) {
    return { linie: a.linie, plan: a.plan, richtung: a.richtung };
  });
  var gesehen = {};
  abfahrten = abfahrten.filter(function (a) {
    var k = a.linie + '|' + a.plan + '|' + a.richtung;
    if (gesehen[k]) { return false; }
    gesehen[k] = true;
    return true;
  });
  return { ok: true, datum: ymd_(tag), halt: halt, abfahrten: abfahrten };
}

function busHaltestellen_(suche) {
  if (!busSchluessel_()) { throw new Error('Für die Busse fehlt der VBN-Schlüssel in "Einstellungen.gs".'); }
  suche = String(suche).trim();
  if (suche.length < 3) { return { ok: true, haltestellen: [] }; }
  var r = busAnfrage_('/geocode', { query: suche, autocomplete: 'true', stops: 'true', corners: 'false', clusters: 'false' }, true);
  if (r === null) { throw new Error('Die Haltestellensuche bietet der VBN nicht an.'); }
  var nachName = {};
  var liste = [];
  (r || []).forEach(function (x) {
    var name = String(x.description || '').replace(/\s*\(.*\)$/, '');
    if (!nachName[name]) { nachName[name] = { name: name, lat: x.lat, lon: x.lng, ids: [] }; liste.push(nachName[name]); }
    if (x.id && nachName[name].ids.length < 6) { nachName[name].ids.push(String(x.id)); }   // beide Straßenseiten
  });
  return { ok: true, haltestellen: liste.slice(0, 12) };
}

// Kennungen der Haltestelle (meist zwei: eine pro Straßenseite)
function busHaltIds_(halt) {
  if (halt.ids && halt.ids.length) { return halt.ids; }
  var cacheSchl = 'halt_' + halt.lat + '_' + halt.lon;
  var props = PropertiesService.getScriptProperties();
  var gemerkt = props.getProperty(cacheSchl);
  if (gemerkt) { return JSON.parse(gemerkt); }
  var nah = busAnfrage_('/index/stops', { lat: halt.lat, lon: halt.lon, radius: 150 }) || [];
  if (!nah.length) { throw new Error('Keine Haltestelle bei ' + halt.name + ' gefunden.'); }
  nah.sort(function (a, b) { return (a.dist || 0) - (b.dist || 0); });
  var name = nah[0].name;
  var ids = nah.filter(function (s) { return s.name === name; }).map(function (s) { return s.id; }).slice(0, 6);
  props.setProperty(cacheSchl, JSON.stringify(ids));
  return ids;
}

// Liniennummern an einer Haltestelle (routeId -> "680"), eine Woche gemerkt
function busLinienAmHalt_(id) {
  var cache = CacheService.getScriptCache();
  var schl = 'linien_' + id;
  var gemerkt = cache.get(schl);
  if (gemerkt) { return JSON.parse(gemerkt); }
  var karte = {};
  (busAnfrage_('/index/stops/' + encodeURIComponent(id) + '/routes', {}) || []).forEach(function (r) {
    karte[r.id] = String(r.shortName || r.longName || '');
  });
  cache.put(schl, JSON.stringify(karte), 21600);
  return karte;
}

function busAnfrage_(pfad, params, nullBei404) {
  var teile = [];
  Object.keys(params || {}).forEach(function (k) { teile.push(k + '=' + encodeURIComponent(params[k])); });
  var url = BUS_BASIS + pfad + (teile.length ? '?' + teile.join('&') : '');
  var schluessel = busSchluessel_();
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: schluessel, Accept: 'application/json' } });
  if (r.getResponseCode() === 401 || r.getResponseCode() === 403) {
    r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + schluessel, Accept: 'application/json' } });
  }
  if (r.getResponseCode() === 404 && nullBei404) { return null; }
  if (r.getResponseCode() === 401 || r.getResponseCode() === 403) { throw new Error('Der VBN lehnt den Schlüssel ab.'); }
  if (r.getResponseCode() !== 200) { throw new Error('VBN-Auskunft: Fehler ' + r.getResponseCode() + '.'); }
  return JSON.parse(r.getContentText());
}

// Zum Prüfen von Hand: zeigt im Protokoll, was der VBN für die Haltestelle liefert
function busTest() {
  var b = busseLesen_()[0];
  var ids = busHaltIds_(b.halt);
  Logger.log('Haltestelle ' + b.halt.name + ': ' + ids.join(', '));
  Logger.log('Linien: ' + JSON.stringify(busLinienAmHalt_(ids[0])));
  busAbfahrtenAm_(b.halt, heute_()).filter(function (a) { return a.plan >= '06:00' && a.plan <= '09:00'; })
    .forEach(function (a) {
      Logger.log(a.plan + ' ' + a.linie + ' → ' + a.richtung + (a.ausfall ? ' FÄLLT AUS' : '') +
        (a.live ? ' (live, ' + a.verspaetung + ' Min)' : ' (ohne Live-Daten)'));
    });
  Logger.log('Heute schulfrei: ' + (schulfrei_(heute_()) || 'nein'));
}

// ---------------------------------------------------------------------------
// Ferien und Feiertage in Niedersachsen (openholidaysapi.org), eine Woche gemerkt
// ---------------------------------------------------------------------------

function schulfrei_(tag) {
  var d = ymd_(tag);
  var frei = '';
  ferienLesen_().forEach(function (f) { if (!frei && d >= f.von && d <= f.bis) { frei = f.name; } });
  return frei;
}

function ferienLesen_() {
  var props = PropertiesService.getScriptProperties();
  var roh = props.getProperty('ferien');
  var gespeichert = roh ? JSON.parse(roh) : null;
  if (gespeichert && new Date().getTime() - gespeichert.zeit < 7 * TAG_MS) { return gespeichert.liste; }
  try {
    var jahr = new Date().getFullYear();
    var liste = [];
    ['SchoolHolidays', 'PublicHolidays'].forEach(function (art) {
      var url = 'https://openholidaysapi.org/' + art + '?countryIsoCode=DE&subdivisionCode=DE-NI&languageIsoCode=DE' +
        '&validFrom=' + jahr + '-01-01&validTo=' + (jahr + 1) + '-12-31';
      var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
      if (r.getResponseCode() !== 200) { throw new Error('Ferien-Dienst: Fehler ' + r.getResponseCode()); }
      JSON.parse(r.getContentText()).forEach(function (f) {
        var name = ((f.name || [])[0] || {}).text || (art === 'SchoolHolidays' ? 'Ferien' : 'Feiertag');
        liste.push({ von: String(f.startDate).slice(0, 10), bis: String(f.endDate).slice(0, 10), name: name });
      });
    });
    props.setProperty('ferien', JSON.stringify({ zeit: new Date().getTime(), liste: liste }));
    return liste;
  } catch (err) {
    // Ohne Ferien-Daten lieber die Busse zeigen als sie zu verstecken
    return gespeichert ? gespeichert.liste : [];
  }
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
