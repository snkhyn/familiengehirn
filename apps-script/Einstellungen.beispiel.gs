// Vorlage für die Datei "Einstellungen.gs" in Google Apps Script.
// Die echte Datei gehört NICHT ins öffentliche GitHub-Verzeichnis.

var SCHLUESSEL = 'DEIN-GEHEIMWORT';
var KALENDERNAME = 'Familie';

// Adresse für die Abfuhrtermine, genau wie im Abfallplan auf aso-ohz.de
var ABFALL_ORT = 'Osterholz-Scharmbeck';
var ABFALL_ORTSTEIL = 'Ortsteil';
var ABFALL_STRASSE = 'Straße';
var ABFALL_HAUSNUMMER = '1';

// Schulbusse: Schlüssel vom VBN (kostenlos, Mail an api@vbn.de). Leer lassen = keine Busanzeige.
var VBN_SCHLUESSEL = '';

// WebUntis (nur für den Test): Server aus der Anmeldeadresse, Zugänge der Kinder.
// Der Schulname bleibt leer, den sucht der Test selbst.
var UNTIS_SERVER = 'gymnasium-osterholz-scharmbeck.webuntis.com';
var UNTIS_SCHULE = '';
var UNTIS_NACHNAME = 'Hayen';   // Nachname der Kinder, so wie er in der Schule steht
// Geht ein Kind auf eine andere Schule, bekommt seine Zeile unten eigene Angaben dazu:
//   server: 'xyz.webuntis.com', schule: 'name-der-schule'
var UNTIS_KINDER = [
  { name: 'Tammo', benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' },
  { name: 'Meta',  benutzer: 'BENUTZERNAME', passwort: 'PASSWORT' }
];

// Stundenpläne von Schulen ohne WebUntis, von Hand eingetragen.
// "zeiten" sind die Stunden der Reihe nach, die Tage nennen das Fach je Stunde.
// Leere Anführungszeichen bedeuten: in dieser Stunde ist frei.
// Wochenenden, Ferien und Feiertage lässt das Familiengehirn von selbst weg.
var PLAN_FEST = [{
  name: 'Bjarne',
  zeiten: ['8:00-8:45', '8:50-9:35', '10:10-10:55', '11:00-11:45', '12:00-12:45', '12:45-13:30', '13:15-14:00', '14:00-15:00'],
  Mo: ['Deutsch', 'Deutsch', 'Musik', 'Mathe', 'Basis', '', '', ''],
  Di: ['Sport', 'Kunst, Textil und Werken', 'Deutsch', 'Mathe', '', 'Mittagessen', 'Hausaufgaben', 'Freispiel'],
  Mi: ['Deutsch', 'Sachunterricht', 'Mathe', 'Mathe', 'Sport', 'Mittagessen', 'Hausaufgaben', 'Freispiel'],
  Do: ['Mathe', 'Deutsch', 'Basis', 'Werte und Normen / Religion', '', 'Mittagessen', 'Hausaufgaben', 'Freispiel'],
  Fr: ['Deutsch', 'Klassenrat', 'Werte und Normen / Religion', 'Kunst, Textil und Werken', 'Unterricht', '', '', '']
}];
