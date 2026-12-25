'use strict';

const C = require('./constants');

const ADAPTER_DP_BASE = 'smart-watering.0';

const TEST = `${ADAPTER_DP_BASE}.Test`;

const SCHALTZEIT_ZEIT_EMPTY = '--:--';

function normalizeSchaltzeitZeit(val) {
	if (val === true || val === false) {
		return '';
	}
	const s = String(val ?? '').trim();
	if (!s || s === 'true' || s === 'false' || s === SCHALTZEIT_ZEIT_EMPTY) {
		return '';
	}
	const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
	if (!m) {
		return '';
	}
	const h = Math.min(23, Math.max(0, parseInt(m[1], 10) || 0));
	const mi = Math.min(59, Math.max(0, parseInt(m[2], 10) || 0));
	return `${h < 10 ? '0' : ''}${h}:${mi < 10 ? '0' : ''}${mi}`;
}

function isValidSchaltzeitZeit(val) {
	return /^(\d{2}):(\d{2})$/.test(normalizeSchaltzeitZeit(val));
}

function schaltzeitZeitEmptyDpValue() {
	return SCHALTZEIT_ZEIT_EMPTY;
}

function needsSchaltzeitZeitEmptyDpWrite(val) {
	if (val === true || val === false) {
		return true;
	}
	const s = String(val ?? '').trim();
	if (!s || s === 'true' || s === 'false') {
		return true;
	}
	if (s === SCHALTZEIT_ZEIT_EMPTY) {
		return false;
	}
	return !isValidSchaltzeitZeit(val);
}

/** Alte Werksdefaults aus io-package.json – nicht zurück auf DP schreiben. */
const LEGACY_FACTORY_SCHALTZEIT_ZEIT = Object.freeze({ 1: '06:00', 2: '18:00' });

function legacyFactorySchaltzeitZeit(slot) {
	return LEGACY_FACTORY_SCHALTZEIT_ZEIT[parseInt(slot, 10)] || '';
}

function isLegacyFactorySchaltzeitZeit(slot, zeit) {
	const legacy = legacyFactorySchaltzeitZeit(slot);
	return !!legacy && normalizeSchaltzeitZeit(zeit) === legacy;
}

function defaultVentilSprinkleName(nr) {
	return `Valve ${nr}`;
}

function defaultVentilObjectId(ns, nr) {
	return `${ns || ADAPTER_DP_BASE}.Test.valve${nr}`;
}

function bereinigeAusgangId(ns, nr, ausgang) {
	const id = String(ausgang || '').trim();
	const kanal = `${ns || ADAPTER_DP_BASE}.valve${nr}`;
	if (!id || id === kanal) {
		return '';
	}
	return id;
}

const INTERN_TANK_PFADE = Object.freeze({
	tankPfadUnten: 'waterTankControl.displays.tankLowerTarget',
	tankPfadOben: 'waterTankControl.displays.tankUpperTarget',
});

const INSTANZ_PFAD_KEYS = [
	'tankPfadUnten',
	'tankPfadOben',
	'tankPfadIstwert',
	'tankBrunnenpumpe',
	'gartenPumpeAusgang',
];

function parseKoordinate(wert) {
	if (wert === null || wert === undefined || wert === '') {
		return NaN;
	}
	return parseFloat(String(wert).replace(',', '.'));
}

/**
 * Leere interne Pfade und fremde smart-watering.N-Präfixe auf die laufende Instanz setzen.
 *
 * @param namespace
 * @param key
 * @param wert
 */
function normalisiereInstanzPfad(namespace, key, wert) {
	const ns = namespace || ADAPTER_DP_BASE;
	let s = String(wert || '').trim();
	if (!s && INTERN_TANK_PFADE[key]) {
		s = INTERN_TANK_PFADE[key];
	}
	if (!s) {
		return '';
	}
	const fremd = s.match(/^(smart-watering\.\d+)\.(.+)$/);
	if (fremd) {
		return `${ns}.${fremd[2]}`;
	}
	if (s.startsWith(`${ns}.`)) {
		return s;
	}
	if (/^(WassertankSteuerung|GartenpumpeSteuerung|Test|Steuerung|Ventil\d+)\./.test(s)) {
		return `${ns}.${s}`;
	}
	return s;
}

function bereinigeNativePfade(namespace, config) {
	const c = config || {};
	const out = {};
	INSTANZ_PFAD_KEYS.forEach(key => {
		const neu = normalisiereInstanzPfad(namespace, key, c[key]);
		if (neu !== String(c[key] || '').trim()) {
			out[key] = neu;
		}
	});
	if (Array.isArray(c.ventile)) {
		let geaendert = false;
		const ventile = c.ventile.map(row => {
			if (!row || typeof row !== 'object') {
				return row;
			}
			const next = { ...row };
			['feuchtSensor', 'tempSensor', 'ausgang'].forEach(feld => {
				if (next[feld] == null || next[feld] === '') {
					return;
				}
				const neu = normalisiereInstanzPfad(namespace, feld, next[feld]);
				if (neu !== String(next[feld]).trim()) {
					next[feld] = neu;
					geaendert = true;
				}
			});
			return next;
		});
		if (geaendert) {
			out.ventile = ventile;
		}
	}
	return out;
}

function uebernehmeSchleifeAusAltflags(config) {
	const c = config || {};
	if (!Array.isArray(c.ventile)) {
		return false;
	}
	let geaendert = false;
	c.ventile.forEach((row, index) => {
		if (!row || typeof row !== 'object' || row.inSchleife !== undefined) {
			return;
		}
		const alt = c[`schleifevalve${index + 1}`];
		if (typeof alt === 'boolean') {
			row.inSchleife = alt;
			geaendert = true;
		}
	});
	return geaendert;
}

function ortAusEintrag(eintrag, koords) {
	const name = String(eintrag.name || eintrag.location || eintrag.city || eintrag.place || eintrag.ort || '').trim();
	if (!/^[A-Za-z0-9_-]+$/.test(name)) {
		return null;
	}
	const lat = parseKoordinate(eintrag.latitude != null ? eintrag.latitude : eintrag.lat);
	const lon = parseKoordinate(eintrag.longitude != null ? eintrag.longitude : eintrag.lon);
	const dist =
		Number.isFinite(lat) && Number.isFinite(lon) && koords
			? Math.abs(lat - koords.lat) + Math.abs(lon - koords.lon)
			: null;
	return { name, dist };
}

/**
 * Ortsname der Open-Meteo-Instanz, deren Koordinaten zu system.config passen.
 *
 * @param koords
 * @param instanzen
 */
function ortNameAusWetterInstanzen(koords, instanzen) {
	const liste = Array.isArray(instanzen) ? instanzen : [];
	let bester = '';
	let besteDist = Infinity;
	let ohneDist = '';
	liste.forEach(instanz => {
		const native = instanz && instanz.native ? instanz.native : {};
		const eintraege = [native];
		if (Array.isArray(native.locations)) {
			eintraege.push(...native.locations);
		}
		eintraege.forEach(eintrag => {
			const treffer = ortAusEintrag(eintrag, koords);
			if (!treffer) {
				return;
			}
			if (treffer.dist == null) {
				if (!ohneDist) {
					ohneDist = treffer.name;
				}
				return;
			}
			if (treffer.dist < besteDist) {
				besteDist = treffer.dist;
				bester = treffer.name;
			}
		});
	});
	return bester || ohneDist;
}

