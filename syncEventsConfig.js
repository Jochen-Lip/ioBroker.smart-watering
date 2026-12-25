'use strict';

const C = require('./constants');

/**
 * Überträgt native.events (Ventilauswahl-Admin) auf die Laufzeit-Datenpunkte.
 * Zuordnung pro Zeile i (0-basiert), Ventil nr = i + 1:
 *   enabled      → Ventil{nr}.config.enabled (+ loopControl.valve{nr} parallel)
 *   name         → Ventil{nr}.config.Ventil{nr}Ausgang
 *   wateringTime → Ventil{nr}.config.wateringDuration
 *
 * @param adapter
 */
async function syncEventsFromConfig(adapter) {
	const events = adapter.config?.events;
	if (!Array.isArray(events) || events.length === 0) {
		return 0;
	}

	const P = C.buildPaths(adapter.namespace);
	let count = 0;

	for (let i = 0; i < events.length && i < C.VENTIL_ANZAHL; i++) {
		const row = events[i] || {};
		const nr = i + 1;
		const base = P.ventilBase(nr);

		if (typeof row.enabled === 'boolean') {
			await adapter.setStateAsync(`${base}.config.enabled`, row.enabled, true);
			await adapter.setStateAsync(`${P.SCHLEIFE_BASE}.valve${nr}`, row.enabled, true);
			count += 2;
		}

		if (row.name !== undefined && row.name !== null) {
			await adapter.setStateAsync(`${base}.config.valve${nr}Ausgang`, String(row.name), true);
			count++;
		}

		const dauer = row.wateringTime;
		if (dauer !== undefined && dauer !== null && dauer !== '') {
			const min = Number(dauer);
			if (!Number.isNaN(min) && min > 0) {
				await adapter.setStateAsync(`${base}.config.wateringDuration`, min, true);
				count++;
			}
		}
	}

	if (count > 0) {
		adapter.log.info(`Ventilauswahl: ${count} Werte aus Admin-Konfiguration in Datenpunkte übernommen`);
	}
	return count;
}

module.exports = { syncEventsFromConfig };
