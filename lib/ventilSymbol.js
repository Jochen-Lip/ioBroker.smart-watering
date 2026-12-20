'use strict';

/** Nur display für vis. Steuert kein valve. */
const SYMBOL = {
	BEREIT: 0,
	BEWAESSERUNG: 1,
	PAUSE: 2,
	WARTUNG: 3,
	REPARATUR: 4,
	SPERRE: 5,
	ZEITRAUM: 6,
};

const SYMBOL_STATES = {
	0: 'Bereit',
	1: 'Bewässerung',
	2: 'Pause',
	3: 'maintenance',
	4: 'Reparatur',
	5: 'Schwelle gesperrt',
	6: 'Winterpause',
};

/**
 * Höchste passende Stufe gewinnt.
 * Winterpause sperrt die ganze Anlage und liegt über Reparatur, Wartung und Schwelle.
 *
 * @param {{ zeitraum?: boolean, reparatur?: boolean, wartung?: boolean, sperre?: boolean, pause?: boolean, laeuft?: boolean }} flags
 * @returns {number}
 */
function berechneVentilSymbol(flags) {
	const f = flags || {};
	if (f.zeitraum) {
		return SYMBOL.ZEITRAUM;
	}
	if (f.reparatur) {
		return SYMBOL.REPARATUR;
	}
	if (f.wartung) {
		return SYMBOL.WARTUNG;
	}
	if (f.sperre) {
		return SYMBOL.SPERRE;
	}
	if (f.pause) {
		return SYMBOL.PAUSE;
	}
	if (f.laeuft) {
		return SYMBOL.BEWAESSERUNG;
	}
	return SYMBOL.BEREIT;
}

/** Garten- und Szenariopumpe: ein Bild für Aus, Ein, Nachtruhe, maintenance und Reparatur. */
const PUMPE_SYMBOL = { AUS: 0, EIN: 1, NACHTRUHE: 2, WARTUNG: 3, REPARATUR: 4 };

const PUMPE_SYMBOL_STATES = {
	0: 'Aus',
	1: 'Ein',
	2: 'Nachtruhe',
	3: 'maintenance',
	4: 'Reparatur',
};

/**
 * Reparatur und Wartung liegen über Nachtruhe, Nachtruhe über Ein.
 *
 * @param {{ reparatur?: boolean, wartung?: boolean, nachtruhe?: boolean, ein?: boolean }} flags
 * @returns {number}
 */
function berechnePumpeSymbol(flags) {
	const f = flags || {};
	if (f.reparatur) {
		return PUMPE_SYMBOL.REPARATUR;
	}
	if (f.wartung) {
		return PUMPE_SYMBOL.WARTUNG;
	}
	if (f.nachtruhe) {
		return PUMPE_SYMBOL.NACHTRUHE;
	}
	if (f.ein) {
		return PUMPE_SYMBOL.EIN;
	}
	return PUMPE_SYMBOL.AUS;
}

/** Tankfüllung: leer, halb, voll. */
const TANK_SYMBOL = { LEER: 0, HALB: 1, VOLL: 2 };

const TANK_SYMBOL_STATES = {
	0: 'Leer',
	1: 'Halb',
	2: 'Voll',
};

function berechneTankSymbol(ist, unten, oben) {
	const wert = Number(ist);
	const u = Number(unten);
	const o = Number(oben);
	if (Number.isFinite(o) && wert >= o) {
		return TANK_SYMBOL.VOLL;
	}
	if (Number.isFinite(u) && wert <= u) {
		return TANK_SYMBOL.LEER;
	}
	return TANK_SYMBOL.HALB;
}

/** Brunnenpumpe am Tank: Aus, Ein, Reparatur. */
const BRUNNEN_SYMBOL = { AUS: 0, EIN: 1, REPARATUR: 2 };

const BRUNNEN_SYMBOL_STATES = {
	0: 'Aus',
	1: 'Ein',
	2: 'Reparatur',
};

function berechneBrunnenSymbol(flags) {
	const f = flags || {};
	if (f.reparatur) {
		return BRUNNEN_SYMBOL.REPARATUR;
	}
	if (f.ein) {
		return BRUNNEN_SYMBOL.EIN;
	}
	return BRUNNEN_SYMBOL.AUS;
}

module.exports = {
	SYMBOL,
	SYMBOL_STATES,
	berechneVentilSymbol,
	PUMPE_SYMBOL,
	PUMPE_SYMBOL_STATES,
	berechnePumpeSymbol,
	TANK_SYMBOL,
	TANK_SYMBOL_STATES,
	berechneTankSymbol,
	BRUNNEN_SYMBOL,
	BRUNNEN_SYMBOL_STATES,
	berechneBrunnenSymbol,
};