/** Relativ zu smart-watering.0 – Config → Adapter-State */
function buildFlatMap() {
	const p = suffix => suffix;
	return [
		['schleifeAktiv', p('loopControl.active')],
		['ventilModus', p('loopControl.active')],
		['saisonSommerVon', p('control.season.summerFrom')],
		['saisonSommerBis', p('control.season.summerUntil')],
		['saisonWinterVon', p('control.season.winterFrom')],
		['saisonWinterBis', p('control.season.winterUntil')],
		['schleifePauseZwischenSek', p('loopControl.pauseBetweenSec')],
		['schleifeGesamtzeitMaxMin', p('loopControl.totalTimeMaxMin')],
		['schleifeBrunnenpumpePauseSek', p('loopControl.wellPumpPauseSec')],
		['zsSchaltzeit1', p('control.timer.schedule1.time')],
		['zsSchaltzeit1Aktiv', p('control.timer.schedule1.active')],
		['zsSchaltzeit1Astro', p('control.timer.schedule1.Astro')],
		['zsSchaltzeit1AstroTyp', p('control.timer.schedule1.astroType')],
		['zsSchaltzeit1AstroOffset', p('control.timer.schedule1.AstroOffset')],
		['zsSchaltzeit2', p('control.timer.schedule2.time')],
		['zsSchaltzeit2Aktiv', p('control.timer.schedule2.active')],
		['zsSchaltzeit2Astro', p('control.timer.schedule2.Astro')],
		['zsSchaltzeit2AstroTyp', p('control.timer.schedule2.astroType')],
		['zsSchaltzeit2AstroOffset', p('control.timer.schedule2.AstroOffset')],
		['wetterAnbieter', p('control.weatherData.config.weatherProvider')],
		['wetterOpenMeteoOrt', p('control.weatherData.config.openMeteoLocation')],
		['wetterQuellpfadTemperatur', p('control.weatherData.config.sourcePathTemperature')],
		['wetterQuellpfadLuftfeuchtigkeit', p('control.weatherData.config.sourcePathHumidity')],
		['wetterQuellpfadNiederschlagHeute', p('control.weatherData.config.sourcePathRainToday')],
		['wetterQuellpfadNiederschlagMorgen', p('control.weatherData.config.sourcePathRainTomorrow')],
		['wetterQuellpfadStandort', p('control.weatherData.config.sourcePathLocation')],
		['wetterSchwelleFeuchtAktiv', p('control.weatherData.threshold.humidityActive')],
		['wetterSchwelleFeuchtWert', p('control.weatherData.threshold.humidityValue')],
		['wetterSchwelleFeuchtVergleich', p('control.weatherData.threshold.humidityComparison')],
		['wetterSchwelleTempAktiv', p('control.weatherData.threshold.temperatureActive')],
		['wetterSchwelleTempWert', p('control.weatherData.threshold.temperatureValue')],
		['wetterSchwelleTempVergleich', p('control.weatherData.threshold.temperatureComparison')],
		['wetterSchwelleRegenHeuteAktiv', p('control.weatherData.threshold.rainTodayActive')],
		['wetterSchwelleRegenHeuteWert', p('control.weatherData.threshold.rainTodayValue')],
		['wetterSchwelleRegenHeuteVergleich', p('control.weatherData.threshold.rainTodayComparison')],
		['wetterSchwelleRegenMorgenAktiv', p('control.weatherData.threshold.rainTomorrowActive')],
		['wetterSchwelleRegenMorgenWert', p('control.weatherData.threshold.rainTomorrowValue')],
		['wetterSchwelleRegenMorgenVergleich', p('control.weatherData.threshold.rainTomorrowComparison')],
		['tankUntenSoll', p('waterTankControl.displays.tankLowerTarget')],
		['tankObenSoll', p('waterTankControl.displays.tankUpperTarget')],
		['tankManuellPumpe', p('waterTankControl.config.manualPump')],
		['tankPfadUnten', p('waterTankControl.config.tankLowerSwitch')],
		['tankPfadOben', p('waterTankControl.config.tankUpperSwitch')],
		['tankPfadIstwert', p('waterTankControl.config.tankCurrentValue')],
		['tankBrunnenpumpe', p('waterTankControl.config.wellPump')],
		['nachrichtenWhatsAppAktiv', p('notifications.config.whatsAppActive')],
		['nachrichtenWhatsAppInstanz', p('notifications.config.whatsAppInstance')],
		['nachrichtenTelegramAktiv', p('notifications.config.telegramActive')],
		['nachrichtenTelegramInstanz', p('notifications.config.telegramInstance')],
		['nachrichtenTelegramUser', p('notifications.config.telegramUser')],
		['nachrichtenTelegramChatId', p('notifications.config.telegramChatId')],
		['nachrichtenEmailAktiv', p('notifications.config.emailActive')],
		['nachrichtenEmailInstanz', p('notifications.config.emailInstance')],
		['nachrichtenEmailAdresse', p('notifications.config.emailAddress')],
		['nachrichtenPushoverAktiv', p('notifications.config.pushoverActive')],
		['nachrichtenPushoverInstanz', p('notifications.config.pushoverInstance')],
		['nachrichtenStil', p('notifications.config.style')],
		['nachrichtenWartenSekunden', p('notifications.config.waitSeconds')],
		['nachrichtenStill', p('notifications.config.silent')],
		['nachrichtenNurFehler', p('notifications.config.errorsOnly')],
		['nachrichtenAnzeigeNaechster', p('notifications.config.showNext')],
		['nachrichtenAnzeigeAktuell', p('notifications.config.showCurrent')],
		['nachrichtenAnzeigeStart', p('notifications.config.showStart')],
		['nachrichtenAnzeigeStopp', p('notifications.config.showStop')],
		['nachrichtenAnzeigeUhrzeit', p('notifications.config.showTime')],
		['nachrichtenAnzeigeTank', p('notifications.config.showTank')],
		['nachrichtenAnzeigeVentile', p('notifications.config.showValves')],
		['nachrichtenAnzeigeVentil1', p('notifications.config.showValve1')],
		['nachrichtenAnzeigeVentil2', p('notifications.config.showValve2')],
		['nachrichtenAnzeigeVentil3', p('notifications.config.showValve3')],
		['nachrichtenAnzeigeVentil4', p('notifications.config.showValve4')],
		['nachrichtenAnzeigeDauer', p('notifications.config.showDuration')],
		['nachrichtenAnzeigeWiederholungen', p('notifications.config.showRepetitions')],
		['nachrichtenAnzeigeTankanzeige', p('notifications.config.showTankDisplay')],
		['nachrichtenAnzeigePumpe', p('notifications.config.showPump')],
		['nachrichtenAnzeigePause', p('notifications.config.showPause')],
		['nachrichtenAnzeigeVentil', p('notifications.config.showValve')],
		['nachrichtenAnzeigeAstro', p('notifications.config.showAstro')],
		['nachrichtenAnzeigeSchaltzeit', p('notifications.config.showSchedule')],
		['nachrichtenAnzeigeWartung', p('notifications.config.showMaintenance')],
		['nachrichtenAnzeigeFreiAktiv', p('notifications.config.showCustomActive')],
		['nachrichtenAnzeigeFrei', p('notifications.config.showCustom')],
		['gartenNachtruheVon', p('gardenPumpControl.config.nightQuietFrom')],
		['gartenNachtruheBis', p('gardenPumpControl.config.nightQuietUntil')],
		['gartenNachtruheAktiv', p('gardenPumpControl.config.nightQuietActive')],
		['gartenPumpeAusgang', p('gardenPumpControl.config.gardenPumpOutput')],
	];
}

const SCHWELLE_FIELD_MAP = [
	['schwelleVergleich', 'comparison'],
	['schwelleFeuchtAktiv', 'humidityActive'],
	['schwelleFeuchtWert', 'humidityValue'],
	['schwelleTempAktiv', 'temperatureActive'],
	['schwelleTempWert', 'temperatureValue'],
];

/** events[]-Attribute → ventile[]-Schlüssel */
const EVENT_TO_VENTIL_MAP = [
	['wateringDuration', 'dauer'],
	['repetitions', 'wiederholungen'],
	['name', 'ausgang'],
	['feuchtSensor', 'feuchtSensor'],
	['tempSensor', 'tempSensor'],
	['schwelleVergleich', 'schwelleVergleich'],
	['schwelleFeuchtAktiv', 'schwelleFeuchtAktiv'],
	['schwelleFeuchtWert', 'schwelleFeuchtWert'],
	['schwelleTempAktiv', 'schwelleTempAktiv'],
	['schwelleTempWert', 'schwelleTempWert'],
];

function ventilAusgangKey(nr) {
	return `valve${nr}Output`;
}

function mergeEventIntoVentilRow(eventRow, ventilRow) {
	const out = ventilRow && typeof ventilRow === 'object' ? { ...ventilRow } : {};
	if (!eventRow || typeof eventRow !== 'object') {
		return out;
	}
	for (let i = 0; i < EVENT_TO_VENTIL_MAP.length; i++) {
		const evKey = EVENT_TO_VENTIL_MAP[i][0];
		const ventilKey = EVENT_TO_VENTIL_MAP[i][1];
		if (eventRow[evKey] !== undefined && eventRow[evKey] !== null && eventRow[evKey] !== '') {
			out[ventilKey] = eventRow[evKey];
		} else if (eventRow[evKey] === false || eventRow[evKey] === 0) {
			out[ventilKey] = eventRow[evKey];
		}
	}
	if (eventRow.enabled != null) {
		out.inSchleife = !!eventRow.enabled;
	}
	return out;
}

function resolveVentilRows(config) {
	const c = config || {};
	const events = Array.isArray(c.events) ? c.events : [];
	const ventile = Array.isArray(c.ventile) ? c.ventile : [];
	if (events.length > 0) {
		const rows = [];
		for (let i = 0; i < events.length; i += 1) {
			rows.push(mergeEventIntoVentilRow(events[i], ventile[i]));
		}
		return rows;
	}
	return ventile;
}

async function resolveVentilRowsForSync(adapter, config, previousConfig) {
	const rows = resolveVentilRows(config).map(row => ({ ...row }));
	const previousRows = previousConfig ? resolveVentilRows(previousConfig) : null;

	for (let i = 0; i < rows.length; i += 1) {
		// Eine bewusst geänderte Admin-Auswahl hat Vorrang. Bei einem unveränderten
		// Tabellenwert bleibt die aktuelle VIS/DP-Auswahl auch nach Speichern erhalten.
		if (previousRows && previousRows[i]?.inSchleife !== rows[i].inSchleife) {
			continue;
		}
		const current = await readStateVal(adapter, `loopControl.valve${i + 1}`);
		if (current === undefined) {
			continue;
		}
		rows[i].inSchleife = !!current;
		if (Array.isArray(config?.events) && config.events[i]) {
			config.events[i].enabled = !!current;
		}
		if (Array.isArray(config?.ventile) && config.ventile[i]) {
			config.ventile[i].inSchleife = !!current;
		}
	}
	return rows;
}

async function syncVentilRow(adapter, row, nr) {
	let count = 0;
	if (!row || typeof row !== 'object') {
		return count;
	}
	const base = `valve${nr}.config`;

	if (row.inSchleife !== undefined) {
		try {
			await adapter.setStateAsync(`loopControl.valve${nr}`, !!row.inSchleife, true);
			count++;
		} catch (e) {
			adapter.log.warn(`Config-Sync Schleife valve${nr}: ${e.message || e}`);
		}
		try {
			await adapter.setStateAsync(`${base}.enabled`, !!row.inSchleife, true);
			count++;
		} catch (e) {
			adapter.log.warn(`Config-Sync valve${nr}.config.enabled: ${e.message || e}`);
		}
	}

	// Ausgang aus Tabelle (events.name) – übrige Ventil-Konfig/Schwellen via Admin-state-Widgets direkt auf DPs
	if (row.ausgang !== undefined) {
		const relId = `${base}.${ventilAusgangKey(nr)}`;
		const ausgang = bereinigeAusgangId(adapter.namespace, nr, row.ausgang);
		try {
			await adapter.setStateAsync(relId, ausgang, true);
			count++;
		} catch (e) {
			adapter.log.warn(`Config-Sync ${relId}: ${e.message || e}`);
		}
	}

	return count;
}

