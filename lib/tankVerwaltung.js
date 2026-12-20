'use strict';

/** Einstellungen je Tank (Tab Wassertank). */
const FELDER = [
	{ key: 'active', type: 'boolean', def: false, name: 'Tank aktiv' },
	{ key: 'Name', type: 'string', def: '', name: 'Name' },
	{ key: 'AnzeigeOid', type: 'string', def: '', name: 'Objekt-ID des Füllstands' },
	{ key: 'Bild', type: 'string', def: '', name: 'Bild in der Vis' },
	{ key: 'BildMitPegel', type: 'boolean', def: true, name: 'Wasserpegel über dem Bild' },
	{ key: 'DarstellungAktiv', type: 'boolean', def: false, name: 'Darstellung aktiv' },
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
	{ key: 'Invertieren', type: 'boolean', def: false, name: 'Ein/Aus invertieren' },
	{ key: 'PauseSchleife', type: 'boolean', def: true, name: 'Schleife pausieren, bis die Befüllung stoppt' },
];

function konfigRel(nr, key) {
	return `waterTankControl.Tank${nr}.config.${key}`;
}

function anzeigeRel(nr, key) {
	return `waterTankControl.Tank${nr}.Anzeigen.${key || 'Fuellstand'}`;
}

function fullId(ns, nr, key) {
	return `${ns}.${konfigRel(nr, key)}`;
}

function anzeigeFull(ns, nr, key) {
	return `${ns}.${anzeigeRel(nr, key)}`;
}

module.exports = {
	FELDER,
	konfigRel,
	anzeigeRel,
	fullId,
	anzeigeFull,
};
