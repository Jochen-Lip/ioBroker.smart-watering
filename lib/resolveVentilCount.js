'use strict';

const C = require('./constants');

/**
 * @param {object} [config]
 */
function countFromConfig(config) {
	const c = config || {};
	const events = Array.isArray(c.events) ? c.events : [];
	if (events.length > 0) {
		return events.length;
	}
	const ventile = Array.isArray(c.ventile) ? c.ventile : [];
	return ventile.length;
}

/**
 * @param {object} [config]
 * @param {number} [existingMax]
 */
function resolveVentilCount(config, existingMax) {
	const min = C.VENTIL_ANZAHL_MIN;
	const max = C.VENTIL_ANZAHL_MAX;
	const fallback = C.VENTIL_ANZAHL_DEFAULT;
	const configCount = countFromConfig(config);
	const count = configCount > 0 ? Math.max(configCount, existingMax || 0) : Math.max(fallback, existingMax || 0);
	return Math.min(Math.max(count, min), max);
}

/**
 * Höchste Ventilnummer, die eine Vis-Ansicht noch schaltet.
 * Ventil12 zählt als 12, nicht als 1.
 *
 * @param {string} text
 * @returns {number}
 */
function ventilMaxAusText(text) {
	const quelle = String(text || '');
	let max = 0;
	const re = /valve(\d+)(?!\d)/gi;
	let treffer = re.exec(quelle);
	while (treffer) {
		const nr = parseInt(treffer[1], 10);
		if (nr >= 1 && nr <= C.VENTIL_ANZAHL_MAX && nr > max) {
			max = nr;
		}
		treffer = re.exec(quelle);
	}
	return max;
}

function leseVisAnsicht(adapter) {
	if (!adapter || typeof adapter.readFile !== 'function') {
		return Promise.resolve('');
	}
	return new Promise(resolve => {
		adapter.readFile('vis-2.0', 'smart-watering/vis-views.json', (err, data) => {
			if (err || data == null) {
				resolve('');
				return;
			}
			if (Buffer.isBuffer(data)) {
				resolve(data.toString('utf8'));
				return;
			}
			if (typeof data === 'object' && data.file != null) {
				const inhalt = data.file;
				resolve(Buffer.isBuffer(inhalt) ? inhalt.toString('utf8') : String(inhalt));
				return;
			}
			resolve(String(data));
		});
	});
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function resolveVentilCountForAdapter(adapter) {
	let existingMax = ventilMaxAusText(await leseVisAnsicht(adapter));
	for (let nr = 1; nr <= C.VENTIL_ANZAHL_MAX; nr += 1) {
		try {
			const rel = await adapter.getObjectAsync(`valve${nr}.config.wateringDuration`);
			if (rel) {
				existingMax = Math.max(existingMax, nr);
			}
		} catch {
			// kein Ventil-Kanal
		}
	}
	return resolveVentilCount(adapter.config, existingMax);
}

function buildAktuellesVentilStates(anzahl) {
	const states = { 0: '–' };
	for (let nr = 1; nr <= anzahl; nr += 1) {
		states[nr] = `Valve ${nr}`;
	}
	return states;
}

module.exports = {
	countFromConfig,
	resolveVentilCount,
	resolveVentilCountForAdapter,
	ventilMaxAusText,
	buildAktuellesVentilStates,
};