async function readStateVal(adapter, relId) {
	try {
		const st = await adapter.getStateAsync(relId);
		if (st && st.val !== undefined && st.val !== null) {
			return st.val;
		}
	} catch (e) {
		adapter.log.debug(`readStateVal ${relId}: ${e.message || e}`);
	}
	return undefined;
}

/**
 * Schaltzeit1/2.time: Werksdefaults 06:00/18:00 nie aus Config auf DP schreiben.
 *
 * @param adapter
 * @param slot
 * @param configZeit
 */
async function shouldWriteConfigZeitToDp(adapter, slot, configZeit) {
	if (!isValidSchaltzeitZeit(configZeit) || isLegacyFactorySchaltzeitZeit(slot, configZeit)) {
		return false;
	}
	const dpZeit = normalizeSchaltzeitZeit(await readStateVal(adapter, C.schaltzeitFieldRel(slot, 'time')));
	return dpZeit !== configZeit;
}

/**
 * Entfernt 06:00/18:00 aus Schaltzeit1/2-Zeit-DPs und adapter.config (timeEvents, zsSchaltzeit*).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {{ persist?: boolean }} [options]
 * @returns {Promise<number>}
 */
async function purgeLegacyFactorySchaltzeitZeit(adapter, options) {
	const persist = !!(options && options.persist);
	let count = 0;

	for (let slot = 1; slot <= 2; slot += 1) {
		const legacy = legacyFactorySchaltzeitZeit(slot);
		if (!legacy) {
			continue;
		}

		const relId = C.schaltzeitFieldRel(slot, 'time');
		const dpZeit = normalizeSchaltzeitZeit(await readStateVal(adapter, relId));
		if (dpZeit === legacy) {
			try {
				await adapter.setStateAsync(relId, '', true);
				count += 1;
			} catch (e) {
				adapter.log.warn(`Legacy-schedule${slot} DP leeren: ${e.message || e}`);
			}
		}

		if (!adapter.config) {
			continue;
		}

		const key = `zsschedule${slot}`;
		if (normalizeSchaltzeitZeit(adapter.config[key]) === legacy) {
			adapter.config[key] = '';
			count += 1;
		}

		const rows = adapter.config.timeEvents;
		if (Array.isArray(rows) && rows[slot - 1] && typeof rows[slot - 1] === 'object') {
			if (normalizeSchaltzeitZeit(rows[slot - 1].zeit) === legacy) {
				rows[slot - 1].zeit = '';
				count += 1;
			}
		}
	}

	if (count > 0) {
		adapter.log.info(`Schaltzeit1/2: Legacy-Uhrzeiten 06:00/18:00 entfernt (${count} Eintrag/Einträge)`);
		if (persist) {
			await persistSchaltzeitNativeConfig(adapter).catch(e =>
				adapter.log.warn(`Legacy-Schaltzeit native speichern: ${e.message || e}`),
			);
		}
	}

	return count;
}

/**
 * Ermittelt vorhandene Ventil-Kanäle unter der Adapter-Instanz (Ventil1 … VentilN).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @returns {Promise<number[]>}
 */
async function discoverVentilNumbers(adapter) {
	const found = new Set();
	const probes = ['config.wateringDuration', 'config.maintenance', 'config.parallel', 'display.Symbol'];
	for (let nr = 1; nr <= C.VENTIL_ANZAHL_MAX; nr += 1) {
		try {
			const top = await adapter.getObjectAsync(`valve${nr}`);
			if (top && (top.type === 'channel' || top.type === 'device')) {
				found.add(nr);
				continue;
			}
		} catch {
			// Kanal fehlt
		}
		for (let pi = 0; pi < probes.length; pi += 1) {
			try {
				const probe = await adapter.getObjectAsync(`valve${nr}.${probes[pi]}`);
				if (probe) {
					found.add(nr);
					break;
				}
			} catch {
				// kein Ventil-DP
			}
		}
	}
	if (typeof adapter.getObjectListAsync === 'function') {
		try {
			const list = await adapter.getObjectListAsync();
			const ids = Array.isArray(list) ? list : [];
			for (let i = 0; i < ids.length; i += 1) {
				const raw = typeof ids[i] === 'string' ? ids[i] : ids[i] && ids[i].id;
				const m = String(raw || '').match(/^valve(\d+)(?:\.|$)/);
				if (m) {
					found.add(parseInt(m[1], 10));
				}
			}
		} catch {
			// Objektliste nicht verfügbar
		}
	}
	return [...found].sort((a, b) => a - b);
}

/**
 * Ventil-Nummern für Erstinstallation / DP-Sync: vorhandene VentilX-DPs, sonst nur Ventil1.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @returns {Promise<number[]>}
 */
async function resolveInstallVentilNumbers(adapter) {
	const numbers = await discoverVentilNumbers(adapter);
	if (numbers.length) {
		return numbers;
	}
	return [C.VENTIL_INSTALL_ROWS > 0 ? C.VENTIL_INSTALL_ROWS : 1];
}

/**
 * Liest eine Tabellenzeile aus den DPs zu Ventil{nr}.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} nr
 * @param {number} slot Schleifen-Slot (Zeilenposition, 1-basiert)
 * @param {object} eventRow
 * @param {object} ventilRow
 */
async function enrichVentilRowFromDp(adapter, nr, slot, eventRow, ventilRow) {
	const base = `valve${nr}.config`;
	const schwelleBase = `valve${nr}.threshold`;
	const outEvent = eventRow && typeof eventRow === 'object' ? { ...eventRow } : {};
	const outVentil = ventilRow && typeof ventilRow === 'object' ? { ...ventilRow } : {};

	outEvent.sprinkleName = outEvent.sprinkleName || defaultVentilSprinkleName(nr);
	outEvent.name = outEvent.name || '';
	outVentil.ausgang = outVentil.ausgang || '';

	const dauer = await readStateVal(adapter, `${base}.wateringDuration`);
	if (dauer !== undefined) {
		outEvent.wateringDuration = dauer;
		outVentil.dauer = dauer;
	}
	const wdh = await readStateVal(adapter, `${base}.repetitions`);
	if (wdh !== undefined) {
		outEvent.repetitions = wdh;
		outVentil.wiederholungen = wdh;
	}
	const ausgang = await readStateVal(adapter, `${base}.${ventilAusgangKey(nr)}`);
	if (ausgang !== undefined && String(ausgang).trim()) {
		outEvent.name = String(ausgang).trim();
		outVentil.ausgang = outEvent.name;
	}
	const feucht = await readStateVal(adapter, `${base}.humiditySensor`);
	if (feucht !== undefined) {
		outEvent.feuchtSensor = feucht;
		outVentil.feuchtSensor = feucht;
	}
	const temp = await readStateVal(adapter, `${base}.temperatureSensor`);
	if (temp !== undefined) {
		outEvent.tempSensor = temp;
		outVentil.tempSensor = temp;
	}

	for (let s = 0; s < SCHWELLE_FIELD_MAP.length; s += 1) {
		const cfgKey = SCHWELLE_FIELD_MAP[s][0];
		const suffix = SCHWELLE_FIELD_MAP[s][1];
		const val = await readStateVal(adapter, `${schwelleBase}.${suffix}`);
		if (val !== undefined) {
			outEvent[cfgKey] = val;
			outVentil[cfgKey] = val;
		}
	}

	const inSchleife = await readStateVal(adapter, `loopControl.valve${slot}`);
	if (inSchleife !== undefined) {
		outVentil.inSchleife = !!inSchleife;
		outEvent.enabled = !!inSchleife;
	}

	return { eventRow: outEvent, ventilRow: outVentil };
}

/**
 * Baut events[]/ventile[] aus vorhandenen Ventil-DPs (Quelle der Wahrheit nach Neustart).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function buildVentilTableFromDp(adapter) {
	let numbers = await resolveInstallVentilNumbers(adapter);
	if (!numbers.length) {
		numbers = [1];
	}
	if (numbers.indexOf(1) < 0) {
		numbers.unshift(1);
		numbers.sort(function (a, b) {
			return a - b;
		});
	}

	const defaults = defaultVentile();
	const events = [];
	const ventile = [];

	for (let i = 0; i < numbers.length; i += 1) {
		const nr = numbers[i];
		const slot = i + 1;
		const defVentil = defaults[Math.min(i, defaults.length - 1)] || {};
		const seedEvent = {
			sprinkleName: defaultVentilSprinkleName(nr),
			name: '',
			enabled: false,
			...(adapter.config?.events?.[nr - 1] || {}),
		};
		const seedVentil = {
			...defVentil,
			ausgang: '',
			...(adapter.config?.ventile?.[nr - 1] || {}),
		};
		const enriched = await enrichVentilRowFromDp(adapter, nr, slot, seedEvent, seedVentil);
		events.push(enriched.eventRow);
		ventile.push(enriched.ventilRow);
	}

	return { events, ventile, numbers };
}

/**
 * Schreibt events[]/ventile[] in die Adapter-Instanz (Admin-Tabelle).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {object[]} events
 * @param {object[]} ventile
 */
