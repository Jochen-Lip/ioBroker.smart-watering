'use strict';

const C = require('./constants');
const { getStateDefinitions } = require('./stateDefinitions');
const { buildDp } = require('./dpMap');
const { buildVentile } = require('./ventilRegistry');
const { resolveVentilCountForAdapter } = require('./resolveVentilCount');
const { buildStateGroups } = require('./stateGroups');
const { createScriptShim } = require('./scriptShim');
const runEngine = require('./engineCore');

/**
 * Baut Laufzeit-Kontext: aktive Pfade unter adapter.namespace, Legacy nur für Migration.
 *
 * @param adapter
 * @param shim
 * @param ventilAnzahl
 * @param wartungAn
 */
function buildGlobals(adapter, shim, ventilAnzahl, wartungAn) {
	const namespace = adapter.namespace;
	const P = C.buildPaths(namespace);
	const count = ventilAnzahl || C.VENTIL_ANZAHL_DEFAULT;
	const EIGENE_STATES = getStateDefinitions(namespace, count);
	const groups = buildStateGroups(EIGENE_STATES, P);
	const DP = buildDp(P, count);
	const VENTILE = buildVentile(P, EIGENE_STATES, count);

	return {
		...P,
		TEST_DP_BASE: P.TEST_BASE,
		LEGACY_DP_BASE: C.LEGACY_DP_BASE,
		ALT_DP_BASE: C.ALT_DP_BASE,
		LEGACY_TEST_DP_BASE: C.LEGACY_TEST_DP_BASE,
		VERALTETES_DP_BASIS: C.VERALTETES_DP_BASIS,
		V1: `${P.DP_BASE}.valve1`,
		VENTIL_ANZAHL: count,
		WETTERDATEN_TYPEN: C.WETTERDATEN_TYPEN,
		WETTER_ANBIETER_DEFAULT: C.WETTER_ANBIETER_DEFAULT,
		ANBIETER_SPEICHER_ID: P.ANBIETER_SPEICHER_ID,
		OPEN_METEO_ORT_DEFAULT: C.OPEN_METEO_ORT_DEFAULT,
		FEUCHT_SENSOR_DEFAULT: P.FEUCHT_SENSOR_DEFAULT,
		TEMP_SENSOR_DEFAULT: P.TEMP_SENSOR_DEFAULT,
		GARTENPUMPE_AUSGANG_DEFAULT: P.GARTENPUMPE_AUSGANG_DEFAULT,
		NACHTRUHE_VON_DEFAULT: C.NACHTRUHE_VON_DEFAULT,
		NACHTRUHE_BIS_DEFAULT: C.NACHTRUHE_BIS_DEFAULT,
		WHATSAPP_ADAPTER_NAMEN: C.WHATSAPP_ADAPTER_NAMEN,
		TELEGRAM_ADAPTER_NAME: C.TELEGRAM_ADAPTER_NAME,
		WHATSAPP_INSTANZ_DEFAULT: C.WHATSAPP_INSTANZ_DEFAULT,
		TELEGRAM_INSTANZ_DEFAULT: C.TELEGRAM_INSTANZ_DEFAULT,
		KONFIG_DAUER_DEFAULT: C.KONFIG_DAUER_DEFAULT,
		KONFIG_WIEDERHOLUNGEN_DEFAULT: C.KONFIG_WIEDERHOLUNGEN_DEFAULT,
		FARBE: C.FARBE,
		TANK_WERT_AKTUEL_BESCHREIBUNG: C.TANK_WERT_AKTUEL_BESCHREIBUNG,
		DP,
		VENTILE,
		EVENTS: Array.isArray(adapter.config && adapter.config.events) ? adapter.config.events : [],
		PUMP_EVENTS: Array.isArray(adapter.config && adapter.config.pumpEvents) ? adapter.config.pumpEvents : [],
		TANK_EVENTS: Array.isArray(adapter.config && adapter.config.tankEvents) ? adapter.config.tankEvents : [],
		WARTUNG_AUS_TAB6: wartungAn || {},
		EIGENE_STATES,
		...groups,
		...shim,
	};
}

let laufendeEngine = null;

async function stopEngine() {
	const lauf = laufendeEngine;
	laufendeEngine = null;
	if (!lauf) {
		return;
	}
	try {
		if (lauf.api && typeof lauf.api.stopEngine === 'function') {
			const ergebnis = lauf.api.stopEngine();
			if (ergebnis && typeof ergebnis.then === 'function') {
				await ergebnis;
			}
		}
	} catch (e) {
		lauf.adapter.log.warn(`Engine-Stopp: ${e.message || e}`);
	}
	try {
		if (lauf.shim && typeof lauf.shim.flushWrites === 'function') {
			await lauf.shim.flushWrites();
		}
	} catch (e) {
		lauf.adapter.log.warn(`Engine-Schreibvorgänge: ${e.message || e}`);
	}
	try {
		if (lauf.shim && typeof lauf.shim.stop === 'function') {
			lauf.shim.stop();
		}
	} catch (e) {
		lauf.adapter.log.warn(`Engine-Abo-Stopp: ${e.message || e}`);
	}
}

async function startEngine(adapter) {
	await stopEngine();
	try {
		const instanz = await adapter.getForeignObjectAsync(`system.adapter.${adapter.namespace}`);
		const native = instanz && instanz.native;
		const zeilen = native && native.events;
		if (Array.isArray(zeilen) && zeilen.length) {
			adapter.config.events = zeilen;
		}
		const pumpen = native && native.pumpEvents;
		if (Array.isArray(pumpen)) {
			adapter.config.pumpEvents = pumpen;
		}
		const tanks = native && native.tankEvents;
		if (Array.isArray(tanks)) {
			adapter.config.tankEvents = tanks;
		}
	} catch (e) {
		adapter.log.warn(`Instanz-Konfiguration nicht gelesen: ${e.message || e}`);
	}

	const eventCount = (adapter.config.events && adapter.config.events.length) || 0;
	adapter.log.info(`Ventil-Zeilen: ${eventCount}`);
	if (eventCount < 1) {
		await adapter.setStateAsync('info.startBlocked', true, true).catch(() => {});
		await adapter.setStateAsync('info.setupError', 'Kein Ventil – Start gesperrt', true).catch(() => {});
		adapter.log.error('Kein Ventil – Engine-Start gesperrt');
		throw new Error('Kein Ventil – Start gesperrt');
	}

	const shim = await createScriptShim(adapter);
	const ventilAnzahl = await resolveVentilCountForAdapter(adapter);
	const g = buildGlobals(adapter, shim, ventilAnzahl, {});
	const api = runEngine(g);
	laufendeEngine = { adapter, shim, api };
	await api.initScript();
	await adapter.setStateAsync('info.startBlocked', false, true).catch(() => {});
	adapter.log.info(
		`Bewässerungslogik aktiv unter ${adapter.namespace} (${ventilAnzahl} Ventile, Test: ${g.TEST_DP_BASE})`,
	);
}

module.exports = { startEngine, stopEngine, buildGlobals };
