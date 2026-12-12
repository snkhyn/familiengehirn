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