async function writeAdapterNativeVentilConfig(adapter, events, ventile) {
	const instId = `system.adapter.${adapter.name}.${adapter.instance}`;
	const cur = await adapter.getObjectAsync(instId);
	if (!cur) {
		adapter.log.warn(`Instanz-Objekt ${instId} nicht gefunden – Ventil-Tabelle nicht in Admin geschrieben`);
		return false;
	}
	const native = Object.assign({}, cur.native || {}, { events, ventile });
	await adapter.extendObjectAsync(instId, { native });
	adapter.config.events = events;
	adapter.config.ventile = ventile;
	return true;
}

/**
 * Nach Adapter-Start: alle Ventil-DPs → Admin-Tabelle (native events/ventile).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function syncVentilTableFromDp(adapter) {
	const built = await buildVentilTableFromDp(adapter);
	await writeAdapterNativeVentilConfig(adapter, built.events, built.ventile);
	adapter.log.info(
		`Ventil-Tabelle aus DPs: ${built.events.length} Zeile(n)${
			built.numbers.length ? ` [Ventil ${built.numbers.join(', ')}]` : ''
		}`,
	);
	return {
		events: built.events,
		ventile: built.ventile,
		numbers: built.numbers,
		count: built.events.length,
	};
}

/**
 * Ventil-Nummern aus gespeicherter Admin-Tabelle (native.events).
 * Zeile 1 → Ventil1 bleibt immer erhalten.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @returns {Set<number>}
 */
function collectVentilNrsFromConfigEvents(adapter) {
	const events = Array.isArray(adapter.config?.events) ? adapter.config.events : [];
	const keep = new Set();
	for (let idx = 0; idx < events.length; idx += 1) {
		keep.add(idx + 1);
	}
	return keep;
}

/**
 * Aktive Ventil-Nummern: gespeicherte Tab-Zeilen (events[]) haben Vorrang, sonst vorhandene DPs.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @returns {Promise<number[]>}
 */
async function resolveVentilNumbersForAdapter(adapter) {
	const events = adapter.config?.events;
	if (Array.isArray(events) && events.length > 0) {
		return [...collectVentilNrsFromConfigEvents(adapter)].sort((a, b) => a - b);
	}
	return resolveInstallVentilNumbers(adapter);
}

/**
 * Legt für jede Tab-Zeile (events[]) den zugehörigen Ventil-DP-Kanal an.
 * Tab-Zeile N → VentilN (wie syncVentilRow).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function ensureVentilsFromConfigEvents(adapter) {
	const { ensureVentilByNr } = require('./ensureAdapterStates');
	const keep = collectVentilNrsFromConfigEvents(adapter);
	const sorted = [...keep].sort((a, b) => a - b);
	let ensured = 0;

	for (let i = 0; i < sorted.length; i += 1) {
		const nr = sorted[i];
		try {
			await ensureVentilByNr(adapter, nr);
			ensured += 1;
		} catch (e) {
			adapter.log.warn(`ensureVentilsFromConfig valve${nr}: ${e.message || e}`);
		}
	}

	if (sorted.length > 0) {
		adapter.log.info(
			`Tab-Sync: ${sorted.length} Ventil-DP(s) für ${eventsCount(adapter)} Tab-Zeile(n) ` +
				`[Ventil ${sorted.join(', ')}]`,
		);
	}

	return { ensured, numbers: sorted };
}

function eventsCount(adapter) {
	const events = Array.isArray(adapter.config?.events) ? adapter.config.events : [];
	return events.length;
}

function timeEventsCount(adapter) {
	const rows = Array.isArray(adapter.config?.timeEvents) ? adapter.config.timeEvents : [];
	return rows.length;
}

/**
 * Schaltzeit-Nummern aus gespeicherter Admin-Tabelle (native.timeEvents).
 * Zeile N → SchaltzeitN.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @returns {Set<number>}
 */
function collectSchaltzeitNrsFromConfigTimeEvents(adapter) {
	const rows = Array.isArray(adapter.config?.timeEvents) ? adapter.config.timeEvents : [];
	const keep = new Set();
	for (let idx = 0; idx < rows.length; idx += 1) {
		keep.add(idx + 1);
	}
	return keep;
}

/**
 * Legt für jede Tab-2-Zeile (timeEvents[]) die Schaltzeit-DPs an.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function ensureSchaltzeitenFromConfigTimeEvents(adapter) {
	const { ensureSchaltzeitByNr } = require('./ensureAdapterStates');
	const keep = collectSchaltzeitNrsFromConfigTimeEvents(adapter);
	const sorted = [...keep].sort((a, b) => a - b);
	let ensured = 0;

	for (let i = 0; i < sorted.length; i += 1) {
		const nr = sorted[i];
		try {
			await ensureSchaltzeitByNr(adapter, nr);
			ensured += 1;
		} catch (e) {
			adapter.log.warn(`ensureSchaltzeiten schedule${nr}: ${e.message || e}`);
		}
	}

	if (sorted.length > 0) {
		adapter.log.info(
			`Tab-Sync: ${sorted.length} Schaltzeit-DP(s) für ${timeEventsCount(adapter)} Tab-Zeile(n) ` +
				`[Schaltzeit ${sorted.join(', ')}]`,
		);
	}

	return { ensured, numbers: sorted };
}

/**
 * Entfernt Schaltzeit-DPs, die in der gespeicherten Tab-2-Konfiguration (timeEvents[]) nicht mehr vorkommen.
 * Zeile N → SchaltzeitN; Schaltzeit1 bleibt solange mindestens eine Tab-Zeile existiert.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function pruneOrphanSchaltzeitDpsFromConfig(adapter) {
	const { deleteSchaltzeitByNr } = require('./ensureAdapterStates');
	const keep = collectSchaltzeitNrsFromConfigTimeEvents(adapter);
	const existing = await discoverSchaltzeitNumbers(adapter);
	let pruned = 0;
	const removed = [];

	for (let i = 0; i < existing.length; i += 1) {
		const nr = existing[i];
		if (keep.has(nr)) {
			continue;
		}
		try {
			await deleteSchaltzeitByNr(adapter, nr);
			pruned += 1;
			removed.push(nr);
		} catch (e) {
			adapter.log.warn(`pruneOrphanSchaltzeit schedule${nr}: ${e.message || e}`);
		}
	}

	if (pruned > 0) {
		adapter.log.info(
			`Tab-Sync: ${pruned} Schaltzeit-DP(s) entfernt [Schaltzeit ${removed.join(', ')}] – ` +
				`behalten: Schaltzeit ${[...keep].sort((a, b) => a - b).join(', ')}`,
		);
	}

	return { kept: [...keep], pruned, removed, existing };
}

/**
 * Kürzt native.ventile[] auf events[].length (verhindert Engine-Ventilanzahl > Tab-Zeilen).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
function trimVentileConfigToEvents(adapter) {
	const events = adapter.config?.events;
	if (!Array.isArray(events) || !adapter.config) {
		return 0;
	}
	const ventile = Array.isArray(adapter.config.ventile) ? adapter.config.ventile : [];
	if (ventile.length <= events.length) {
		return 0;
	}
	adapter.config.ventile = ventile.slice(0, events.length);
	return ventile.length - events.length;
}

/**
 * Schreibt gekürztes native.ventile[] in die Instanz-Konfiguration (Admin-Anzeige).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function persistTrimmedVentileConfig(adapter) {
	const trimmed = trimVentileConfigToEvents(adapter);
	if (trimmed <= 0) {
		return 0;
	}
	try {
		const instId = `system.adapter.${adapter.namespace}`;
		const inst = await adapter.getObjectAsync(instId);
		const native = { ...(inst?.common?.native || {}), ventile: adapter.config.ventile };
		await adapter.extendObjectAsync(instId, {
			common: {
				native,
			},
		});
		adapter.log.info(
			`Tab-Sync: native.ventile[] um ${trimmed} Eintrag/Einträge gekürzt (=${eventsCount(adapter)} Zeile(n))`,
		);
	} catch (e) {
		adapter.log.warn(`ventile[] speichern: ${e.message || e}`);
	}
	return trimmed;
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number[]} removed
 */
async function clearOrphanNativeVentilFlags(adapter, removed) {
	if (!removed.length || !adapter.config) {
		return;
	}
	const instId = `system.adapter.${adapter.namespace}`;
	let instNative = null;
	let nativeChanged = false;

	for (let i = 0; i < removed.length; i += 1) {
		const nr = removed[i];
		const key = `schleifevalve${nr}`;
		if (adapter.config[key] !== undefined) {
			adapter.config[key] = false;
			nativeChanged = true;
		}
		try {
			await adapter.setStateAsync(`loopControl.valve${nr}`, false, true);
		} catch (e) {
			adapter.log.debug(`loopControl.valve${nr} zurücksetzen: ${e.message || e}`);
		}
	}

	if (!nativeChanged) {
		return;
	}

	try {
		if (!instNative) {
			const inst = await adapter.getObjectAsync(instId);
			instNative = { ...(inst?.common?.native || {}) };
		}
		for (let j = 0; j < removed.length; j += 1) {
			const n = removed[j];
			const k = `schleifevalve${n}`;
			if (instNative[k] !== undefined) {
				instNative[k] = false;
			}
		}
		await adapter.extendObjectAsync(instId, { common: { native: instNative } });
	} catch (e) {
		adapter.log.warn(`schleifeVentil-Flags speichern: ${e.message || e}`);
	}
}

