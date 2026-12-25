'use strict';

/** Einstellungen je Tank (Tab Wassertank). */
const FELDER = [
	{ key: 'active', type: 'boolean', def: false, name: 'Tank aktiv' },
	{ key: 'name', type: 'string', def: '', name: 'name' },
	{ key: 'displayObjectId', type: 'string', def: '', name: 'Objekt-ID des Füllstands' },
	{ key: 'image', type: 'string', def: '', name: 'Bild in der Vis' },
	{ key: 'imageWithLevel', type: 'boolean', def: true, name: 'Wasserpegel über dem Bild' },
	{ key: 'displayActive', type: 'boolean', def: false, name: 'Darstellung aktiv' },
	{ key: 'waterActive', type: 'boolean', def: false, name: 'Schwellen nutzen' },
	{ key: 'waterType', type: 'string', def: 'tank', name: 'Quelle' },
	{ key: 'waterLower', type: 'number', def: 20, name: 'Unterer Wert' },
	{ key: 'waterUpper', type: 'number', def: 90, name: 'Oberer Wert' },
	{ key: 'waterComparison', type: 'boolean', def: false, name: 'Schwelle invertieren' },
	{ key: 'waterDelay', type: 'number', def: 0, name: 'Verzögerung Ein' },
	{ key: 'waterDelayOff', type: 'number', def: 0, name: 'Verzögerung Aus' },
	{ key: 'controlPump', type: 'boolean', def: false, name: 'Pumpe steuern' },
	{ key: 'pumps', type: 'string', def: '', name: 'Gebundene Pumpen' },
	{ key: 'pumpOutput', type: 'string', def: '', name: 'Pumpenausgang' },
	{ key: 'inverted', type: 'boolean', def: false, name: 'Ein/Aus invertieren' },
	{ key: 'pauseLoop', type: 'boolean', def: true, name: 'Schleife pausieren, bis die Befüllung stoppt' },
];

// Aeltere noch geoeffnete Admin-Seiten koennen diese IDs erneut beschreiben.
// Ihre Aenderungen werden zur Laufzeit in die kanonischen IDs uebernommen.
const LEGACY_FELDER = Object.freeze({
	Name: 'name',
	AnzeigeOid: 'displayObjectId',
	Bild: 'image',
	BildMitPegel: 'imageWithLevel',
	DarstellungAktiv: 'displayActive',
	WasserAktiv: 'waterActive',
	WasserArt: 'waterType',
	WasserUnten: 'waterLower',
	WasserOben: 'waterUpper',
	WasserVergleich: 'waterComparison',
	WasserVerzoegerung: 'waterDelay',
	WasserVerzoegerungAus: 'waterDelayOff',
	PumpeSteuern: 'controlPump',
	Pumpen: 'pumps',
	PumpeAusgang: 'pumpOutput',
	Invertieren: 'inverted',
	PauseSchleife: 'pauseLoop',
});

function konfigRel(nr, key) {
	return `waterTankControl.Tank${nr}.config.${key}`;
}

function anzeigeRel(nr, key) {
	return `waterTankControl.Tank${nr}.displays.${key || 'level'}`;
}

function fullId(ns, nr, key) {
	return `${ns}.${konfigRel(nr, key)}`;
}

function anzeigeFull(ns, nr, key) {
	return `${ns}.${anzeigeRel(nr, key)}`;
}

module.exports = {
	FELDER,
	LEGACY_FELDER,
	konfigRel,
	anzeigeRel,
	fullId,
	anzeigeFull,
};