/**
 * Entfernt Ventil-DPs, die in der gespeicherten Tab-Konfiguration nicht mehr vorkommen.
 * Ventil1 bleibt solange mindestens eine Tab-Zeile existiert.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function pruneOrphanVentilDpsFromConfig(adapter) {
	const { deleteVentilByNr } = require('./ensureAdapterStates');
	await persistTrimmedVentileConfig(adapter);
	const keep = collectVentilNrsFromConfigEvents(adapter);
	const existing = await discoverVentilNumbers(adapter);
	let pruned = 0;
	const removed = [];

	for (let i = 0; i < existing.length; i += 1) {
		const nr = existing[i];
		if (keep.has(nr)) {
			continue;
		}
		try {
			await deleteVentilByNr(adapter, nr);
			pruned += 1;
			removed.push(nr);
		} catch (e) {
			adapter.log.warn(`pruneOrphanVentil valve${nr}: ${e.message || e}`);
		}
	}

	if (pruned > 0) {
		adapter.log.info(
			`Tab-Sync: ${pruned} Ventil-DP(s) entfernt [Ventil ${removed.join(', ')}] – ` +
				`behalten: Ventil ${[...keep].sort((a, b) => a - b).join(', ')}`,
		);
		await clearOrphanNativeVentilFlags(adapter, removed);
	}

	return { kept: [...keep], pruned, removed, existing };
}

/**
 * Entfernt Pumpen-Kanäle, die über die gespeicherte Master-Tabelle hinausgehen.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function pruneOrphanPumpeDpsFromConfig(adapter) {
	const { deletePumpeByNr } = require('./ensureAdapterStates');
	const rows = Array.isArray(adapter.config && adapter.config.pumpEvents) ? adapter.config.pumpEvents : [];
	const keep = rows.length;
	let pruned = 0;
	const removed = [];
	for (let nr = Math.max(keep + 1, 1); nr <= 16; nr += 1) {
		const proben = [
			`pumps.pump${nr}`,
			`pumps.pump${nr}.config`,
			`pumps.pump${nr}.config.inverted`,
			`pumps.pump${nr}.config.nightQuietActive`,
			`pumps.pump${nr}.displays.status`,
		];
		let vorhanden = false;
		for (let pi = 0; pi < proben.length; pi += 1) {
			try {
				if (await adapter.getObjectAsync(proben[pi])) {
					vorhanden = true;
					break;
				}
			} catch {
				vorhanden = false;
			}
		}
		if (!vorhanden) {
			continue;
		}
		try {
			await deletePumpeByNr(adapter, nr);
			pruned += 1;
			removed.push(nr);
		} catch (e) {
			adapter.log.warn(`pump${nr} entfernen: ${e.message || e}`);
		}
	}
	if (pruned > 0) {
		adapter.log.info(`Tab-Sync: ${pruned} pump(n) entfernt [Pumpe ${removed.join(', ')}], behalten: 1–${keep}`);
	}
	return { pruned, removed, keep };
}

/**
 * Liest Ventil-Konfiguration aus Datenpunkten → native events[]/ventile[] für Admin
 *
 * @param adapter
 */
async function readVentilConfigFromDp(adapter) {
	const c = adapter.config || {};
	const events = Array.isArray(c.events) ? c.events.map(row => ({ ...row })) : [];
	const ventile = Array.isArray(c.ventile) ? c.ventile.map(row => ({ ...row })) : [];
	const rowCount = Math.max(events.length, ventile.length, 1);

	for (let i = 0; i < rowCount; i += 1) {
		const slotNr = i + 1;
		const nr = parseInt(events[i] && events[i]._nr, 10) || slotNr;
		if (nr < 1) {
			continue;
		}
		const base = `valve${nr}.config`;
		const schwelleBase = `valve${nr}.threshold`;
		const eventRow = events[i] && typeof events[i] === 'object' ? events[i] : {};
		const ventilRow = ventile[i] && typeof ventile[i] === 'object' ? ventile[i] : {};

		const dauer = await readStateVal(adapter, `${base}.wateringDuration`);
		if (dauer !== undefined) {
			eventRow.wateringDuration = dauer;
			ventilRow.dauer = dauer;
		}
		const wdh = await readStateVal(adapter, `${base}.repetitions`);
		if (wdh !== undefined) {
			eventRow.repetitions = wdh;
			ventilRow.wiederholungen = wdh;
		}
		const ausgang = await readStateVal(adapter, `${base}.${ventilAusgangKey(nr)}`);
		if (ausgang !== undefined) {
			eventRow.name = ausgang;
			ventilRow.ausgang = ausgang;
		}
		const feucht = await readStateVal(adapter, `${base}.humiditySensor`);
		if (feucht !== undefined) {
			eventRow.feuchtSensor = feucht;
			ventilRow.feuchtSensor = feucht;
		}
		const temp = await readStateVal(adapter, `${base}.temperatureSensor`);
		if (temp !== undefined) {
			eventRow.tempSensor = temp;
			ventilRow.tempSensor = temp;
		}

		for (let s = 0; s < SCHWELLE_FIELD_MAP.length; s += 1) {
			const cfgKey = SCHWELLE_FIELD_MAP[s][0];
			const suffix = SCHWELLE_FIELD_MAP[s][1];
			const val = await readStateVal(adapter, `${schwelleBase}.${suffix}`);
			if (val !== undefined) {
				eventRow[cfgKey] = val;
				ventilRow[cfgKey] = val;
			}
		}

		const inSchleife = await readStateVal(adapter, `loopControl.valve${slotNr}`);
		if (inSchleife !== undefined) {
			ventilRow.inSchleife = !!inSchleife;
			eventRow.enabled = !!inSchleife;
		}

		events[i] = eventRow;
		ventile[i] = ventilRow;
	}

	return { events, ventile };
}

const ZS_TAG_SUFFIX = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const ZS_TAG_DEFAULTS = {
	monday: true,
	tuesday: true,
	wednesday: true,
	thursday: true,
	friday: true,
	saturday: false,
	sunday: false,
};
const ZS_TAG_ALL_KEYS = [...ZS_TAG_SUFFIX, 'weekendHoliday'];
const ZS_WOCHENTAG_ALIASES = Object.freeze({
	monday: ['TagMo', 'monday'],
	tuesday: ['TagDi', 'tuesday'],
	wednesday: ['TagMi', 'wednesday'],
	thursday: ['TagDo', 'thursday'],
	friday: ['TagFr', 'friday'],
	saturday: ['TagSa', 'saturday'],
	sunday: ['TagSo', 'sunday'],
	weekendHoliday: ['WeFeiertag', 'weekendHoliday'],
});

/**
 * Liest beide bisherigen Admin-Formate: separate Tag*-Felder und das JSON-Feld
 * `wochentag` mit deutschen oder englischen Schlüsseln. Direkte Felder haben
 * Vorrang, damit neuere Werte aus der angepassten Tabelle nicht durch altes JSON
 * überschrieben werden.
 *
 * @param {object} row Zeitplanzeile aus der Admin-Konfiguration
 * @returns {{[key: string]: boolean}} Erkannte Tageswerte nach DP-Schlüssel
 */
function timeEventWochentagValues(row) {
	const source = row && typeof row === 'object' ? row : {};
	let serialized = source.wochentag;
	if (typeof serialized === 'string') {
		try {
			serialized = JSON.parse(serialized);
		} catch {
			serialized = null;
		}
	}
	if (!serialized || typeof serialized !== 'object' || Array.isArray(serialized)) {
		serialized = {};
	}

	const values = {};
	for (const tagKey of ZS_TAG_ALL_KEYS) {
		for (const alias of ZS_WOCHENTAG_ALIASES[tagKey]) {
			if (serialized[alias] !== undefined) {
				values[tagKey] = !!serialized[alias];
				break;
			}
		}
		if (source[tagKey] !== undefined) {
			values[tagKey] = !!source[tagKey];
		}
	}
	return values;
}

function isSchaltzeitTimeRowIndex(index) {
	return index >= 0;
}

function timeEventsRowForSlot(adapter, nr) {
	const rows = Array.isArray(adapter.config?.timeEvents) ? adapter.config.timeEvents : [];
	const row = rows[nr - 1];
	if (!row || typeof row !== 'object') {
		return null;
	}
	return row;
}

async function schaltzeitZeitDpExists(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		return false;
	}
	try {
		const grouped = await adapter.getObjectAsync(C.schaltzeitFieldRel(n, 'time'));
		if (grouped && grouped.type === 'state') {
			return true;
		}
	} catch {
		// kein Schaltzeit-Zeit-DP
	}
	try {
		const legacy = await adapter.getObjectAsync(C.schaltzeitLegacyFlatRel(n, 'time'));
		if (legacy && legacy.type === 'state') {
			return true;
		}
	} catch {
		// kein Legacy-Schaltzeit-Zeit-DP
	}
	return false;
}

async function schaltzeitSlotExists(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		return false;
	}
	if (await schaltzeitZeitDpExists(adapter, n)) {
		return true;
	}
	try {
		if (await adapter.getObjectAsync(C.schaltzeitChannelRel(n))) {
			return true;
		}
	} catch {
		// kein Schaltzeit-Kanal
	}
	return false;
}

/**
 * Schaltzeit-Nummern, für die ein Zeit-DP (…SchaltzeitN.time oder Legacy …SchaltzeitN) existiert.
 * Steuert Tab-2-Zeilenanzahl.
 *
 * @param adapter
 */
async function discoverSchaltzeitZeitNumbers(adapter) {
	const found = new Set();
	for (let nr = 1; nr <= C.SCHALTZEIT_ANZAHL_MAX; nr += 1) {
		if (await schaltzeitZeitDpExists(adapter, nr)) {
			found.add(nr);
		}
	}
	return [...found].sort((a, b) => a - b);
}

/**
 * Liest SchaltzeitN.time vom DP, wenn der Zeit-DP vorhanden ist.
 *
 * @param adapter
 * @param slot
 * @returns {Promise<string|undefined>} normalisierte Zeit, '' wenn leer, undefined wenn kein Zeit-DP
 */
async function readSchaltzeitZeitFromDp(adapter, slot) {
	const n = parseInt(slot, 10);
	if (!Number.isFinite(n) || n < 1) {
		return undefined;
	}
	if (!(await schaltzeitZeitDpExists(adapter, n))) {
		return undefined;
	}
	let raw = await readStateVal(adapter, C.schaltzeitFieldRel(n, 'time'));
	if (raw === undefined) {
		raw = await readStateVal(adapter, C.schaltzeitLegacyFlatRel(n, 'time'));
	}
	if (raw === undefined) {
		return '';
	}
	return normalizeSchaltzeitZeit(raw);
}

async function discoverSchaltzeitNumbers(adapter) {
	const found = new Set();
	for (let nr = 1; nr <= C.SCHALTZEIT_ANZAHL_MAX; nr += 1) {
		try {
			const channel = await adapter.getObjectAsync(C.schaltzeitChannelRel(nr));
			if (channel) {
				found.add(nr);
				continue;
			}
		} catch {
			// kein Schaltzeit-Kanal
		}
		try {
			const grouped = await adapter.getObjectAsync(C.schaltzeitFieldRel(nr, 'time'));
			if (grouped) {
				found.add(nr);
				continue;
			}
		} catch {
			// kein Schaltzeit-DP
		}
		try {
			const legacy = await adapter.getObjectAsync(C.schaltzeitLegacyFlatRel(nr, 'time'));
			if (legacy && legacy.type === 'state') {
				found.add(nr);
				continue;
			}
		} catch {
			// kein Schaltzeit-DP
		}
		try {
			const aktiv = await adapter.getObjectAsync(C.schaltzeitLegacyFlatRel(nr, 'active'));
			if (aktiv) {
				found.add(nr);
			}
		} catch {
			// kein Schaltzeit-DP
		}
	}
	return [...found].sort((a, b) => a - b);
}

async function syncTimeEventsToAdapter(adapter) {
	const { ensureSchaltzeitByNr } = require('./ensureAdapterStates');
	const c = adapter.config || {};
	const rows = Array.isArray(c.timeEvents) ? c.timeEvents : [];
	let count = 0;

	for (let i = 0; i < rows.length; i += 1) {
		const row = rows[i];
		if (!row || typeof row !== 'object') {
			continue;
		}
		const slot = i + 1;
		if (isSchaltzeitTimeRowIndex(i)) {
			try {
				await ensureSchaltzeitByNr(adapter, slot);
			} catch (e) {
				adapter.log.warn(`Config-Sync ensure schedule${slot}: ${e.message || e}`);
			}
			if (row.enabled !== undefined) {
				try {
					await adapter.setStateAsync(C.schaltzeitFieldRel(slot, 'active'), !!row.enabled, true);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}Aktiv: ${e.message || e}`);
				}
			}
			if (row.astroEin !== undefined) {
				try {
					await adapter.setStateAsync(C.schaltzeitFieldRel(slot, 'Astro'), !!row.astroEin, true);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}Astro: ${e.message || e}`);
				}
			}
			if (row.astroTyp !== undefined && row.astroTyp !== null && row.astroTyp !== '') {
				try {
					await adapter.setStateAsync(
						C.schaltzeitFieldRel(slot, 'astroType'),
						normalizeZsSchaltzeitConfigValue('astroType', row.astroTyp),
						true,
					);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}AstroTyp: ${e.message || e}`);
				}
			}
			if (row.astroOffset !== undefined && row.astroOffset !== null) {
				try {
					await adapter.setStateAsync(
						C.schaltzeitFieldRel(slot, 'AstroOffset'),
						normalizeZsSchaltzeitConfigValue('AstroOffset', row.astroOffset),
						true,
					);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}AstroOffset: ${e.message || e}`);
				}
			}
			const tagValues = timeEventWochentagValues(row);
			for (let t = 0; t < ZS_TAG_ALL_KEYS.length; t += 1) {
				const tagKey = ZS_TAG_ALL_KEYS[t];
				if (tagValues[tagKey] === undefined) {
					continue;
				}
				try {
					await adapter.setStateAsync(C.schaltzeitFieldRel(slot, tagKey), tagValues[tagKey], true);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}${tagKey}: ${e.message || e}`);
				}
			}
			const configZeit = normalizeSchaltzeitZeit(row.zeit);
			if (await shouldWriteConfigZeitToDp(adapter, slot, configZeit)) {
				try {
					await adapter.setStateAsync(C.schaltzeitFieldRel(slot, 'time'), configZeit, true);
					count += 1;
				} catch (e) {
					adapter.log.warn(`Config-Sync schedule${slot}: ${e.message || e}`);
				}
			} else if (!configZeit) {
				const dpZeit = await readStateVal(adapter, C.schaltzeitFieldRel(slot, 'time'));
				if (needsSchaltzeitZeitEmptyDpWrite(dpZeit)) {
					try {
						await adapter.setStateAsync(
							C.schaltzeitFieldRel(slot, 'time'),
							schaltzeitZeitEmptyDpValue(),
							true,
						);
						count += 1;
					} catch (e) {
						adapter.log.warn(`Config-Sync schedule${slot} leer: ${e.message || e}`);
					}
				}
			}
		}
	}

	return count;
}

const instanceConfigTimestamps = new WeakMap();

async function isInstanceConfigNewerThanState(adapter, stateId) {
	if (typeof adapter.getForeignObjectAsync !== 'function') {
		return false;
	}
	let timestampPromise = instanceConfigTimestamps.get(adapter);
	if (!timestampPromise) {
		timestampPromise = adapter
			.getForeignObjectAsync(`system.adapter.${adapter.namespace}`)
			.then(instance => Number(instance?.ts) || 0)
			.catch(() => 0);
		instanceConfigTimestamps.set(adapter, timestampPromise);
	}
	const instanceTs = await timestampPromise;
	if (!instanceTs) {
		return false;
	}
	const state = await adapter.getStateAsync(stateId).catch(() => null);
	if (!state) {
		return false;
	}
	// ts ändert sich auch bei einem erneuten Schreiben desselben Werts beim Start.
	// Entscheidend ist lc: der Zeitpunkt der letzten tatsächlichen Wertänderung.
	const stateChangedTs = Number(state.lc) || Number(state.ts) || 0;
	return instanceTs > stateChangedTs;
}

async function buildTimeEventsFromDp(adapter, existingRows) {
	const rows = [];
	const configRows = Array.isArray(adapter.config?.timeEvents) ? adapter.config.timeEvents : [];
	const configCount = configRows.length;
	const discovered = await discoverSchaltzeitZeitNumbers(adapter);
	const discoveredMax = discovered.length > 0 ? Math.max(...discovered) : 0;
	const wanted = Math.max(configCount, discoveredMax, Array.isArray(existingRows) ? existingRows.length : 0, 1);

	for (let i = 0; i < wanted; i += 1) {
		const existing =
			(configCount > 0 ? configRows[i] : null) || (existingRows && existingRows[i] ? existingRows[i] : {});
		const slot = i + 1;
		const activeId = C.schaltzeitFieldRel(slot, 'active');
		const astroId = C.schaltzeitFieldRel(slot, 'Astro');
		const astroTypId = C.schaltzeitFieldRel(slot, 'astroType');
		const astroOffsetId = C.schaltzeitFieldRel(slot, 'AstroOffset');
		const enabled = await readStateVal(adapter, activeId);
		const zeitFromDp = await readSchaltzeitZeitFromDp(adapter, slot);
		const astroEin = await readStateVal(adapter, astroId);
		const astroTyp = await readStateVal(adapter, astroTypId);
		const astroOffset = await readStateVal(adapter, astroOffsetId);
		const configuredTags = timeEventWochentagValues(existing);
		const tagRow = {};
		for (let t = 0; t < ZS_TAG_ALL_KEYS.length; t += 1) {
			const tagKey = ZS_TAG_ALL_KEYS[t];
			const tagId = C.schaltzeitFieldRel(slot, tagKey);
			const tagVal = await readStateVal(adapter, tagId);
			if (configuredTags[tagKey] !== undefined && (await isInstanceConfigNewerThanState(adapter, tagId))) {
				tagRow[tagKey] = configuredTags[tagKey];
			} else if (tagVal !== undefined) {
				tagRow[tagKey] = !!tagVal;
			} else if (configuredTags[tagKey] !== undefined) {
				tagRow[tagKey] = configuredTags[tagKey];
			} else if (tagKey === 'weekendHoliday') {
				tagRow[tagKey] = false;
			} else {
				tagRow[tagKey] = !!ZS_TAG_DEFAULTS[tagKey];
			}
		}
		rows.push({
			enabled:
				existing.enabled !== undefined && (await isInstanceConfigNewerThanState(adapter, activeId))
					? !!existing.enabled
					: enabled !== undefined
						? !!enabled
						: !!existing.enabled,
			zeit:
				existing.zeit !== undefined &&
				(await isInstanceConfigNewerThanState(adapter, C.schaltzeitFieldRel(slot, 'time')))
					? normalizeSchaltzeitZeit(existing.zeit || '')
					: zeitFromDp !== undefined
						? zeitFromDp
						: normalizeSchaltzeitZeit(existing.zeit || ''),
			astroEin:
				existing.astroEin !== undefined && (await isInstanceConfigNewerThanState(adapter, astroId))
					? !!existing.astroEin
					: astroEin !== undefined
						? !!astroEin
						: !!existing.astroEin,
			astroTyp:
				existing.astroTyp !== undefined && (await isInstanceConfigNewerThanState(adapter, astroTypId))
					? existing.astroTyp
					: astroTyp !== undefined
						? normalizeZsSchaltzeitConfigValue('astroType', astroTyp)
						: existing.astroTyp || (slot === 2 ? 'sunset' : 'sunrise'),
			astroOffset:
				existing.astroOffset !== undefined && (await isInstanceConfigNewerThanState(adapter, astroOffsetId))
					? existing.astroOffset
					: astroOffset !== undefined
						? normalizeZsSchaltzeitConfigValue('AstroOffset', astroOffset)
						: existing.astroOffset != null
							? existing.astroOffset
							: 0,
			wochentag: existing.wochentag || '',
			...tagRow,
		});
	}

	return rows;
}

async function syncTimeTableFromDp(adapter) {
	const existing = Array.isArray(adapter.config.timeEvents) ? adapter.config.timeEvents : [];
	const timeEvents = await buildTimeEventsFromDp(adapter, existing);
	if (adapter.config) {
		adapter.config.timeEvents = timeEvents;
	}
	return { timeEvents };
}

async function discoverPumpNumbers(adapter) {
	const found = [];
	for (let nr = 1; nr <= 16; nr += 1) {
		try {
			if (
				(await adapter.getObjectAsync(`pumps.pump${nr}`)) ||
				(await adapter.getObjectAsync(`pumps.pump${nr}.config.active`))
			) {
				found.push(nr);
			}
		} catch {
			// Ignore an inaccessible probe and keep the remaining pumps.
		}
	}
	return found;
}

async function buildPumpTableFromDp(adapter, numbers) {
	const { FELDER } = require('./pumpSzenarien');
	const existing = Array.isArray(adapter.config?.pumpEvents) ? adapter.config.pumpEvents : [];
	const rows = [];
	for (let i = 0; i < numbers.length; i += 1) {
		const nr = numbers[i];
		const row = {
			enabled: false,
			sprinkleName: `Pumpe${nr}`,
			name: '',
			...(existing[nr - 1] || {}),
		};
		for (const field of FELDER) {
			const value = await readStateVal(adapter, `pumps.pump${nr}.config.${field.key}`);
			if (value !== undefined) {
				row[field.key] = value;
			}
		}
		row.enabled = !!row.active;
		rows.push(row);
	}
	return rows;
}

/**
 * Restores scalar runtime configuration from existing states without touching
 * the instance object. Changing system.adapter.* during startup can make the
 * controller restart the adapter repeatedly.
 *
 * @param adapter
 */
async function restoreFlatRuntimeConfigFromStates(adapter) {
	const config = adapter.config || {};
	let changes = 0;
	for (const [key, relId] of buildFlatMap()) {
		if (key.startsWith('zsSchaltzeit')) {
			continue;
		}
		const value = await readStateVal(adapter, relId);
		if (value === undefined || JSON.stringify(config[key]) === JSON.stringify(value)) {
			continue;
		}
		config[key] = value;
		changes += 1;
	}
	return changes;
}

/**
 * Recovers the running configuration from existing states, read-only with
 * respect to system.adapter.*. The Admin can explicitly persist its tables;
 * normal startup must never rewrite the instance and trigger a restart loop.
 *
 * @param adapter
 */
async function restoreRuntimeConfigFromExistingStates(adapter) {
	const restored = { valves: false, schedules: false, pumps: false };
	const config = adapter.config || {};

	const valveNumbers = await resolveInstallVentilNumbers(adapter);
	if (valveNumbers.length) {
		const before = JSON.stringify([config.events, config.ventile]);
		const built = await buildVentilTableFromDp(adapter);
		adapter.config.events = built.events;
		adapter.config.ventile = built.ventile;
		restored.valves = before !== JSON.stringify([adapter.config.events, adapter.config.ventile]);
	}

	const scheduleNumbers = await discoverSchaltzeitNumbers(adapter);
	if (scheduleNumbers.length) {
		const before = JSON.stringify(config.timeEvents);
		await syncTimeTableFromDp(adapter);
		restored.schedules = before !== JSON.stringify(adapter.config.timeEvents);
	}

	const pumpNumbers = await discoverPumpNumbers(adapter);
	if (pumpNumbers.length) {
		const pumpEvents = await buildPumpTableFromDp(adapter, pumpNumbers);
		if (JSON.stringify(config.pumpEvents) !== JSON.stringify(pumpEvents)) {
			adapter.config.pumpEvents = pumpEvents;
			restored.pumps = true;
		}
	}

	const flatValues = await restoreFlatRuntimeConfigFromStates(adapter);
	if (restored.valves || restored.schedules || restored.pumps || flatValues) {
		adapter.log.info(
			`Runtime configuration restored read-only: ${JSON.stringify(restored)}, scalar values=${flatValues}`,
		);
	}
	return restored;
}

/**
 * Kürzt native.timeEvents[] auf die Tab-Zeilenanzahl.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} rowCount
 */
function trimTimeEventsConfigToRowCount(adapter, rowCount) {
	const wanted = Math.max(1, parseInt(rowCount, 10) || 1);
	if (!adapter.config) {
		return 0;
	}
	const rows = Array.isArray(adapter.config.timeEvents) ? adapter.config.timeEvents : [];
	if (rows.length <= wanted) {
		return 0;
	}
	const removed = rows.length - wanted;
	adapter.config.timeEvents = rows.slice(0, wanted);
	return removed;
}

/**
 * Entfernt zsSchaltzeit{N}* aus adapter.config für N > maxSlot (Standard-Config hat oft Schaltzeit2).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} maxSlot
 */
function clearOrphanSchaltzeitConfigKeys(adapter, maxSlot) {
	const max = Math.max(1, parseInt(maxSlot, 10) || 1);
	if (!adapter.config) {
		return 0;
	}
	const suffixes = ['', 'active', 'Astro', 'astroType', 'AstroOffset'];
	let cleared = 0;
	for (let nr = max + 1; nr <= C.SCHALTZEIT_ANZAHL_MAX; nr += 1) {
		for (let si = 0; si < suffixes.length; si += 1) {
			const suffix = suffixes[si];
			const key = suffix ? `zsschedule${nr}${suffix}` : `zsschedule${nr}`;
			if (adapter.config[key] !== undefined) {
				delete adapter.config[key];
				cleared += 1;
			}
		}
	}
	return cleared;
}

/**
 * Schreibt timeEvents + zsSchaltzeit* nach native (Admin-Instanz).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function persistSchaltzeitNativeConfig(adapter) {
	if (!adapter.config) {
		return 0;
	}
	try {
		const instId = `system.adapter.${adapter.namespace}`;
		const inst = await adapter.getObjectAsync(instId);
		const native = { ...(inst?.common?.native || {}) };
		if (Array.isArray(adapter.config.timeEvents)) {
			native.timeEvents = adapter.config.timeEvents;
		}
		const suffixes = ['', 'active', 'Astro', 'astroType', 'AstroOffset'];
		for (let nr = 1; nr <= C.SCHALTZEIT_ANZAHL_MAX; nr += 1) {
			for (let si = 0; si < suffixes.length; si += 1) {
				const suffix = suffixes[si];
				const key = suffix ? `zsschedule${nr}${suffix}` : `zsschedule${nr}`;
				if (adapter.config[key] !== undefined) {
					native[key] = adapter.config[key];
				} else if (native[key] !== undefined) {
					delete native[key];
				}
			}
		}
		await adapter.extendObjectAsync(instId, {
			common: {
				native,
			},
		});
		adapter.log.info(`Tab-Sync: native.timeEvents[] gespeichert (${timeEventsCount(adapter)} Zeile(n))`);
		return 1;
	} catch (e) {
		adapter.log.warn(`Schaltzeit-native speichern: ${e.message || e}`);
	}
	return 0;
}

/**
 * Schreibt gekürztes native.timeEvents[] in die Instanz-Konfiguration.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function persistTrimmedTimeEventsConfig(adapter) {
	return persistSchaltzeitNativeConfig(adapter);
}

/**
 * Nach Tab-2-Zeilen-Löschung: Config kürzen und verwaiste Schaltzeit-DPs entfernen.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} rowCount
 */
async function afterTimeRowDelete(adapter, rowCount) {
	const trimmed = trimTimeEventsConfigToRowCount(adapter, rowCount);
	const cleared = clearOrphanSchaltzeitConfigKeys(adapter, rowCount);
	if (trimmed > 0 || cleared > 0) {
		await persistSchaltzeitNativeConfig(adapter);
	}
	const pruneStats = await pruneOrphanSchaltzeitDpsFromConfig(adapter);
	return {
		rowCount: timeEventsCount(adapter),
		trimmed,
		cleared,
		pruneStats,
	};
}

const ZS_SCHALTZEIT_CONFIG_SUFFIXES = new Set([
	'active',
	'Astro',
	'astroType',
	'AstroOffset',
	'weekendHoliday',
	'display',
	...ZS_TAG_SUFFIX,
]);

function zsSchaltzeitConfigFieldFromKey(tail) {
	if (!tail) {
		return 'time';
	}
	if (ZS_SCHALTZEIT_CONFIG_SUFFIXES.has(tail)) {
		return tail;
	}
	return null;
}

function normalizeZsSchaltzeitConfigValue(field, val) {
	if (field === 'time') {
		return normalizeSchaltzeitZeit(val);
	}
	if (field === 'astroType') {
		return String(val == null ? '' : val).trim() || 'sunrise';
	}
	if (field === 'AstroOffset') {
		const n = parseInt(val, 10);
		return Number.isFinite(n) ? n : 0;
	}
	if (field === 'display') {
		return String(val == null ? '' : val);
	}
	if (field === 'active' || field === 'Astro' || field === 'weekendHoliday' || ZS_TAG_SUFFIX.includes(field)) {
		return !!val;
	}
	return val;
}

/**
 * zsSchaltzeit{N}* aus adapter.config → Schaltzeit-DPs (alle Tab-Zeilen).
 *
 * @param adapter
 */
async function syncZsSchaltzeitConfigKeys(adapter) {
	const c = adapter.config || {};
	const activeSchaltzeit = collectSchaltzeitNrsFromConfigTimeEvents(adapter);
	let count = 0;

	for (const key of Object.keys(c)) {
		if (c[key] === undefined || c[key] === null) {
			continue;
		}
		const m = String(key).match(/^zsSchaltzeit(\d+)(.*)$/);
		if (!m) {
			continue;
		}
		const nr = parseInt(m[1], 10);
		if (!activeSchaltzeit.has(nr) || timeEventsRowForSlot(adapter, nr)) {
			continue;
		}
		const field = zsSchaltzeitConfigFieldFromKey(m[2]);
		if (!field) {
			continue;
		}
		const relId = C.schaltzeitFieldRel(nr, field);
		let val = normalizeZsSchaltzeitConfigValue(field, c[key]);
		if (field === 'time') {
			if (isValidSchaltzeitZeit(val)) {
				if (!(await shouldWriteConfigZeitToDp(adapter, nr, val))) {
					continue;
				}
			} else {
				const dpZeit = await readStateVal(adapter, relId);
				if (!needsSchaltzeitZeitEmptyDpWrite(dpZeit)) {
					continue;
				}
				val = schaltzeitZeitEmptyDpValue();
			}
		}
		try {
			await adapter.setStateAsync(relId, val, true);
			count += 1;
		} catch (e) {
			adapter.log.warn(`Config-Sync ${adapter.namespace}.${relId}: ${e.message || e}`);
		}
	}

	return count;
}

async function systemKoordinaten(adapter) {
	const sys = await adapter.getForeignObjectAsync('system.config').catch(() => null);
	const lat = parseKoordinate(sys && sys.common && sys.common.latitude);
	const lon = parseKoordinate(sys && sys.common && sys.common.longitude);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
		return null;
	}
	return { lat, lon };
}

async function ortAusSystem(adapter) {
	const koords = await systemKoordinaten(adapter);
	if (!koords) {
		return '';
	}
	const objs = await adapter
		.getForeignObjectsAsync('system.adapter.open-meteo-weather.*', 'instance')
		.catch(() => ({}));
	return ortNameAusWetterInstanzen(koords, Object.values(objs || {}));
}

async function vorbereitenNative(adapter, persistNative = true) {
	const c = adapter.config || {};
	const ns = adapter.namespace || ADAPTER_DP_BASE;
	const schleifeUebernommen = uebernehmeSchleifeAusAltflags(c);
	const aenderungen = bereinigeNativePfade(ns, c);
	if (schleifeUebernommen && !aenderungen.ventile) {
		aenderungen.ventile = c.ventile;
	}
	const ort = String(c.wetterOpenMeteoOrt || '').trim();
	if (!ort) {
		const gefunden = await ortAusSystem(adapter);
		if (gefunden) {
			aenderungen.wetterOpenMeteoOrt = gefunden;
			adapter.log.info(`Open-Meteo Ort aus den Systemkoordinaten: ${gefunden}`);
		} else {
			const koords = await systemKoordinaten(adapter);
			if (koords) {
				adapter.log.info(`Open-Meteo Ort ist leer. Systemkoordinaten: ${koords.lat}, ${koords.lon}`);
			}
		}
	}
	if (!Object.keys(aenderungen).length) {
		return;
	}
	Object.assign(adapter.config, aenderungen);
	if (!persistNative) {
		return;
	}
	try {
		const instId = `system.adapter.${adapter.namespace}`;
		const inst = await adapter.getForeignObjectAsync(instId);
		const native = Object.assign({}, inst && inst.native, aenderungen);
		await adapter.extendForeignObjectAsync(instId, { native });
	} catch (e) {
		adapter.log.warn(`Native-Pfade speichern: ${e.message || e}`);
	}
}

async function syncConfigToAdapter(adapter, options) {
	await vorbereitenNative(adapter, options.persistNative !== false);
	const c = adapter.config || {};
	const FLAT_MAP = buildFlatMap();
	const activeVentils = collectVentilNrsFromConfigEvents(adapter);
	const activeSchaltzeit = collectSchaltzeitNrsFromConfigTimeEvents(adapter);
	let count = 0;

	for (let i = 0; i < FLAT_MAP.length; i++) {
		const key = FLAT_MAP[i][0];
		const relId = FLAT_MAP[i][1];
		if (c[key] === undefined || c[key] === null) {
			continue;
		}
		if (key === 'schleifeAktiv' && typeof c.ventilModus === 'boolean') {
			continue;
		}
		const schleifeMatch = String(key).match(/^schleifeVentil(\d+)$/);
		if (schleifeMatch && !activeVentils.has(parseInt(schleifeMatch[1], 10))) {
			continue;
		}
		const zsMatch = String(key).match(/^zsSchaltzeit(\d+)(.*)$/);
		if (zsMatch && !activeSchaltzeit.has(parseInt(zsMatch[1], 10))) {
			continue;
		}
		if (zsMatch && timeEventsRowForSlot(adapter, parseInt(zsMatch[1], 10))) {
			continue;
		}
		let val = c[key];
		if (/^wetterSchwelle(?:Feucht|Temp|RegenHeute|RegenMorgen)Vergleich$/.test(key)) {
			const text = String(val).trim().toLowerCase();
			val = !(
				text === 'unten' ||
				text === 'untere' ||
				text === 'false' ||
				text === '0' ||
				val === false ||
				val === 0
			);
		}
		if (zsMatch) {
			const field = zsSchaltzeitConfigFieldFromKey(zsMatch[2]);
			if (field) {
				val = normalizeZsSchaltzeitConfigValue(field, val);
				if (field === 'time') {
					const slot = parseInt(zsMatch[1], 10);
					if (isValidSchaltzeitZeit(val)) {
						if (!(await shouldWriteConfigZeitToDp(adapter, slot, val))) {
							continue;
						}
					} else {
						const dpZeit = await readStateVal(adapter, relId);
						if (!needsSchaltzeitZeitEmptyDpWrite(dpZeit)) {
							continue;
						}
						val = schaltzeitZeitEmptyDpValue();
					}
				}
			}
		}
		try {
			await adapter.setStateAsync(relId, val, true);
			count++;
		} catch (e) {
			adapter.log.warn(`Config-Sync ${adapter.namespace}.${relId}: ${e.message || e}`);
		}
	}

	const ventile = await resolveVentilRowsForSync(adapter, c, options?.previousConfig);
	for (let v = 0; v < ventile.length; v++) {
		count += await syncVentilRow(adapter, ventile[v], v + 1);
	}

	count += await syncTimeEventsToAdapter(adapter);
	count += await syncZsSchaltzeitConfigKeys(adapter);

	adapter.log.info(`Config → ${adapter.namespace}: ${count} Werte synchronisiert`);
	return count;
}

function defaultVentile() {
	const rows = [];
	const count = Math.max(C.VENTIL_INSTALL_ROWS, C.VENTIL_ANZAHL_DEFAULT);
	for (let n = 1; n <= count; n += 1) {
		rows.push({
			inSchleife: n === 1,
			dauer: 1,
			wiederholungen: 2,
			ausgang: '',
			feuchtSensor: '',
			tempSensor: '',
			schwelleVergleich: false,
			schwelleFeuchtAktiv: false,
			schwelleFeuchtWert: 40,
			schwelleTempAktiv: false,
			schwelleTempWert: 25,
		});
	}
	return rows;
}

module.exports = {
	DP: ADAPTER_DP_BASE,
	TEST,
	syncConfigToAdapter,
	syncConfigToUserdata: syncConfigToAdapter,
	purgeLegacyFactorySchaltzeitZeit,
	readVentilConfigFromDp,
	syncVentilTableFromDp,
	syncTimeTableFromDp,
	restoreRuntimeConfigFromExistingStates,
	syncTimeEventsToAdapter,
	syncZsSchaltzeitConfigKeys,
	buildTimeEventsFromDp,
	normalisiereInstanzPfad,
	bereinigeNativePfade,
	ortNameAusWetterInstanzen,
	uebernehmeSchleifeAusAltflags,
	readSchaltzeitZeitFromDp,
	schaltzeitZeitDpExists,
	schaltzeitSlotExists,
	discoverSchaltzeitNumbers,
	discoverSchaltzeitZeitNumbers,
	buildVentilTableFromDp,
	pruneOrphanVentilDpsFromConfig,
	pruneOrphanPumpeDpsFromConfig,
	pruneOrphanSchaltzeitDpsFromConfig,
	ensureVentilsFromConfigEvents,
	ensureSchaltzeitenFromConfigTimeEvents,
	collectSchaltzeitNrsFromConfigTimeEvents,
	trimTimeEventsConfigToRowCount,
	persistTrimmedTimeEventsConfig,
	persistSchaltzeitNativeConfig,
	clearOrphanSchaltzeitConfigKeys,
	afterTimeRowDelete,
	collectVentilNrsFromConfigEvents,
	resolveVentilNumbersForAdapter,
	discoverVentilNumbers,
	resolveInstallVentilNumbers,
	defaultVentilSprinkleName,
	defaultVentilObjectId,
	defaultVentile,
	resolveVentilRows,
	resolveVentilRowsForSync,
	EVENT_TO_VENTIL_MAP,
	SCHWELLE_FIELD_MAP,
};
