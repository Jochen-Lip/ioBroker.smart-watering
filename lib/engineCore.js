'use strict';

const NODE_SET_TIMEOUT = setTimeout;
const NODE_SET_INTERVAL = setInterval;
const NODE_CLEAR_TIMEOUT = clearTimeout;
const NODE_CLEAR_INTERVAL = clearInterval;

function weatherSourcePathSegment(type) {
	const key = String(type || '').trim();
	const names = {
		location: 'sourcePathLocation',
		location: 'sourcePathLocation',
		rainToday: 'sourcePathRainToday',
		rainToday: 'sourcePathRainToday',
		rainTomorrow: 'sourcePathRainTomorrow',
		rainTomorrow: 'sourcePathRainTomorrow',
		temperature: 'sourcePathTemperature',
		temperature: 'sourcePathTemperature',
		humidity: 'sourcePathHumidity',
		humidity: 'sourcePathHumidity',
	};
	return names[key] || `sourcePath${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

// BW-FIX-20260629: Tank-Test-DPs aus EIGENE_STATES, kein commonSchalter-Aufruf
/**
 * Automatisch aus smart-watering.js extrahiert – Bewässerungslogik.
 *
 * @param {object} g Globale Laufzeit-Kontext (Pfade, DP, VENTILE, Shim-Funktionen)
 */
module.exports = function runEngine(g) {
	const {
		DP_BASE,
		LEGACY_DP_BASE,
		ALT_DP_BASE,
		VERALTETES_DP_BASIS,
		STEUERUNG_BASE,
		WETTERDATEN_KONFIG,
		WETTERDATEN_MESSWERTE,
		WETTERDATEN_SCHWELLE,
		WETTERDATEN_TYPEN,
		WETTER_ANBIETER_DEFAULT,
		ANBIETER_SPEICHER_ID,
		OPEN_METEO_ORT_DEFAULT,
		SCHLEIFE_BASE,
		V1,
		VENTIL_ANZAHL,
		TANK_BASE,
		TANK_KONFIG,
		TANK_ANZEIGEN,
		TANK_DP_PFAD_AUSWAHL_ISTWERT,
		TANK_DP_ANZEIGE_UNTEN,
		TANK_DP_ANZEIGE_OBEN,
		TANK_DP_PUMPE,
		TANK_DP_UNTEN_TEST,
		TANK_DP_OBEN_TEST,
		TANK_ISTWERT_SENSOR_DEFAULT,
		GARTEN_KONFIG,
		NACHTRUHE_VON_DEFAULT,
		NACHTRUHE_BIS_DEFAULT,
		NACHRICHTEN_KONFIG,
		WHATSAPP_ADAPTER_NAMEN,
		TELEGRAM_ADAPTER_NAME,
		WHATSAPP_INSTANZ_DEFAULT,
		TELEGRAM_INSTANZ_DEFAULT,
		KONFIG_DAUER_DEFAULT,
		KONFIG_WIEDERHOLUNGEN_DEFAULT,
		TANK_WERT_AKTUEL_BESCHREIBUNG,
		DP,
		VENTILE,
		EIGENE_STATES,
		PUMP_EVENTS,
		TANK_EVENTS,
		GLOBAL_STATES_LIST,
		WETTERDATEN_STATES_LIST,
		SCHLEIFE_STATES_LIST,
		TANK_STATES_LIST,
		GARTEN_STATES_LIST,
		NACHRICHTEN_STATES_LIST,
		on,
		schedule,
		log,
		getState,
		setState,
		existsState,
		getObject,
		existsObject,
		createState,
		sendTo,
		getInstancesOfAdapter,
		getAstroDate,
		getObjects,
		deleteState,
		deleteChannel,
		unsubscribe,
		holeFremdState,
	} = g;

	const engineTimeouts = new Set();
	const engineIntervals = new Set();

	function merkeTimeout(fn, ms, ...args) {
		const id = NODE_SET_TIMEOUT(
			(...callArgs) => {
				engineTimeouts.delete(id);
				return fn(...callArgs);
			},
			ms,
			...args,
		);
		engineTimeouts.add(id);
		return id;
	}

	function merkeInterval(fn, ms, ...args) {
		const id = NODE_SET_INTERVAL(fn, ms, ...args);
		engineIntervals.add(id);
		return id;
	}

	function merkeClearTimeout(id) {
		engineTimeouts.delete(id);
		return NODE_CLEAR_TIMEOUT(id);
	}

	function merkeClearInterval(id) {
		engineIntervals.delete(id);
		return NODE_CLEAR_INTERVAL(id);
	}

	function stoppeEngineTimer() {
		const timeouts = Array.from(engineTimeouts);
		const intervals = Array.from(engineIntervals);
		engineTimeouts.clear();
		engineIntervals.clear();
		timeouts.forEach(id => NODE_CLEAR_TIMEOUT(id));
		intervals.forEach(id => NODE_CLEAR_INTERVAL(id));
	}

	const {
		FELDER: PUMP_FELDER,
		fullId: pumpFullId,
		statusFull: pumpStatusFull,
		symbolRel: pumpSymbolRel,
		bewertePumpe,
		weiseParallelZu,
	} = require('./pumpSzenarien');
	const {
		FELDER: TANK_FELDER,
		LEGACY_FELDER: TANK_LEGACY_FELDER,
		fullId: tankFullId,
		anzeigeFull: tankAnzeigeFull,
	} = require('./tankVerwaltung');
	const { loeseTankBild } = require('./tankBild');
	const { tankZahl, tankPumpeBefehl, tankAusgangSoll } = require('./tankPegel');
	const {
		berechneVentilSymbol,
		berechnePumpeSymbol,
		berechneTankSymbol,
		berechneBrunnenSymbol,
		PUMPE_SYMBOL,
		PUMPE_SYMBOL_STATES,
	} = require('./ventilSymbol');

	const V1_MANUELL_ALT = `${V1}.control.manualOn`;

	let wetterdatenSyncTimer = null;
	let wetterdatenQuellCache = { key: '', subs: [] };
	let wetterQuellWarnungGesendet = new Set();
	let wetterAutomatikSperre = { blockiert: false, regelAktivVorher: false, schleifeAktivVorher: false };
	let ventilAktiviertSyncGuard = false;
	let schleifeLauf = {
		aktiv: false,
		stopAngefordert: false,
		manuellGestartet: false,
		queue: [],
		index: 0,
		pauseTimer: null,
		ignoriert: new Set(),
		ausAnEin: new Set(),
		manuellPauseSync: false,
		manuellPausiertNr: 0,
		startGrund: '',
		parallelVon: 0,
		parallelMit: 0,
		parallelMitListe: [],
		parallelLaeufe: {},
		letzteNr: 0,
	};
	let wasserPauseAktiv = false;
	let sensorPauseAktiv = false;
	let ablaufPruefTimer = null;
	let ablaufPrueft = false;
	let ablaufSprungSperre = false;
	const hardwareEigenBis = {};
	const ABLAUF_TAKT_MS = 2000;
	const HARDWARE_EIGEN_MS = 800;
	let zeitschaltuhrZuletzt = '';
	let zeitschaltuhrAusgeloestTimer = null;
	let schedulerGestartet = false;
	let gartenpumpeLauf = { erzwungenAus: false };
	let pumpeVisSteuerungSubs = [];
	let ausgangLaufSubs = [];
	let schleifeGesamtzeitFehlerVorher = false;
	let gesamtzeitMaxAnpassen = false;
	let tankTriggerUnten = null;
	let tankTriggerOben = null;
	let tankTriggerIstwert = null;
	let tankTriggerBrunnenpumpe = null;
	let tankPfadeCache = { unten: '', oben: '', istwert: '', pumpe: '' };
	let tankSchedulerGestartet = false;
	let tankPfadHinweisGesendet = new Set();
	let pumpenSzenarioTimer = null;
	let tankVerwaltungTimer = null;
	const tankQuelleAbo = {};
	const tankQuelleHolt = {};
	const tankSchaltTimer = {};
	const tankSchaltPlan = {};
	const tankPegelZustand = {};
	const tankPegelSofortErledigt = {};
	const tankPegelSignatur = {};
	const tankPegelAusgaenge = {};
	const tankLegacyZuletzt = {};
	const tankInvertWarnung = {};
	let pumpenTankPauseAktiv = false;
	let wassertankPauseAktiv = false;
	let zwischenventilOffen = false;
	const befuellungPauseNrs = new Set();
	let pumpenPauseVentilNr = 0;
	let pumpenSteuert = false;
	let engineStoppt = false;
	const pumpeBeobachtet = {};
	const pumpenTankLauf = {};
	const pumpenStatusZuletzt = {};
	const pumpenAusgangZuletzt = {};

	const ZS_WOCHENTAG = [
		{ dow: 0, suffix: 'sunday' },
		{ dow: 1, suffix: 'monday' },
		{ dow: 2, suffix: 'tuesday' },
		{ dow: 3, suffix: 'wednesday' },
		{ dow: 4, suffix: 'thursday' },
		{ dow: 5, suffix: 'friday' },
		{ dow: 6, suffix: 'saturday' },
	];

	const ZS_FELD_NAMEN = Object.freeze({
		time: 'time',
		active: 'active',
		Astro: 'Astro',
		astroType: 'astroType',
		AstroOffset: 'AstroOffset',
		weekendHoliday: 'weekendHoliday',
		display: 'display',
	});

	function pruefeAdapterDatenpunkte() {
		let fehlend = 0;
		const fehlendeIds = [];
		for (let i = 0; i < EIGENE_STATES.length; i++) {
			if (!existsState(EIGENE_STATES[i].id)) {
				fehlend++;
				if (fehlendeIds.length < 8) {
					fehlendeIds.push(EIGENE_STATES[i].id);
				}
			}
		}
		if (fehlend > 0) {
			const beispiel = fehlendeIds.length ? ` (z. B. ${fehlendeIds.join(', ')})` : '';
			logWarn(`${fehlend}/${EIGENE_STATES.length} States missing under ${DP_BASE}${beispiel}`);
		}
	}

	function siehtAusWieStateId(text) {
		const s = normalisiereStateId(text);
		return !!(s && s.includes('.'));
	}

	/**
	 * Leerzeichen in State-IDs entfernen (häufiger Tippfehler in VIS/Konfig).
	 *
	 * @param pfad
	 */
	function normalisiereStateId(pfad) {
		let s = String(pfad || '').trim();
		if (!s) {
			return '';
		}
		s = s.replace(/\.\s+/g, '.').replace(/\s+\./g, '.');
		s = s.replace(/\s+/g, '');
		return s;
	}

	function leseTankKonfigPfad(id, fallback) {
		const fb = normalisiereStateId(fallback || '');
		if (!existsState(id)) {
			return fb;
		}
		const roh = String(getVal(id, fb) || '').trim();
		let neu = normalisiereStateId(roh);
		if (!siehtAusWieStateId(neu)) {
			neu = fb;
		}
		if (neu !== roh) {
			setIntern(id, neu);
			logInfo(`Tank config path cleaned: ${id} → ${neu}`);
		}
		return neu || fb;
	}

	/** Nur Tank_Wert_Aktuel: optional Alias, sonst Textwert. */
	function leseTankWertAktuelPfad() {
		const fallback = '';
		if (typeof getObject === 'function' && existsState(TANK_DP_PFAD_AUSWAHL_ISTWERT)) {
			const obj = getObject(TANK_DP_PFAD_AUSWAHL_ISTWERT);
			const alias = obj?.common?.alias;
			if (alias) {
				const idBlock = alias.id;
				if (typeof idBlock === 'string' && idBlock.trim()) {
					return normalisiereStateId(idBlock.trim());
				}
				if (idBlock && typeof idBlock === 'object') {
					const ziel = idBlock.read || idBlock.write;
					if (ziel && String(ziel).trim()) {
						return normalisiereStateId(String(ziel).trim());
					}
				}
				if (alias.read && String(alias.read).trim()) {
					return normalisiereStateId(String(alias.read).trim());
				}
			}
		}
		return leseTankKonfigPfad(TANK_DP_PFAD_AUSWAHL_ISTWERT, fallback);
	}

	const ZIEL_WERT_EIN = true;
	const ZIEL_WERT_AUS = false;

	const ZUSTAND = { PAUSE: 0, BEREIT: 1, BEWAESSERUNG: 2 };

	const ASTRO_TYPEN = [
		'sunrise',
		'sunriseEnd',
		'sunset',
		'sunsetStart',
		'dawn',
		'dusk',
		'goldenHour',
		'goldenHourEnd',
		'solarNoon',
		'night',
		'nightEnd',
	];

	const INLINE_SUNCALC = (() => {
		const PI = Math.PI;
		const rad = PI / 180;
		const dayMs = 86400000;
		const J1970 = 2440588;
		const J2000 = 2451545;
		const J0 = 0.0009;
		const e = rad * 23.4397;

		const zeitWinkel = [
			[-0.833, 'sunrise', 'sunset'],
			[-0.833, 'sunriseEnd', 'sunsetStart'],
			[-6, 'dawn', 'dusk'],
			[-12, 'nauticalDawn', 'nauticalDusk'],
			[-18, 'nightEnd', 'night'],
			[6, 'goldenHourEnd', 'goldenHour'],
		];

		function toJulian(date) {
			return date.valueOf() / dayMs - 0.5 + J1970;
		}

		function toDays(date) {
			return toJulian(date) - J2000;
		}

		function declination(l, b) {
			return Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
		}

		function solarMeanAnomaly(d) {
			return rad * (357.5291 + 0.98560028 * d);
		}

		function eclipticLongitude(M) {
			const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
			const P = rad * 102.9372;
			return M + C + P + PI;
		}

		function julianCycle(d, lw) {
			return Math.round(d - J0 - lw / (2 * PI));
		}

		function approxTransit(Ht, lw, n) {
			return J0 + (Ht + lw) / (2 * PI) + n;
		}

		function solarTransitJ(ds, M, L) {
			return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
		}

		function hourAngle(h, phi, d) {
			const x = (Math.sin(h) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d));
			if (x < -1 || x > 1) {
				return NaN;
			}
			return Math.acos(x);
		}

		function getSetJ(h, lw, phi, dec, n, M, L) {
			const w = hourAngle(h, phi, dec);
			if (isNaN(w)) {
				return NaN;
			}
			const a = approxTransit(w, lw, n);
			return solarTransitJ(a, M, L);
		}

		function fromJulian(j) {
			return new Date((j + 0.5 - J1970) * dayMs);
		}

		function getTimes(date, lat, lng) {
			const lw = rad * -lng;
			const phi = rad * lat;
			const d = toDays(date);
			const n = julianCycle(d, lw);
			const ds = approxTransit(0, lw, n);
			const M = solarMeanAnomaly(ds);
			const L = eclipticLongitude(M);
			const dec = declination(L, 0);
			const Jnoon = solarTransitJ(ds, M, L);

			const result = {
				solarNoon: fromJulian(Jnoon),
				nadir: fromJulian(Jnoon - 0.5),
			};

			for (let i = 0; i < zeitWinkel.length; i++) {
				const h0 = zeitWinkel[i][0] * rad;
				const Jset = getSetJ(h0, lw, phi, dec, n, M, L);
				if (isNaN(Jset)) {
					continue;
				}
				const Jrise = Jnoon - (Jset - Jnoon);
				result[zeitWinkel[i][1]] = fromJulian(Jrise);
				result[zeitWinkel[i][2]] = fromJulian(Jset);
			}
			return result;
		}

		return { getTimes };
	})();

	/** Veraltete Datenpunkte – werden beim Start gelöscht */
	const VERALTETE_STATES = [
		'0_userdata.0.Beregnungswerk.valve1.config.hardwareOutput',
		'0_userdata.0.Bewaesserung.valve1.config.hardwareOutput',
		`${V1}.config.ExternSensor`,
		`${V1}.measurements.ExternSensorAktuell`,
		`${V1}.measurements.ExternSensorAnzeige`,
		`${V1}.measurements.FeuchtigkeitAktuell`,
		`${V1}.threshold.active`,
		`${V1}.threshold.Wert`,
		`${SCHLEIFE_BASE}.ManuellPause`,
		`${SCHLEIFE_BASE}.pauseSchalter`,
		`${DP_BASE}.config.WetterQuelle`,
		`${DP_BASE}.config.DasWetterInstanz`,
		`${DP_BASE}.config.OpenMeteoInstanz`,
		`${DP_BASE}.config.openMeteoLocation`,
		`${DP_BASE}.config.EigeneFeuchtigkeit`,
		`${DP_BASE}.config.EigeneTemperatur`,
		`${DP_BASE}.config.EigeneNiederschlag`,
		`${DP_BASE}.measurements.WetterQuelleAnzeige`,
		`${DP_BASE}.measurements.humidityDisplay`,
		`${DP_BASE}.measurements.temperatureAnzeige`,
		`${DP_BASE}.measurements.NiederschlagAnzeige`,
		`${DP_BASE}.measurements.QuelleStatus`,
		`${DP_BASE}.threshold`,
		`${STEUERUNG_BASE}.measurements`,
		`${STEUERUNG_BASE}.measurements.config.WetterQuelle`,
		`${STEUERUNG_BASE}.measurements.config.DasWetterInstanz`,
		`${STEUERUNG_BASE}.measurements.config.OpenMeteoInstanz`,
		`${STEUERUNG_BASE}.measurements.config.openMeteoLocation`,
		`${STEUERUNG_BASE}.measurements.config.EigeneFeuchtigkeit`,
		`${STEUERUNG_BASE}.measurements.config.EigeneTemperatur`,
		`${STEUERUNG_BASE}.measurements.config.EigeneNiederschlag`,
		`${STEUERUNG_BASE}.measurements.WetterQuelleAnzeige`,
		`${STEUERUNG_BASE}.measurements.humidityDisplay`,
		`${STEUERUNG_BASE}.measurements.temperatureAnzeige`,
		`${STEUERUNG_BASE}.measurements.NiederschlagAnzeige`,
		`${STEUERUNG_BASE}.measurements.QuelleStatus`,
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathLocation',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathRainToday',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathRainTomorrow',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathTemperature',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathHumidity',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.measurements.location',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.measurements.rainToday',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.measurements.rainTomorrow',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.measurements.temperature',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.measurements.humidity',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.humidityActive',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.humidityValue',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.temperatureActive',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.temperatureValue',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTodayActive',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTodayValue',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTomorrowActive',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTomorrowValue',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.exceeded',
		'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.comparison',
		'0_userdata.0.meinebewaesserung.0_userdata',
		`${TANK_BASE}.active`,
		`${TANK_KONFIG}.thresholdUnten`,
		`${TANK_KONFIG}.thresholdOben`,
		`${TANK_KONFIG}.thresholdUntenZahl`,
		`${TANK_KONFIG}.thresholdObenZahl`,
		`${TANK_KONFIG}.TankUntenSensor`,
		`${TANK_KONFIG}.TankObenSensor`,
		`${TANK_KONFIG}.tankActualValueSensor`,
		`${TANK_KONFIG}.wellPumpAusgang`,
		`${TANK_ANZEIGEN}.TankUnten`,
		`${TANK_ANZEIGEN}.TankOben`,
		`${TANK_ANZEIGEN}.tankActualValue`,
		`${TANK_ANZEIGEN}.wellPump`,
	];

	function logInfo(msg) {
		log(`[smart-watering] ${msg}`, 'info');
	}

	function logWarn(msg) {
		log(`[smart-watering] ${msg}`, 'warn');
	}

	/**
	 * true = Schreibvorgang von außen (Admin/VIS), nicht vom Skript selbst
	 *
	 * @param from
	 */
	function istSkriptQuelle(from) {
		const f = String(from || '');
		return f.indexOf('system.adapter.javascript') === 0 || f.indexOf('system.adapter.smart-watering.') === 0;
	}

	function istNutzerEingabe(obj) {
		if (!obj?.state) {
			return false;
		}
		if (obj.state.ack === false) {
			return true;
		}
		const from = String(obj.state.from || '');
		if (from && !istSkriptQuelle(from)) {
			const alt = obj.oldState ? obj.oldState.val : undefined;
			const neu = obj.state.val;
			if (JSON.stringify(alt) !== JSON.stringify(neu)) {
				return true;
			}
		}
		return false;
	}

	function logDpAngelegt(id) {
		logInfo(`created: ${id}`);
	}

	function getVal(id, fallback) {
		if (!existsState(id)) {
			return fallback;
		}
		const s = getState(id);
		return s?.val !== null && s?.val !== undefined ? s.val : fallback;
	}

	/** UI/Benutzer-Schreibzugriff: ack=false oder fehlend = Benutzeraktion */
	const WOCHENTAGE_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

	function formatDatumKurzDe(ms) {
		const d = new Date(ms || Date.now());
		const pad = n => String(n).padStart(2, '0');
		const tag = WOCHENTAGE_KURZ[d.getDay()];
		const datum = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(-2)}`;
		const zeit = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
		return `${tag}, ${datum}, ${zeit}`;
	}

	function schreibeVentilAnzahl() {
		const id = `${DP_BASE}.info.valveCount`;
		const wert = Array.isArray(VENTILE) ? VENTILE.length : 0;
		if (!existsState(id)) {
			createStateSafe(id, wert, {
				name: { en: 'Configured valve count', de: 'Anzahl Ventile in der Einstellung' },
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: wert,
			});
		}
		setIntern(id, wert);
	}

	function istSmartWateringState(id) {
		return id === DP_BASE || (typeof id === 'string' && id.startsWith(`${DP_BASE}.`));
	}

	function createStateSafe(id, val, common) {
		if (existsState(id)) {
			return true;
		}
		try {
			createState(id, val, common);
			if (existsState(id)) {
				return true;
			}
		} catch {
			/* common evtl. zu komplex – Minimal-Metadaten */
		}
		try {
			const c = common || {};
			createState(id, val, {
				name: c.name || String(id).split('.').pop(),
				type: c.type || (typeof val === 'boolean' ? 'boolean' : typeof val === 'number' ? 'number' : 'string'),
				role: c.role || (typeof val === 'boolean' ? 'switch' : typeof val === 'number' ? 'value' : 'text'),
				read: c.read !== false,
				write: c.write === true,
			});
		} catch (e2) {
			logWarn(`createState ${id}: ${e2}`);
		}
		return existsState(id);
	}

	/**
	 * Datenpunkt anlegen (Fallback wenn Adapter einen DP noch nicht hat).
	 *
	 * @param id
	 * @param val
	 * @param common
	 */
	function createStateBw(id, val, common) {
		if (existsState(id)) {
			return true;
		}
		return createStateSafe(id, val, common);
	}

	function erstelleDatenpunktWennFehlt(s) {
		if (!s?.id) {
			return false;
		}
		if (existsState(s.id)) {
			return true;
		}
		try {
			createState(s.id, s.val, s.common);
		} catch (e) {
			logWarn(`createState ${s.id}: ${e}`);
		}
		if (existsState(s.id)) {
			logDpAngelegt(s.id);
			return true;
		}
		logWarn(`State not created: ${s.id}`);
		return false;
	}

	function gleicherZustand(a, b) {
		if (a === b) {
			return true;
		}
		if (typeof a === 'number' && typeof b === 'string') {
			return String(a) === b;
		}
		if (typeof b === 'number' && typeof a === 'string') {
			return String(b) === a;
		}
		const boolZeichen = x =>
			x === true ||
			x === false ||
			x === 1 ||
			x === 0 ||
			x === '1' ||
			x === '0' ||
			x === 'true' ||
			x === 'false' ||
			x === 'TRUE' ||
			x === 'FALSE';
		if ((typeof a === 'boolean' || typeof b === 'boolean') && boolZeichen(a) && boolZeichen(b)) {
			return alsBool(a, false) === alsBool(b, false);
		}
		return false;
	}

	function setIntern(id, val) {
		if (!existsState(id)) {
			const def = EIGENE_STATES.find(s => s.id === id);
			if (def) {
				erstelleDatenpunktWennFehlt({ id, val, common: def.common });
			}
			if (!existsState(id)) {
				logWarn(`setIntern: State missing: ${id}`);
				return;
			}
		}
		try {
			const cur = getState(id);
			if (cur && cur.ack === true && gleicherZustand(cur.val, val)) {
				return;
			}
			setState(id, val, true);
		} catch (e) {
			logWarn(`setIntern setState ${id}: ${e}`);
		}
	}

	function konvertiereHardwareWert(id, val) {
		if (typeof getObject !== 'function') {
			return val;
		}
		const obj = getObject(id);
		const typ = String(obj?.common?.type || '').toLowerCase();
		if (typ !== 'string' && typ !== 'text') {
			return val;
		}
		const an = alsBool(val, false);
		const states = obj?.common?.states;
		if (states && typeof states === 'object') {
			const keys = Object.keys(states);
			for (let i = 0; i < keys.length; i++) {
				if (an && alsBool(keys[i], false)) {
					return keys[i];
				}
			}
			for (let i = 0; i < keys.length; i++) {
				if (!an && !alsBool(keys[i], true)) {
					return keys[i];
				}
			}
		}
		return an ? 'true' : 'false';
	}

	function setHardware(id, val) {
		const hw = String(id || '').trim();
		if (!hw) {
			return false;
		}
		try {
			const ziel = konvertiereHardwareWert(hw, val);
			if (existsState(hw)) {
				const cur = getState(hw);
				if (cur && String(cur.val) === String(ziel)) {
					return true;
				}
			}
			hardwareEigenBis[hw] = Date.now() + HARDWARE_EIGEN_MS;
			setState(hw, ziel, false);
			return true;
		} catch (err) {
			logWarn(`Hardware setState failed (${hw}): ${err}`);
			return false;
		}
	}

	function istEigenesHardwareEcho(id) {
		const bis = hardwareEigenBis[String(id || '').trim()] || 0;
		return bis > Date.now();
	}

	function istZeitsteuerungAktiv() {
		return alsBool(getVal(DP.zeitsteuerung, false), false);
	}

	function istWetterAutomatikGesperrt() {
		return alsBool(getVal(DP.wetterdatenSchwelleUeberschritten, false), false);
	}

	function alsBool(val, fallback) {
		if (
			val === true ||
			val === 1 ||
			val === '1' ||
			val === 'true' ||
			val === 'TRUE' ||
			val === 'on' ||
			val === 'ON' ||
			val === 'Ein' ||
			val === 'Ja'
		) {
			return true;
		}
		if (
			val === false ||
			val === 0 ||
			val === '0' ||
			val === 'false' ||
			val === 'FALSE' ||
			val === 'off' ||
			val === 'OFF' ||
			val === 'Aus' ||
			val === 'Nein'
		) {
			return false;
		}
		return fallback;
	}

	/**
	 * Taster-Auslösung (boolean button oder Adapter-String-Typ mit z. B. „Start“).
	 *
	 * @param val
	 */
	function istTasterAusloeser(val) {
		if (val === false || val === null || val === undefined || val === '' || val === 0 || val === '0') {
			return false;
		}
		return alsBool(val, true);
	}

	function tasterRuhewert(id) {
		if (typeof getObject === 'function' && existsState(id)) {
			const typ = String(getObject(id)?.common?.type || '').toLowerCase();
			if (typ === 'string') {
				return '';
			}
		}
		return false;
	}

	function quittiereTaster(id) {
		if (!existsState(id)) {
			return;
		}
		setState(id, tasterRuhewert(id), true);
	}

	function behandleSchleifenTasterEvent(obj, callback) {
		if (!istNutzerEingabe(obj)) {
			return;
		}
		if (!istTasterAusloeser(obj.state.val)) {
			return;
		}
		quittiereTaster(obj.id);
		if (typeof callback === 'function') {
			callback();
		}
	}

	/**
	 * threshold.comparison: false=untere, true=obere Grenze (auch ioBroker-Label-Texte)
	 *
	 * @param val
	 * @param fallbackOben
	 */
	function parseVergleichObereSchwelle(val, fallbackOben) {
		const s = String(val ?? '')
			.trim()
			.toLowerCase();
		if (s === 'untere schwelle' || s === 'lower' || s === 'unten') {
			return false;
		}
		if (s === 'obere schwelle' || s === 'obere' || s === 'oben') {
			return true;
		}
		return alsBool(val, fallbackOben);
	}

	function schaltzeitFeldId(nr, feld) {
		return `${STEUERUNG_BASE}.timer.schedule${nr}.${ZS_FELD_NAMEN[feld] || feld}`;
	}

	function schaltzeitNummern() {
		const liste = [];
		for (let nr = 1; nr <= 32; nr += 1) {
			if (existsState(schaltzeitFeldId(nr, 'time'))) {
				liste.push(nr);
			}
		}
		return liste;
	}

	function leseSchaltzeitFest(nr) {
		const id = schaltzeitFeldId(nr, 'time');
		const fallback = '';
		const s = String(getVal(id, fallback) || fallback).trim();
		const m = s.match(/^(\d{1,2}):(\d{2})$/);
		if (!m) {
			const fb = fallback.split(':');
			return { h: parseInt(fb[0], 10), min: parseInt(fb[1], 10) };
		}
		return {
			h: Math.max(0, Math.min(23, parseInt(m[1], 10))),
			min: Math.max(0, Math.min(59, parseInt(m[2], 10))),
		};
	}

	function istSchaltzeitAstro(nr) {
		const id = schaltzeitFeldId(nr, 'Astro');
		return alsBool(getVal(id, false), false);
	}

	function blockiereFesteZeitWennAstro(nr, zeitId, neuerWert) {
		if (!istSchaltzeitAstro(nr)) {
			return false;
		}
		const s = String(neuerWert ?? '').trim();
		if (s === '--:--' || s === '' || neuerWert === true || neuerWert === false || s === 'true' || s === 'false') {
			return false;
		}
		const alt = getVal(zeitId, neuerWert);
		if (String(alt) !== String(neuerWert)) {
			logInfo(`Schedule ${nr}: fixed time ignored (Astro active) – using schedule${nr}Display`);
		}
		setState(zeitId, alt, true);
		return true;
	}

	function formatLetzteAusloesung(ms) {
		const d = new Date(ms || Date.now());
		const pad = n => String(n).padStart(2, '0');
		return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
	}

	function markiereZeitschaltuhrAusgeloest(nr) {
		const jetzt = Date.now();
		setIntern(DP.zsAusgeloest, true);
		setIntern(DP.zsLetzteAusloesung, formatLetzteAusloesung(jetzt));
		if (zeitschaltuhrAusgeloestTimer) {
			merkeClearTimeout(zeitschaltuhrAusgeloestTimer);
		}
		zeitschaltuhrAusgeloestTimer = merkeTimeout(() => {
			setIntern(DP.zsAusgeloest, false);
			zeitschaltuhrAusgeloestTimer = null;
		}, 5000);
		logInfo(`Timer triggered: Schedule ${nr} (${istSchaltzeitAstro(nr) ? 'Astro' : 'fest'})`);
	}

	function leseAstroTyp(nr) {
		const id = schaltzeitFeldId(nr, 'astroType');
		const def = nr === 1 ? 'sunrise' : 'sunset';
		const typ = String(getVal(id, def) || def).trim();
		return ASTRO_TYPEN.includes(typ) ? typ : def;
	}

	function leseAstroOffset(nr) {
		const id = schaltzeitFeldId(nr, 'AstroOffset');
		const n = parseInt(getVal(id, 0), 10);
		return isNaN(n) ? 0 : Math.max(-180, Math.min(180, n));
	}

	function parseKoordinate(wert) {
		if (wert === null || wert === undefined || wert === '') {
			return NaN;
		}
		return parseFloat(String(wert).replace(',', '.'));
	}

	function leseAstroKoordinaten() {
		const inst = typeof globalThis.instance !== 'undefined' ? globalThis.instance : 0;
		const kandidaten = [];

		try {
			const jsa = getObject(`system.adapter.javascript.${inst}`);
			if (jsa?.native) {
				kandidaten.push({
					lat: parseKoordinate(jsa.native.latitude),
					lon: parseKoordinate(jsa.native.longitude),
					quelle: `JavaScript.${inst}`,
				});
			}
		} catch {
			/* ignore */
		}

		try {
			const sysc = getObject('system.config');
			if (sysc?.common) {
				kandidaten.push({
					lat: parseKoordinate(sysc.common.latitude),
					lon: parseKoordinate(sysc.common.longitude),
					quelle: 'Systemeinstellungen',
				});
			}
		} catch {
			/* ignore */
		}

		for (const k of kandidaten) {
			if (!isNaN(k.lat) && !isNaN(k.lon)) {
				return k;
			}
		}
		return null;
	}

	function leseAstroKoordinatenInfo() {
		const k = leseAstroKoordinaten();
		if (k) {
			return `${k.lat}°, ${k.lon}° (${k.quelle})`;
		}
		return 'Coordinates missing – configure the JavaScript adapter or system latitude/longitude';
	}

	function istGueltigesAstroDatum(d) {
		return d instanceof Date && !isNaN(d.getTime());
	}

	function wendeAstroOffsetAn(datum, offsetMin) {
		const d = new Date(datum);
		if (offsetMin) {
			d.setMinutes(d.getMinutes() + offsetMin);
		}
		return d;
	}

	function berechneAstroZeitInline(typ, tag, offset) {
		const koord = leseAstroKoordinaten();
		if (!koord) {
			return null;
		}
		try {
			const datum = new Date(tag);
			datum.setHours(12, 0, 0, 0);
			const times = INLINE_SUNCALC.getTimes(datum, koord.lat, koord.lon);
			const basis = times[typ];
			if (!istGueltigesAstroDatum(basis)) {
				logWarn(`Astro "${typ}" unavailable on ${datum.toLocaleDateString('de-DE')}`);
				return null;
			}
			return wendeAstroOffsetAn(basis, offset);
		} catch (e) {
			logWarn(`Inline-Astro ${typ}: ${e}`);
			return null;
		}
	}

	function berechneAstroZeitMitGetAstroDate(typ, tag, offset) {
		if (typeof getAstroDate !== 'function') {
			return null;
		}
		const datum = new Date(tag);
		datum.setHours(12, 0, 0, 0);
		const versuche = [
			[() => getAstroDate(typ, datum, offset), false],
			[() => getAstroDate({ astro: typ, date: datum, shift: offset }), false],
			[() => getAstroDate(typ, datum), true],
			[() => getAstroDate({ astro: typ, date: datum }), true],
		];
		for (const [fn, manuellOffset] of versuche) {
			try {
				const d = fn();
				if (!istGueltigesAstroDatum(d)) {
					continue;
				}
				return manuellOffset ? wendeAstroOffsetAn(d, offset) : d;
			} catch {
				/* nächster Versuch */
			}
		}
		return null;
	}

	function berechneAstroZeitMitSuncalc(typ, tag, offset) {
		const koord = leseAstroKoordinaten();
		if (!koord) {
			return null;
		}
		let SunCalc;
		try {
			SunCalc = require('suncalc');
		} catch {
			return null;
		}
		try {
			const datum = new Date(tag);
			datum.setHours(12, 0, 0, 0);
			const times = SunCalc.getTimes(datum, koord.lat, koord.lon);
			const basis = times[typ];
			if (!istGueltigesAstroDatum(basis)) {
				return null;
			}
			return wendeAstroOffsetAn(basis, offset);
		} catch {
			return null;
		}
	}

	function berechneAstroZeit(nr, basisDatum) {
		const typ = leseAstroTyp(nr);
		const offset = leseAstroOffset(nr);
		const tag = new Date(basisDatum);

		let d = berechneAstroZeitInline(typ, tag, offset);
		if (istGueltigesAstroDatum(d)) {
			return d;
		}

		d = berechneAstroZeitMitGetAstroDate(typ, tag, offset);
		if (istGueltigesAstroDatum(d)) {
			return d;
		}

		d = berechneAstroZeitMitSuncalc(typ, tag, offset);
		if (istGueltigesAstroDatum(d)) {
			return d;
		}

		logWarn(`Astro Schedule ${nr}: ${typ}, Offset ${offset} – no calculation possible`);
		return null;
	}

	function leseSchaltzeitFuerTag(nr, basisDatum) {
		const tag = new Date(basisDatum);
		tag.setHours(0, 0, 0, 0);

		if (istSchaltzeitAstro(nr)) {
			const astroDate = berechneAstroZeit(nr, tag);
			if (astroDate) {
				return {
					nr,
					h: astroDate.getHours(),
					min: astroDate.getMinutes(),
					ms: astroDate.getTime(),
					astro: true,
				};
			}
			logWarn(`Astro Schedule ${nr} missing (${leseAstroKoordinatenInfo()}) – fixed-time fallback`);
		}

		const fest = leseSchaltzeitFest(nr);
		const d = datumMitZeit(tag, fest.h, fest.min);
		return { nr, h: fest.h, min: fest.min, ms: d.getTime(), astro: false };
	}

	function uhrzeitKurz(d) {
		const pad = n => String(n).padStart(2, '0');
		return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	function naechsteZeitFuerSchaltzeit(nr, ab) {
		if (!istSchaltzeitAktiv(nr)) {
			return null;
		}
		const start = new Date(ab || Date.now());
		for (let offset = 0; offset < 14; offset += 1) {
			const tag = new Date(start);
			tag.setDate(tag.getDate() + offset);
			if (!istSchaltzeitTagErlaubt(nr, tag.getDay())) {
				continue;
			}
			const z = leseSchaltzeitFuerTag(nr, tag);
			if (z && z.ms > start.getTime()) {
				return new Date(z.ms);
			}
		}
		return null;
	}

	function formatSchaltzeitAnzeige(nr, basisDatum) {
		const naechste = naechsteZeitFuerSchaltzeit(nr, basisDatum || Date.now());
		if (!naechste) {
			return '–';
		}
		const zeit = uhrzeitKurz(naechste);
		const jetzt = new Date();
		const heute =
			naechste.getFullYear() === jetzt.getFullYear() &&
			naechste.getMonth() === jetzt.getMonth() &&
			naechste.getDate() === jetzt.getDate();
		if (heute) {
			return zeit;
		}
		const pad = n => String(n).padStart(2, '0');
		return `${pad(naechste.getDate())}.${pad(naechste.getMonth() + 1)}. ${zeit}`;
	}

	function schaltzeitZeitDpId(nr) {
		return schaltzeitFeldId(nr, 'time');
	}

	function schaltzeitAnzeigeDpId(nr) {
		return schaltzeitFeldId(nr, 'display');
	}

	function schaltzeitSlotExistiert(nr) {
		return existsState(schaltzeitZeitDpId(nr));
	}

	function entferneVerwaisteSchaltzeitAnzeige(nr) {
		const anzeigeId = schaltzeitAnzeigeDpId(nr);
		if (typeof deleteState !== 'function' || !existsState(anzeigeId) || schaltzeitSlotExistiert(nr)) {
			return;
		}
		try {
			deleteState(anzeigeId);
		} catch (e) {
			logWarn(`deleteState ${anzeigeId}: ${e}`);
		}
	}

	function aktualisiereSchaltzeitAnzeige(nr, basisDatum) {
		entferneVerwaisteSchaltzeitAnzeige(nr);
		if (!schaltzeitSlotExistiert(nr)) {
			return;
		}
		setIntern(schaltzeitAnzeigeDpId(nr), formatSchaltzeitAnzeige(nr, basisDatum));
	}

	function schreibeSonnenzeiten(tag) {
		const uhr = datum => (datum ? datum.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–');
		setIntern(`${WETTERDATEN_MESSWERTE}.sunrise`, uhr(berechneAstroZeitInline('sunrise', tag, 0)));
		setIntern(`${WETTERDATEN_MESSWERTE}.sunset`, uhr(berechneAstroZeitInline('sunset', tag, 0)));
	}

	function aktualisiereSchaltzeitAnzeigen() {
		const heute = new Date();
		schaltzeitNummern().forEach(nr => aktualisiereSchaltzeitAnzeige(nr, heute));
		schreibeSonnenzeiten(heute);
	}

	function defaultWochentagAktiv(dayIndex) {
		return dayIndex >= 1 && dayIndex <= 5;
	}

	function schaltzeitTagDpId(nr, dayIndex) {
		const tag = ZS_WOCHENTAG.find(t => t.dow === dayIndex);
		if (!tag) {
			return '';
		}
		return schaltzeitFeldId(nr, tag.suffix);
	}

	function legacyGlobalTagDpId(dayIndex) {
		const tag = ZS_WOCHENTAG.find(t => t.dow === dayIndex);
		if (!tag) {
			return '';
		}
		return `${STEUERUNG_BASE}.timer.${tag.suffix}`;
	}

	function istSchaltzeitWochentagAktiv(nr, dayIndex) {
		const def = defaultWochentagAktiv(dayIndex);
		const id = schaltzeitTagDpId(nr, dayIndex);
		if (id && existsState(id)) {
			return alsBool(getVal(id, def), def);
		}
		const legacyId = legacyGlobalTagDpId(dayIndex);
		if (legacyId && existsState(legacyId)) {
			return alsBool(getVal(legacyId, def), def);
		}
		return def;
	}

	function istFeiertagKalenderAktiv() {
		const kalId = String(getVal(DP.zsFeiertagKalender, '') || '').trim();
		if (!kalId || typeof getState !== 'function' || !existsState(kalId)) {
			return false;
		}
		const v = getVal(kalId, false);
		if (typeof v === 'boolean') {
			return v;
		}
		if (typeof v === 'number') {
			return v !== 0;
		}
		const s = String(v || '').trim();
		if (!s || s === '–' || s === '-') {
			return false;
		}
		const lower = s.toLowerCase();
		if (lower === 'true' || lower === '1' || lower === 'feiertag' || lower === 'holiday') {
			return true;
		}
		if (lower === 'false' || lower === '0') {
			return false;
		}
		if (/\.name$/i.test(kalId) || /\.datum$/i.test(kalId)) {
			return true;
		}
		return false;
	}

	function istSchaltzeitWeFeiertagAktiv(nr) {
		const id = schaltzeitFeldId(nr, 'weekendHoliday');
		if (!existsState(id)) {
			return false;
		}
		return alsBool(getVal(id, false), false);
	}

	function istSchaltzeitTagErlaubt(nr, dayIndex) {
		if (istSchaltzeitWochentagAktiv(nr, dayIndex)) {
			return true;
		}
		if (!istSchaltzeitWeFeiertagAktiv(nr)) {
			return false;
		}
		if (dayIndex === 0 || dayIndex === 6) {
			return true;
		}
		return istFeiertagKalenderAktiv();
	}

	function istSchaltzeitAktiv(nr) {
		if (!schaltzeitSlotExistiert(nr)) {
			return false;
		}
		const id = schaltzeitFeldId(nr, 'active');
		if (!existsState(id)) {
			return true;
		}
		const s = getState(id);
		if (!s || s.val === null || s.val === undefined) {
			return true;
		}
		return alsBool(s.val, true);
	}

	function leseAktiveSchaltzeitenFuerTag(basisDatum) {
		const dayIndex = basisDatum.getDay();
		const liste = [];
		schaltzeitNummern().forEach(nr => {
			if (istSchaltzeitAktiv(nr) && istSchaltzeitTagErlaubt(nr, dayIndex)) {
				liste.push(leseSchaltzeitFuerTag(nr, basisDatum));
			}
		});
		liste.sort((a, b) => a.ms - b.ms);
		return liste;
	}

	function hatAktiveSchaltzeit() {
		return schaltzeitNummern().some(nr => istSchaltzeitAktiv(nr));
	}

	function hatAktivenBewaesserungstag() {
		return schaltzeitNummern().some(
			nr => istSchaltzeitAktiv(nr) && ZS_WOCHENTAG.some(t => istSchaltzeitTagErlaubt(nr, t.dow)),
		);
	}

	function datumMitZeit(basis, h, min) {
		const d = new Date(basis);
		d.setHours(h, min, 0, 0);
		return d;
	}

	function berechneNaechsteGeplanteSchaltzeit(abMs) {
		if (!hatAktivenBewaesserungstag() || !hatAktiveSchaltzeit()) {
			return null;
		}

		const start = new Date(abMs || Date.now());

		for (let offset = 0; offset < 14; offset++) {
			const tag = new Date(start);
			tag.setDate(tag.getDate() + offset);

			for (const z of leseAktiveSchaltzeitenFuerTag(tag)) {
				if (z.ms > start.getTime()) {
					return { zeit: new Date(z.ms), nr: z.nr, astro: !!z.astro };
				}
			}
		}
		return null;
	}

	function berechneNaechsteSchaltzeit(abMs) {
		if (!istZeitsteuerungAktiv()) {
			return null;
		}
		return berechneNaechsteGeplanteSchaltzeit(abMs);
	}

	function berechneNaechsteBewaesserung(abMs) {
		const naechste = berechneNaechsteSchaltzeit(abMs);
		return naechste ? naechste.zeit : null;
	}

	function formatNaechsteBewaesserung(d) {
		const zeit = uhrzeitKurz(d);
		const jetzt = new Date();
		const heute =
			d.getFullYear() === jetzt.getFullYear() &&
			d.getMonth() === jetzt.getMonth() &&
			d.getDate() === jetzt.getDate();
		if (heute) {
			return `Nächster Autostart ${zeit} Uhr`;
		}
		const pad = n => String(n).padStart(2, '0');
		return `Nächster Autostart ${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ${zeit} Uhr`;
	}

	function pauseSperrtext() {
		const von = pauseKurz(getVal(PAUSE_VON, ''));
		const bis = pauseKurz(getVal(PAUSE_BIS, ''));
		if (von && bis) {
			return `Winterpause von ${von} bis ${bis} – keine Bewässerung`;
		}
		if (bis) {
			return `Winterpause bis ${bis} – keine Bewässerung`;
		}
		return 'Winterpause – keine Bewässerung';
	}

	function planStatusBeiAutomatik(aktiv) {
		if (!aktiv) {
			return '';
		}
		if (!hatAktivenBewaesserungstag()) {
			return 'Kein Bewässerungstag gewählt';
		}
		if (!hatAktiveSchaltzeit()) {
			return 'Keine Schaltzeit aktiv';
		}
		const naechste = berechneNaechsteGeplanteSchaltzeit(Date.now());
		if (!naechste) {
			return 'Keine Schaltzeit geplant';
		}
		const text = formatNaechsteBewaesserung(naechste.zeit);
		merkeNaechstenStartFuerNachricht(text);
		return text;
	}

	function aktualisiereStatusNaechsteBewaesserung(aktivOverride) {
		const aktiv = typeof aktivOverride === 'boolean' ? aktivOverride : istZeitsteuerungAktiv();
		const plan = planStatusBeiAutomatik(aktiv);
		if (istAnlagenNachtruheAktiv()) {
			const teile = [nachtruheSperrtext()];
			if (bewaesserungPauseWirkt(new Date())) {
				teile.push(pauseSperrtext());
			}
			if (plan) {
				teile.push(plan);
			}
			setIntern(DP.status, teile.join(' · '));
			setIntern(DP.zeitmodus, 0);
			return;
		}
		if (bewaesserungPauseWirkt(new Date())) {
			const teile = [pauseSperrtext()];
			if (plan) {
				teile.push(plan);
			}
			setIntern(DP.status, teile.join(' · '));
			setIntern(DP.zeitmodus, 0);
			return;
		}
		if (!hatAktivenBewaesserungstag()) {
			setIntern(DP.status, aktiv ? 'Kein Bewässerungstag gewählt' : 'Zeitsteuerung aus');
			setIntern(DP.zeitmodus, 0);
			return;
		}
		if (!hatAktiveSchaltzeit()) {
			setIntern(DP.status, aktiv ? 'Keine Schaltzeit aktiv' : 'Zeitsteuerung aus');
			setIntern(DP.zeitmodus, 0);
			return;
		}
		const naechste = berechneNaechsteGeplanteSchaltzeit(Date.now());
		if (!naechste) {
			setIntern(DP.status, aktiv ? 'Keine Schaltzeit geplant' : 'Zeitsteuerung aus');
			setIntern(DP.zeitmodus, 0);
			return;
		}
		setIntern(DP.status, formatNaechsteBewaesserung(naechste.zeit));
		setIntern(DP.zeitmodus, aktiv && naechste.astro ? 1 : 0);
		merkeNaechstenStartFuerNachricht(formatNaechsteBewaesserung(naechste.zeit));
	}

	// ─── ZEITSCHALTUHR ───────────────────────────────────────────────────────────
	// Prüfung jede Minute (Scheduler). Auslösung nur wenn RegelAktiv/Schleife.active = true.

	function spiegleZeitsteuerungAusSchleife() {
		const ein = istSchleifenModusEin();
		if (!existsState(DP.zeitsteuerung)) {
			return ein;
		}
		if (istZeitsteuerungAktiv() === ein) {
			return ein;
		}
		setState(DP.zeitsteuerung, ein, true);
		logInfo(`scheduleEnabled → ${ein ? 'On' : 'Off'} (mirror loopControl.active)`);
		return ein;
	}

	const PAUSE_AKTIV = `${DP_BASE}.control.pause.active`;
	const PAUSE_VON = `${DP_BASE}.control.pause.from`;
	const PAUSE_BIS = `${DP_BASE}.control.pause.to`;

	function pauseMonatTag(val) {
		const m = String(val || '')
			.trim()
			.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/);
		if (!m) {
			return null;
		}
		const tag = parseInt(m[1], 10);
		const monat = parseInt(m[2], 10);
		if (monat < 1 || monat > 12 || tag < 1 || tag > 31) {
			return null;
		}
		return { tag, monat, code: monat * 100 + tag };
	}

	function pauseKurz(val) {
		const mt = pauseMonatTag(val);
		if (!mt) {
			return '';
		}
		const pad = n => String(n).padStart(2, '0');
		return `${pad(mt.tag)}.${pad(mt.monat)}`;
	}

	function pauseFensterTrifft(now) {
		const von = pauseMonatTag(getVal(PAUSE_VON, ''));
		const bis = pauseMonatTag(getVal(PAUSE_BIS, ''));
		if (!von || !bis) {
			return false;
		}
		const heute = (now.getMonth() + 1) * 100 + now.getDate();
		if (von.code <= bis.code) {
			return heute >= von.code && heute <= bis.code;
		}
		return heute >= von.code || heute <= bis.code;
	}

	let saisonModusZuletzt = '';

	function aktualisiereSaisonModus(now) {
		const an = alsBool(getVal(PAUSE_AKTIV, false), false);
		const winter = an && pauseFensterTrifft(now);
		setIntern(`${DP_BASE}.control.season.summer`, !winter);
		const modus = !an ? 'aus' : winter ? 'winter' : 'sommer';
		if (modus === saisonModusZuletzt) {
			return;
		}
		saisonModusZuletzt = modus;
		if (modus === 'winter') {
			logInfo(`Winter mode until ${pauseKurz(getVal(PAUSE_BIS, ''))}, no watering`);
		} else if (modus === 'sommer') {
			logInfo('totalr mode, time control running');
		}
	}

	function bewaesserungPauseWirkt(now) {
		if (!alsBool(getVal(PAUSE_AKTIV, false), false)) {
			return false;
		}
		return pauseFensterTrifft(now);
	}

	function istZeitraumStoppAktiv() {
		return bewaesserungPauseWirkt(new Date());
	}

	function aktualisiereSymboleWegenZeitraum() {
		for (let nr = 1; nr <= 32; nr += 1) {
			aktualisiereVentilSymbolByNr(nr);
		}
	}

	function startBewaesserungPauseEvents() {
		on({ id: [PAUSE_AKTIV, PAUSE_VON, PAUSE_BIS], change: 'any' }, () => aktualisiereSymboleWegenZeitraum());
		on({ id: PAUSE_AKTIV, change: 'any' }, obj => {
			if (!obj?.state) {
				return;
			}
			const ein = alsBool(obj.state.val, false);
			const jetzt = new Date();
			const vorher = saisonModusZuletzt;
			aktualisiereSaisonModus(jetzt);
			const geaendert = saisonModusZuletzt !== vorher;
			if (obj.state.ack !== false && !geaendert) {
				return;
			}
			if (!ein) {
				logInfo('Winter pause off – time control follows schedule');
				aktualisiereStatusNaechsteBewaesserung();
				return;
			}
			if (obj.state.ack !== false) {
				return;
			}
			if (pauseFensterTrifft(jetzt)) {
				if (istSchleifeLaeuft()) {
					stopSchleifeMitVentilen('Winterpause');
				}
				setIntern(DP.status, pauseSperrtext());
				logInfo(`Winter mode until ${pauseKurz(getVal(PAUSE_BIS, ''))}`);
				return;
			}
			logInfo('Winter pause switched off, summer mode active');
			aktualisiereStatusNaechsteBewaesserung();
		});
	}

	function pruefeZeitschaltuhr() {
		const ein = spiegleZeitsteuerungAusSchleife();
		aktualisiereSchaltzeitAnzeigen();
		if (istAnlagenNachtruheAktiv()) {
			sperreVentileWegenNachtruhe('Nachtruhe');
			return;
		}
		aktualisiereStatusNaechsteBewaesserung(ein);
		const now = new Date();
		aktualisiereSaisonModus(now);
		if (bewaesserungPauseWirkt(now) && istSchleifeLaeuft()) {
			stopSchleifeMitVentilen('Winterpause');
		}
		aktualisiereSymboleWegenZeitraum();
		if (!ein) {
			return;
		}
		const dayIndex = now.getDay();

		let slot = null;
		let nrTreffer = 0;
		const schaltzeiten = schaltzeitNummern();
		for (let si = 0; si < schaltzeiten.length; si += 1) {
			const nr = schaltzeiten[si];
			if (!istSchaltzeitAktiv(nr) || !istSchaltzeitTagErlaubt(nr, dayIndex)) {
				continue;
			}
			const z = leseSchaltzeitFuerTag(nr, now);
			if (!z || now.getHours() !== z.h || now.getMinutes() !== z.min) {
				continue;
			}
			slot = `S${nr}`;
			nrTreffer = nr;
			break;
		}
		if (!slot) {
			return;
		}

		if (bewaesserungPauseWirkt(now)) {
			setIntern(DP.status, pauseSperrtext());
			logInfo(`Timer: ${pauseSperrtext()}`);
			return;
		}

		const pad = n => String(n).padStart(2, '0');
		const merker = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}:${pad(now.getMinutes())}-${slot}`;
		if (merker === zeitschaltuhrZuletzt) {
			return;
		}
		zeitschaltuhrZuletzt = merker;

		markiereZeitschaltuhrAusgeloest(nrTreffer);

		starteZeitventile(slot);
	}

	function starteZeitventile(slot) {
		if (istSchleifeLaeuft()) {
			stopSchleifeMitVentilen('timer');
		}
		if (startSchleife('timer')) {
			logInfo(`Timer ${slot}: valves run sequentially`);
			return 1;
		}
		logWarn(`Timer ${slot}: Loop not started`);
		return 0;
	}

	// ─── SCHLEIFEN-STEUERUNG ─────────────────────────────────────────────────────
	// Ventile nacheinander; Start über Zeitschaltuhr oder ManuellStart.
	// Voraussetzung pro Ventil: config.enabled=true, SchwelleSperre=false.

	function leseSchleifeVentilDp(nr) {
		const key = `schleifevalve${nr}`;
		return DP[key] || `${SCHLEIFE_BASE}.valve${nr}`;
	}

	function findeVentilZuNr(nr) {
		for (let i = 0; i < VENTILE.length; i++) {
			if (VENTILE[i].nr === nr) {
				return VENTILE[i];
			}
		}
		return null;
	}

	function setzeVentilAktiviertParallel(v, wert) {
		const an = alsBool(wert, false);
		if (ventilAktiviertSyncGuard) {
			return an;
		}
		ventilAktiviertSyncGuard = true;
		try {
			const schleifeId = leseSchleifeVentilDp(v.nr);
			if (existsState(v.dp.aktiviert) && alsBool(getVal(v.dp.aktiviert, true), true) !== an) {
				setIntern(v.dp.aktiviert, an);
			}
			if (schleifeId && existsState(schleifeId) && alsBool(getVal(schleifeId, true), true) !== an) {
				setIntern(schleifeId, an);
			}
		} finally {
			ventilAktiviertSyncGuard = false;
		}
		return an;
	}

	function syncAlleVentilAktiviertParallel() {
		for (const v of VENTILE) {
			const schleifeId = leseSchleifeVentilDp(v.nr);
			let ziel = false;
			if (existsState(v.dp.ausAn)) {
				// Nach dem Fail-Safe-Start ist Aus/An aus. Die alte Schleifenanzeige darf
				// dabei nicht eingeschaltet bleiben und schon gar keinen Lauf auslösen.
				ziel = leseVentilAusAnSchalter(v);
			} else if (existsState(schleifeId)) {
				ziel = alsBool(getVal(schleifeId, false), false);
			} else if (existsState(v.dp.aktiviert)) {
				ziel = alsBool(getVal(v.dp.aktiviert, false), false);
			}
			setzeVentilAktiviertParallel(v, ziel);
		}
		logInfo(`Valve switches: loopControl.valve1..${VENTIL_ANZAHL} ↔ valveNOffOn synchronized`);
	}

	function setzeSchleifenUndVentileStartwerte() {
		if (existsState(DP.schleifeLaeuft)) {
			setIntern(DP.schleifeLaeuft, false);
		}
		if (existsState(DP.schleifeAktuellesVentil)) {
			setIntern(DP.schleifeAktuellesVentil, 0);
		}
		if (existsState(DP.schleifeStatus)) {
			setIntern(DP.schleifeStatus, 'Bereit');
		}
		if (existsState(DP.schleifeManuellStart)) {
			setIntern(DP.schleifeManuellStart, tasterRuhewert(DP.schleifeManuellStart));
		}
		if (existsState(DP.schleifeManuellStopp)) {
			setIntern(DP.schleifeManuellStopp, tasterRuhewert(DP.schleifeManuellStopp));
		}
		if (existsState(DP.schleifePauseEin)) {
			setIntern(DP.schleifePauseEin, tasterRuhewert(DP.schleifePauseEin));
		}
		if (existsState(DP.schleifePauseAus)) {
			setIntern(DP.schleifePauseAus, tasterRuhewert(DP.schleifePauseAus));
		}
		for (const v of VENTILE) {
			if (existsState(v.dp.schwelleSperre)) {
				setIntern(v.dp.schwelleSperre, false);
			}
			if (existsState(v.dp.ausAn) && alsBool(getVal(v.dp.ausAn, false), false)) {
				logInfo(`Fail-Safe: Valve ${v.nr} switch was still on`);
				setIntern(v.dp.ausAn, false);
			} else if (existsState(v.dp.ausAn)) {
				setIntern(v.dp.ausAn, false);
			}
			if (existsState(v.dp.pause)) {
				setIntern(v.dp.pause, false);
			}
		}
		schleifeLauf.aktiv = false;
		schleifeLauf.stopAngefordert = false;
		schleifeLauf.manuellGestartet = false;
		schleifeLauf.queue = [];
		schleifeLauf.index = 0;
		schleifeLauf.ignoriert = new Set();
		schleifeLauf.ausAnEin = new Set();
		schleifeLauf.manuellPauseSync = false;
		schleifeLauf.manuellPausiertNr = 0;
		schleifeLauf.startGrund = '';
		loescheParallelGruppe();
		schleifeLauf.letzteNr = 0;
		if (schleifeLauf.pauseTimer) {
			merkeClearTimeout(schleifeLauf.pauseTimer);
			schleifeLauf.pauseTimer = null;
		}
		logInfo('Initial state: running loop reset; time control remains as configured');
		aktualisiereSchleifenModusHinweis();
	}

	function istSchleifenModusEin() {
		return alsBool(getVal(DP.schleifeAktiv, false), false);
	}

	function istSchleifeLaeuft() {
		return schleifeLauf.aktiv === true;
	}

	function schleifeHatLaufendenZyklus() {
		if (!istSchleifeLaeuft()) {
			return false;
		}
		if (schleifeLauf.pauseTimer) {
			return true;
		}
		const nrs = parallelGruppeNrs();
		for (let i = 0; i < nrs.length; i += 1) {
			const m = findeVentilZuNr(nrs[i]);
			if (m && ventilZyklusLaeuft(m)) {
				return true;
			}
		}
		const aktuell = schleifeLauf.queue[schleifeLauf.index];
		if (!aktuell) {
			return false;
		}
		if (ventilZyklusLaeuft(aktuell)) {
			return true;
		}
		if (istVentilPausiert(aktuell) || istZustandPause(aktuell) || aktuell.lauf.pauseGespeichert) {
			return true;
		}
		return false;
	}

	function leseSchleifeAktuellesVentilNr() {
		return parseInt(getVal(DP.schleifeAktuellesVentil, 0), 10) || 0;
	}

	function istVentilInSchleifeAktiv(nr) {
		return alsBool(getVal(leseSchleifeVentilDp(nr), true), true);
	}

	function zeitsteuerungDarfTrotzManuellSperre() {
		return (istZeitsteuerungAktiv() || istSchleifenModusEin()) && !schleifeLauf.manuellGestartet;
	}

	function istVentilSchwelleGesperrt(v) {
		return istSchwelleSperreAktiv(v);
	}

	function leseWiederholungenAktuelDp(v) {
		return parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
	}

	function istVentilSchleifeErledigt(v) {
		return leseWiederholungenAktuelDp(v) <= 0;
	}

	function schleifeSetzeWiederholungenZumStart(liste) {
		for (const v of liste) {
			if (istVentilAblaufGesperrt(v)) {
				continue;
			}
			if (!leseHardwareZiel(v)) {
				continue;
			}
			if (istVentilSchwelleGesperrt(v)) {
				continue;
			}
			startWiederholungenLauf(v);
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			setIntern(v.dp.pause, false);
			schleifeLauf.ignoriert.delete(v.nr);
		}
	}

	function hardwareZielBelegtVon(v) {
		const hw = leseHardwareZiel(v);
		if (!hw) {
			return null;
		}
		for (let i = 0; i < VENTILE.length; i++) {
			const anderer = VENTILE[i];
			if (!anderer || anderer.nr >= v.nr) {
				continue;
			}
			if (leseHardwareZiel(anderer) === hw) {
				return anderer;
			}
		}
		return null;
	}

	function wasserArtVon(v) {
		const art = String(getVal(v && v.dp && v.dp.wasserArt, 'tank') || 'tank').trim();
		return art === 'analog' ? 'analog' : 'tank';
	}

	function istSchwelleWasserAktiv(v) {
		return !!(v && v.dp && v.dp.shwWasserAktiv && alsBool(getVal(v.dp.shwWasserAktiv, false), false));
	}

	function wasserUeberspringGrund(v) {
		if (!istSchwelleWasserAktiv(v) || !v.lauf || !v.lauf.wasserGesperrt) {
			return '';
		}
		if (istSchleifeLaeuft()) {
			return '';
		}
		return wasserArtVon(v) === 'analog' ? 'Analog Aus' : 'Digital gesperrt';
	}

	function manuellNrUeberspringGrund(v) {
		if (!leseHardwareZiel(v)) {
			return 'kein Ausgang';
		}
		const belegt = hardwareZielBelegtVon(v);
		if (belegt) {
			return `gleiche Objekt-ID wie Ventil ${belegt.nr}`;
		}
		const sperre = ablaufSperrGrund(v);
		if (sperre) {
			return sperre;
		}
		const wasser = wasserUeberspringGrund(v);
		if (wasser) {
			return wasser;
		}
		if (istVentilSchwelleGesperrt(v)) {
			return 'SchwelleSperre=true';
		}
		if (istVentilSchleifeErledigt(v)) {
			return 'WiederholungenAktuel=0 und Zustand=Bereit';
		}
		return '';
	}

	function parallelWirdVonAnderemGefuehrt(v) {
		const gruppe = v ? parallelGruppeFuerVentil(v.nr) : null;
		if (!gruppe || gruppe.leaderNr === v.nr) {
			return 0;
		}
		for (const nr of gruppe.members) {
			if (nr >= v.nr || !schleifeLauf.queue.some(eintrag => eintrag.nr === nr)) {
				continue;
			}
			const lead = findeVentilZuNr(nr);
			// Nur ein tatsächlich startfähiges, vorheriges Mitglied führt die Gruppe.
			// Deaktivierte oder bereits erledigte Mitglieder blockieren die übrigen nicht.
			if (lead && !schleifeUeberspringGrund(lead, { ohneParallelFuehrung: true })) {
				return nr;
			}
		}
		return 0;
	}

	function allePumpenAus() {
		const nrs = pumpenNummern();
		let hatPumpe = false;
		for (let i = 0; i < nrs.length; i += 1) {
			const cfg = lesePumpeCfg(nrs[i]);
			const ausgang = String(cfg.output || '').trim();
			if (!ausgang && cfg.active !== true) {
				continue;
			}
			hatPumpe = true;
			if (cfg.active === true) {
				return false;
			}
		}
		return hatPumpe;
	}

	function ventilHatPumpe(v) {
		if (!v || !v.dp) {
			return false;
		}
		const pegel = String(getVal(v.dp.pumpeAusgang, '') || '').trim();
		if (alsBool(getVal(v.dp.pumpeSteuern, false), false) || pegel) {
			return true;
		}
		const hw = String(leseHardwareZiel(v) || '').trim();
		if (!hw) {
			return false;
		}
		const nrs = pumpenNummern();
		for (let i = 0; i < nrs.length; i += 1) {
			if (String(lesePumpeCfg(nrs[i]).output || '').trim() === hw) {
				return true;
			}
		}
		return false;
	}

	function halteVentileMitPumpeWennPumpenAus() {
		if (!allePumpenAus() || schleifeLauf.manuellGestartet) {
			return;
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			if (!ventilHatPumpe(v)) {
				continue;
			}
			if (!(istVentilAktiv(v) || ventilZyklusLaeuft(v))) {
				continue;
			}
			if (istSchleifeLaeuft() && ventilGehoertZumLauf(v)) {
				ablaufVentilEntfaellt(v, 'Pumpen aus');
			} else {
				ventilNurSchliessen(v, 'Pumpen aus');
			}
		}
	}

	function schleifeUeberspringGrund(v, optionen) {
		if (istAnlagenNachtruheAktiv()) {
			return 'Nachtruhe';
		}
		if (!schleifeLauf.manuellGestartet && allePumpenAus() && ventilHatPumpe(v)) {
			return 'Pumpen aus';
		}
		if (!(optionen && optionen.ohneParallelFuehrung)) {
			const fuehrt = parallelWirdVonAnderemGefuehrt(v);
			if (fuehrt) {
				return `Parallel mit Ventil ${fuehrt}`;
			}
		}
		if (!leseHardwareZiel(v)) {
			return 'kein Ausgang';
		}
		const belegt = hardwareZielBelegtVon(v);
		if (belegt) {
			return `gleiche Objekt-ID wie Ventil ${belegt.nr}`;
		}
		if (schleifeLauf.manuellGestartet) {
			return manuellNrUeberspringGrund(v);
		}
		const sperre = ablaufSperrGrund(v);
		if (sperre) {
			return sperre;
		}
		const wasser = wasserUeberspringGrund(v);
		if (wasser) {
			return wasser;
		}
		if (!zeitsteuerungDarfTrotzManuellSperre()) {
			if (!istVentilInSchleifeAktiv(v.nr) && !istVentilFrei(v)) {
				return 'nicht in Schleife';
			}
		}
		if (istVentilSchwelleGesperrt(v)) {
			return 'SchwelleSperre=true';
		}
		if (istVentilSchleifeErledigt(v)) {
			return 'WiederholungenAktuel=0 und Zustand=Bereit';
		}
		return '';
	}

	function schleifeAlleVentileErledigt() {
		const liste =
			schleifeLauf.manuellGestartet && schleifeLauf.queue.length
				? schleifeLauf.queue
				: leseSchleifenVentilListe();
		if (!liste.length) {
			return true;
		}
		return liste.every(v => {
			if (!schleifeLauf.manuellGestartet && allePumpenAus() && ventilHatPumpe(v)) {
				return true;
			}
			if (!leseHardwareZiel(v) || hardwareZielBelegtVon(v)) {
				return true;
			}
			if (istVentilAblaufGesperrt(v) || istVentilSchwelleGesperrt(v)) {
				return true;
			}
			if (!schleifeLauf.manuellGestartet && !zeitsteuerungDarfTrotzManuellSperre()) {
				if (!istVentilInSchleifeAktiv(v.nr) && !istVentilFrei(v)) {
					return true;
				}
			}
			return istVentilSchleifeErledigt(v);
		});
	}

	function schleifeStoppBedingungErfuellt() {
		return schleifeAlleVentileErledigt();
	}

	function istSchleifeWechselBereit(v) {
		return istVentilPausiert(v) && istZustandPause(v) && !istVentilAktiv(v);
	}

	function istVentilFuerSchleifeErlaubt(v) {
		return schleifeUeberspringGrund(v) === '';
	}

	function leseSchleifenVentilListe(manuell = false) {
		// Automatik: alle Ventile; der Schleifen-Haken ist dort nur Anzeige.
		// Manuell: nur die ausdrücklich ausgewählten Ventile verwenden.
		const liste = manuell
			? VENTILE.filter(v => istVentilInSchleifeAktiv(v.nr))
			: VENTILE.slice();
		return liste.sort((a, b) => a.nr - b.nr);
	}

	function leseVentilListeNachNr() {
		return VENTILE.slice().sort((a, b) => a.nr - b.nr);
	}

	function setzeWartendenAusAnSchalter(v) {
		if (!v) {
			return;
		}
		schleifeLauf.ausAnEin.delete(v.nr);
		if (existsState(v.dp.ausAn)) {
			setIntern(v.dp.ausAn, false);
		}
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			setIntern(V1_MANUELL_ALT, false);
		}
	}

	function manuellAndereAusgaengeAus(aktivNr, behaltenNrs) {
		const liste = Array.isArray(behaltenNrs) ? behaltenNrs : [behaltenNrs];
		const behalten = new Set(liste.map(n => parseInt(n, 10) || 0));
		for (const anderer of VENTILE) {
			if (anderer.nr === aktivNr || behalten.has(anderer.nr)) {
				continue;
			}
			if (!schleifeLauf.queue.some(eintrag => eintrag.nr === anderer.nr)) {
				setzeWartendenAusAnSchalter(anderer);
			}
			const hw = leseHardwareZiel(anderer);
			if (istVentilAktiv(anderer)) {
				stoppeCountdown(anderer);
				setIntern(anderer.dp.aktiv, false);
				setIntern(anderer.dp.zustand, ZUSTAND.BEREIT);
				aktualisiereVentilSymbol(anderer);
			}
			if (istVentilInWartung(anderer) && !istVentilWartung(anderer)) {
				continue;
			}
			if (hw && existsState(hw) && alsBool(getVal(hw, false), false)) {
				setHardware(hw, ZIEL_WERT_AUS);
			}
		}
		halteWartungAusgaengeOffen();
	}

	function schleifeIndexAufNaechstesErlaubtes() {
		let gesprungen = false;
		while (schleifeLauf.aktiv && !schleifeLauf.stopAngefordert) {
			while (schleifeLauf.index < schleifeLauf.queue.length) {
				const kandidat = schleifeLauf.queue[schleifeLauf.index];
				const skipGrund = schleifeUeberspringGrund(kandidat);
				if (!skipGrund) {
					return true;
				}
				logInfo(`Loop: Valve ${kandidat.nr} skipped (${skipGrund})`);
				schleifeLauf.index += 1;
			}
			const nochOffen = schleifeLauf.queue.some(k => !schleifeUeberspringGrund(k));
			if (gesprungen || !nochOffen || schleifeStoppBedingungErfuellt()) {
				return false;
			}
			schleifeLauf.index = 0;
			gesprungen = true;
			logInfo('Loop: new round, aufsteigend, repetitions above zero');
		}
		return false;
	}

	function setSchleifeAnzeige(status, laeuft, aktuellesVentil) {
		if (status !== undefined) {
			setIntern(DP.schleifeStatus, status);
		}
		if (laeuft !== undefined) {
			setIntern(DP.schleifeLaeuft, laeuft);
		}
		if (aktuellesVentil !== undefined) {
			setIntern(DP.schleifeAktuellesVentil, aktuellesVentil);
		}
	}

	function setzeSchleifenVentilAnzeige(aktiveNrs) {
		const aktiv = new Set((aktiveNrs || []).map(nr => parseInt(nr, 10) || 0));
		for (const ventil of VENTILE) {
			// Wartende manuelle Ventile zeigen wie ihr Aus/An-Schalter ebenfalls ON.
			// Im Automatiklauf bestimmt die tatsächlich aktive Gruppe die Anzeige.
			const an = schleifeLauf.manuellGestartet ? leseVentilAusAnSchalter(ventil) : aktiv.has(ventil.nr);
			setzeVentilAktiviertParallel(ventil, an);
		}
	}

	function schleifeStarteAktuellesVentil() {
		if (!schleifeLauf.aktiv || schleifeLauf.stopAngefordert) {
			return;
		}
		if (istWetterSchwelleSperreAktiv()) {
			return;
		}
		if (wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) {
			return;
		}

		if (!schleifeIndexAufNaechstesErlaubtes()) {
			stopSchleife('alle Ventile WiederholungenAktuel=0 oder übersprungen');
			return;
		}

		const v = schleifeLauf.queue[schleifeLauf.index];
		if (!v) {
			stopSchleife('kein Ventil in Queue');
			return;
		}

		const skipGrund = schleifeUeberspringGrund(v);
		if (skipGrund) {
			logInfo(`Loop: Valve ${v.nr} skipped (${skipGrund})`);
			plankeNaechstesSchleifenVentil('übersprungen');
			return;
		}

		schleifeLauf.letzteNr = v.nr;
		if (schleifeLauf.nachrichtVentil !== v.nr) {
			schleifeLauf.nachrichtVentil = v.nr;
			sendeBewaesserungStartNachricht(schleifeLauf.startGrund || 'timer', 'Schleife');
		}
		let partnerVorher = [];
		if (schleifeLauf.manuellGestartet && parallelGruppeFuerVentil(v.nr)) {
			partnerVorher = leseAktiveParallelPartnerNrs(v);
		}
		if (schleifeLauf.manuellGestartet || zeitsteuerungDarfTrotzManuellSperre()) {
			manuellAndereAusgaengeAus(v.nr, partnerVorher);
		}
		setSchleifeAnzeige(`Ventil ${v.nr} läuft`, true, v.nr);
		setzeSchleifenVentilAnzeige([v.nr]);

		const ersterSchleifenDurchlauf = schleifeDarfAusAnEinschalten(v);
		if (ersterSchleifenDurchlauf) {
			setVentilAusAnSchalter(v, true, true);
			logInfo(`Loop: Valve ${v.nr} Valve${v.nr}_OffOn=true (only first loop pass)`);
		} else if (schleifeLauf.ausAnEin.has(v.nr)) {
			logInfo(`Loop: Valve ${v.nr} repeated pass – Valve${v.nr}_OffOn is not again set`);
		}

		if (alsBool(getVal(v.dp.pause, false), false)) {
			setIntern(v.dp.pause, false);
		}
		if (istVentilAktiv(v) && ventilZyklusLaeuft(v)) {
			logInfo(`Loop: Valve ${v.nr} is already running (own logic)`);
			schleifeStarteParallelPartner(v);
			return;
		}
		if (!ersterSchleifenDurchlauf && fortsetzenNachPause(v)) {
			logInfo(`Loop: Valve ${v.nr} resumed (own logic, OffOn unchanged)`);
			schleifeStarteParallelPartner(v);
			return;
		}
		setzeVentil(v, true, 'loopControl');
		if (!ventilZyklusLaeuft(v)) {
			logWarn(`Loop: Valve ${v.nr} Countdown not started → skip`);
			ablaufVentilEntfaellt(v, 'Countdown fehlt');
			return;
		}
		schleifeStarteParallelPartner(v);
	}

	function parallelLaufFuerVentil(nr) {
		const n = parseInt(nr, 10) || 0;
		const laeufe = schleifeLauf.parallelLaeufe || {};
		return Object.values(laeufe).find(lauf => lauf.von === n || lauf.mitListe.includes(n)) || null;
	}

	function loescheParallelGruppe(nr) {
		if (!schleifeLauf.parallelLaeufe) {
			schleifeLauf.parallelLaeufe = {};
		}
		if (nr !== undefined) {
			const lauf = parallelLaufFuerVentil(nr);
			if (lauf) {
				delete schleifeLauf.parallelLaeufe[lauf.id];
			}
			if (schleifeLauf.parallelVon === nr || schleifeLauf.parallelMitListe.includes(nr)) {
				schleifeLauf.parallelVon = 0;
				schleifeLauf.parallelMit = 0;
				schleifeLauf.parallelMitListe = [];
				schleifeLauf.parallelGruppeId = '';
			}
			return;
		}
		schleifeLauf.parallelLaeufe = {};
		schleifeLauf.parallelVon = 0;
		schleifeLauf.parallelMit = 0;
		schleifeLauf.parallelMitListe = [];
		schleifeLauf.parallelGruppeId = '';
	}

	function leseParallelPartnerNrs(v) {
		if (!v || !istVentilParallel(v) || !v.dp.parallelVentile) {
			return [];
		}
		const roh = String(getVal(v.dp.parallelVentile, '') || '');
		const gesehen = new Set();
		const liste = [];
		roh.split(/[^0-9]+/).forEach(teil => {
			const nr = parseInt(teil, 10) || 0;
			if (nr < 1 || nr === v.nr || gesehen.has(nr)) {
				return;
			}
			if (!findeVentilZuNr(nr)) {
				return;
			}
			gesehen.add(nr);
			liste.push(nr);
		});
		return liste;
	}

	function parallelGruppeFuerVentil(nr) {
		const startNr = parseInt(nr, 10) || 0;
		if (!startNr) {
			return null;
		}
		const verbunden = new Map();
		const verbinde = (a, b) => {
			if (!verbunden.has(a)) verbunden.set(a, new Set());
			if (!verbunden.has(b)) verbunden.set(b, new Set());
			verbunden.get(a).add(b);
			verbunden.get(b).add(a);
		};
		for (const v of VENTILE) {
			if (!istVentilParallel(v)) {
				continue;
			}
			for (const partnerNr of leseParallelPartnerNrs(v)) {
				verbinde(v.nr, partnerNr);
			}
		}
		if (!verbunden.has(startNr)) {
			return null;
		}
		const gesehen = new Set([startNr]);
		const offen = [startNr];
		while (offen.length) {
			const aktuell = offen.shift();
			for (const partnerNr of verbunden.get(aktuell) || []) {
				if (!gesehen.has(partnerNr)) {
					gesehen.add(partnerNr);
					offen.push(partnerNr);
				}
			}
		}
		const members = Array.from(gesehen).sort((a, b) => a - b);
		const leaderNr = members[0];
		return { id: `G${leaderNr}`, leaderNr, members };
	}

	function leseAktiveParallelPartnerNrs(v) {
		const gruppe = v ? parallelGruppeFuerVentil(v.nr) : null;
		return gruppe ? gruppe.members.filter(nr => nr !== v.nr) : [];
	}

	function ventilInParallelGruppe(nr) {
		return !!parallelLaufFuerVentil(nr);
	}

	function parallelGruppeNrs(nr) {
		if (nr !== undefined) {
			const lauf = parallelLaufFuerVentil(nr);
			return lauf ? [lauf.von].concat(lauf.mitListe) : [];
		}
		const nrs = new Set();
		Object.values(schleifeLauf.parallelLaeufe || {}).forEach(lauf => {
			nrs.add(lauf.von);
			lauf.mitListe.forEach(nr => nrs.add(nr));
		});
		return Array.from(nrs);
	}

	function parallelMitgliedNochOffen(m) {
		if (!m) {
			return false;
		}
		if (ventilZyklusLaeuft(m)) {
			return true;
		}
		return istVentilAktiv(m) && !!(m.lauf && m.lauf.laufEndeMs > 0);
	}

	function parallelGruppeLaeuftNoch(ausserNr) {
		const nrs = parallelGruppeNrs(ausserNr);
		for (let i = 0; i < nrs.length; i++) {
			if (nrs[i] === ausserNr) {
				continue;
			}
			const m = findeVentilZuNr(nrs[i]);
			if (parallelMitgliedNochOffen(m)) {
				return m;
			}
		}
		return null;
	}

	function schleifeStarteEinenParallelPartner(partner) {
		const gruppe = parallelGruppeFuerVentil(partner.nr);
		if (gruppe && !parallelLaufFuerVentil(partner.nr)) {
			if (!schleifeLauf.parallelLaeufe) {
				schleifeLauf.parallelLaeufe = {};
			}
			schleifeLauf.parallelLaeufe[gruppe.id] = { id: gruppe.id, von: partner.nr, mitListe: [] };
		}
		if (schleifeDarfAusAnEinschalten(partner)) {
			setVentilAusAnSchalter(partner, true, true);
		}
		if (alsBool(getVal(partner.dp.pause, false), false)) {
			setIntern(partner.dp.pause, false);
		}
		if (istVentilAktiv(partner) && ventilZyklusLaeuft(partner)) {
			logInfo(`parallel operation: Valve ${partner.nr} is already running`);
			return true;
		}
		if (istVentilAktiv(partner)) {
			setIntern(partner.dp.aktiv, false);
		}
		setzeVentil(partner, true, 'Parallelbetrieb');
		if (!ventilZyklusLaeuft(partner)) {
			logWarn(`parallel operation: Valve ${partner.nr} Countdown not started`);
			setHardware(leseHardwareZiel(partner), ZIEL_WERT_AUS);
			setIntern(partner.dp.aktiv, false);
			return false;
		}
		return true;
	}

	function zeigeParallelGruppeAktiv(gruppe, aktiveNrs) {
		if (!gruppe) {
			return;
		}
		const aktiv = new Set(aktiveNrs || []);
		for (const nr of aktiv) {
			const v = findeVentilZuNr(nr);
			// Nur die VIS-Anzeige tatsächlich gestarteter Ventile synchronisieren,
			// keine zusätzlichen Startbefehle auslösen.
			if (v && existsState(v.dp.ausAn)) {
				setState(v.dp.ausAn, true, true);
			}
		}
		setzeSchleifenVentilAnzeige(Array.from(aktiv));
	}

	function schleifeStarteParallelPartner(v) {
		loescheParallelGruppe(v.nr);
		const gruppe = parallelGruppeFuerVentil(v.nr);
		if (!gruppe) {
			return;
		}
		const nrs = leseAktiveParallelPartnerNrs(v);
		if (v.lauf) {
			delete v.lauf.gruppenDauerMin;
			delete v.lauf.gruppenWiederholungen;
		}
		if (!nrs.length) {
			logInfo(`parallel operation: Valve ${v.nr} without selected Valves in the current loop queue`);
			return;
		}
		const gestartet = [];
		let einfuegeIndex = schleifeLauf.index + 1;
		schleifeLauf.parallelVon = v.nr;
		schleifeLauf.parallelGruppeId = gruppe.id;
		schleifeLauf.parallelMitListe = [];
		schleifeLauf.parallelLaeufe[gruppe.id] = {
			id: gruppe.id,
			von: v.nr,
			mitListe: schleifeLauf.parallelMitListe,
		};
		for (let i = 0; i < nrs.length; i++) {
			const partner = findeVentilZuNr(nrs[i]);
			if (!partner) {
				continue;
			}
			if (!schleifeLauf.queue.some(eintrag => eintrag.nr === partner.nr)) {
				// Konfigurierte Parallelmitglieder gehören automatisch zur Gruppe,
				// auch wenn sie nicht einzeln für die Schleife ausgewählt wurden.
				schleifeLauf.queue.splice(einfuegeIndex, 0, partner);
				einfuegeIndex += 1;
			}
			// Konfig.enabled ist nur ein historischer Schleifen-Schalter. Die tatsächlichen
			// Sperren (Wartung, Reparatur, Schwellen usw.) prüft schleifeUeberspringGrund().
			partner.lauf.gruppenDauerMin = leseBewaesserungsdauerMin(v);
			partner.lauf.gruppenWiederholungen = leseWiederholungen(v);
			if (leseWiederholungenAktuelDp(partner) <= 0 || !schleifeLauf.ausAnEin.has(partner.nr)) {
				startWiederholungenLauf(partner);
			} else {
				partner.lauf.wiederholungAktuell = leseWiederholungenAktuelDp(partner);
			}
			setIntern(partner.dp.zustand, ZUSTAND.BEREIT);
			setIntern(partner.dp.pause, false);
			schleifeLauf.ignoriert.delete(partner.nr);
			const skipGrund = schleifeUeberspringGrund(partner, { ohneParallelFuehrung: true });
			if (skipGrund) {
				logInfo(`parallel operation: Valve ${partner.nr} skipped (${skipGrund})`);
				continue;
			}
			schleifeLauf.parallelMitListe.push(partner.nr);
			if (schleifeStarteEinenParallelPartner(partner)) {
				gestartet.push(partner.nr);
			} else {
				const idx = schleifeLauf.parallelMitListe.indexOf(partner.nr);
				if (idx >= 0) {
					schleifeLauf.parallelMitListe.splice(idx, 1);
				}
			}
		}
		schleifeLauf.parallelMit = schleifeLauf.parallelMitListe[0] || 0;
		if (!gestartet.length) {
			loescheParallelGruppe(v.nr);
			logInfo(`parallel operation: Valve ${v.nr} has no free selected Valve`);
			return;
		}
		schleifeLauf.parallelLaeufe[gruppe.id] = {
			id: gruppe.id,
			von: v.nr,
			mitListe: schleifeLauf.parallelMitListe.slice(),
		};
		zeigeParallelGruppeAktiv(gruppe, [v.nr].concat(gestartet));
		logInfo(`parallel operation ${gruppe.id}: Valve ${v.nr} together with Valve ${gestartet.join(', ')}`);
	}

	function parallelVentilErledigtMarkieren(v) {
		setIntern(v.dp.pause, false);
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		schleifeLauf.ignoriert.add(v.nr);
		delete v.lauf.gruppenDauerMin;
		delete v.lauf.gruppenWiederholungen;
		ventilAnzeigeAusLauf(v);
		logInfo(`parallel operation: Valve ${v.nr} completed (currentRepetitions=0)`);
	}

	function behandleParallelGruppeNachZyklus(v) {
		const lauf = parallelLaufFuerVentil(v.nr);
		if (!lauf) {
			return;
		}
		if (leseWiederholungenAktuelDp(v) <= 0) {
			parallelVentilErledigtMarkieren(v);
		}
		const noch = parallelGruppeLaeuftNoch(v.nr);
		if (noch) {
			setSchleifeAnzeige(`Ventil ${noch.nr} läuft (Parallel ${lauf.id})`, true, noch.nr);
			return;
		}
		const gruppenMitglieder = [lauf.von].concat(lauf.mitListe);
		for (const nr of gruppenMitglieder) {
			const mitglied = findeVentilZuNr(nr);
			if (!mitglied) {
				continue;
			}
			mitglied.lauf.wiederholungAktuell = Math.max(0, mitglied.lauf.wiederholungAktuell - 1);
			setWiederholungenAktuelSchleife(mitglied, mitglied.lauf.wiederholungAktuell);
			if (mitglied.lauf.wiederholungAktuell <= 0) {
				parallelVentilErledigtMarkieren(mitglied);
			}
		}
		const aktuell = schleifeLauf.queue[schleifeLauf.index];
		const istHauptGruppe = !!(aktuell && [lauf.von].concat(lauf.mitListe).includes(aktuell.nr));
		const leadIdx = schleifeLauf.queue.findIndex(k => k.nr === lauf.von);
		loescheParallelGruppe(v.nr);
		if (!istHauptGruppe) {
			logInfo(`parallel operation ${lauf.id} finished independently`);
			return;
		}
		if (leadIdx >= 0) {
			schleifeLauf.index = leadIdx;
		}
		if (schleifeStoppBedingungErfuellt()) {
			stopSchleife('alle Ventile WiederholungenAktuel=0 und Zustand=Bereit');
			return;
		}
		plankeNaechstesSchleifenVentil(`Parallel Ventil ${v.nr}`);
	}

	function behandleSchleifeNachVentilZyklus(v) {
		if (!istSchleifeLaeuft() || schleifeLauf.stopAngefordert) {
			return;
		}
		if (ventilInParallelGruppe(v.nr)) {
			behandleParallelGruppeNachZyklus(v);
			return;
		}
		if (leseSchleifeAktuellesVentilNr() !== v.nr) {
			return;
		}
		if (!istSchleifeWechselBereit(v)) {
			logWarn(`Loop: Valve ${v.nr} – transition not ready (Pause/State)`);
			return;
		}

		const wieder = leseWiederholungenAktuelDp(v);

		if (wieder <= 0) {
			setIntern(v.dp.pause, false);
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			schleifeLauf.ignoriert.add(v.nr);
			setVentilAusAnSchalter(v, false, true);
			logInfo(`Loop: Valve ${v.nr} completed (currentRepetitions=0, State=Ready)`);
		} else {
			logInfo(`Loop: Valve ${v.nr} Pause after cycle (${wieder} remaining) → next Valve`);
		}

		if (schleifeStoppBedingungErfuellt()) {
			stopSchleife('alle Ventile WiederholungenAktuel=0 und Zustand=Bereit');
			return;
		}

		plankeNaechstesSchleifenVentil(`Ventil ${v.nr}`);
	}

	function plankeNaechstesSchleifenVentil(grund) {
		if (!schleifeLauf.aktiv || schleifeLauf.stopAngefordert) {
			return;
		}
		if (ablaufSprungSperre) {
			return;
		}
		ablaufSprungSperre = true;
		try {
			plankeNaechstesSchleifenVentilJetzt(grund);
		} finally {
			ablaufSprungSperre = false;
		}
	}

	function plankeNaechstesSchleifenVentilJetzt(grund) {
		if (!schleifeLauf.aktiv || schleifeLauf.stopAngefordert) {
			return;
		}

		if (schleifeStoppBedingungErfuellt()) {
			stopSchleife('alle Ventile WiederholungenAktuel=0 und Zustand=Bereit');
			return;
		}

		schleifeLauf.index += 1;

		while (schleifeLauf.index < schleifeLauf.queue.length) {
			const kandidat = schleifeLauf.queue[schleifeLauf.index];
			const skipGrund = schleifeUeberspringGrund(kandidat);
			if (!skipGrund) {
				break;
			}
			logInfo(`Loop: Valve ${kandidat.nr} skipped (${skipGrund})`);
			schleifeLauf.index += 1;
		}

		if (schleifeLauf.index >= schleifeLauf.queue.length) {
			const nochOffen = schleifeLauf.queue.some(k => !schleifeUeberspringGrund(k));
			if (nochOffen) {
				schleifeLauf.index = 0;
				logInfo('Loop: new round, Valves with Repetitions via 0');
				while (schleifeLauf.index < schleifeLauf.queue.length) {
					const kandidat = schleifeLauf.queue[schleifeLauf.index];
					const skipGrund = schleifeUeberspringGrund(kandidat);
					if (!skipGrund) {
						break;
					}
					logInfo(`Loop: Valve ${kandidat.nr} skipped (${skipGrund})`);
					schleifeLauf.index += 1;
				}
			}
			if (schleifeLauf.index >= schleifeLauf.queue.length) {
				stopSchleife('alle Ventile der Schleife durch');
				return;
			}
		}

		const pauseSek = Math.max(0, parseInt(getVal(DP.schleifePauseZwischenSek, 5), 10) || 0);
		const naechstes = schleifeLauf.queue[schleifeLauf.index];
		setSchleifeAnzeige(`Pause ${pauseSek} s → Ventil ${naechstes.nr} (${grund})`, true, 0);
		if (schleifeLauf.pauseTimer) {
			merkeClearTimeout(schleifeLauf.pauseTimer);
		}
		schleifeLauf.pauseTimer = merkeTimeout(() => {
			schleifeLauf.pauseTimer = null;
			schleifeStarteAktuellesVentil();
		}, pauseSek * 1000);
	}

	function ablaufGrundStopptAlles(grund) {
		const g = String(grund || '');
		return (
			g.indexOf('manualStop') >= 0 ||
			g.indexOf('Nachtruhe') >= 0 ||
			g.indexOf('Wetterschwelle') >= 0 ||
			g.indexOf('Manuell Wechsel') >= 0 ||
			g.indexOf('Manuell Neustart') >= 0 ||
			g.indexOf('Automatik') >= 0 ||
			g.indexOf('loopControl.active') >= 0
		);
	}

	function ventilGehoertZumLauf(v) {
		if (!v || !istSchleifeLaeuft()) {
			return false;
		}
		if (leseSchleifeAktuellesVentilNr() === v.nr) {
			return true;
		}
		if (ventilInParallelGruppe(v.nr)) {
			return true;
		}
		const aktuell = schleifeLauf.queue[schleifeLauf.index];
		return !!(aktuell && aktuell.nr === v.nr);
	}

	function ventilNurSchliessen(v, grund) {
		if (!v) {
			return;
		}
		stoppeCountdown(v);
		stoppeSpuelTakt(v);
		v.lauf.zyklusBeendetLaeuft = false;
		v.lauf.pauseGespeichert = false;
		setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
		setIntern(v.dp.aktiv, false);
		setIntern(v.dp.pause, false);
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		setRestzeitIdle(v);
		delete v.lauf.gruppenDauerMin;
		delete v.lauf.gruppenWiederholungen;
		logInfo(`Valve ${v.nr} closed (${grund}) → ${leseHardwareZiel(v)}`);
	}

	function ventilPruefungOhneAblauf(v, grund) {
		if (!v) {
			return;
		}
		const imLauf = istSchleifeLaeuft() && !schleifeLauf.stopAngefordert && ventilGehoertZumLauf(v);
		stoppeCountdown(v);
		stoppeSpuelTakt(v);
		v.lauf.zyklusBeendetLaeuft = false;
		v.lauf.pauseGespeichert = false;
		setIntern(v.dp.aktiv, false);
		setIntern(v.dp.pause, false);
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		setRestzeitIdle(v);
		ventilAnzeigeAusLauf(v);
		if (istAnlagenNachtruheAktiv()) {
			setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
			logWarn(`Valve ${v.nr}: ${grund} blocked – Night quiet, Output remains off.`);
		} else if (istVentilInWartung(v) && !istVentilWartung(v)) {
			halteWartungAusgangOffen(v);
		}
		if (!imLauf) {
			const lage = istVentilInWartung(v) && !istVentilWartung(v) ? 'Ausgang auf' : 'Ausgang nur zur Prüfung';
			logInfo(`Valve ${v.nr}: ${grund} – ${lage}, no Loop`);
			return;
		}
		schleifeLauf.ignoriert.add(v.nr);
		v.lauf.wiederholungAktuell = 0;
		setWiederholungenAktuel(v, 0);
		if (ventilInParallelGruppe(v.nr)) {
			const lauf = parallelLaufFuerVentil(v.nr);
			const noch = parallelGruppeLaeuftNoch(v.nr);
			if (noch) {
				setSchleifeAnzeige(`Ventil ${noch.nr} läuft (Parallel ${lauf.id})`, true, noch.nr);
				return;
			}
			const aktuell = schleifeLauf.queue[schleifeLauf.index];
			const istHauptGruppe = !!(aktuell && [lauf.von].concat(lauf.mitListe).includes(aktuell.nr));
			const leadIdx = schleifeLauf.queue.findIndex(k => k.nr === lauf.von);
			loescheParallelGruppe(v.nr);
			if (!istHauptGruppe) {
				return;
			}
			if (leadIdx >= 0) {
				schleifeLauf.index = leadIdx;
			}
		}
		logInfo(`Loop: Valve ${v.nr} Check (${grund}) → next Valve, Output on`);
		plankeNaechstesSchleifenVentil(grund);
	}

	function ablaufVentilEntfaellt(v, grund) {
		if (!v) {
			return;
		}
		if (schleifeLauf.manuellPausiertNr === v.nr) {
			schleifeLauf.manuellPausiertNr = 0;
		}
		schleifeLauf.ignoriert.add(v.nr);
		ventilNurSchliessen(v, grund);
		v.lauf.wiederholungAktuell = 0;
		setWiederholungenAktuel(v, 0);
		ventilAnzeigeAusLauf(v);
		if (!istSchleifeLaeuft() || schleifeLauf.stopAngefordert) {
			return;
		}
		if (ventilInParallelGruppe(v.nr)) {
			const lauf = parallelLaufFuerVentil(v.nr);
			const noch = parallelGruppeLaeuftNoch(v.nr);
			if (noch) {
				setSchleifeAnzeige(`Ventil ${noch.nr} läuft (Parallel ${lauf.id})`, true, noch.nr);
				return;
			}
			const aktuell = schleifeLauf.queue[schleifeLauf.index];
			const istHauptGruppe = !!(aktuell && [lauf.von].concat(lauf.mitListe).includes(aktuell.nr));
			const leadIdx = schleifeLauf.queue.findIndex(k => k.nr === lauf.von);
			loescheParallelGruppe(v.nr);
			if (!istHauptGruppe) {
				return;
			}
			if (leadIdx >= 0) {
				schleifeLauf.index = leadIdx;
			}
		}
		logInfo(`Loop: Valve ${v.nr} is skipped (${grund}) → next Valve`);
		plankeNaechstesSchleifenVentil(grund);
	}

	function ventilHaengtOhneCountdown(v) {
		if (!istVentilAktiv(v) || ventilZyklusLaeuft(v)) {
			return false;
		}
		if (istVentilPausiert(v) || v.lauf.pauseGespeichert) {
			return false;
		}
		return true;
	}

	function ablaufPruefe() {
		if (ablaufPrueft) {
			return;
		}
		ablaufPrueft = true;
		try {
			for (let i = 0; i < VENTILE.length; i++) {
				const v = VENTILE[i];
				if (!ventilHaengtOhneCountdown(v)) {
					const hw = leseHardwareZiel(v);
					const wartungDarfOffen =
						istVentilInWartung(v) && !istVentilWartung(v) && !istAnlagenNachtruheAktiv();
					if (
						hw &&
						existsState(hw) &&
						alsBool(getVal(hw, false), false) &&
						!istVentilAktiv(v) &&
						!ventilZyklusLaeuft(v) &&
						!wartungDarfOffen
					) {
						setHardware(hw, ZIEL_WERT_AUS);
						aktualisiereVentilSymbol(v);
						logWarn(`Valve ${v.nr}: Output without active Countdown → forced off`);
					}
					continue;
				}
				logWarn(`Valve ${v.nr}: Active without Countdown → Output off`);
				if (istSchleifeLaeuft() && ventilGehoertZumLauf(v)) {
					ablaufVentilEntfaellt(v, 'Aktiv ohne Countdown');
				} else {
					ventilNurSchliessen(v, 'Aktiv ohne Countdown');
				}
			}
			if (!istSchleifeLaeuft() || schleifeLauf.stopAngefordert || schleifeLauf.pauseTimer) {
				return;
			}
			if (wassertankPauseAktiv || pumpenTankPauseAktiv || wassertankBefuellungLaeuft()) {
				return;
			}
			if (zwischenventilOffen) {
				zwischenventilOffen = false;
				schleifeStarteAktuellesVentil();
				return;
			}
			const aktuell = schleifeLauf.queue[schleifeLauf.index];
			const gruppeLaeuft = parallelGruppeNrs().some(nr => {
				const m = findeVentilZuNr(nr);
				return m && ventilZyklusLaeuft(m);
			});
			const jemandLaeuft = (aktuell && ventilZyklusLaeuft(aktuell)) || gruppeLaeuft;
			const pausiert = aktuell && (istVentilPausiert(aktuell) || aktuell.lauf.pauseGespeichert);
			if (!jemandLaeuft && !pausiert) {
				if (aktuell && istZustandPause(aktuell) && !istVentilAktiv(aktuell)) {
					logWarn(`cycle: Valve ${aktuell.nr} cycle finished without transition → next Valve`);
					plankeNaechstesSchleifenVentil('Takt');
				} else {
					logWarn('cycle: no Countdown and no Pause → next Valve check');
					schleifeStarteAktuellesVentil();
				}
			}
		} catch (err) {
			logWarn(`Cycle timer: ${err}`);
		} finally {
			ablaufPrueft = false;
		}
	}

	function pruefeEindeutigeAusgaenge() {
		const gesehen = new Map();
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			const hw = leseHardwareZiel(v);
			if (!hw) {
				continue;
			}
			if (gesehen.has(hw)) {
				logWarn(
					`Valve ${v.nr}: gleiche Object-ID wie Valve ${gesehen.get(hw)} (${hw}) – only the kleinere Nr running`,
				);
			} else {
				gesehen.set(hw, v.nr);
			}
		}
	}

	function schliesseAlleVentileBeimStart() {
		let offen = 0;
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			const warAn = leseVentilAusAnSchalter(v);
			const hw = leseHardwareZiel(v);
			const hwAn = !!(hw && existsState(hw) && alsBool(getVal(hw, false), false));
			if (warAn || hwAn) {
				offen += 1;
				logInfo(`Fail-Safe: Valve ${v.nr} was still on and is closed`);
			}
			stoppeCountdown(v);
			v.lauf.zyklusBeendetLaeuft = false;
			v.lauf.pauseGespeichert = false;
			setIntern(v.dp.aktiv, false);
			setIntern(v.dp.pause, false);
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			setRestzeitIdle(v);
			setVentilAusAnSchalter(v, false, true);
			if (istVentilInWartung(v)) {
				halteWartungAusgangOffen(v);
				logInfo(`Start: Valve ${v.nr} remains in maintenance`);
				continue;
			}
			if (hwAn) {
				setHardware(hw, ZIEL_WERT_AUS);
			}
		}
		if (offen) {
			logInfo(`Fail-Safe: ${offen} valve(s) from previous session closed`);
		} else {
			logInfo('Start: no cycle resumed, open Outputs closed');
		}
	}

	function schalteKonfiguriertePumpenAus() {
		engineStoppt = true;
		Object.keys(tankSchaltTimer).forEach(key => {
			if (tankSchaltTimer[key]) {
				merkeClearTimeout(tankSchaltTimer[key]);
			}
			tankSchaltTimer[key] = null;
			tankSchaltPlan[key] = null;
		});
		const ziel = new Map();
		const merke = (id, hardwareAus) => {
			const hw = String(id || '').trim();
			if (!hw) {
				return;
			}
			const aus = !!hardwareAus;
			if (!ziel.has(hw)) {
				ziel.set(hw, aus);
			} else if (ziel.get(hw) !== aus) {
				ziel.set(hw, false);
			}
		};
		const nrs = pumpenNummern();
		for (let i = 0; i < nrs.length; i += 1) {
			const nr = nrs[i];
			const cfg = lesePumpeCfg(nr);
			merke(cfg.output, cfg.inverted === true);
			const lauf = pumpenTankLauf[nr];
			if (lauf) {
				lauf.an = false;
				lauf.gestartet = false;
				lauf.verzoegertAn = false;
				lauf.timerStopp = false;
			}
			const statusId = pumpStatusFull(DP_BASE, nr);
			if (existsState(statusId)) {
				pumpenStatusZuletzt[nr] = 'Aus';
				setIntern(statusId, 'Aus');
			}
			schreibePumpeSymbol(
				nr,
				berechnePumpeSymbol({
					reparatur: cfg.repair === true,
					ein: false,
				}),
			);
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			if (!v || !v.dp) {
				continue;
			}
			merke(getVal(v.dp.pumpeAusgang, ''), false);
			if (v.lauf) {
				v.lauf.pumpeAusgangAn = false;
			}
		}
		merke(leseGartenpumpeAusgang(), false);
		merke(leseBrunnenpumpeAusgang(), false);
		ziel.forEach((hardwareAus, hw) => {
			if (!existsState(hw)) {
				return;
			}
			const aktuell = alsBool(getVal(hw, false), false);
			if (aktuell === hardwareAus) {
				return;
			}
			logInfo(`Fail-Safe: Pump off → ${hw}`);
			setHardware(hw, hardwareAus);
			pumpenAusgangZuletzt[hw] = hardwareAus;
		});
		setIntern(DP.gartenAnzPumpe, false);
		setIntern(DP.gartenAktiv, false);
		if (existsState(DP.gartenAnzStatus)) {
			setIntern(DP.gartenAnzStatus, 'Adapter gestoppt – Pumpe aus');
		}
		aktualisiereGartenpumpeSymbol();
		if (leseBrunnenpumpeAusgang()) {
			setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, 'Pumpe gestoppt / Standby');
			aktualisiereBrunnenpumpeSymbol();
		}
	}

	function stopEngine() {
		try {
			schliesseAlleVentileBeimStart();
		} catch (e) {
			log(`Stop: failed to close valves: ${e}`, 'warn');
		}
		try {
			schalteKonfiguriertePumpenAus();
		} catch (e) {
			log(`Stop: failed to switch off pumps: ${e}`, 'warn');
		}
		stoppeEngineTimer();
		try {
			gibEngineFuehrungFrei();
		} catch (e) {
			log(`Stop: failed to release leadership: ${e}`, 'warn');
		}
	}

	function starteAblaufTakt() {
		if (ablaufPruefTimer) {
			merkeClearInterval(ablaufPruefTimer);
		}
		ablaufPruefTimer = merkeInterval(ablaufPruefe, ABLAUF_TAKT_MS);
		logInfo(`Cycle interval: every ${ABLAUF_TAKT_MS / 1000} s`);
	}

	function stopSchleife(grund) {
		const warAktiv = schleifeLauf.aktiv === true;
		const startGrund = schleifeLauf.startGrund || (schleifeLauf.manuellGestartet ? 'manualStart' : 'timer');
		if (schleifeLauf.pauseTimer) {
			merkeClearTimeout(schleifeLauf.pauseTimer);
			schleifeLauf.pauseTimer = null;
		}
		zwischenventilOffen = false;
		const pausenListe = schleifeLauf.queue.length ? schleifeLauf.queue : VENTILE;
		for (const v of pausenListe) {
			if (!istVentilPausiert(v) && !istZustandPause(v)) {
				continue;
			}
			setIntern(v.dp.pause, false);
			if (!istVentilAktiv(v)) {
				setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			}
		}
		schleifeLauf.aktiv = false;
		schleifeLauf.nachrichtVentil = 0;
		schleifeLauf.stopAngefordert = false;
		schleifeLauf.manuellGestartet = false;
		schleifeLauf.queue = [];
		schleifeLauf.index = 0;
		schleifeLauf.ignoriert = new Set();
		schleifeLauf.ausAnEin = new Set();
		schleifeLauf.startGrund = '';
		for (const v of VENTILE) {
			if (existsState(v.dp.ausAn)) {
				setState(v.dp.ausAn, false, true);
			}
			const schleifeId = leseSchleifeVentilDp(v.nr);
			if (existsState(schleifeId)) {
				setState(schleifeId, false, true);
			}
		}
		loescheParallelGruppe();
		const status = grund === 'manualStop' ? 'Gestoppt' : `Beendet (${grund})`;
		setSchleifeAnzeige(status, false, 0);
		setIntern(DP.schleifeManuellStart, tasterRuhewert(DP.schleifeManuellStart));
		setIntern(DP.schleifeManuellStopp, tasterRuhewert(DP.schleifeManuellStopp));
		setIntern(DP.schleifePauseEin, tasterRuhewert(DP.schleifePauseEin));
		setIntern(DP.schleifePauseAus, tasterRuhewert(DP.schleifePauseAus));
		schleifeLauf.manuellPausiertNr = 0;
		wasserPauseAktiv = false;
		sensorPauseAktiv = false;
		logInfo(`Loop stopped: ${grund}`);
		if (warAktiv) {
			const endGrund = grund === 'manualStop' ? 'manualStop' : startGrund;
			sendeBewaesserungEndeNachricht(endGrund, 'Schleife');
		}
	}

	function stopSchleifeMitVentilen(grund) {
		schleifeLauf.stopAngefordert = true;
		for (const v of VENTILE) {
			if (istVentilAktiv(v)) {
				ventilBeenden(v, `Schleife ${grund}`);
			}
		}
		stopSchleife(grund);
	}

	function pegelUnterMinimum() {
		const nrs = pumpenNummern();
		for (let i = 0; i < nrs.length; i += 1) {
			const cfg = lesePumpeCfg(nrs[i]);
			if (cfg.active !== true || cfg.tankActive !== true) {
				continue;
			}
			const unten = Number(cfg.tankLowerThreshold);
			const sensor = sensorKontextPumpe(cfg);
			if (!sensor.sensorBekannt || !Number.isFinite(unten)) {
				continue;
			}
			if (sensor.sensorWert <= unten) {
				return true;
			}
		}
		return false;
	}

	function startSchleife(grund, startNr) {
		if (schleifeLauf.aktiv) {
			logInfo(`Loop: Start (${grund}) skipped – is already running`);
			return false;
		}
		if (wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) {
			logInfo(`Loop: Start (${grund}) blocked – tank filling, no watering`);
			return false;
		}

		if (istAnlagenNachtruheAktiv()) {
			logInfo(`Loop: Start (${grund}) skipped – Night quiet`);
			meldeNachtruheSperre();
			return false;
		}
		if (bewaesserungPauseWirkt(new Date())) {
			logInfo(`Loop: Start (${grund}) skipped – Winter pause`);
			setIntern(DP.status, pauseSperrtext());
			return false;
		}

		const manuell = grund === 'manualStart';
		const von = parseInt(startNr, 10) || 0;
		if (manuell) {
			if (istZeitsteuerungAktiv() || istSchleifenModusEin()) {
				logInfo('Loop: manualStart skipped – Time control active');
				return false;
			}
		} else if (!istZeitsteuerungAktiv() && !istSchleifenModusEin()) {
			logInfo(`Loop: Start (${grund}) skipped – Time control off`);
			return false;
		}
		if (pegelUnterMinimum()) {
			logInfo(`Loop: Start (${grund}) at low water level – loop starts nevertheless`);
		}
		if (istWetterSchwelleSperreAktiv()) {
			logInfo(`Loop: Start (${grund}) blocked – weather threshold, no watering`);
			setSchleifeAnzeige('Wetterschwelle hält die Bewässerung an', false, 0);
			return false;
		}

		schleifeLauf.manuellGestartet = manuell;
		const einzelStart = manuell && von > 0;
		const angefordert = einzelStart ? findeVentilZuNr(von) : null;
		const gewaehlt = leseSchleifenVentilListe(manuell);
		let liste = gewaehlt;
		if (einzelStart) {
			const folge = gewaehlt.filter(v => v.nr !== von);
			// Direkter manueller Start: ausgewählten Umlauf am Startventil beginnen.
			liste = angefordert
				? [angefordert].concat(
					folge.filter(v => v.nr > von),
					folge.filter(v => v.nr < von),
				)
				: [];
		}
		if (!liste.length) {
			logWarn(
				einzelStart
					? `Loop: requested Valve ${von} does not exist`
					: 'Loop: no Valve selected in ascending Order',
			);
			setSchleifeAnzeige('Kein Ventil in Schleife konfiguriert', false, 0);
			sendeBewaesserungStartNachricht(grund, 'Schleife');
			return false;
		}

		schleifeLauf.manuellGestartet = manuell;
		schleifeSetzeWiederholungenZumStart(liste);
		if (einzelStart) {
			const startSperre = schleifeUeberspringGrund(angefordert);
			if (startSperre) {
				schleifeLauf.manuellGestartet = false;
				logWarn(`Loop: manual Valve ${von} blocked (${startSperre})`);
				setSchleifeAnzeige('Kein Ventil frei in Schleife', false, 0);
				sendeBewaesserungStartNachricht(grund, 'Schleife');
				return false;
			}
		}
		if (!liste.some(v => istVentilFuerSchleifeErlaubt(v))) {
			schleifeLauf.manuellGestartet = false;
			logWarn(
				einzelStart
					? `Loop: manual Valve ${von} blocked (${schleifeUeberspringGrund(angefordert) || 'not available'})`
					: 'Loop: no Valve free (no maintenance, Enabled, Threshold met)',
			);
			setSchleifeAnzeige('Kein Ventil frei in Schleife', false, 0);
			sendeBewaesserungStartNachricht(grund, 'Schleife');
			return false;
		}

		aktualisiereSchleifenGesamtzeitUeberwachung({ liste });

		// Ein neuer Schleifenlauf beginnt immer sauber mit genau einem Startelement.
		// Unabhängig gestartete Restgruppen aus früheren manuellen Aktionen werden beendet.
		manuellAndereAusgaengeAus(0, []);
		loescheParallelGruppe();

		schleifeLauf.aktiv = true;
		schleifeLauf.stopAngefordert = false;
		schleifeLauf.queue = liste;
		schleifeLauf.index = 0;
		schleifeLauf.letzteNr = 0;
		schleifeLauf.ignoriert = new Set();
		schleifeLauf.ausAnEin = new Set();
		schleifeLauf.startGrund = grund;
		setSchleifeAnzeige(`Start (${grund})`, true, 0);
		logInfo(`Loop started (${grund}) – Valves: ${liste.map(x => x.nr).join(', ')}`);
		schleifeLauf.nachrichtVentil = 0;
		schleifeStarteAktuellesVentil();
		if (manuell) {
			// Wartende manuelle Ventile bleiben in VIS eingeschaltet; ihre Hardware
			// wird erst durch ihren eigenen Countdown geöffnet.
			for (const wartend of liste.slice(1)) {
				if (schleifeLauf.queue.some(eintrag => eintrag.nr === wartend.nr)) {
					setVentilAusAnSchalter(wartend, true, true);
				}
			}
		}
		return true;
	}

	function ventilByNr(nr) {
		return VENTILE.find(v => v.nr === nr) || null;
	}

	function schleifeAktivesVentil() {
		const nr = leseSchleifeAktuellesVentilNr();
		if (nr > 0) {
			const v = ventilByNr(nr);
			if (v) {
				return v;
			}
		}
		for (const v of VENTILE) {
			if (istVentilAktiv(v)) {
				return v;
			}
		}
		for (const v of VENTILE) {
			if (leseVentilAusAnSchalter(v) && (istVentilPausiert(v) || istZustandPause(v))) {
				return v;
			}
		}
		return null;
	}

	function schleifePauseAusschalten(v) {
		setIntern(v.dp.pause, false);
		if (fortsetzenNachPause(v)) {
			schleifeLauf.manuellPausiertNr = 0;
			return true;
		}
		if (istVentilAktiv(v)) {
			ventilPauseDeaktivieren(v);
			schleifeLauf.manuellPausiertNr = 0;
			return true;
		}
		if (leseVentilAusAnSchalter(v) && schleifeLauf.manuellPausiertNr === v.nr && istSchleifeLaeuft()) {
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			setzeVentil(v, true, 'loopControl');
			schleifeLauf.manuellPausiertNr = 0;
			logInfo(`Loop PauseOff → Valve ${v.nr} resumed (LoopControl)`);
			return true;
		}
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		schleifeLauf.manuellPausiertNr = 0;
		return true;
	}

	function ventilLaeuftInSchleife(v) {
		return !!(v && istSchleifeLaeuft() && (istVentilAktiv(v) || ventilZyklusLaeuft(v)));
	}

	function schleifePauseAnwenden(pause) {
		const v = schleifeAktivesVentil();
		if (!v) {
			return false;
		}
		if (!istVentilFrei(v) && !ventilLaeuftInSchleife(v)) {
			logWarn(`Loop Pause: Valve ${v.nr} disabled (Enabled=false)`);
			return false;
		}

		schleifeLauf.manuellPauseSync = true;
		setIntern(v.dp.pause, !!pause);
		if (pause) {
			schleifeLauf.manuellPausiertNr = v.nr;
			if (istVentilAktiv(v)) {
				ventilPauseAktivieren(v);
			} else {
				setIntern(v.dp.zustand, ZUSTAND.PAUSE);
			}
			if (istSchleifeLaeuft()) {
				setSchleifeAnzeige(`Ventil ${v.nr} pausiert (PauseEin)`, true, v.nr);
			}
			logInfo(`Loop PauseOn → Valve ${v.nr}.control.pause=true`);
			if (!(wassertankBefuellungLaeuft() || wassertankPauseAktiv)) {
				setzeWartungAusgaenge(false);
			}
		} else {
			schleifePauseAusschalten(v);
			if (istSchleifeLaeuft()) {
				setSchleifeAnzeige(`Ventil ${v.nr} läuft`, true, v.nr);
			}
			logInfo(`Loop PauseOff → Valve ${v.nr}.control.pause=false`);
			setzeWartungAusgaenge(true);
		}
		schleifeLauf.manuellPauseSync = false;
		return true;
	}

	function schleifeSetzeAlleVentileZurueck(grund) {
		schleifeLauf.stopAngefordert = true;
		for (const v of VENTILE) {
			if (istVentilAktiv(v)) {
				ventilBeenden(v, grund);
			}
			setIntern(v.dp.pause, false);
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			if (leseVentilAusAnSchalter(v)) {
				if (existsState(v.dp.ausAn)) {
					setState(v.dp.ausAn, false, true);
				}
				if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
					setState(V1_MANUELL_ALT, false, true);
				}
				logInfo(`Loop ${grund}: Valve ${v.nr} Valve${v.nr}_OffOn → Off`);
			}
			aktualisiereRestzeitAnzeige(v);
		}
		schleifeLauf.ausAnEin = new Set();
		schleifeLauf.stopAngefordert = false;
	}

	function behandleAutomatikAus(grund) {
		if (istSchleifeLaeuft() && !schleifeLauf.manuellGestartet) {
			stopSchleifeMitVentilen(grund);
			schleifeSetzeAlleVentileZurueck(grund);
		} else if (istSchleifeLaeuft()) {
			logInfo(`${grund}: manual started Loop continues running`);
		} else {
			stopSchleife(grund);
			schleifeSetzeAlleVentileZurueck(grund);
		}
	}

	function migriereSchleifeAktivLabels() {
		if (!existsState(DP.schleifeAktiv)) {
			return;
		}
		// Objekt-Metadaten werden bereits durch ensureAdapterStates aktualisiert.
		// Den gespeicherten Automatikwert niemals für eine Labeländerung löschen.
		setState(DP.schleifeAktiv, alsBool(getVal(DP.schleifeAktiv, false), false), true);
		logInfo('loopControl.active: Display Manual / Automatic');
	}

	function aktualisiereSchleifenModusHinweis() {
		const ein = istSchleifenModusEin();
		const text = ein ? 'Automatik → Zeitschaltuhr' : 'Manuell → ManuellStart';
		if (existsState(DP.schleifePauseZwischenHinweis)) {
			setIntern(DP.schleifePauseZwischenHinweis, text);
		}
	}

	function leseSchleifenGesamtzeitMaxSek() {
		const maxMin = Math.max(1, parseInt(getVal(DP.schleifeGesamtzeitMaxMin, 5), 10) || 5);
		return maxMin * 60;
	}

	function formatSchleifenDauerKurz(sek) {
		const s = Math.max(0, parseInt(sek, 10) || 0);
		if (s < 60) {
			return `${s} s`;
		}
		const min = Math.floor(s / 60);
		const rest = s % 60;
		return rest > 0 ? `${min} min ${rest} s` : `${min} min`;
	}

	function berechneSchleifenGesamtzeit(listeOverride) {
		const liste = Array.isArray(listeOverride) && listeOverride.length ? listeOverride : leseVentilListeNachNr();
		let bewaesserungSek = 0;
		let zyklen = 0;

		for (let i = 0; i < liste.length; i++) {
			const v = liste[i];
			const w = leseWiederholungen(v);
			bewaesserungSek += leseBewaesserungsdauerMin(v) * 60 * w;
			zyklen += w;
		}

		const pauseZwischenSek = Math.max(0, parseInt(getVal(DP.schleifePauseZwischenSek, 5), 10) || 0);
		const pauseSek = zyklen > 1 ? pauseZwischenSek * (zyklen - 1) : 0;
		const brunnenProZyklus = Math.max(0, parseInt(getVal(DP.schleifeBrunnenpumpePauseSek, 30), 10) || 0);
		const brunnenPauseSek = zyklen * brunnenProZyklus;
		const gesamtSek = bewaesserungSek + pauseSek + brunnenPauseSek;

		return {
			gesamtSek,
			bewaesserungSek,
			pauseSek,
			brunnenPauseSek,
			zyklen,
			ventile: liste.map(v => v.nr),
		};
	}

	function sendeSchleifenGesamtzeitFehlerNachricht(berechnung) {
		if (!istNachrichtenKanalAktiv()) {
			return;
		}
		const maxSek = leseSchleifenGesamtzeitMaxSek();
		const ventilText = berechnung.ventile.length ? berechnung.ventile.map(n => `V${n}`).join(', ') : 'keine';
		const text = [
			'smart-watering – Schleifen-Gesamtzeit zu hoch',
			'',
			`Gesamt: ${formatSchleifenDauerKurz(berechnung.gesamtSek)} (Limit: ${formatSchleifenDauerKurz(maxSek)})`,
			`Bewässerung: ${formatSchleifenDauerKurz(berechnung.bewaesserungSek)}`,
			`Pause zwischen Ventilen: ${formatSchleifenDauerKurz(berechnung.pauseSek)}`,
			`Brunnenpumpe-Pause (geschätzt): ${formatSchleifenDauerKurz(berechnung.brunnenPauseSek)}`,
			`Ventile in Schleife: ${ventilText} (${berechnung.zyklen} Zyklen)`,
		].join('\n');
		versendeNachrichten(text, false);
		logWarn(
			`Loop: Total time-Error – ${formatSchleifenDauerKurz(berechnung.gesamtSek)} > ${formatSchleifenDauerKurz(maxSek)}`,
		);
	}

	function schreibeGesamtzeitMaxAusPlan(berechnung) {
		const soll = Math.max(1, Math.ceil((Number(berechnung && berechnung.gesamtSek) || 0) / 60));
		const ist = parseInt(getVal(DP.schleifeGesamtzeitMaxMin, 0), 10) || 0;
		if (ist === soll) {
			return soll;
		}
		gesamtzeitMaxAnpassen = true;
		try {
			setIntern(DP.schleifeGesamtzeitMaxMin, soll);
			logInfo(`Max-Total time follows the Settings: ${soll} min`);
		} finally {
			gesamtzeitMaxAnpassen = false;
		}
		return soll;
	}

	function loescheGesamtzeitSperrtext() {
		const schleife = String(getVal(DP.schleifeStatus, '') || '');
		if (schleife.indexOf('Start gesperrt – Gesamtzeit') === 0) {
			setSchleifeAnzeige('Bereit', false, 0);
		}
		const status = String(getVal(DP.status, '') || '');
		if (status.indexOf('Start gesperrt – Gesamtzeit') === 0) {
			aktualisiereStatusNaechsteBewaesserung();
		}
	}

	function schleifeIstNutzerPause() {
		const nr = schleifeLauf.manuellPausiertNr;
		if (!istSchleifeLaeuft() || !nr) {
			return false;
		}
		const v = findeVentilZuNr(nr);
		return !!(v && (istVentilPausiert(v) || (v.lauf && v.lauf.pauseGespeichert)));
	}

	function aktualisiereSchleifenGesamtzeitUeberwachung(optionen) {
		const opts = typeof optionen === 'object' && optionen !== null ? optionen : {};
		const berechnung = berechneSchleifenGesamtzeit(opts.liste);
		const maxMin = schreibeGesamtzeitMaxAusPlan(berechnung);
		const maxSek = maxMin * 60;
		const fehler = berechnung.gesamtSek > maxSek;
		const anzeige = `${formatSchleifenDauerKurz(berechnung.gesamtSek)} (Limit ${formatSchleifenDauerKurz(maxSek)})`;

		if (existsState(DP.schleifeGesamtzeitSek)) {
			setIntern(DP.schleifeGesamtzeitSek, berechnung.gesamtSek);
		}
		if (existsState(DP.schleifeGesamtzeitAnzeige)) {
			setIntern(DP.schleifeGesamtzeitAnzeige, anzeige);
		}
		if (existsState(DP.schleifeGesamtzeitFehler)) {
			setIntern(DP.schleifeGesamtzeitFehler, fehler);
		}

		const warFehler = schleifeGesamtzeitFehlerVorher;
		schleifeGesamtzeitFehlerVorher = fehler;
		if (fehler && !opts.initial && (!warFehler || opts.nachrichtErzwingen)) {
			sendeSchleifenGesamtzeitFehlerNachricht(berechnung);
		}
		if (!fehler) {
			loescheGesamtzeitSperrtext();
		}

		return { fehler, berechnung };
	}

	let schleifeAutomatikEcho = null;

	function setSchleifenAutomatikIntern(ein, optionen) {
		const opts = typeof optionen === 'object' && optionen !== null ? optionen : {};
		const grund = opts.grund || 'loopControl.active';
		const beiAus = opts.beiAus !== false;

		schleifeAutomatikEcho = !!ein;
		if (existsState(DP.schleifeAktiv)) {
			setState(DP.schleifeAktiv, !!ein, true);
		}
		if (existsState(DP.zeitsteuerung)) {
			setState(DP.zeitsteuerung, !!ein, true);
		}
		zeitschaltuhrZuletzt = '';
		if (zeitschaltuhrAusgeloestTimer) {
			merkeClearTimeout(zeitschaltuhrAusgeloestTimer);
			zeitschaltuhrAusgeloestTimer = null;
		}
		setIntern(DP.zsAusgeloest, false);
		aktualisiereStatusNaechsteBewaesserung(!!ein);

		if (!ein && beiAus) {
			behandleAutomatikAus(`${grund} aus`);
			logInfo('loopControl.active=0 – Automatic off, only manualStart');
		} else if (ein) {
			if (istSchleifeLaeuft() && schleifeLauf.manuellGestartet) {
				stopSchleifeMitVentilen('Zeitsteuerung ein');
			}
			logInfo('Time control on – switch blocked, Start to Schedule');
			pruefeZeitschaltuhr();
		}
		aktualisiereSchleifenModusHinweis();
	}

	const VORGABE_ALLE = `${STEUERUNG_BASE}.preset.allActive`;
	const VORGABE_DAUER = `${STEUERUNG_BASE}.preset.wateringDuration`;
	const VORGABE_WDH = `${STEUERUNG_BASE}.preset.repetitions`;

	function alleVorgabeAn() {
		const v = getVal(VORGABE_ALLE, false);
		return v === true || v === 'true';
	}

	function verteileVorgabe(feld, min, max) {
		if (!alleVorgabeAn()) {
			return;
		}
		const quelle = feld === 'wateringDuration' ? VORGABE_DAUER : VORGABE_WDH;
		const n = parseInt(getVal(quelle, 0), 10);
		if (!isFinite(n) || n < min) {
			return;
		}
		const wert = Math.min(max, n);
		for (const v of VENTILE) {
			const ziel = `${DP_BASE}.valve${v.nr}.config.${feld}`;
			if (!existsState(ziel) || parseInt(getVal(ziel, NaN), 10) === wert) {
				continue;
			}
			setState(ziel, wert, true);
		}
	}

	function schleifenVentilNrAusId(id) {
		const match = String(id || '').match(/\.(?:Ventil|valve)(\d+)$/i);
		return match ? parseInt(match[1], 10) : 0;
	}

	function behandleSchleifenVentilWechsel(obj) {
		if (!istNutzerEingabe(obj) || ventilAktiviertSyncGuard) {
			return;
		}
		const v = findeVentilZuNr(schleifenVentilNrAusId(obj.id));
		if (!v) {
			return;
		}
		const an = alsBool(obj.state.val, false);
		const vorher = obj.oldState ? alsBool(obj.oldState.val, !an) : !an;
		if (vorher === an) {
			return;
		}
		if (istSchleifenModusEin()) {
			// Im Automatikbetrieb ist VentilN eine reine Anzeige des wirksamen Laufs.
			// Fremde Schreibzugriffe dürfen weder Auswahl noch Ventilzustand verändern.
			setState(obj.id, vorher, true);
			return;
		}
		// Der Schleifen-Schalter ist die zweite Bedienfläche desselben Ventil-Laufs.
		// Zentrale Sperren, Queue, Hardware und Rückmeldung bleiben daher identisch.
		behandleVentilAusAnWechsel(v, obj);
		aktualisiereSchleifenGesamtzeitUeberwachung();
	}

	function startSchleifenEvents() {
		on({ id: DP.schleifeAktiv, change: 'any' }, obj => {
			if (!obj?.state) {
				return;
			}
			const ein = alsBool(obj.state.val, false);
			const vorher = obj.oldState ? alsBool(obj.oldState.val, false) : !ein;
			if (vorher === ein) {
				return;
			}
			const eigeneQuelle = istSkriptQuelle(obj.state.from) && obj.state.ack !== false;
			if (eigeneQuelle && schleifeAutomatikEcho === ein) {
				return;
			}
			if (!eigeneQuelle && !istNutzerEingabe(obj)) {
				return;
			}
			if (ein && istWetterAutomatikGesperrt()) {
				setSchleifenAutomatikIntern(false, { beiAus: false, grund: 'Wettersperre' });
				logWarn('loopControl.active blocked – Weather threshold exceeded');
				return;
			}
			setSchleifenAutomatikIntern(ein, { beiAus: true, grund: 'loopControl.active' });
		});

		on({ id: DP.schleifeManuellStart, change: 'any' }, obj => {
			behandleSchleifenTasterEvent(obj, () => startSchleife('manualStart'));
		});

		on({ id: DP.schleifeManuellStopp, change: 'any' }, obj => {
			behandleSchleifenTasterEvent(obj, () => {
				if (istSchleifeLaeuft()) {
					stopSchleifeMitVentilen('manualStop');
				}
				schleifeSetzeAlleVentileZurueck('manualStop');
			});
		});

		on({ id: DP.schleifePauseEin, change: 'any' }, obj => {
			behandleSchleifenTasterEvent(obj, () => schleifePauseAnwenden(true));
		});

		on({ id: DP.schleifePauseAus, change: 'any' }, obj => {
			behandleSchleifenTasterEvent(obj, () => schleifePauseAnwenden(false));
		});

		on({ id: VENTILE.map(v => leseSchleifeVentilDp(v.nr)), change: 'any' }, behandleSchleifenVentilWechsel);

		on(
			{
				id: [DP.schleifePauseZwischenSek, DP.schleifeGesamtzeitMaxMin, DP.schleifeBrunnenpumpePauseSek],
				change: 'ne',
			},
			() => {
				if (gesamtzeitMaxAnpassen) {
					return;
				}
				aktualisiereSchleifenGesamtzeitUeberwachung();
			},
		);

		on({ id: `${DP_BASE}.valve*.config.wateringDuration`, change: 'ne' }, obj => {
			aktualisiereSchleifenGesamtzeitUeberwachung();
			const m = String((obj && obj.id) || '').match(/\.valve(\d+)\./);
			if (m) {
				schreibeSollsekunden(m[1]);
			}
		});
		on({ id: `${DP_BASE}.valve*.config.repetitions`, change: 'ne' }, () => {
			aktualisiereSchleifenGesamtzeitUeberwachung();
		});

		on({ id: VORGABE_ALLE, change: 'ne' }, () => {
			verteileVorgabe('wateringDuration', 1, 120);
			verteileVorgabe('repetitions', 1, 99);
		});
		on({ id: VORGABE_DAUER, change: 'ne' }, () => verteileVorgabe('wateringDuration', 1, 120));
		on({ id: VORGABE_WDH, change: 'ne' }, () => verteileVorgabe('repetitions', 1, 99));

		on({ id: DP.schleifeLaeuft, change: 'ne' }, () => {
			aktualisiereBrunnenpumpePause();
		});
	}

	// ─── WASSERTANK / BRUNNENPUMPE ───────────────────────────────────────────────
	// Dynamische Pfadwahl über config.Tank_*; Manuellpump: true=Automatik EIN, false=Reparatur/AUS.
	// Bei Pumpenwechsel oder Schleifen-Laeuft-Wechsel: Pause am aktiven Ventil.
	// Laeuft=Ja UND Brunnenpumpe an → Pause ein, sonst Pause aus (still, wenn kein Ventil aktiv).

	function leseBrunnenpumpeAusgang() {
		return leseTankKonfigPfad(DP.tankBrunnenpumpeKonfig, '');
	}

	function aktualisiereBrunnenpumpePause() {
		if (!istSchleifeLaeuft()) {
			return;
		}
		// Die neue Tankverwaltung besitzt die Pause, solange ein Tank befüllt wird.
		// Der Altpfad darf sie weder erneut speichern noch vorzeitig fortsetzen.
		if (wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) {
			return;
		}
		const v = schleifeAktivesVentil();
		if (!v) {
			return;
		}
		const laeuft = alsBool(getVal(DP.schleifeLaeuft, false), false);
		const pumpePfad = leseBrunnenpumpeAusgang();
		const pumpeAn = pumpePfad && existsState(pumpePfad) ? alsBool(getVal(pumpePfad, false), false) : false;
		schleifePauseAnwenden(laeuft && pumpeAn);
	}

	function tankRundeWert(val) {
		return Math.round(Number(val) || 0);
	}

	function aktualisiereGartenpumpeSymbol() {
		if (!DP.gartenAnzSymbol) {
			return;
		}
		const wert = berechnePumpeSymbol({
			nachtruhe: istGartenpumpeNachtruheAktiv(),
			ein: alsBool(getVal(DP.gartenAnzPumpe, false), false),
		});
		setIntern(DP.gartenAnzSymbol, wert);
	}

	function aktualisiereTankSymbol() {
		if (!DP.tankAnzSymbol) {
			return;
		}
		const wert = berechneTankSymbol(
			tankRundeWert(getVal(DP.tankAnzIstwert, 0)),
			tankRundeWert(getVal(DP.tankAnzUnten, 20)),
			tankRundeWert(getVal(DP.tankAnzOben, 90)),
		);
		setIntern(DP.tankAnzSymbol, wert);
	}

	function aktualisiereBrunnenpumpeSymbol() {
		if (!DP.tankBrunnenSymbol) {
			return;
		}
		const auto = alsBool(getVal(DP.tankManuellPumpe, true), true);
		const pfad = leseBrunnenpumpeAusgang();
		const ein = !!(pfad && existsState(pfad) && alsBool(getVal(pfad, false), false));
		setIntern(DP.tankBrunnenSymbol, berechneBrunnenSymbol({ reparatur: !auto, ein }));
	}

	function setzeTankAnzeigeWennGeaendert(id, wert) {
		if (!id || !existsState(id)) {
			return;
		}
		if (getVal(id, null) !== wert) {
			setState(id, wert, true);
		}
		if (id === DP.tankAnzIstwert || id === DP.tankAnzUnten || id === DP.tankAnzOben) {
			aktualisiereTankSymbol();
		}
	}

	function behandleTankSensorUnten(pfadUnten, obj) {
		if (pfadUnten === DP.tankAnzUnten) {
			return;
		}
		const wertGerundet = tankRundeWert(obj.state.val);
		if (obj.state.val !== wertGerundet) {
			setState(pfadUnten, wertGerundet);
		}
		setzeTankAnzeigeWennGeaendert(DP.tankAnzUnten, wertGerundet);
		setzeTankAnzeigeWennGeaendert(DP.tankUntenTest, wertGerundet);
		pruefeTankstand();
	}

	function behandleTankSensorOben(pfadOben, obj) {
		if (pfadOben === DP.tankAnzOben) {
			return;
		}
		const wertGerundet = tankRundeWert(obj.state.val);
		if (obj.state.val !== wertGerundet) {
			setState(pfadOben, wertGerundet);
		}
		setzeTankAnzeigeWennGeaendert(DP.tankAnzOben, wertGerundet);
		setzeTankAnzeigeWennGeaendert(DP.tankObenTest, wertGerundet);
		pruefeTankstand();
	}

	function tank1HatEigeneAnzeige() {
		const id = tankFullId(DP_BASE, 1, 'displayObjectId');
		return !!(existsState(id) && String(getVal(id, '') || '').trim());
	}

	function behandleTankSensorIstwert(obj) {
		const wertGerundet = tankRundeWert(obj.state.val);
		if (!tank1HatEigeneAnzeige()) {
			setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, wertGerundet);
		}
		pruefeTankstand();
	}

	function behandleTankSollAenderung(anzDp, testDp, obj) {
		if (!obj?.state || obj.state.ack !== false) {
			return;
		}
		const wertGerundet = tankRundeWert(obj.state.val);
		setState(anzDp, wertGerundet, true);
		setzeTankAnzeigeWennGeaendert(testDp, wertGerundet);
		pruefeTankstand();
	}

	function behandleBrunnenpumpeAenderung(obj) {
		const automatikAktiv = alsBool(getVal(DP.tankManuellPumpe, true), true);
		aktualisiereBrunnenpumpePause();
		let status;
		if (alsBool(obj.state.val, false)) {
			status = 'Pumpe läuft';
		} else if (!automatikAktiv) {
			status = 'Reparatur / AUS';
		} else {
			status = 'Pumpe gestoppt / Standby';
		}
		setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, status);
	}

	function bereinigeAlleTankKonfigPfade() {
		leseTankKonfigPfad(DP.tankPfadUnten, TANK_DP_ANZEIGE_UNTEN);
		leseTankKonfigPfad(DP.tankPfadOben, TANK_DP_ANZEIGE_OBEN);
		leseTankKonfigPfad(TANK_DP_PFAD_AUSWAHL_ISTWERT, '');
		leseTankKonfigPfad(DP.tankBrunnenpumpeKonfig, '');
	}

	function logTankPfadHinweis(rolle, pfad) {
		if (!tankPfadHinweisGesendet.has(pfad)) {
			tankPfadHinweisGesendet.add(pfad);
			logInfo(`Tank ${rolle}: Path „${pfad}“ waiting for creation – Subscription active`);
		}
	}

	function initialisiereDynamischeTrigger() {
		stelleTankHardwareTestDatenpunkteSicher();
		bereinigeAlleTankKonfigPfade();

		const pfadUnten = leseTankKonfigPfad(DP.tankPfadUnten, TANK_DP_ANZEIGE_UNTEN);
		const pfadOben = leseTankKonfigPfad(DP.tankPfadOben, TANK_DP_ANZEIGE_OBEN);
		const pfadIstwert = leseTankWertAktuelPfad();
		const pfadBrunnenpumpe = leseBrunnenpumpeAusgang();

		const gleichePfade =
			pfadUnten === tankPfadeCache.unten &&
			pfadOben === tankPfadeCache.oben &&
			pfadIstwert === tankPfadeCache.istwert &&
			pfadBrunnenpumpe === tankPfadeCache.pumpe;
		const abosVollstaendig =
			(!pfadUnten || pfadUnten === DP.tankAnzUnten || tankTriggerUnten) &&
			(!pfadOben || pfadOben === DP.tankAnzOben || tankTriggerOben) &&
			(!pfadIstwert || tankTriggerIstwert) &&
			(!pfadBrunnenpumpe || tankTriggerBrunnenpumpe);
		if (gleichePfade && abosVollstaendig) {
			return;
		}

		if (tankTriggerUnten) {
			unsubscribe(tankTriggerUnten);
		}
		if (tankTriggerOben) {
			unsubscribe(tankTriggerOben);
		}
		if (tankTriggerIstwert) {
			unsubscribe(tankTriggerIstwert);
		}
		if (tankTriggerBrunnenpumpe) {
			unsubscribe(tankTriggerBrunnenpumpe);
		}
		tankTriggerUnten = null;
		tankTriggerOben = null;
		tankTriggerIstwert = null;
		tankTriggerBrunnenpumpe = null;

		tankPfadeCache = { unten: pfadUnten, oben: pfadOben, istwert: pfadIstwert, pumpe: pfadBrunnenpumpe };
		logInfo(
			`Dynamic paths loaded: lower = [${pfadUnten}] | upper = [${pfadOben}] | actual value = [${pfadIstwert}] | Well pump = [${pfadBrunnenpumpe}]`,
		);

		if (pfadUnten) {
			if (pfadUnten === DP.tankAnzUnten) {
				setzeTankAnzeigeWennGeaendert(DP.tankUntenTest, tankRundeWert(getVal(DP.tankAnzUnten, 20)));
			} else {
				tankTriggerUnten = on({ id: pfadUnten, change: 'any' }, obj => behandleTankSensorUnten(pfadUnten, obj));
				if (existsState(pfadUnten)) {
					const initUnten = tankRundeWert(getVal(pfadUnten, 0));
					setzeTankAnzeigeWennGeaendert(DP.tankAnzUnten, initUnten);
					setzeTankAnzeigeWennGeaendert(DP.tankUntenTest, initUnten);
				} else {
					logTankPfadHinweis('Unten', pfadUnten);
				}
			}
		}

		if (pfadOben) {
			if (pfadOben === DP.tankAnzOben) {
				setzeTankAnzeigeWennGeaendert(DP.tankObenTest, tankRundeWert(getVal(DP.tankAnzOben, 90)));
			} else {
				tankTriggerOben = on({ id: pfadOben, change: 'any' }, obj => behandleTankSensorOben(pfadOben, obj));
				if (existsState(pfadOben)) {
					const initOben = tankRundeWert(getVal(pfadOben, 0));
					setzeTankAnzeigeWennGeaendert(DP.tankAnzOben, initOben);
					setzeTankAnzeigeWennGeaendert(DP.tankObenTest, initOben);
				} else {
					logTankPfadHinweis('Oben', pfadOben);
				}
			}
		}

		if (pfadIstwert) {
			tankTriggerIstwert = on({ id: pfadIstwert, change: 'any' }, behandleTankSensorIstwert);
			if (existsState(pfadIstwert) && !tank1HatEigeneAnzeige()) {
				setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, tankRundeWert(getVal(pfadIstwert, 0)));
			} else if (!existsState(pfadIstwert)) {
				logTankPfadHinweis('Istwert', pfadIstwert);
			}
		}

		if (pfadBrunnenpumpe) {
			tankTriggerBrunnenpumpe = on({ id: pfadBrunnenpumpe, change: 'any' }, behandleBrunnenpumpeAenderung);
			if (!existsState(pfadBrunnenpumpe)) {
				logTankPfadHinweis('wellPump', pfadBrunnenpumpe);
			}
		}
	}

	function pruefeTankstand() {
		if (engineStoppt) {
			return;
		}
		const pfadIstwert = leseTankWertAktuelPfad();
		const istwert = pfadIstwert && existsState(pfadIstwert) ? tankRundeWert(getVal(pfadIstwert, 0)) : 0;
		const limitUnten = tankRundeWert(getVal(DP.tankAnzUnten, 20));
		const limitOben = tankRundeWert(getVal(DP.tankAnzOben, 90));
		const automatikAktiv = alsBool(getVal(DP.tankManuellPumpe, true), true);
		const pumpePfad = leseBrunnenpumpeAusgang();

		if (!pumpePfad || !existsState(pumpePfad) || tankBesitztAusgang(pumpePfad)) {
			aktualisiereBrunnenpumpeSymbol();
			return;
		}

		const pumpeAn = alsBool(getVal(pumpePfad, false), false);

		if (!automatikAktiv) {
			if (pumpeAn) {
				setState(pumpePfad, false);
				setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, 'Reparatur / AUS');
				logWarn('Maintenance active: well pump was switched off for repair work.');
			}
			aktualisiereBrunnenpumpeSymbol();
			return;
		}

		if (istwert <= limitUnten) {
			if (!pumpeAn) {
				setState(pumpePfad, true);
				setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, 'Pumpe läuft');
				logInfo(`Water tank under Limit (${istwert}% <= ${limitUnten}%). Pump automatically STARTED.`);
				aktualisiereBrunnenpumpePause();
			}
		} else if (istwert >= limitOben) {
			if (pumpeAn) {
				setState(pumpePfad, false);
				setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, 'Pumpe gestoppt / Standby');
				logInfo(`Water tank full (${istwert}% >= ${limitOben}%). Pump automatically STOPPED.`);
				aktualisiereBrunnenpumpePause();
			}
		}
		aktualisiereBrunnenpumpeSymbol();
	}

	function stelleTankHardwareTestDatenpunkteSicher() {
		const testIds = new Set([TANK_ISTWERT_SENSOR_DEFAULT, TANK_DP_PUMPE, TANK_DP_UNTEN_TEST, TANK_DP_OBEN_TEST]);
		for (let i = 0; i < EIGENE_STATES.length; i++) {
			const s = EIGENE_STATES[i];
			if (testIds.has(s.id)) {
				erstelleDatenpunktWennFehlt(s);
			}
		}
	}

	function behandleTankKonfigPfadAenderung(obj) {
		if (!obj?.state || obj.state.ack !== false) {
			return;
		}
		const val = normalisiereStateId(String(obj.state.val || '').trim());
		setState(obj.id, val, true);
		initialisiereDynamischeTrigger();
		pruefeTankstand();
	}

	function startTankSchedulerBackup() {
		if (tankSchedulerGestartet) {
			return;
		}
		tankSchedulerGestartet = true;
		schedule('*/1 * * * *', () => {
			initialisiereDynamischeTrigger();
			pruefeTankstand();
		});
	}

	/**
	 * Schreibbarkeit ohne extendObject (JS-Adapter: oft verboten)
	 *
	 * @param id
	 * @param fallbackVal
	 * @param common
	 */
	function erzwingeSchreibbarenState(id, fallbackVal, common) {
		if (!existsObject(id)) {
			return;
		}

		const obj = getObject(id);
		if (!obj || obj.type !== 'state' || !obj.common || obj.common.write !== false) {
			return;
		}

		const wert = getVal(id, fallbackVal);
		logWarn(`${id}: write=false – is being recreated (value=${wert})`);
		try {
			deleteState(id);
		} catch (e) {
			logWarn(`deleteState ${id}: ${e}`);
			return;
		}
		createStateBw(id, wert, common);
	}

	function stelleTankSollSchreibbar() {
		for (const s of TANK_STATES_LIST) {
			if (s.id === TANK_DP_ANZEIGE_UNTEN || s.id === TANK_DP_ANZEIGE_OBEN) {
				erzwingeSchreibbarenState(s.id, s.val, s.common);
			}
		}
	}

	function initWassertankSteuerung() {
		for (const s of TANK_STATES_LIST) {
			if (!existsState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}

		stelleTankSollSchreibbar();
		stelleTankHardwareTestDatenpunkteSicher();

		for (const id of [DP.tankPfadUnten, DP.tankPfadOben, DP.tankPfadIstwert, DP.tankBrunnenpumpeKonfig]) {
			on({ id, change: 'any' }, behandleTankKonfigPfadAenderung);
		}

		on({ id: DP.tankManuellPumpe, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false) {
				return;
			}
			const ein = alsBool(obj.state.val, false);
			setState(DP.tankManuellPumpe, ein, true);
			logInfo(on ? 'Water tank: automatic mode ON' : 'Water tank: maintenance mode (pump OFF)');
			pruefeTankstand();
			aktualisiereBrunnenpumpePause();
		});

		on({ id: DP.tankAnzUnten, change: 'any' }, obj =>
			behandleTankSollAenderung(DP.tankAnzUnten, DP.tankUntenTest, obj),
		);
		on({ id: DP.tankAnzOben, change: 'any' }, obj =>
			behandleTankSollAenderung(DP.tankAnzOben, DP.tankObenTest, obj),
		);

		initialisiereDynamischeTrigger();
		pruefeTankstand();
		aktualisiereBrunnenpumpePause();
		startTankSchedulerBackup();
	}

	// ─── GARTENPUMPE / NACHTRUHE ─────────────────────────────────────────────────
	// Zeiteinstellung: eine eigene Nachtruhe für alle Pumpen. Sie liegt über dem Timer der einzelnen Pumpe.
	// Konfig-Zeiten nur als „HH:MM Uhr“; Status zeigt Fenster sofort bei Änderung.

	function normalisiereNachtruheZeit(raw, fallback) {
		const fb = normalisiereNachtruheZeitStrikt(fallback) || NACHTRUHE_VON_DEFAULT;
		if (raw === undefined || raw === null || String(raw).trim() === '') {
			return fb;
		}

		if (typeof raw === 'number' || /^-?\d{1,2}$/.test(String(raw).trim())) {
			const h = Math.max(0, Math.min(23, parseInt(raw, 10)));
			return `${String(h).padStart(2, '0')}:00 Uhr`;
		}

		const s = String(raw).trim();
		let m = s.match(/^(\d{1,2}):(\d{2})\s*Uhr$/i);
		if (!m) {
			m = s.match(/^(\d{1,2}):(\d{2})$/);
		}

		if (!m) {
			logWarn(`Invalid night quiet time „${s}“ – using ${fb}`);
			return fb;
		}

		const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
		const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
		return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} Uhr`;
	}

	function normalisiereNachtruheZeitStrikt(raw) {
		if (raw === undefined || raw === null || String(raw).trim() === '') {
			return null;
		}
		if (typeof raw === 'number' || /^-?\d{1,2}$/.test(String(raw).trim())) {
			const h = Math.max(0, Math.min(23, parseInt(raw, 10)));
			return `${String(h).padStart(2, '0')}:00 Uhr`;
		}
		const s = String(raw).trim();
		let m = s.match(/^(\d{1,2}):(\d{2})\s*Uhr$/i);
		if (!m) {
			m = s.match(/^(\d{1,2}):(\d{2})$/);
		}
		if (!m) {
			return null;
		}
		const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
		const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
		return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} Uhr`;
	}

	function leseNachtruheZeit(dpKey, fallback) {
		return normalisiereNachtruheZeit(getVal(DP[dpKey], fallback), fallback);
	}

	function nachtruheZeitZuMinuten(zeitNorm) {
		const norm = normalisiereNachtruheZeitStrikt(zeitNorm) || NACHTRUHE_VON_DEFAULT;
		const m = norm.match(/^(\d{2}):(\d{2})\s*Uhr$/i);
		if (!m) {
			return 0;
		}
		return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
	}

	function nachtruheZeitAnzeigeKurz(zeitNorm) {
		const norm = normalisiereNachtruheZeitStrikt(zeitNorm) || NACHTRUHE_VON_DEFAULT;
		return norm.replace(/\s*Uhr$/i, '');
	}

	function nachtruheZeitfensterText() {
		const von = nachtruheZeitAnzeigeKurz(leseNachtruheZeit('gartenNachtruheVon', NACHTRUHE_VON_DEFAULT));
		const bis = nachtruheZeitAnzeigeKurz(leseNachtruheZeit('gartenNachtruheBis', NACHTRUHE_BIS_DEFAULT));
		return `${von}–${bis}`;
	}

	function istInNachtfensterMinuten(jetzt, vonMin, bisMin) {
		const nowMin = jetzt.getHours() * 60 + jetzt.getMinutes();
		if (vonMin === bisMin) {
			return false;
		}
		if (vonMin < bisMin) {
			return nowMin >= vonMin && nowMin < bisMin;
		}
		return nowMin >= vonMin || nowMin < bisMin;
	}

	function istGartenpumpeNachtruheKonfigAktiv() {
		return alsBool(getVal(DP.gartenNachtruheAktiv, false), false);
	}

	function istGartenpumpeNachtruheAktiv() {
		if (!istGartenpumpeNachtruheKonfigAktiv()) {
			return false;
		}
		const vonMin = nachtruheZeitZuMinuten(leseNachtruheZeit('gartenNachtruheVon', NACHTRUHE_VON_DEFAULT));
		const bisMin = nachtruheZeitZuMinuten(leseNachtruheZeit('gartenNachtruheBis', NACHTRUHE_BIS_DEFAULT));
		return istInNachtfensterMinuten(new Date(), vonMin, bisMin);
	}

	let anlagenNachtruheMerker = false;

	function istAnlagenNachtruheAktiv() {
		return istGartenpumpeNachtruheAktiv();
	}

	function nachtruheSperrtext() {
		return `Nachtruhe ${nachtruheZeitfensterText()} – alle Pumpen aus, keine Bewässerung`;
	}

	function wendeAnlagenNachtruhe() {
		const aktiv = istAnlagenNachtruheAktiv();
		if (aktiv && !anlagenNachtruheMerker) {
			sperreVentileWegenNachtruhe('Nachtruhe');
		}
		if (!aktiv && anlagenNachtruheMerker) {
			aktualisiereStatusNaechsteBewaesserung();
		}
		anlagenNachtruheMerker = aktiv;
	}

	function meldeNachtruheSperre() {
		const text = nachtruheSperrtext();
		setIntern(DP.status, text);
		setSchleifeAnzeige(text, false, 0);
		return text;
	}

	function sperreVentileWegenNachtruhe(grund) {
		if (!istAnlagenNachtruheAktiv()) {
			return false;
		}
		const text = grund || 'Nachtruhe';
		if (istSchleifeLaeuft()) {
			stopSchleifeMitVentilen(text);
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v)) {
				ventilNurSchliessen(v, text);
			}
			if (leseVentilAusAnSchalter(v)) {
				setVentilAusAnSchalter(v, false, true);
			}
		}
		setzeWartungAusgaenge(false);
		meldeNachtruheSperre();
		return true;
	}

	function aktualisiereNachtruheAnzeige() {
		const nachtGerade = istGartenpumpeNachtruheAktiv();
		setIntern(DP.gartenAnzNachtruhe, nachtGerade);
		return nachtGerade;
	}

	function leseGartenpumpeAusgang() {
		return String(getVal(DP.gartenPumpeAusgang, '') || '').trim();
	}

	function leseGartenpumpeHardwareZustand() {
		const ausgang = leseGartenpumpeAusgang();
		if (!ausgang || !existsState(ausgang)) {
			return false;
		}
		return alsBool(getVal(ausgang, false), false);
	}

	function aktualisiereGartenpumpeAnzeigeFallback() {
		if (leseGartenpumpeAusgang()) {
			return;
		}
		// Ohne separaten Gartenpumpenausgang zeigt die Hauptseite den realen
		// Ausgang der konfigurierten Pumpe 1. Es wird kein Hardwarebefehl ersetzt.
		const cfg = lesePumpeCfg(1);
		const ausgang = String(cfg.output || '').trim();
		const ein = !!(cfg.active === true && ausgang && existsState(ausgang) && alsBool(getVal(ausgang, false), false));
		setIntern(DP.gartenAnzPumpe, ein);
		aktualisiereGartenpumpeSymbol();
	}

	function setzeGartenpumpeHardware(an, grund) {
		const ausgang = leseGartenpumpeAusgang();
		const ziel = an === true;
		const vorher = leseGartenpumpeHardwareZustand();
		if (ausgang) {
			setHardware(ausgang, ziel);
			setIntern(DP.gartenAnzPumpe, ziel);
			aktualisiereGartenpumpeSymbol();
		} else {
			aktualisiereGartenpumpeAnzeigeFallback();
		}
		if (vorher !== ziel) {
			logInfo(`Garden pump: ${ziel ? 'ON' : 'OFF'} (${grund}) → ${ausgang}`);
		}
	}

	function steuereGartenpumpe(grund) {
		if (engineStoppt) {
			return;
		}
		if (!istGartenpumpeNachtruheKonfigAktiv()) {
			setIntern(DP.gartenAnzNachtruhe, false);
			setIntern(DP.gartenAktiv, false);
			setzeGartenpumpeHardware(false, grund || 'Nachtruhe deaktiviert');
			setIntern(DP.gartenAnzStatus, 'Inaktiv – Nachtruhe deaktiviert');
			gartenpumpeLauf.erzwungenAus = false;
			return;
		}

		const nachtGerade = aktualisiereNachtruheAnzeige();

		if (nachtGerade) {
			setIntern(DP.gartenAktiv, false);
			setzeGartenpumpeHardware(false, grund || 'Nachtruhe');
			setIntern(DP.gartenAnzStatus, `Nachtruhe ${nachtruheZeitfensterText()} – Pumpe aus`);
			gartenpumpeLauf.erzwungenAus = true;
			sperreVentileWegenNachtruhe('Nachtruhe');
			return;
		}

		if (gartenpumpeLauf.erzwungenAus) {
			gartenpumpeLauf.erzwungenAus = false;
			logInfo('Garden pump: Night quiet ended – pump on again');
			aktualisiereStatusNaechsteBewaesserung();
		}

		setIntern(DP.gartenAktiv, true);
		setzeGartenpumpeHardware(true, grund || 'Tagbetrieb');
		setIntern(DP.gartenAnzStatus, `Aktiv – Tagbetrieb (${nachtruheZeitfensterText()})`);
	}

	function migriereNachtruheZeitformat() {
		const zeitDefs = GARTEN_STATES_LIST.filter(
			s => s.id === DP.gartenNachtruheVon || s.id === DP.gartenNachtruheBis,
		);
		for (let i = 0; i < zeitDefs.length; i++) {
			const s = zeitDefs[i];
			const alt = existsState(s.id) ? getVal(s.id, s.val) : s.val;
			const neu = normalisiereNachtruheZeit(alt, s.val);
			const obj = existsObject(s.id) ? getObject(s.id) : null;
			const typeFalsch = obj && obj.common && obj.common.type !== 'string';
			if (!existsState(s.id) || typeFalsch) {
				if (existsState(s.id)) {
					try {
						deleteState(s.id);
					} catch (e) {
						logWarn(`deleteState ${s.id}: ${e}`);
					}
				}
				createStateBw(s.id, neu, s.common);
				logInfo(`Night quiet time state created: ${s.id} = ${neu}`);
			} else if (String(alt) !== neu) {
				setState(s.id, neu, true);
				logInfo(`Night quiet-time migrated: ${s.id} → ${neu}`);
			}
		}
	}

	function startGartenpumpeEvents() {
		on({ id: `${GARTEN_KONFIG}.*`, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false) {
				return;
			}
			let val = obj.state.val;
			if (obj.id === DP.gartenNachtruheVon || obj.id === DP.gartenNachtruheBis) {
				const fallback = obj.id === DP.gartenNachtruheVon ? NACHTRUHE_VON_DEFAULT : NACHTRUHE_BIS_DEFAULT;
				const roh = obj.state.val;
				val = normalisiereNachtruheZeit(roh, fallback);
				if (String(roh).trim() !== val) {
					logInfo(`Night quiet-time normalized: „${roh}“ → „${val}“`);
				}
			} else if (obj.id === DP.gartenNachtruheAktiv) {
				val = alsBool(obj.state.val, false);
			}
			setState(obj.id, val, true);
			steuereGartenpumpe('Konfig geändert');
		});
	}

	function leseVentilHardwareZustand(v) {
		const ausgang = leseHardwareZiel(v);
		if (!ausgang || !existsState(ausgang)) {
			return false;
		}
		return alsBool(getVal(ausgang, false), false);
	}

	function istIrgendeinVentilHardwareAn() {
		for (let i = 0; i < VENTILE.length; i++) {
			if (leseVentilHardwareZustand(VENTILE[i])) {
				return true;
			}
		}
		return false;
	}

	function aktualisierePumpeVisSteuerung() {
		const an = istIrgendeinVentilHardwareAn();
		const alt = alsBool(getVal(DP.gartenAnzPumpeVisSteuerung, false), false);
		if (an !== alt) {
			setIntern(DP.gartenAnzPumpeVisSteuerung, an);
		}
	}

	function sammleVentilAusgangStateIds() {
		const ids = [];
		const gesehen = new Set();
		function dazu(id) {
			const hw = String(id || '').trim();
			if (!hw || gesehen.has(hw)) {
				return;
			}
			gesehen.add(hw);
			ids.push(hw);
		}
		for (let i = 0; i < VENTILE.length; i++) {
			dazu(leseHardwareZiel(VENTILE[i]));
		}
		return ids;
	}

	function bindePumpeVisSteuerungQuellen() {
		for (let i = 0; i < pumpeVisSteuerungSubs.length; i++) {
			const sub = pumpeVisSteuerungSubs[i];
			if (sub) {
				unsubscribe(sub);
			}
		}
		pumpeVisSteuerungSubs = [];
		const ids = sammleVentilAusgangStateIds();
		if (ids.length) {
			pumpeVisSteuerungSubs.push(on({ id: ids, change: 'any' }, () => aktualisierePumpeVisSteuerung()));
		}
		aktualisierePumpeVisSteuerung();
	}

	function istFremdeHardwareEingabe(obj) {
		if (!obj?.state) {
			return false;
		}
		if (istSkriptQuelle(obj.state.from)) {
			return false;
		}
		return istNutzerEingabe(obj);
	}

	function konfigurierterAusgang(v) {
		return String(getVal(v && v.dp && v.dp.ausgang, '') || '').trim();
	}

	function ventilZuHardwareId(id) {
		const ziel = String(id || '').trim();
		if (!ziel) {
			return null;
		}
		let kanal = null;
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			if (leseHardwareZiel(v) === ziel || String(v.zielDefault || '') === ziel) {
				return v;
			}
			if (konfigurierterAusgang(v) === ziel) {
				return v;
			}
			if (!kanal && ventilKanalId(v.nr) === ziel) {
				kanal = v;
			}
		}
		return kanal;
	}

	function tab6ObjektId(v) {
		const liste = Array.isArray(g.EVENTS) ? g.EVENTS : [];
		const eintrag = v ? liste[v.nr - 1] : null;
		const ausTabelle = eintrag ? String(eintrag.name || '').trim() : '';
		if (ausTabelle) {
			return ausTabelle;
		}
		return konfigurierterAusgang(v) || leseHardwareZiel(v);
	}

	function tab6IstAn(v) {
		const vorgabe = g.WARTUNG_AUS_TAB6 || {};
		if (v && Object.prototype.hasOwnProperty.call(vorgabe, v.nr)) {
			return !!vorgabe[v.nr];
		}
		const id = tab6ObjektId(v);
		const hw = v ? leseHardwareZiel(v) : '';
		if (id && hw && id === hw) {
			return false;
		}
		return !!(id && existsState(id) && alsBool(getVal(id, false), false));
	}

	function synchronisiereWartungAusAusgaengen() {
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			if (!v || !v.dp.inWartung) {
				continue;
			}
			const id = tab6ObjektId(v);
			const hw = leseHardwareZiel(v);
			if (id && hw && id === hw) {
				continue;
			}
			const an = tab6IstAn(v);
			if (istVentilInWartung(v) === an) {
				continue;
			}
			setIntern(v.dp.inWartung, an);
			logInfo(`Valve ${v.nr}: maintenance follows Tab 6 ${tab6ObjektId(v)} → ${an ? 'On' : 'Off'}`);
		}
	}

	function ventilDarfDirektStarten(v) {
		if (!v) {
			return 'kein Ventil';
		}
		if (!leseHardwareZiel(v)) {
			return 'kein Ausgang';
		}
		if (istVentilInWartung(v)) {
			return 'maintenance';
		}
		if (istVentilWartung(v)) {
			return 'repair';
		}
		if (istSchwelleSperreAktiv(v)) {
			return 'thresholdLock';
		}
		if (allePumpenAus() && ventilHatPumpe(v)) {
			return 'Pumpen aus';
		}
		const wasser = wasserUeberspringGrund(v);
		if (wasser) {
			return wasser;
		}
		const belegt = hardwareZielBelegtVon(v);
		if (belegt) {
			return `gleiche Objekt-ID wie Ventil ${belegt.nr}`;
		}
		return '';
	}

	function starteVentilDirekt(v, grund, optionen) {
		const opts = optionen || {};
		if (!v) {
			return false;
		}
		if (ventilZyklusLaeuft(v)) {
			return true;
		}
		const sperre = ventilDarfDirektStarten(v);
		if (sperre) {
			logWarn(`Valve ${v.nr}: ${grund} blocked – ${sperre}`);
			return false;
		}
		setIntern(v.dp.pause, false);
		setzeVentil(v, true, grund);
		if (!ventilZyklusLaeuft(v)) {
			logWarn(`Valve ${v.nr}: ${grund} not started`);
			return false;
		}
		setVentilAusAnSchalter(v, true, true);
		if (!opts.ohnePartner && istVentilParallel(v)) {
			const nrs = leseParallelPartnerNrs(v);
			for (let i = 0; i < nrs.length; i += 1) {
				const partner = findeVentilZuNr(nrs[i]);
				if (partner) {
					starteVentilDirekt(partner, 'Parallelbetrieb', { ohnePartner: true });
				}
			}
		}
		return true;
	}

	function starteVentileOhneSchleife(grund) {
		const liste = VENTILE.slice().sort((a, b) => a.nr - b.nr);
		let anzahl = 0;
		for (let i = 0; i < liste.length; i += 1) {
			if (starteVentilDirekt(liste[i], grund, { ohnePartner: true })) {
				anzahl += 1;
			}
		}
		return anzahl;
	}

	function erweitereLaufendeManuelleSchleife(v) {
		if (!v || !istSchleifeLaeuft() || !schleifeLauf.manuellGestartet) {
			return false;
		}
		if (schleifeLauf.queue.some(eintrag => eintrag.nr === v.nr)) {
			if (!istVentilAktiv(v)) {
				setIntern(v.dp.pause, false);
				setIntern(v.dp.zustand, ZUSTAND.BEREIT);
				if (leseWiederholungenAktuelDp(v) <= 0) {
					startWiederholungenLauf(v);
				}
				schleifeLauf.ignoriert.delete(v.nr);
				schleifeLauf.ausAnEin.delete(v.nr);
				setVentilAusAnSchalter(v, true, true);
			}
			return true;
		}
		const aktuell = schleifeLauf.queue[schleifeLauf.index] || schleifeAktivesVentil();
		schleifeSetzeWiederholungenZumStart([v]);
		const sperre = schleifeUeberspringGrund(v);
		if (sperre) {
			logWarn(`Loop: manual Valve ${v.nr} not queued (${sperre})`);
			return false;
		}
		const alle = schleifeLauf.queue.concat(v);
		const startIndex = aktuell ? alle.findIndex(eintrag => eintrag.nr === aktuell.nr) : 0;
		schleifeLauf.queue = alle;
		schleifeLauf.index = startIndex >= 0 ? startIndex : 0;
		setVentilAusAnSchalter(v, true, true);
		logInfo(`Loop: manual Valve ${v.nr} queued; first Valve ${aktuell ? aktuell.nr : v.nr} stays active`);
		return true;
	}

	function starteAusgangMitTimer(v, id) {
		if (istVentilInWartung(v)) {
			logInfo(`Valve ${v.nr}: Output remains checked during maintenance, no Loop`);
			return;
		}
		if (schleifeIstNutzerPause()) {
			ausgangWiederAus(v, 'Schleifenpause');
			logInfo(`Valve ${v.nr}: Switch on blocked – Loop paused`);
			return;
		}
		if (istZeitsteuerungAktiv() || istSchleifenModusEin()) {
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v)) {
				return;
			}
			ausgangWiederAus(v, 'Zeitsteuerung');
			logInfo(`Valve ${v.nr}: switch blocked – start only through time control`);
			return;
		}
		if (istSchleifeLaeuft()) {
			if (schleifeLauf.manuellGestartet) {
				if (erweitereLaufendeManuelleSchleife(v)) {
					ausgangWiederAus(v, 'wartet auf aktiven Countdown');
					logInfo(`Manual: Valve ${v.nr} joins the running loop without changing its first Valve`);
				} else {
					ausgangWiederAus(v, 'Ventil gesperrt');
				}
				return;
			}
			stopSchleifeMitVentilen('Manuell neue Schleife');
		}
		if (startSchleife('manualStart', v.nr)) {
			logInfo(`Manual: ${id} starts a new loop at valve ${v.nr}`);
			return;
		}
		ausgangWiederAus(v, 'Schleife nicht gestartet');
		logWarn(`Manual: Valve ${v.nr} Loop not started (${id})`);
	}

	function ausgangWiederAus(v, grund) {
		setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
		logWarn(`Valve ${v.nr}: Output blocked – ${grund}`);
	}

	const wartungDirektBis = {};

	function istWartungDirekt(id) {
		return (wartungDirektBis[String(id || '').trim()] || 0) > Date.now();
	}

	function startWartungDirekt() {
		const id = `${DP_BASE}.maintenance.direct`;
		createStateBw(id, '', {
			name: 'Wartung Direkt',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		});
		on({ id, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false) {
				return;
			}
			const teile = String(obj.state.val || '').split('\t');
			const ziel = String(teile[0] || '').trim();
			const an = teile[1] === '1' || teile[1] === 'true';
			setState(id, '', true);
			if (!ziel) {
				return;
			}
			const pruefVentil = ventilZuHardwareId(ziel);
			if (an && istAnlagenNachtruheAktiv()) {
				logWarn(`maintenance: ${ziel} blocked – Night quiet`);
				return;
			}
			if (pruefVentil && pruefVentil.dp.inWartung) {
				setIntern(pruefVentil.dp.inWartung, an);
			} else if (ziel) {
				logWarn(`maintenance: no Valve to Object-ID ${ziel}`);
			}
			wartungDirektBis[ziel] = Date.now() + 4000;
			hardwareEigenBis[ziel] = Date.now() + HARDWARE_EIGEN_MS;
			try {
				const wert = existsState(ziel) ? konvertiereHardwareWert(ziel, an) : !!an;
				setState(ziel, wert, false);
				logInfo(`maintenance: ${ziel} ${an ? 'ON' : 'OFF'}`);
			} catch (err) {
				logWarn(`maintenance: Output ${ziel} not written (${err})`);
			}
		});
	}

	function behandleAusgangNutzerWechsel(obj) {
		if (istWartungDirekt(obj && obj.id)) {
			return;
		}
		if (istEigenesHardwareEcho(obj && obj.id)) {
			return;
		}
		if (!istFremdeHardwareEingabe(obj)) {
			return;
		}
		const v = ventilZuHardwareId(obj.id);
		if (!v) {
			return;
		}
		const an = alsBool(obj.state.val, false);
		const altAn = obj.oldState ? alsBool(obj.oldState.val, false) : !an;
		if (an === altAn) {
			return;
		}
		if (an && istWetterSchwelleSperreAktiv() && !ventilInOffenerWartung(v)) {
			ausgangWiederAus(v, 'Wetterschwelle');
			logInfo(`Valve ${v.nr}: Switch on blocked – Weather threshold`);
			return;
		}
		if (
			an &&
			(wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) &&
			!ventilInOffenerWartung(v)
		) {
			ausgangWiederAus(v, 'Tankbefüllung');
			logInfo(`Valve ${v.nr}: Switch on blocked – tank filling`);
			return;
		}
		if (an && istAnlagenNachtruheAktiv()) {
			ausgangWiederAus(v, 'Nachtruhe');
			return;
		}
		if (istVentilInWartung(v)) {
			logInfo(`Valve ${v.nr}: maintenance checks the Output, no Loop`);
			return;
		}
		if (!an) {
			if (istSchleifeLaeuft() && ventilGehoertZumLauf(v)) {
				ablaufVentilEntfaellt(v, 'Ausgang aus');
				return;
			}
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v)) {
				ventilNurSchliessen(v, 'Ausgang aus');
			}
			return;
		}
		if (istVentilWartung(v)) {
			ausgangWiederAus(v, 'repair');
			return;
		}
		if (istSchwelleSperreAktiv(v)) {
			ausgangWiederAus(v, 'thresholdLock');
			return;
		}
		if (istVentilPausiert(v)) {
			ausgangWiederAus(v, 'pause');
			return;
		}
		starteAusgangMitTimer(v, obj.id);
	}

	async function ladeVentilAusgaenge() {
		if (typeof holeFremdState !== 'function') {
			return;
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			const hw = leseHardwareZiel(v);
			if (!hw) {
				continue;
			}
			const st = await holeFremdState(hw);
			if (st) {
				logInfo(`Valve ${v.nr}: Output loaded ${hw} = ${st.val}`);
			} else {
				logWarn(`Valve ${v.nr}: Output ${hw} is in ioBroker not present`);
			}
		}
	}

	function bindeAusgangLaufQuellen() {
		for (let i = 0; i < ausgangLaufSubs.length; i++) {
			if (ausgangLaufSubs[i]) {
				unsubscribe(ausgangLaufSubs[i]);
			}
		}
		ausgangLaufSubs = [];
		const ids = sammleVentilAusgangStateIds();
		if (!ids.length) {
			return;
		}
		ausgangLaufSubs.push(on({ id: ids, change: 'ne' }, obj => behandleAusgangNutzerWechsel(obj)));
		if (typeof holeFremdState === 'function') {
			ids.forEach(id => holeFremdState(id));
		}
	}

	function startPumpeVisSteuerungEvents() {
		on({ id: VENTILE.map(v => v.dp.ausgang), change: 'ne' }, () => {
			bindePumpeVisSteuerungQuellen();
			bindeAusgangLaufQuellen();
		});
		bindePumpeVisSteuerungQuellen();
		bindeAusgangLaufQuellen();
	}

	// ─── NACHRICHTEN (WhatsApp / Telegram / E-Mail) ──────────────────────────────

	function adapterInstanzExistiert(adapterName, nr) {
		const sysId = `system.adapter.${adapterName}.${nr}`;
		if (typeof existsObject === 'function') {
			if (existsObject(sysId)) {
				return true;
			}
		}
		const inst = `${adapterName}.${nr}`;
		if (existsState(`${inst}.alive`)) {
			return true;
		}
		if (existsState(`${inst}.info.connection`)) {
			return true;
		}
		return false;
	}

	function findeAdapterInstanzen(adapterName) {
		if (typeof getInstancesOfAdapter === 'function') {
			try {
				const roh = getInstancesOfAdapter(adapterName);
				if (Array.isArray(roh) && roh.length) {
					return roh.filter(Boolean).map(String).sort();
				}
			} catch {
				/* ignore */
			}
		}
		const gefunden = [];
		for (let i = 0; i < 20; i++) {
			if (adapterInstanzExistiert(adapterName, i)) {
				gefunden.push(`${adapterName}.${i}`);
			}
		}
		return gefunden;
	}

	function findeWhatsAppInstanzen() {
		const alle = [];
		for (let i = 0; i < WHATSAPP_ADAPTER_NAMEN.length; i++) {
			const list = findeAdapterInstanzen(WHATSAPP_ADAPTER_NAMEN[i]);
			for (let j = 0; j < list.length; j++) {
				alle.push(list[j]);
			}
		}
		return alle;
	}

	function aktualisiereInstanzVorschlag(dpInstanzId, dpListeId, instanzen, fallback) {
		const fb = String(fallback || '').trim();
		const listeText = instanzen.length ? instanzen.join(', ') : fb || '– keine gefunden';
		const listeDef = EIGENE_STATES.find(s => s.id === dpListeId);
		if (listeDef) {
			erstelleDatenpunktWennFehlt(listeDef);
		}
		if (existsState(dpListeId)) {
			setIntern(dpListeId, listeText);
		}
		const instanzDef = EIGENE_STATES.find(s => s.id === dpInstanzId);
		if (instanzDef) {
			erstelleDatenpunktWennFehlt(instanzDef);
		}
		if (!existsState(dpInstanzId)) {
			return;
		}
		const aktuell = String(getVal(dpInstanzId, '') || '').trim();
		if (instanzen.length) {
			if (!aktuell || instanzen.indexOf(aktuell) === -1) {
				setIntern(dpInstanzId, instanzen[0]);
			}
		} else if (!aktuell && fb) {
			setIntern(dpInstanzId, fb);
		}
	}

	function aktualisiereNachrichtenInstanzListen() {
		aktualisiereInstanzVorschlag(
			DP.nachrichtenWhatsAppInstanz,
			DP.nachrichtenWhatsAppInstanzen,
			findeWhatsAppInstanzen(),
			WHATSAPP_INSTANZ_DEFAULT,
		);
		aktualisiereInstanzVorschlag(
			DP.nachrichtenTelegramInstanz,
			DP.nachrichtenTelegramInstanzen,
			findeAdapterInstanzen(TELEGRAM_ADAPTER_NAME),
			TELEGRAM_INSTANZ_DEFAULT,
		);
		aktualisiereInstanzVorschlag(
			DP.nachrichtenEmailInstanz,
			DP.nachrichtenEmailInstanzen,
			findeAdapterInstanzen('email'),
			'',
		);
		aktualisiereInstanzVorschlag(
			DP.nachrichtenPushoverInstanz,
			DP.nachrichtenPushoverInstanzen,
			findeAdapterInstanzen('pushover'),
			'',
		);
	}

	function istManuellerStartGrund(grund) {
		const g = String(grund || '');
		return g === 'manualStart' || g === 'manualOn' || /^valve\d+ Aus\/An$/.test(g);
	}

	function istZeitgestuerterStartGrund(grund) {
		return String(grund || '') === 'timer';
	}

	function sollNachrichtBeiStart(grund) {
		if (istManuellerStartGrund(grund)) {
			return alsBool(getVal(DP.nachrichtenBeiManuell, true), true);
		}
		if (istZeitgestuerterStartGrund(grund)) {
			return alsBool(getVal(DP.nachrichtenBeiZeit, true), true);
		}
		return false;
	}

	function istNachrichtenKanalAktiv() {
		return (
			alsBool(getVal(DP.nachrichtenWhatsAppAktiv, false), false) ||
			alsBool(getVal(DP.nachrichtenTelegramAktiv, false), false) ||
			alsBool(getVal(DP.nachrichtenEmailAktiv, false), false) ||
			alsBool(getVal(DP.nachrichtenPushoverAktiv, false), false)
		);
	}

	function formatZeitstempelNachricht(d) {
		const dt = d || new Date();
		const pad = n => String(n).padStart(2, '0');
		return `${pad(dt.getDate())}.${pad(dt.getMonth() + 1)}.${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
	}

	function ventilParameterHinweis(v) {
		const fehlt = [];
		const dauerRaw = getVal(v.dp.dauer, null);
		const wiederRaw = getVal(v.dp.wiederholungen, null);
		const dauer = parseInt(dauerRaw, 10);
		const wieder = parseInt(wiederRaw, 10);
		if (dauerRaw === null || dauerRaw === '' || isNaN(dauer) || dauer < 1) {
			fehlt.push('Dauer');
		}
		if (wiederRaw === null || wiederRaw === '' || isNaN(wieder) || wieder < 1) {
			fehlt.push('repetitions');
		}
		const ausgang = String(getVal(v.dp.ausgang, '') || '').trim();
		if (!ausgang) {
			fehlt.push('output');
		}
		return fehlt.length ? `Parameter nicht erfüllt (${fehlt.join(', ')})` : '';
	}

	function leseVentilNachrichtenStatus(v, kontext) {
		if (istVentilInWartung(v)) {
			return { aktiv: false, hinweis: 'gesperrt (Wartung)' };
		}
		if (istVentilWartung(v)) {
			return { aktiv: false, hinweis: 'gesperrt (Reparatur)' };
		}
		const param = ventilParameterHinweis(v);
		if (param) {
			return { aktiv: false, hinweis: param };
		}
		if (istVentilSchwelleGesperrt(v)) {
			return { aktiv: false, hinweis: 'gesperrt (Schwelle)' };
		}
		if (!istVentilFrei(v)) {
			return { aktiv: false, hinweis: 'Handschalter gesperrt' };
		}

		if (kontext === 'Schleife') {
			if (!istVentilInSchleifeAktiv(v.nr) && !zeitsteuerungDarfTrotzManuellSperre()) {
				return { aktiv: false, hinweis: 'gesperrt (nicht in Schleife)' };
			}
			const skip = schleifeUeberspringGrund(v);
			if (skip && skip !== 'Aktiviert=false' && skip !== 'nicht in Schleife') {
				const kurz = skip.replace('SchwelleSperre=true', 'threshold');
				return { aktiv: false, hinweis: `gesperrt (${kurz})` };
			}
			if (schleifeLauf.nachrichtVentil === v.nr) {
				return { aktiv: true, hinweis: 'angesteuert' };
			}
			return { aktiv: true, hinweis: 'bereit' };
		}

		if (istVentilPausiert(v)) {
			return { aktiv: false, hinweis: 'gesperrt (Pause)' };
		}
		if (istVentilAktiv(v) || schleifeLauf.nachrichtVentil === v.nr) {
			return { aktiv: true, hinweis: 'angesteuert' };
		}
		return { aktiv: true, hinweis: 'bereit' };
	}

	function leseTankstandFuerNachricht() {
		const pfad = leseTankWertAktuelPfad();
		let wert = null;
		if (pfad && existsState(pfad)) {
			wert = tankRundeWert(getVal(pfad, 0));
		} else if (existsState(DP.tankAnzIstwert)) {
			wert = tankRundeWert(getVal(DP.tankAnzIstwert, 0));
		}
		if (wert === null || wert === undefined || isNaN(wert)) {
			return 'keine Daten';
		}
		return `${wert} %`;
	}

	function istManuellerEndeGrund(grund) {
		const g = String(grund || '');
		return g === 'manualStart' || g === 'manualStop' || g === 'manualOn' || /^valve\d+ Aus\/An$/.test(g);
	}

	function sollNachrichtBeiEnde(grund) {
		if (grund === 'manualStop') {
			return alsBool(getVal(DP.nachrichtenBeiManuell, true), true);
		}
		if (istManuellerEndeGrund(grund) || istManuellerStartGrund(grund)) {
			return alsBool(getVal(DP.nachrichtenBeiManuell, true), true);
		}
		if (istZeitgestuerterStartGrund(grund)) {
			return alsBool(getVal(DP.nachrichtenBeiZeit, true), true);
		}
		return (
			alsBool(getVal(DP.nachrichtenBeiManuell, true), true) || alsBool(getVal(DP.nachrichtenBeiZeit, true), true)
		);
	}

	function leseVentilEndeHinweis(v, einzelVentil, kontext) {
		if (kontext === 'Schleife') {
			if (!istVentilInSchleifeAktiv(v.nr)) {
				return 'nicht in Schleife';
			}
			if (!istVentilFrei(v)) {
				return 'deaktiviert';
			}
			if (istVentilSchwelleGesperrt(v)) {
				return 'gesperrt (Schwelle)';
			}
			return 'beendet';
		}
		if (einzelVentil && einzelVentil.nr === v.nr) {
			return 'beendet';
		}
		if (istVentilAktiv(v)) {
			return 'läuft noch';
		}
		if (!istVentilFrei(v)) {
			return 'deaktiviert';
		}
		if (istVentilSchwelleGesperrt(v)) {
			return 'gesperrt (Schwelle)';
		}
		return 'beendet';
	}

	function formatAusloesungNachricht(grund, typ) {
		const g = String(grund || '');
		if (g === 'manualStart') {
			return typ === 'Ende' ? 'Manuell (Schleife beendet)' : 'Manuell (Schleife)';
		}
		if (g === 'manualStop') {
			return 'Manuell gestoppt';
		}
		if (g === 'timer') {
			return 'Zeitgesteuert';
		}
		if (/^valve\d+ Aus\/An$/.test(g)) {
			return g;
		}
		return g;
	}

	function textNaechsterStart() {
		const status = String(getVal(DP.status, '') || '').trim();
		if (status.indexOf('Nächster Autostart') === 0) {
			return status.replace(/^Nächster Autostart\s*/, '');
		}
		if (status.indexOf('Nächste Bewässerung') === 0) {
			return status.replace('Nächste Bewässerung ', '');
		}
		const naechste = berechneNaechsteBewaesserung(Date.now());
		if (naechste) {
			const pad = n => String(n).padStart(2, '0');
			return `${pad(naechste.getHours())}:${pad(naechste.getMinutes())} ${pad(naechste.getDate())}.${pad(naechste.getMonth() + 1)}.${naechste.getFullYear()}`;
		}
		return status || 'kein Start geplant';
	}

	function textAktuellesVentil() {
		const n =
			parseInt(schleifeLauf.nachrichtVentil, 10) || parseInt(getVal(DP.schleifeAktuellesVentil, 0), 10) || 0;
		return n > 0 ? `Ventil ${n}` : 'keines';
	}

	let naechsterStartGemeldet = null;
	const nachrichtenLaufStartMs = Date.now();

	function merkeNaechstenStartFuerNachricht(text) {
		const wert = String(text || '').trim();
		if (!wert) {
			return;
		}
		if (naechsterStartGemeldet === null || Date.now() - nachrichtenLaufStartMs < 20000) {
			naechsterStartGemeldet = wert;
			return;
		}
		if (wert === naechsterStartGemeldet) {
			return;
		}
		naechsterStartGemeldet = wert;
		if (istSchleifeLaeuft()) {
			return;
		}
		if (!istNachrichtenKanalAktiv()) {
			return;
		}
		if (!alsBool(getVal(DP.nachrichtenBeiZeit, true), true)) {
			return;
		}
		versendeNachrichten(baueBewaesserungNachricht('timer', 'Schleife', 'Start'), false);
		logInfo('Notifications: next Start');
	}

	function nachrichtenWarteMs() {
		const n = parseInt(getVal(DP.nachrichtenWartenSekunden, 0), 10);
		if (!isFinite(n) || n <= 0) {
			return 0;
		}
		return Math.min(300, n) * 1000;
	}

	function nachrichtIstStill() {
		return alsBool(getVal(DP.nachrichtenStill, false), false);
	}

	function nachrichtNurBeiFehler() {
		return alsBool(getVal(DP.nachrichtenNurFehler, false), false);
	}

	function nachrichtHatFehler() {
		for (let i = 0; i < VENTILE.length; i++) {
			const hinweis = String(leseVentilNachrichtenStatus(VENTILE[i], 'Schleife').hinweis || '');
			if (/gesperrt|Parameter nicht erfüllt/i.test(hinweis)) {
				return true;
			}
		}
		return false;
	}

	function sendeNachrichtVerzoegert(fn) {
		const ms = nachrichtenWarteMs();
		if (!ms) {
			fn();
			return;
		}
		merkeTimeout(fn, ms);
	}

	function nachrichtZusatzAn(key) {
		return alsBool(getVal(DP[key], false), false);
	}

	function textZeitraumOhneBewaesserung() {
		const aktiv = alsBool(getVal(PAUSE_AKTIV, false), false);
		const von = pauseKurz(getVal(PAUSE_VON, '')) || '–';
		const bis = pauseKurz(getVal(PAUSE_BIS, '')) || '–';
		if (!aktiv) {
			return `Zeitraum ohne Bewässerung: inaktiv (${von} bis ${bis})`;
		}
		const lage = pauseFensterTrifft(new Date()) ? 'Bewässerung derzeit gestoppt' : 'Bewässerung derzeit nach Plan';
		return `Zeitraum ohne Bewässerung: ${von} bis ${bis}, jedes Jahr (${lage})`;
	}

	function textVentilEinstellungenNachricht() {
		const zeilen = ['Ventil-Einstellungen:'];
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			const dauer = getVal(v.dp.dauer, '');
			const wieder = getVal(v.dp.wiederholungen, '');
			const ausgang = String(getVal(v.dp.ausgang, '') || '').trim() || 'kein Ausgang';
			zeilen.push(
				`- Ventil ${v.nr}: ${dauer === '' || dauer === null ? '–' : dauer} min, ${wieder === '' || wieder === null ? '–' : wieder}×, ${ausgang}`,
			);
		}
		return zeilen.join('\n');
	}

	function textAstroNachricht() {
		const zeilen = ['Astro:'];
		const nrs = schaltzeitNummern().filter(nr => istSchaltzeitAktiv(nr) && istSchaltzeitAstro(nr));
		if (!nrs.length) {
			zeilen.push('- kein Astro aktiv');
			return zeilen.join('\n');
		}
		nrs.forEach(nr => {
			zeilen.push(`- Schaltzeit ${nr}: ${formatSchaltzeitAnzeige(nr, new Date())}`);
		});
		return zeilen.join('\n');
	}

	function textSchaltzeitenNachricht() {
		const zeilen = ['Schaltzeiten:'];
		const pad = n => String(n).padStart(2, '0');
		const nrs = schaltzeitNummern().filter(nr => istSchaltzeitAktiv(nr));
		if (!nrs.length) {
			zeilen.push('- keine aktive Schaltzeit');
			return zeilen.join('\n');
		}
		nrs.forEach(nr => {
			const z = leseSchaltzeitFest(nr);
			const art = istSchaltzeitAstro(nr) ? 'Astro' : 'fest';
			zeilen.push(`- Schaltzeit ${nr}: ${pad(z.h)}:${pad(z.min)} (${art})`);
		});
		return zeilen.join('\n');
	}

	function textEingestellteDauer() {
		const teile = VENTILE.map(v => `Ventil ${v.nr} ${leseBewaesserungsdauerMin(v)} min`);
		return `Eingestellte Dauer: ${teile.join(', ')}`;
	}

	function textSchleifeWiederholungen() {
		const teile = VENTILE.map(v => {
			const soll = leseWiederholungen(v);
			const nochRoh = getVal(v.dp.wiederholungenAktuel, null);
			const noch = parseInt(nochRoh, 10);
			const rest = isFinite(noch) ? `, noch ${Math.max(0, noch)}` : '';
			return `Ventil ${v.nr} ${soll}×${rest}`;
		});
		return `Schleife Wiederholungen: ${teile.join(', ')}`;
	}

	function textTankanzeige() {
		const stand = leseTankstandFuerNachricht();
		const unten = tankRundeWert(getVal(DP.tankAnzUnten, 20));
		const oben = tankRundeWert(getVal(DP.tankAnzOben, 90));
		const status = String(getVal(DP.tankAnzStatus, '') || '').trim() || '–';
		return `Tankanzeige: ${stand} (unten ${unten} %, oben ${oben} %, ${status})`;
	}

	function textPumpenstatus() {
		const gartenAn = alsBool(getVal(DP.gartenAnzPumpe, false), false);
		const gartenStatus = String(getVal(DP.gartenAnzStatus, '') || '').trim();
		const brunnen = String(getVal(DP.tankAnzStatus, '') || '').trim() || '–';
		const garten = gartenStatus ? `${gartenAn ? 'EIN' : 'AUS'} – ${gartenStatus}` : gartenAn ? 'EIN' : 'AUS';
		return `Pumpenstatus: Gartenpumpe ${garten}. Brunnenpumpe: ${brunnen}`;
	}

	function textWartungNachricht() {
		const reparatur = VENTILE.filter(v => istVentilWartung(v)).map(v => v.nr);
		const wartung = VENTILE.filter(v => istVentilInWartung(v)).map(v => v.nr);
		const teile = [];
		if (reparatur.length) {
			teile.push(`Reparatur: Ventil ${reparatur.join(', ')}`);
		}
		if (wartung.length) {
			teile.push(`Wartung: Ventil ${wartung.join(', ')}`);
		}
		return teile.length ? teile.join(' | ') : 'Wartung: kein Ventil';
	}

	const freieAnzeigeAbos = new Set();

	function istFreieObjektId(zeile) {
		return /^[A-Za-z0-9_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/.test(zeile);
	}

	function sichereFreieAnzeigeAbos(text) {
		String(text || '')
			.split(/\r?\n/)
			.forEach(roh => {
				const id = roh.trim();
				if (!istFreieObjektId(id) || freieAnzeigeAbos.has(id)) {
					return;
				}
				freieAnzeigeAbos.add(id);
				try {
					on({ id, change: 'any' }, () => {});
				} catch {
					/* fremde ID bleibt Text, bis ein Wert ankommt */
				}
			});
	}

	function textFreieAnzeige() {
		if (!nachrichtZusatzAn('nachrichtenAnzeigeFreiAktiv')) {
			return '';
		}
		const roh = String(getVal(DP.nachrichtenAnzeigeFrei, '') || '');
		const zeilen = roh
			.split(/\r?\n/)
			.map(s => s.trim())
			.filter(Boolean);
		if (!zeilen.length) {
			return '';
		}
		sichereFreieAnzeigeAbos(roh);
		const out = ['Eigene Anzeige:'];
		zeilen.forEach(zeile => {
			if (!istFreieObjektId(zeile)) {
				out.push(`- ${zeile}`);
				return;
			}
			const wert = existsState(zeile) ? getVal(zeile, '–') : '–';
			out.push(`- ${zeile}: ${wert}`);
		});
		return out.join('\n');
	}

	function nachrichtZusatzZeilen() {
		const zeilen = [];
		if (nachrichtZusatzAn('nachrichtenAnzeigePause')) {
			zeilen.push('', textZeitraumOhneBewaesserung());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeVentil')) {
			zeilen.push('', textVentilEinstellungenNachricht());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeAstro')) {
			zeilen.push('', textAstroNachricht());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeSchaltzeit')) {
			zeilen.push('', textSchaltzeitenNachricht());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeWartung')) {
			zeilen.push('', textWartungNachricht());
		}
		const frei = textFreieAnzeige();
		if (frei) {
			zeilen.push('', frei);
		}
		return zeilen;
	}

	function eigeneAuswahlHatPunkt() {
		const keys = [
			'nachrichtenAnzeigeNaechster',
			'nachrichtenAnzeigeAktuell',
			'nachrichtenAnzeigeStart',
			'nachrichtenAnzeigeStopp',
			'nachrichtenAnzeigeUhrzeit',
			'nachrichtenAnzeigeTank',
			'nachrichtenAnzeigeVentile',
			'nachrichtenAnzeigeVentil1',
			'nachrichtenAnzeigeVentil2',
			'nachrichtenAnzeigeVentil3',
			'nachrichtenAnzeigeVentil4',
			'nachrichtenAnzeigeDauer',
			'nachrichtenAnzeigeWiederholungen',
			'nachrichtenAnzeigeTankanzeige',
			'nachrichtenAnzeigePumpe',
			'nachrichtenAnzeigePause',
			'nachrichtenAnzeigeVentil',
			'nachrichtenAnzeigeAstro',
			'nachrichtenAnzeigeSchaltzeit',
			'nachrichtenAnzeigeWartung',
			'nachrichtenAnzeigeFreiAktiv',
		];
		return keys.some(key => nachrichtZusatzAn(key));
	}

	function textEigeneAuswahl(grund, kontext, typ, einzelVentil) {
		const istEnde = typ === 'Ende';
		const zeilen = [];
		if (nachrichtZusatzAn('nachrichtenAnzeigeStart') && !istEnde) {
			zeilen.push(`Start: ${formatAusloesungNachricht(grund, typ)}`);
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeStopp') && istEnde) {
			zeilen.push(`Stopp: ${formatAusloesungNachricht(grund, typ)}`);
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeNaechster')) {
			zeilen.push(`Nächster Start: ${textNaechsterStart()}`);
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeAktuell')) {
			zeilen.push(`Gerade angesteuert: ${istEnde ? 'keines' : textAktuellesVentil()}`);
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeUhrzeit')) {
			zeilen.push(`Zeit: ${formatZeitstempelNachricht()}`);
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeTank')) {
			const tankText = leseTankstandFuerNachricht();
			setIntern(DP.nachrichtenAnzTankstand, tankText);
			zeilen.push(`Wassertank: ${tankText}`);
		}
		VENTILE.forEach(v => {
			const alleVentile = nachrichtZusatzAn('nachrichtenAnzeigeVentile');
			const einzelVentilAlt = v.nr <= 4 && nachrichtZusatzAn(`nachrichtenAnzeigeVentil${v.nr}`);
			if (!alleVentile && !einzelVentilAlt) {
				return;
			}
			const hinweis = istEnde
				? leseVentilEndeHinweis(v, einzelVentil, kontext)
				: leseVentilNachrichtenStatus(v, kontext).hinweis;
			zeilen.push(`Ventil ${v.nr}: ${hinweis}`);
		});
		if (nachrichtZusatzAn('nachrichtenAnzeigeDauer')) {
			zeilen.push(textEingestellteDauer());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeWiederholungen')) {
			zeilen.push(textSchleifeWiederholungen());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigeTankanzeige')) {
			zeilen.push(textTankanzeige());
		}
		if (nachrichtZusatzAn('nachrichtenAnzeigePumpe')) {
			zeilen.push(textPumpenstatus());
		}
		const zusatz = nachrichtZusatzZeilen();
		if (!zeilen.length && !zusatz.length) {
			return eigeneAuswahlHatPunkt() ? '' : 'Eigene Auswahl: nichts angehakt.';
		}
		return zeilen.concat(zusatz).join('\n').replace(/^\n+/, '');
	}

	function baueBewaesserungNachricht(grund, kontext, typ, einzelVentil) {
		const istEnde = typ === 'Ende';
		const ausloesung = formatAusloesungNachricht(grund, typ);
		const stil = String(getVal(DP.nachrichtenStil, 'normal') || 'normal');
		if (stil === 'auswahl') {
			return textEigeneAuswahl(grund, kontext, typ, einzelVentil);
		}
		const kopf = [
			'Bewässerung',
			`Nächster Start: ${textNaechsterStart()}`,
			`Gerade angesteuert: ${istEnde ? 'keines' : textAktuellesVentil()}`,
		];
		if (stil === 'kurz') {
			return kopf.join('\n');
		}
		const zeilen = kopf.concat([`Auslösung: ${ausloesung}`, `Zeit: ${formatZeitstempelNachricht()}`]);
		if (alsBool(getVal(DP.nachrichtenTankstand, true), true) || stil === 'ausfuehrlich') {
			const tankText = leseTankstandFuerNachricht();
			setIntern(DP.nachrichtenAnzTankstand, tankText);
			zeilen.push(`Wassertank: ${tankText}`);
		}
		zeilen.push('', 'Ventile:');
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			const hinweis = istEnde
				? leseVentilEndeHinweis(v, einzelVentil, kontext)
				: leseVentilNachrichtenStatus(v, kontext).hinweis;
			zeilen.push(`- Ventil ${v.nr}: ${hinweis}`);
		}
		if (stil === 'ausfuehrlich') {
			zeilen.push('', 'Ausführlich: gesperrte Ventile und nicht erfüllte Parameter stehen in der Ventilliste.');
		}
		return zeilen.join('\n');
	}

	function formatNachrichtenAntwort(val) {
		if (val === undefined || val === null) {
			return '';
		}
		if (typeof val === 'object') {
			try {
				return JSON.stringify(val);
			} catch {
				return String(val);
			}
		}
		return String(val);
	}

	function parseNachrichtenAntwortWert(val) {
		if (val === undefined || val === null) {
			return val;
		}
		if (typeof val !== 'string') {
			return val;
		}
		const s = val.trim();
		if (!s.startsWith('{') && !s.startsWith('[')) {
			return val;
		}
		try {
			return JSON.parse(s);
		} catch {
			return val;
		}
	}

	function werteAdapterErfolgText(kanal, text) {
		const s = String(text || '');
		if (!s) {
			return null;
		}
		if (kanal === 'WhatsApp' && /message sent|gesendet|sent successfully|success|erfolg/i.test(s)) {
			return { ok: true, detail: 'OK' };
		}
		if (kanal === 'E-Mail' && istSmtpErfolg(s)) {
			return { ok: true, detail: 'OK' };
		}
		if (/error|fehlgeschlagen|failed|denied|not sent/i.test(s)) {
			return { ok: false, detail: s };
		}
		return null;
	}

	function werteKanalVersandErgebnis(kanal, arg1, arg2) {
		for (let i = 0; i < 2; i++) {
			let val = i === 0 ? arg1 : arg2;
			if (val === undefined || val === null) {
				continue;
			}
			val = parseNachrichtenAntwortWert(val);
			if (typeof val === 'object' && !Array.isArray(val)) {
				const adapterErgebnis = werteAdapterErfolgObjekt(kanal, val);
				if (adapterErgebnis) {
					return adapterErgebnis;
				}
				if (val.error) {
					return { ok: false, detail: formatNachrichtenAntwort(val.error) };
				}
			}
			if (typeof val === 'string') {
				const textErgebnis = werteAdapterErfolgText(kanal, val);
				if (textErgebnis) {
					return textErgebnis;
				}
			}
		}
		if (
			arg1 !== undefined &&
			arg1 !== null &&
			arg1 !== false &&
			arg1 !== 0 &&
			arg1 !== '0' &&
			arg2 !== undefined &&
			arg2 !== null
		) {
			const detail = formatNachrichtenAntwort(arg1);
			return { ok: false, detail: detail || 'unbekannter Fehler' };
		}
		const val = parseNachrichtenAntwortWert(arg2 !== undefined ? arg2 : arg1);
		if (val === undefined || val === null) {
			return { ok: true, detail: '' };
		}
		if (typeof val === 'number') {
			return { ok: val === 0, detail: String(val) };
		}
		if (val === true) {
			return { ok: true, detail: '' };
		}
		if (val === false) {
			return { ok: false, detail: 'abgelehnt' };
		}
		if (typeof val === 'object' && !Array.isArray(val)) {
			const adapterErgebnis = werteAdapterErfolgObjekt(kanal, val);
			if (adapterErgebnis) {
				return adapterErgebnis;
			}
			return { ok: true, detail: '' };
		}
		const s = formatNachrichtenAntwort(val).trim();
		if (!s || s === '0') {
			return { ok: true, detail: '' };
		}
		const textErgebnis = werteAdapterErfolgText(kanal, s);
		if (textErgebnis) {
			return textErgebnis;
		}
		return { ok: false, detail: s };
	}

	function istSmtpErfolg(text) {
		const s = String(text || '');
		return /^2\d{2}\b/.test(s) || /\bOK\b/i.test(s);
	}

	function werteEmailVersandObjekt(val) {
		if (!val || typeof val !== 'object') {
			return null;
		}
		if (val.error) {
			return { ok: false, detail: formatNachrichtenAntwort(val.error) };
		}
		const msg = val.result || val.message || val.response || val.text;
		if (msg && istSmtpErfolg(msg)) {
			return { ok: true, detail: 'OK' };
		}
		if (msg && /error|fehlgeschlagen|failed/i.test(String(msg))) {
			return { ok: false, detail: String(msg) };
		}
		if (val.messageId || val.result || val.message) {
			return { ok: true, detail: 'OK' };
		}
		return { ok: true, detail: '' };
	}

	function werteWhatsAppVersandObjekt(val) {
		if (!val || typeof val !== 'object') {
			return null;
		}
		if (val.error) {
			return { ok: false, detail: formatNachrichtenAntwort(val.error) };
		}
		const msg = String(val.result || val.message || val.response || val.text || '');
		if (/message sent|gesendet|sent successfully|success|erfolg/i.test(msg)) {
			return { ok: true, detail: 'OK' };
		}
		if (msg && /error|fehlgeschlagen|failed|denied|not sent/i.test(msg)) {
			return { ok: false, detail: msg };
		}
		if (val.result || val.message) {
			return { ok: true, detail: 'OK' };
		}
		return { ok: true, detail: '' };
	}

	function werteTelegramMessageIdMap(val) {
		if (val === undefined || val === null) {
			return null;
		}
		let obj = val;
		if (Array.isArray(val)) {
			if (!val.length) {
				return null;
			}
			const eintrag = val[0];
			if (typeof eintrag === 'string' && eintrag.trim()) {
				try {
					obj = JSON.parse(eintrag);
				} catch {
					return null;
				}
			} else if (eintrag && typeof eintrag === 'object' && !Array.isArray(eintrag)) {
				obj = eintrag;
			} else {
				return null;
			}
		} else if (typeof val === 'string' && val.trim()) {
			try {
				obj = JSON.parse(val);
			} catch {
				return null;
			}
		}
		if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
			return null;
		}
		const keys = Object.keys(obj);
		if (!keys.length) {
			return null;
		}
		for (let i = 0; i < keys.length; i++) {
			const v = obj[keys[i]];
			if (v === undefined || v === null) {
				return null;
			}
			if (typeof v !== 'number' && typeof v !== 'string') {
				return null;
			}
		}
		return { empfaenger: keys.length, map: obj };
	}

	function werteTelegramVersandErgebnis(arg1, arg2) {
		for (let i = 0; i < 2; i++) {
			const val = i === 0 ? arg1 : arg2;
			if (val === undefined || val === null) {
				continue;
			}
			if (val === 0 || val === '0') {
				return { ok: true, detail: '' };
			}
			if (typeof val === 'number' && val > 0) {
				return { ok: true, detail: `${val} Empfänger` };
			}
			const mapInfo = werteTelegramMessageIdMap(val);
			if (mapInfo) {
				return {
					ok: true,
					detail: mapInfo.empfaenger === 1 ? 'OK' : `${mapInfo.empfaenger} Empfänger`,
				};
			}
		}
		if (
			arg1 !== undefined &&
			arg1 !== null &&
			arg1 !== false &&
			arg1 !== 0 &&
			arg1 !== '0' &&
			arg2 !== undefined &&
			arg2 !== null
		) {
			const detail = formatNachrichtenAntwort(arg1);
			return { ok: false, detail: detail || 'unbekannter Fehler' };
		}
		const val = arg2 !== undefined ? arg2 : arg1;
		if (val === undefined || val === null) {
			return { ok: true, detail: '' };
		}
		if (val === true) {
			return { ok: true, detail: '' };
		}
		if (val === false) {
			return { ok: false, detail: 'abgelehnt' };
		}
		if (typeof val === 'object') {
			if (val.error) {
				return { ok: false, detail: formatNachrichtenAntwort(val.error) };
			}
			const msg = val.result || val.message || val.response || val.text;
			if (msg && /error|fehlgeschlagen|failed/i.test(String(msg))) {
				return { ok: false, detail: String(msg) };
			}
			if (msg) {
				return { ok: true, detail: 'OK' };
			}
			return { ok: true, detail: '' };
		}
		const s = formatNachrichtenAntwort(val).trim();
		if (!s || s === '0') {
			return { ok: true, detail: '' };
		}
		if (/error|fehlgeschlagen|failed/i.test(s)) {
			return { ok: false, detail: s };
		}
		return { ok: false, detail: s };
	}

	function werteAdapterErfolgObjekt(kanal, val) {
		if (kanal === 'E-Mail') {
			return werteEmailVersandObjekt(val);
		}
		if (kanal === 'WhatsApp') {
			return werteWhatsAppVersandObjekt(val);
		}
		return null;
	}

	function werteNachrichtenVersandErgebnis(kanal, arg1, arg2) {
		if (kanal === 'Telegram') {
			return werteTelegramVersandErgebnis(arg1, arg2);
		}
		if (kanal === 'WhatsApp' || kanal === 'E-Mail') {
			return werteKanalVersandErgebnis(kanal, arg1, arg2);
		}
		let err = arg1;
		let res = arg2;
		if (arg2 === undefined && arg1 && typeof arg1 === 'object' && !Array.isArray(arg1)) {
			const adapterErgebnis = werteAdapterErfolgObjekt(kanal, arg1);
			if (adapterErgebnis) {
				return adapterErgebnis;
			}
			if (!arg1.error) {
				err = null;
				res = arg1;
			}
		}
		if (err !== undefined && err !== null && err !== false && err !== 0 && err !== '0') {
			const detail = formatNachrichtenAntwort(err);
			return { ok: false, detail: detail || 'unbekannter Fehler' };
		}
		const val = res !== undefined ? res : err;
		if (val === undefined || val === null) {
			return { ok: true, detail: '' };
		}
		if (typeof val === 'number') {
			if (kanal === 'Telegram') {
				if (val === 0) {
					return { ok: true, detail: '' };
				}
				if (val > 0) {
					return { ok: true, detail: `${val} Empfänger` };
				}
				return { ok: false, detail: `Fehlercode ${val}` };
			}
			return { ok: val === 0, detail: String(val) };
		}
		if (val === true) {
			return { ok: true, detail: '' };
		}
		if (val === false) {
			return { ok: false, detail: 'abgelehnt' };
		}
		if (typeof val === 'object') {
			const adapterErgebnis = werteAdapterErfolgObjekt(kanal, val);
			if (adapterErgebnis) {
				return adapterErgebnis;
			}
			if (val.error) {
				return { ok: false, detail: formatNachrichtenAntwort(val.error) };
			}
			const msg = val.result || val.message || val.response || val.text;
			if (msg && /error|fehlgeschlagen|failed/i.test(String(msg))) {
				return { ok: false, detail: String(msg) };
			}
			if (msg) {
				return { ok: true, detail: 'OK' };
			}
			return { ok: true, detail: '' };
		}
		const s = formatNachrichtenAntwort(val).trim();
		if (!s || s === '0') {
			return { ok: kanal === 'Telegram', detail: s || '0' };
		}
		if (kanal === 'E-Mail' && istSmtpErfolg(s)) {
			return { ok: true, detail: 'OK' };
		}
		return { ok: false, detail: s };
	}

	function meldeNachrichtenVersand(kanal, instanz, test, ergebnis) {
		const info = test ? `${kanal} Test` : kanal;
		const status = ergebnis.ok
			? `${info} gesendet (${instanz}${ergebnis.detail ? `, ${ergebnis.detail}` : ''})`
			: `${info} Fehler (${instanz}): ${ergebnis.detail || 'unbekannt'}`;
		setIntern(DP.nachrichtenAnzStatus, status);
		if (ergebnis.ok) {
			logInfo(`Notifications: ${status}`);
		} else {
			logWarn(`Notifications: ${status}`);
		}
	}

	function leseTelegramUserMap(instanz) {
		const usersId = `${instanz}.communicate.users`;
		if (!existsState(usersId)) {
			return {};
		}
		let val = getVal(usersId, '');
		if (typeof val === 'string' && val.trim()) {
			try {
				val = JSON.parse(val);
			} catch {
				return {};
			}
		}
		if (Array.isArray(val)) {
			const map = {};
			for (let i = 0; i < val.length; i++) {
				const eintrag = String(val[i] || '').trim();
				if (eintrag) {
					map[eintrag] = { userName: eintrag };
				}
			}
			return map;
		}
		if (val && typeof val === 'object') {
			return val;
		}
		return {};
	}

	function leseTelegramAuthEintraege(instanz) {
		const map = leseTelegramUserMap(instanz);
		const eintraege = [];
		for (const chatId in map) {
			if (!Object.prototype.hasOwnProperty.call(map, chatId)) {
				continue;
			}
			const u = map[chatId];
			const name = u && typeof u === 'object' ? u.userName || u.firstName || chatId : String(u || chatId);
			eintraege.push(`${name} (${chatId})`);
		}
		return eintraege;
	}

	function baueTelegramSendPayload(text, instanz) {
		const payload = { text };
		if (nachrichtIstStill()) {
			payload.disable_notification = true;
		}
		const chatIdCfg = String(getVal(DP.nachrichtenTelegramChatId, '') || '').trim();
		const userCfg = String(getVal(DP.nachrichtenTelegramUser, '') || '').trim();
		if (chatIdCfg) {
			payload.chatId = chatIdCfg;
			return payload;
		}
		if (userCfg) {
			payload.user = userCfg.replace(/^@/, '');
			return payload;
		}
		const map = leseTelegramUserMap(instanz);
		const chatIds = Object.keys(map);
		if (chatIds.length === 1) {
			const chatId = chatIds[0];
			const u = map[chatId];
			payload.chatId = chatId;
			if (u?.userName) {
				payload.user = u.userName;
			}
		}
		return payload;
	}

	function aktualisiereTelegramAuthInfo(instanz) {
		const eintraege = leseTelegramAuthEintraege(instanz);
		const chatIdCfg = String(getVal(DP.nachrichtenTelegramChatId, '') || '').trim();
		const requestChatId = String(getVal(`${instanz}.communicate.requestChatId`, '') || '').trim();
		let info;
		if (eintraege.length) {
			info = `Auth OK: ${eintraege.join(', ')}`;
		} else if (chatIdCfg) {
			info = `Kein User in Liste – sende an Chat-ID ${chatIdCfg}`;
		} else if (requestChatId) {
			info = `Nicht authentifiziert – chatId ${requestChatId} in Telegram_ChatId eintragen oder /password senden`;
		} else {
			info = 'Kein User authentifiziert – Bot: /password DEIN_PASSWORT (nicht nur /start)';
		}
		setIntern(DP.nachrichtenTelegramAuthInfo, info);
		return eintraege.length > 0 || !!chatIdCfg;
	}

	function sendeTelegramNachricht(text, test) {
		const instanz = String(getVal(DP.nachrichtenTelegramInstanz, '') || '').trim();
		if (!instanz) {
			setIntern(DP.nachrichtenAnzStatus, 'Telegram: keine Instanz gewählt');
			logWarn('Notifications: Telegram – no instance configured');
			return;
		}
		const bereit = aktualisiereTelegramAuthInfo(instanz);
		const payload = baueTelegramSendPayload(text, instanz);
		if (!bereit && !payload.chatId && !payload.user) {
			const msg = 'Telegram: kein Empfänger – zuerst /password PASSWORT an Bot senden';
			setIntern(DP.nachrichtenAnzStatus, msg);
			logWarn(`Notifications: ${msg}`);
			return;
		}
		const nachVersand = (arg1, arg2) => {
			meldeNachrichtenVersand('Telegram', instanz, test, werteNachrichtenVersandErgebnis('Telegram', arg1, arg2));
		};
		sendeNachrichtVerzoegert(() => {
			try {
				sendTo(instanz, 'send', payload, nachVersand);
			} catch (e) {
				setIntern(DP.nachrichtenAnzStatus, `Telegram Fehler: ${e}`);
				logWarn(`Notifications: Telegram ${e}`);
			}
		});
	}

	function sendeWhatsAppNachricht(text, test) {
		const instanz = String(getVal(DP.nachrichtenWhatsAppInstanz, '') || '').trim();
		if (!instanz) {
			setIntern(DP.nachrichtenAnzStatus, 'WhatsApp: keine Instanz gewählt');
			logWarn('Notifications: WhatsApp – no instance configured');
			return;
		}
		const nachVersand = (arg1, arg2) => {
			const ergebnis = werteNachrichtenVersandErgebnis('WhatsApp', arg1, arg2);
			meldeNachrichtenVersand('WhatsApp', instanz, test, ergebnis);
		};
		sendeNachrichtVerzoegert(() => {
			try {
				sendTo(instanz, 'send', { text }, nachVersand);
			} catch (e) {
				setIntern(DP.nachrichtenAnzStatus, `WhatsApp Fehler: ${e}`);
				logWarn(`Notifications: WhatsApp ${e}`);
			}
		});
	}

	function sendeEmailNachricht(text, test) {
		const instanz = String(getVal(DP.nachrichtenEmailInstanz, '') || '').trim();
		const adresse = String(getVal(DP.nachrichtenEmailAdresse, '') || '').trim();
		if (!adresse) {
			setIntern(DP.nachrichtenAnzStatus, 'E-Mail: keine Adresse eingetragen');
			if (test) {
				logInfo('Notifications: E-Mail Test – please configure Email_Address');
			} else {
				logWarn('Notifications: E-Mail – no address configured');
			}
			return;
		}
		const betreff = 'Bewässerung';
		const nachVersand = (arg1, arg2) => {
			const ergebnis = werteNachrichtenVersandErgebnis('E-Mail', arg1, arg2);
			meldeNachrichtenVersand('E-Mail', adresse, test, ergebnis);
		};
		sendeNachrichtVerzoegert(() => {
			try {
				const emailZiel = instanz || 'email';
				sendTo(
					emailZiel,
					{
						to: adresse,
						subject: betreff,
						text,
					},
					nachVersand,
				);
			} catch (e) {
				setIntern(DP.nachrichtenAnzStatus, `E-Mail Fehler: ${e}`);
				logWarn(`Notifications: E-Mail ${e}`);
			}
		});
	}

	function versendeNachrichten(text, test) {
		if (!test && nachrichtNurBeiFehler() && !nachrichtHatFehler()) {
			setIntern(DP.nachrichtenAnzStatus, 'Kein Fehler – Nachricht übersprungen');
			return;
		}
		const kanaele = [];
		setIntern(DP.nachrichtenAnzLetzte, text);

		if (alsBool(getVal(DP.nachrichtenWhatsAppAktiv, false), false)) {
			sendeWhatsAppNachricht(text, test);
			kanaele.push('WhatsApp');
		}
		if (alsBool(getVal(DP.nachrichtenTelegramAktiv, false), false)) {
			sendeTelegramNachricht(text, test);
			kanaele.push('Telegram');
		}
		if (alsBool(getVal(DP.nachrichtenEmailAktiv, false), false)) {
			sendeEmailNachricht(text, test);
			kanaele.push('E-Mail');
		}
		if (alsBool(getVal(DP.nachrichtenPushoverAktiv, false), false)) {
			sendePushoverNachricht(text, test);
			kanaele.push('Pushover');
		}

		if (!kanaele.length) {
			setIntern(DP.nachrichtenAnzStatus, test ? 'Test: kein Kanal aktiv' : 'Kein Kanal aktiv');
			return;
		}
		setIntern(DP.nachrichtenAnzVersand, `${formatZeitstempelNachricht()} – ${kanaele.join(', ')}`);
	}

	function sendeBewaesserungStartNachricht(grund, kontext) {
		if (!sollNachrichtBeiStart(grund)) {
			return;
		}
		if (!istNachrichtenKanalAktiv()) {
			return;
		}
		const text = baueBewaesserungNachricht(grund, kontext, 'Start');
		if (!text) {
			return;
		}
		versendeNachrichten(text, false);
		logInfo(`Notifications: watering start (${grund})`);
	}

	function sendeBewaesserungEndeNachricht(grund, kontext, einzelVentil) {
		if (!sollNachrichtBeiEnde(grund)) {
			return;
		}
		if (!istNachrichtenKanalAktiv()) {
			return;
		}
		const text = baueBewaesserungNachricht(grund, kontext, 'Ende', einzelVentil);
		if (!text) {
			return;
		}
		versendeNachrichten(text, false);
		logInfo(`Notifications: watering end (${grund})`);
	}

	function sendePushoverNachricht(text, test) {
		const instanz = String(getVal(DP.nachrichtenPushoverInstanz, '') || '').trim();
		if (!instanz) {
			setIntern(DP.nachrichtenAnzStatus, 'Pushover: keine Instanz gewählt');
			logWarn('Notifications: Pushover – no instance configured');
			return;
		}
		const nachVersand = (arg1, arg2) => {
			meldeNachrichtenVersand('Pushover', instanz, test, werteNachrichtenVersandErgebnis('Pushover', arg1, arg2));
		};
		const still = nachrichtIstStill();
		sendeNachrichtVerzoegert(() => {
			try {
				sendTo(
					instanz,
					'send',
					{
						message: text,
						title: 'Bewässerung',
						priority: still ? -1 : 0,
					},
					nachVersand,
				);
			} catch (e) {
				setIntern(DP.nachrichtenAnzStatus, `Pushover Fehler: ${e}`);
				logWarn(`Notifications: Pushover ${e}`);
			}
		});
	}

	function baueNachrichtenTestText(kanal) {
		return [
			'Bewässerung',
			`Test über ${kanal}`,
			`Nächster Start: ${textNaechsterStart()}`,
			`Gerade angesteuert: ${textAktuellesVentil()}`,
			'Dies ist eine Testnachricht. Betreff der E-Mail: Bewässerung.',
		].join('\n');
	}

	function startNachrichtenEvents() {
		on({ id: DP.nachrichtenWhatsAppTest, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false || !obj.state.val) {
				return;
			}
			setState(DP.nachrichtenWhatsAppTest, false, true);
			setIntern(DP.nachrichtenAnzLetzte, baueNachrichtenTestText('WhatsApp'));
			sendeWhatsAppNachricht(baueNachrichtenTestText('WhatsApp'), true);
		});
		on({ id: DP.nachrichtenTelegramTest, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false || !obj.state.val) {
				return;
			}
			setState(DP.nachrichtenTelegramTest, false, true);
			setIntern(DP.nachrichtenAnzLetzte, baueNachrichtenTestText('Telegram'));
			sendeTelegramNachricht(baueNachrichtenTestText('Telegram'), true);
		});
		on({ id: DP.nachrichtenEmailTest, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false || !obj.state.val) {
				return;
			}
			setState(DP.nachrichtenEmailTest, false, true);
			setIntern(DP.nachrichtenAnzLetzte, baueNachrichtenTestText('E-Mail'));
			sendeEmailNachricht(baueNachrichtenTestText('E-Mail'), true);
		});
		on({ id: DP.nachrichtenPushoverTest, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false || !obj.state.val) {
				return;
			}
			setState(DP.nachrichtenPushoverTest, false, true);
			setIntern(DP.nachrichtenAnzLetzte, baueNachrichtenTestText('Pushover'));
			sendePushoverNachricht(baueNachrichtenTestText('Pushover'), true);
		});
	}

	function initNachrichtenSteuerung() {
		migriereNachrichtenKonfigPfade();
		for (const s of NACHRICHTEN_STATES_LIST) {
			erstelleDatenpunktWennFehlt(s);
		}
		pruefeNachrichtenKonfigVollstaendig();
		aktualisiereNachrichtenInstanzListen();
		aktualisiereTelegramAuthInfo(
			String(getVal(DP.nachrichtenTelegramInstanz, TELEGRAM_INSTANZ_DEFAULT) || TELEGRAM_INSTANZ_DEFAULT).trim(),
		);
		setIntern(DP.nachrichtenAnzTankstand, leseTankstandFuerNachricht());
		startNachrichtenEvents();
		if (nachrichtZusatzAn('nachrichtenAnzeigeFreiAktiv')) {
			sichereFreieAnzeigeAbos(getVal(DP.nachrichtenAnzeigeFrei, ''));
		}
		logInfo('Notification module started');
	}

	// ─── VENTIL-STEUERUNG (pro Ventil) ───────────────────────────────────────────

	function findeVentilZuDp(id) {
		if (!id || typeof id !== 'string') {
			return null;
		}
		for (const v of VENTILE) {
			if (id.startsWith(`${v.base}.`)) {
				return v;
			}
		}
		return null;
	}

	function behandleVentilKonfigAenderung(v, obj) {
		if (!obj?.id) {
			return;
		}
		const id = obj.id;
		if (id === v.dp.aktiviert) {
			return;
		}
		if (id === v.dp.feuchtSensor || id === v.dp.tempSensor || id === v.dp.wasserSensor) {
			startFeuchtigkeitSensor(v);
			startTemperaturSensor(v);
			startWasserSensor(v);
			return;
		}
		if (id === v.dp.ausgang) {
			bindePumpeVisSteuerungQuellen();
			return;
		}
		if (id === v.dp.dauer || id === v.dp.wiederholungen) {
			if (!istVentilAktiv(v)) {
				setRestzeitZyklus(v, 0);
			}
			aktualisiereRestzeitAnzeige(v);
			aktualisiereSchleifenGesamtzeitUeberwachung();
		}
	}

	function startGlobaleVentilKonfigEvents() {
		on({ id: `${DP_BASE}.valve*.config.*`, change: 'any' }, obj => {
			const v = findeVentilZuDp(obj.id);
			if (v) {
				behandleVentilKonfigAenderung(v, obj);
			}
		});
	}

	function startGlobaleVentilRestzeitEvents() {
		on({ id: `${DP_BASE}.valve*.control.currentRepetitions`, change: 'any' }, obj => {
			const v = findeVentilZuDp(obj.id);
			if (v) {
				aktualisiereRestzeitAnzeige(v);
			}
		});
	}

	function behandleVentilSchwelleAenderung(v) {
		aktualisiereWasserSchwelle(v);
		aktualisiereSchwellePruefung(v);
		pruefeSchwelleVentilStarts();
	}

	function startGlobaleSchwelleEvents() {
		for (let i = 0; i < VENTILE.length; i++) {
			const v = VENTILE[i];
			const ids = [
				v.dp.shwFeuchtAktiv,
				v.dp.shwFeuchtUnten,
				v.dp.shwFeuchtWert,
				v.dp.shwTempAktiv,
				v.dp.shwTempUnten,
				v.dp.shwTempWert,
				v.dp.shwWasserAktiv,
				v.dp.shwWasserUnten,
				v.dp.shwWasserOben,
				v.dp.shwWasserVerzoegerung,
				v.dp.shwWasserVerzoegerungAus,
				v.dp.shwWasserVergleich,
				v.dp.shwWasserZeit,
				v.dp.shwWasserZeitInvertieren,
				v.dp.wasserArt,
				v.dp.wasserZustand,
				v.dp.pumpeSteuern,
				v.dp.pumpeAusgang,
				v.dp.shwVergleich,
				v.dp.shwFeuchtVergleich,
				v.dp.shwTempVergleich,
			];
			on({ id: ids, change: 'any' }, () => behandleVentilSchwelleAenderung(v));
		}
	}

	function leseCountdownSek(v) {
		return leseBewaesserungsdauerMin(v) * 60;
	}

	function formatRestzeitAnzeige(gesamtRestSek) {
		return String(Math.max(0, parseInt(gesamtRestSek, 10) || 0));
	}

	function berechneRestzeitAnzeigeSek(v) {
		if (v.lauf && v.lauf.pauseGespeichert) {
			return Math.ceil(Math.max(0, v.lauf.gesamtRestBeiPause) / 1000);
		}
		if (!leseVentilAusAnSchalter(v)) {
			return 0;
		}
		const wieder = parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
		return Math.max(0, wieder * leseCountdownSek(v));
	}

	function leseRestzeitAnzeigeSek(v) {
		return Math.max(0, parseInt(String(getVal(v.dp.restzeitAnzeige, '0')), 10) || 0);
	}

	function istVentilBewaesserungLaeuft(v) {
		return leseRestzeitAnzeigeSek(v) > 0 || istVentilAktiv(v);
	}

	function aktualisiereRestzeitAnzeige(v) {
		setRestzeitAnzeigeGesamt(v, berechneRestzeitAnzeigeSek(v));
	}

	function setRestzeitZyklus(v, restSek) {
		const sek = Math.max(0, parseInt(restSek, 10) || 0);
		setIntern(v.dp.restzeit, sek);
	}

	function setRestzeitAnzeigeGesamt(v, restSek) {
		setIntern(v.dp.restzeitAnzeige, formatRestzeitAnzeige(restSek));
	}

	function setRestzeitIdle(v) {
		setRestzeitZyklus(v, 0);
		setRestzeitAnzeigeGesamt(v, 0);
	}

	function leseVentilAusAnSchalter(v) {
		if (existsState(v.dp.ausAn)) {
			return alsBool(getVal(v.dp.ausAn, false), false);
		}
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			return alsBool(getVal(V1_MANUELL_ALT, false), false);
		}
		return false;
	}

	function ventilKanalId(nr) {
		return `${DP_BASE}.valve${nr}`;
	}

	function leseHardwareZiel(v) {
		const konfiguriert = String(getVal(v.dp.ausgang, '') || '').trim();
		if (konfiguriert && konfiguriert !== ventilKanalId(v.nr)) {
			return konfiguriert;
		}

		// Wie bei der bisherigen manuellen Steuerung: Bei einem leeren kanonischen
		// Ausgang den vorhandenen englischen Konfigurationswert desselben Ventils nutzen.
		const englischId = `${DP_BASE}.valve${v.nr}.config.valve${v.nr}Output`;
		const englisch = String(getVal(englischId, '') || '').trim();
		if (englisch && englisch !== ventilKanalId(v.nr)) {
			return englisch;
		}

		// Bestehende Test-/Standardausgänge bleiben der letzte Fallback. Ein nicht
		// vorhandener Standardausgang darf dagegen keinen Bewässerungslauf vortäuschen.
		const standard = String(v.zielDefault || '').trim();
		return standard && existsState(standard) ? standard : '';
	}

	function istVentilFrei(v) {
		return alsBool(getVal(v.dp.aktiviert, true), true);
	}

	function istVentilWartung(v) {
		return alsBool(getVal(v.dp.wartung, false), false);
	}

	function istVentilInWartung(v) {
		return !!(v && v.dp.inWartung && alsBool(getVal(v.dp.inWartung, false), false));
	}

	function stoppeSpuelTakt(v) {
		if (!v || !v.lauf) {
			return;
		}
		if (v.lauf.spuelTimer) {
			merkeClearTimeout(v.lauf.spuelTimer);
			v.lauf.spuelTimer = null;
		}
		v.lauf.spuelPhaseEin = false;
	}

	function sollSpuelTakt(v) {
		if (!v || !istVentilflushMode(v) || istVentilWartung(v) || istAnlagenNachtruheAktiv()) {
			return false;
		}
		if (istVentilInWartung(v)) {
			return true;
		}
		if (istVentilPausiert(v) || istZustandPause(v)) {
			return false;
		}
		return !!(istVentilAktiv(v) || istVentilBewaesserungLaeuft(v));
	}

	function planeSpuelTakt(v) {
		if (!v || !v.lauf) {
			return;
		}
		if (!sollSpuelTakt(v)) {
			stoppeSpuelTakt(v);
			return;
		}
		const hw = leseHardwareZiel(v);
		if (!hw) {
			stoppeSpuelTakt(v);
			return;
		}
		const dauern = spuelEinAusSek(v);
		const einPhase = !v.lauf.spuelPhaseEin;
		v.lauf.spuelPhaseEin = einPhase;
		setHardware(hw, einPhase ? ZIEL_WERT_EIN : ZIEL_WERT_AUS);
		if (v.lauf.spuelTimer) {
			merkeClearTimeout(v.lauf.spuelTimer);
		}
		const ms = Math.max(0.2, einPhase ? dauern.ein : dauern.aus) * 1000;
		v.lauf.spuelTimer = merkeTimeout(() => {
			v.lauf.spuelTimer = null;
			planeSpuelTakt(v);
		}, ms);
	}

	function aktualisiereSpuelTakt(v) {
		if (!v) {
			return;
		}
		if (sollSpuelTakt(v)) {
			if (!v.lauf.spuelTimer) {
				v.lauf.spuelPhaseEin = false;
				planeSpuelTakt(v);
			}
			return;
		}
		stoppeSpuelTakt(v);
		if (istVentilInWartung(v) && !istVentilWartung(v) && !istAnlagenNachtruheAktiv()) {
			const hw = leseHardwareZiel(v);
			if (hw) {
				setHardware(hw, ZIEL_WERT_EIN);
			}
		}
	}

	function halteWartungAusgangOffen(v) {
		if (istAnlagenNachtruheAktiv()) {
			return;
		}
		if (!v || !istVentilInWartung(v) || istVentilWartung(v)) {
			return;
		}
		if (istVentilflushMode(v)) {
			aktualisiereSpuelTakt(v);
			return;
		}
		const hw = leseHardwareZiel(v);
		if (!hw) {
			return;
		}
		setHardware(hw, ZIEL_WERT_EIN);
	}

	function halteWartungAusgaengeOffen() {
		setzeWartungAusgaenge(true);
	}

	function setzeWartungAusgaenge(offen) {
		if (offen && istAnlagenNachtruheAktiv()) {
			return;
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			if (!v || !istVentilInWartung(v) || istVentilWartung(v)) {
				continue;
			}
			if (offen && istVentilflushMode(v)) {
				aktualisiereSpuelTakt(v);
				continue;
			}
			stoppeSpuelTakt(v);
			const hw = leseHardwareZiel(v);
			if (!hw) {
				continue;
			}
			setHardware(hw, offen ? ZIEL_WERT_EIN : ZIEL_WERT_AUS);
		}
	}

	function istSchleifePausiert() {
		if (!istSchleifeLaeuft()) {
			return false;
		}
		if (wasserPauseAktiv || sensorPauseAktiv || pumpenTankPauseAktiv || wassertankPauseAktiv) {
			return true;
		}
		const v = schleifeAktivesVentil();
		return !!(v && (istVentilPausiert(v) || istZustandPause(v)));
	}

	function andereSchleifenPause(ausser) {
		if (ausser !== 'wasser' && wasserPauseAktiv) {
			return true;
		}
		if (ausser !== 'sensor' && sensorPauseAktiv) {
			return true;
		}
		if (ausser !== 'tank' && pumpenTankPauseAktiv) {
			return true;
		}
		if (ausser !== 'wassertank' && wassertankPauseAktiv) {
			return true;
		}
		return false;
	}

	function istVentilAblaufGesperrt(v) {
		return istVentilWartung(v) || istVentilInWartung(v);
	}

	function ablaufSperrGrund(v) {
		if (istVentilInWartung(v)) {
			return 'maintenance';
		}
		if (istVentilWartung(v)) {
			return 'repair';
		}
		return '';
	}

	function istVentilParallel(v) {
		return alsBool(getVal(v.dp.parallel, false), false);
	}

	function istVentilPausiert(v) {
		return getVal(v.dp.pause, false) === true;
	}

	function istZustandPause(v) {
		return parseInt(getVal(v.dp.zustand, ZUSTAND.BEREIT), 10) === ZUSTAND.PAUSE;
	}

	function pruefeLaufBeendet(v) {
		const wieder = parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
		if (wieder === 0 && istZustandPause(v)) {
			if (istSchleifeLaeuft() && schleifeLauf.ausAnEin.has(v.nr) && !schleifeLauf.ignoriert.has(v.nr)) {
				return;
			}
			setVentilAusAnSchalter(v, false, true);
			setIntern(v.dp.pause, false);
			logInfo(`Valve ${v.nr}: currentRepetitions=0 + State=Pause → Off/On=false, Pause=false`);
		}
	}

	function setWiederholungenAktuelSchleife(v, n) {
		const wert = Math.max(0, parseInt(n, 10) || 0);
		v.lauf.wiederholungAktuell = wert;
		setIntern(v.dp.wiederholungenAktuel, wert);
		aktualisiereRestzeitAnzeige(v);
	}

	function setWiederholungenAktuel(v, n) {
		const wert = Math.max(0, parseInt(n, 10) || 0);
		setIntern(v.dp.wiederholungenAktuel, wert);
		aktualisiereRestzeitAnzeige(v);
		pruefeLaufBeendet(v);
	}

	function resetWiederholungenLauf(v) {
		v.lauf.wiederholungAktuell = 0;
		setWiederholungenAktuel(v, 0);
	}

	function startWiederholungenLauf(v) {
		v.lauf.wiederholungAktuell = leseWiederholungen(v);
		setWiederholungenAktuel(v, v.lauf.wiederholungAktuell);
	}

	function leseWiederholungen(v) {
		const konfig = v.lauf && Number.isFinite(v.lauf.gruppenWiederholungen) ? v.lauf.gruppenWiederholungen : getVal(v.dp.wiederholungen, KONFIG_WIEDERHOLUNGEN_DEFAULT);
		const w = parseInt(konfig, 10);
		return Math.max(1, Math.min(99, isNaN(w) ? KONFIG_WIEDERHOLUNGEN_DEFAULT : w));
	}

	function leseBewaesserungsdauerMin(v) {
		const konfig = v.lauf && Number.isFinite(v.lauf.gruppenDauerMin) ? v.lauf.gruppenDauerMin : getVal(v.dp.dauer, KONFIG_DAUER_DEFAULT);
		const d = parseInt(konfig, 10);
		return Math.max(1, Math.min(120, isNaN(d) ? KONFIG_DAUER_DEFAULT : d));
	}

	function leseGesamtzeitMin(v) {
		return leseBewaesserungsdauerMin(v) * leseWiederholungen(v);
	}

	function leseGesamtzeitSek(v) {
		return leseGesamtzeitMin(v) * 60;
	}

	function istVentilAktiv(v) {
		return getVal(v.dp.aktiv, false) === true;
	}

	/**
	 * Countdown läuft wirklich. Ein gesetztes Aktiv ohne Restzeit gilt nicht als Lauf.
	 *
	 * @param v
	 */
	function ventilZyklusLaeuft(v) {
		return !!(v && v.lauf && v.lauf.laufEndeMs > Date.now());
	}

	function setzeZustandBewaesserung(v) {
		const kurz = formatDatumKurzDe(Date.now());
		setIntern(v.dp.zustand, ZUSTAND.BEWAESSERUNG);
		setIntern(v.dp.letzteBewaesserung, kurz);
		aktualisiereStatusNaechsteBewaesserung();
	}

	function speichereLaufzustand(v) {
		const l = v.lauf;
		if (l.gesamtEndeMs) {
			l.gesamtRestBeiPause = Math.max(0, l.gesamtEndeMs - Date.now());
		}
		if (l.laufEndeMs) {
			l.zyklusRestBeiPause = Math.max(0, l.laufEndeMs - Date.now());
		}
		l.pauseGespeichert = l.gesamtRestBeiPause > 0 || l.zyklusRestBeiPause > 0 || l.wiederholungAktuell > 0;
	}

	function loescheLaufzustand(v) {
		const l = v.lauf;
		l.pauseGespeichert = false;
		l.gesamtRestBeiPause = 0;
		l.zyklusRestBeiPause = 0;
		l.messpunktLaufIgnoriert = false;
	}

	function wiederherstelleGesamtEnde(v) {
		const l = v.lauf;
		if (l.gesamtRestBeiPause > 0) {
			l.gesamtEndeMs = Date.now() + l.gesamtRestBeiPause;
		}
	}

	function stoppeLaufTimerOhneReset(v) {
		const l = v.lauf;
		if (l.endeTimer) {
			merkeClearTimeout(l.endeTimer);
			l.endeTimer = null;
		}
		if (l.restzeitTicker) {
			merkeClearInterval(l.restzeitTicker);
			l.restzeitTicker = null;
		}
		l.gesamtEndeMs = 0;
		l.laufEndeMs = 0;
	}

	function aktualisiereGesamtRestzeit(v) {
		const l = v.lauf;
		if (!l.gesamtEndeMs) {
			return;
		}
		const restMs = Math.max(0, l.gesamtEndeMs - Date.now());
		setRestzeitAnzeigeGesamt(v, Math.ceil(restMs / 1000));
		if (restMs <= 0) {
			l.gesamtRestBeiPause = 0;
		}
	}

	function aktualisiereZyklusRestzeit(v) {
		const l = v.lauf;
		if (!l.laufEndeMs) {
			return;
		}
		const restMs = Math.max(0, l.laufEndeMs - Date.now());
		const restSek = Math.ceil(restMs / 1000);
		setRestzeitZyklus(v, restSek);
		if (restMs <= 0) {
			ventilZyklusBeendet(v, 'Countdown beendet');
		}
	}

	function tickRestzeiten(v) {
		aktualisiereGesamtRestzeit(v);
		aktualisiereZyklusRestzeit(v);
	}

	function starteRestzeitTicker(v) {
		const l = v.lauf;
		if (l.restzeitTicker) {
			return;
		}
		tickRestzeiten(v);
		l.restzeitTicker = merkeInterval(() => tickRestzeiten(v), 1000);
	}

	function starteCountdown(v, grund) {
		const l = v.lauf;
		if (l.endeTimer) {
			merkeClearTimeout(l.endeTimer);
			l.endeTimer = null;
		}
		l.laufEndeMs = 0;
		wiederherstelleGesamtEnde(v);
		const dauerMin = leseBewaesserungsdauerMin(v);
		const zyklusMs = l.zyklusRestBeiPause > 0 ? l.zyklusRestBeiPause : leseCountdownSek(v) * 1000;
		const dauerSek = Math.ceil(zyklusMs / 1000);
		l.zyklusRestBeiPause = 0;
		l.laufEndeMs = Date.now() + zyklusMs;
		tickRestzeiten(v);
		starteRestzeitTicker(v);
		l.endeTimer = merkeTimeout(() => ventilZyklusBeendet(v, `Timer (${dauerSek} s, ${grund})`), zyklusMs);
		logInfo(`Valve ${v.nr}: Countdown ${dauerSek} s (${dauerMin} min, ${grund})`);
	}

	function stoppeZyklusCountdown(v) {
		const l = v.lauf;
		if (l.endeTimer) {
			merkeClearTimeout(l.endeTimer);
			l.endeTimer = null;
		}
		l.laufEndeMs = 0;
	}

	function stoppeCountdown(v) {
		stoppeLaufTimerOhneReset(v);
		loescheLaufzustand(v);
	}

	function fortsetzenNachPause(v) {
		if (istAnlagenNachtruheAktiv()) {
			return false;
		}
		if (istWetterSchwelleSperreAktiv() && !ventilInOffenerWartung(v)) {
			return false;
		}
		const l = v.lauf;
		if (!l.pauseGespeichert) {
			return false;
		}
		l.zyklusBeendetLaeuft = false;
		const hw = leseHardwareZiel(v);
		const hatZyklus = l.zyklusRestBeiPause > 0;
		const hatWiederholungen = l.wiederholungAktuell > 0;
		if (hatZyklus || hatWiederholungen) {
			if (existsState(hw)) {
				setHardware(hw, ZIEL_WERT_EIN);
			}
			setIntern(v.dp.aktiv, true);
			setzeZustandBewaesserung(v);
			l.pauseGespeichert = false;
			starteCountdown(v, 'Fortsetzen');
			logInfo(
				`Valve ${v.nr} resumed – Display ${getVal(v.dp.restzeitAnzeige)}, Repetitions ${l.wiederholungAktuell}`,
			);
			return true;
		}
		if (l.gesamtRestBeiPause > 0) {
			wiederherstelleGesamtEnde(v);
			starteRestzeitTicker(v);
			l.pauseGespeichert = false;
			logInfo(`Valve ${v.nr} resumed – aggregate countdown (${getVal(v.dp.restzeitAnzeige)} s)`);
			return true;
		}
		l.pauseGespeichert = false;
		return false;
	}

	// ─── WETTERDATEN ─────────────────────────────────────────────────────────────
	// config.Quellpfad_* → Messwerte.* (Live-Abo + Sync alle 5 min)

	function leseWetterdatenVal(id, fallback) {
		if (!existsState(id)) {
			return fallback;
		}
		const s = getState(id);
		return s && s.val !== null && s.val !== undefined ? s.val : fallback;
	}

	function leseWetterdatenBool(id, fallback) {
		return alsBool(leseWetterdatenVal(id, fallback), fallback);
	}

	function leseWetterAnbieter() {
		return String(
			leseWetterdatenVal(`${WETTERDATEN_KONFIG}.weatherProvider`, WETTER_ANBIETER_DEFAULT) ||
				WETTER_ANBIETER_DEFAULT,
		).trim();
	}

	function parseWetterAnbieterInstanz(anbieter) {
		const m = String(anbieter || '')
			.trim()
			.match(/^([^.]+)\.(\d+)$/);
		if (!m) {
			return null;
		}
		return { name: m[1], nr: parseInt(m[2], 10) || 0 };
	}

	function istWetterAnbieterVerfuegbar(anbieter) {
		const a = String(anbieter || '').trim();
		if (!a) {
			return false;
		}
		if (a === 'Eigene Daten') {
			return true;
		}
		const p = parseWetterAnbieterInstanz(a);
		if (!p) {
			return false;
		}
		return adapterInstanzExistiert(p.name, p.nr);
	}

	function leereWetterdatenQuellpfade() {
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			setIntern(`${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`, '');
		}
	}

	function entferneVerwaisteWetterQuellpfade() {
		let n = 0;
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			const pfad = leseWetterdatenQuellpfad(typ);
			if (!pfad || !istAutomatischerWetterQuellpfad(pfad)) {
				continue;
			}
			setIntern(`${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`, '');
			n++;
		}
		return n;
	}

	function migriereWetterKonfigLeerOhneAdapter() {
		const anbieter = leseWetterAnbieter();
		if (!anbieter) {
			const n = entferneVerwaisteWetterQuellpfade();
			if (n) {
				logInfo(`Weather: ${n} legacy source paths without provider removed`);
			}
			return;
		}
		if (anbieter === 'Eigene Daten') {
			return;
		}
		if (!istWetterAnbieterVerfuegbar(anbieter)) {
			logInfo(`Weather: provider „${anbieter}“ not installed – configuration reset`);
			setIntern(`${WETTERDATEN_KONFIG}.weatherProvider`, '');
			setIntern(`${WETTERDATEN_KONFIG}.openMeteoLocation`, '');
			leereWetterdatenQuellpfade();
		}
	}

	function leseAnbieterSpeicher() {
		const roh = leseWetterdatenVal(ANBIETER_SPEICHER_ID, '{}');
		if (roh && typeof roh === 'object') {
			return roh;
		}
		try {
			return JSON.parse(String(roh || '{}'));
		} catch {
			return {};
		}
	}

	function schreibeAnbieterSpeicher(speicher) {
		setIntern(ANBIETER_SPEICHER_ID, JSON.stringify(speicher));
	}

	function sammleAktuelleAnbieterKonfig() {
		const cfg = {};
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			cfg[`${weatherSourcePathSegment(typ)}`] = leseWetterdatenQuellpfad(typ);
		}
		cfg.openMeteoLocation = String(leseWetterdatenVal(`${WETTERDATEN_KONFIG}.openMeteoLocation`, '') || '').trim();
		return cfg;
	}

	function hatGespeicherteAnbieterKonfig(konfig) {
		if (!konfig || typeof konfig !== 'object') {
			return false;
		}
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			if (String(konfig[`${weatherSourcePathSegment(WETTERDATEN_TYPEN[i])}`] || '').trim()) {
				return true;
			}
		}
		return false;
	}

	function speichereAnbieterKonfig(anbieter) {
		const key = String(anbieter || '').trim();
		if (!key) {
			return;
		}
		const speicher = leseAnbieterSpeicher();
		speicher[key] = sammleAktuelleAnbieterKonfig();
		schreibeAnbieterSpeicher(speicher);
	}

	function wendeAnbieterKonfig(anbieter, konfig) {
		const key = String(anbieter || '').trim();
		if (!key || key === 'Eigene Daten') {
			if (!hatGespeicherteAnbieterKonfig(konfig)) {
				return false;
			}
		}

		let openMeteoOrt = '';
		let quellpfade = null;

		if (hatGespeicherteAnbieterKonfig(konfig)) {
			quellpfade = {};
			for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
				const typ = WETTERDATEN_TYPEN[i];
				quellpfade[typ] = String(konfig[`${weatherSourcePathSegment(typ)}`] || '').trim();
			}
			openMeteoOrt = String(konfig.openMeteoLocation || '').trim();
		} else if (key !== 'Eigene Daten') {
			openMeteoOrt =
				key === 'open-meteo-weather.0' && istGueltigerOpenMeteoOrt(konfig?.openMeteoLocation)
					? konfig.openMeteoLocation
					: leseOpenMeteoOrt();
			quellpfade = baueWetterQuellpfade(key, openMeteoOrt);
		}

		if (!quellpfade) {
			return false;
		}

		if (key === 'open-meteo-weather.0') {
			if (istGueltigerOpenMeteoOrt(openMeteoOrt)) {
				setIntern(`${WETTERDATEN_KONFIG}.openMeteoLocation`, openMeteoOrt);
			} else {
				bereinigeOpenMeteoOrtSpeicher();
			}
		}

		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			setIntern(`${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`, quellpfade[typ] || '');
		}
		return true;
	}

	/**
	 * Nur Ortsname für Open-Meteo (z. B. Neu_Wulmstorf) – keine State-IDs, keine Adapter-Pfade
	 *
	 * @param ort
	 */
	function istGueltigerOpenMeteoOrt(ort) {
		const s = String(ort || '').trim();
		if (!s) {
			return false;
		}
		if (s === `${WETTERDATEN_KONFIG}.openMeteoLocation`) {
			return false;
		}
		if (
			s.includes('0_userdata.') ||
			s.includes('smart-watering.') ||
			s.includes('Beregnungswerk') ||
			s.includes('MeineBewaesserung')
		) {
			return false;
		}
		if (/\.0\./.test(s) || s.indexOf('.') !== -1) {
			return false;
		}
		return /^[A-Za-z0-9_-]+$/.test(s);
	}

	function leseOpenMeteoOrt() {
		const roh = String(leseWetterdatenVal(`${WETTERDATEN_KONFIG}.openMeteoLocation`, '') || '').trim();
		if (istGueltigerOpenMeteoOrt(roh)) {
			return roh;
		}
		const standortPfad = leseWetterdatenQuellpfad('location');
		if (standortPfad && istStandortInstanzPfad(standortPfad)) {
			const ort = standortPfad.split('.').pop();
			if (istGueltigerOpenMeteoOrt(ort)) {
				return ort;
			}
		}
		return OPEN_METEO_ORT_DEFAULT;
	}

	function bereinigeOpenMeteoOrtSpeicher() {
		const id = `${WETTERDATEN_KONFIG}.openMeteoLocation`;
		const roh = String(leseWetterdatenVal(id, '') || '').trim();
		const neu = leseOpenMeteoOrt();
		if (roh !== neu) {
			setIntern(id, neu);
			if (roh) {
				logInfo(`openMeteoLocation cleaned: „${roh}“ → „${neu}“`);
			}
		}
		return neu;
	}

	function istKaputterOpenMeteoQuellpfad(pfad) {
		const p = String(pfad || '').trim();
		if (!p.startsWith('open-meteo-weather.0.')) {
			return false;
		}
		if (istStandortInstanzPfad(p)) {
			return !istGueltigerOpenMeteoOrt(p.split('.').pop());
		}
		const m = p.match(/^open-meteo-weather\.0\.(.+?)\.weather\./);
		if (!m) {
			return true;
		}
		return !istGueltigerOpenMeteoOrt(m[1]);
	}

	function istStandortInstanzPfad(quellPfad) {
		return quellPfad.indexOf('open-meteo-weather.0.') !== -1 && quellPfad.indexOf('.weather.') === -1;
	}

	function leseStandortAnzeige(quellPfad) {
		if (istStandortInstanzPfad(quellPfad)) {
			return quellPfad.split('.').pop().replace(/_/g, ' ') || 'Keine Daten';
		}
		if (existsState(quellPfad)) {
			const val = getState(quellPfad).val;
			if (val !== null && val !== undefined && val !== '') {
				return val;
			}
		}
		return 'Keine Daten';
	}

	function baueWetterQuellpfade(anbieter, ort) {
		if (anbieter === 'open-meteo-weather.0') {
			const ortName = String(ort || '').trim();
			if (!ortName || !istGueltigerOpenMeteoOrt(ortName)) {
				return null;
			}
			return {
				location: `open-meteo-weather.0.${ortName}`,
				rainToday: `open-meteo-weather.0.${ortName}.weather.current.precipitation`,
				rainTomorrow: `open-meteo-weather.0.${ortName}.weather.forecast.day1.precipitation_sum`,
				temperature: `open-meteo-weather.0.${ortName}.weather.current.temperature_2m`,
				humidity: `open-meteo-weather.0.${ortName}.weather.current.relative_humidity_2m`,
			};
		}
		if (anbieter === 'daswetter.0') {
			return {
				location: 'daswetter.0.NextHours.Location',
				rainToday: 'daswetter.0.NextHours.Rain',
				rainTomorrow: 'daswetter.0.Forecast.Day2.Rain',
				temperature: 'daswetter.0.NextHours.temperaturee',
				humidity: 'daswetter.0.NextHours.Humidity',
			};
		}
		if (anbieter === 'weatherunderground.0') {
			return {
				location: 'weatherunderground.0.forecast.current.displayLocationFull',
				rainToday: 'weatherunderground.0.forecast.current.precipitationDay',
				rainTomorrow: 'weatherunderground.0.forecast.1d.precipitationAllDay',
				temperature: 'weatherunderground.0.forecast.current.temp',
				humidity: 'weatherunderground.0.forecast.current.relativeHumidity',
			};
		}
		if (anbieter === 'Eigene Daten') {
			return {
				location: '',
				rainToday: '',
				rainTomorrow: '',
				temperature: '',
				humidity: '',
			};
		}
		return null;
	}

	/** Alte (falsche) WU-Vorlagen – werden beim Start auf aktuelle Adapter-IDs umgestellt */
	const WU_LEGACY_QUELLPFADE = {
		'weatherunderground.0.forecast.current.precipitation': 'rainToday',
		'weatherunderground.0.forecast.day1.precipitation': 'rainTomorrow',
		'weatherunderground.0.forecast.current.temperature': 'temperature',
	};

	/**
	 * true = leer oder exakte Adapter-Vorlage (darf bei Anbieter-Wechsel ersetzt werden)
	 *
	 * @param pfad
	 */
	function istAutomatischerWetterQuellpfad(pfad) {
		const p = String(pfad || '').trim();
		if (!p) {
			return true;
		}
		if (istKaputterOpenMeteoQuellpfad(p)) {
			return true;
		}
		if (WU_LEGACY_QUELLPFADE[p]) {
			return true;
		}

		if (p.startsWith('daswetter.0.')) {
			const tpl = baueWetterQuellpfade('daswetter.0', '');
			return WETTERDATEN_TYPEN.some(typ => p === tpl[typ]);
		}
		if (p.startsWith('weatherunderground.0.')) {
			const tpl = baueWetterQuellpfade('weatherunderground.0', '');
			return WETTERDATEN_TYPEN.some(typ => p === tpl[typ]);
		}
		if (p.startsWith('open-meteo-weather.0.')) {
			const ortMatch = p.match(/^open-meteo-weather\.0\.([^.]+)/);
			if (!ortMatch) {
				return false;
			}
			const tpl = baueWetterQuellpfade('open-meteo-weather.0', ortMatch[1]);
			return WETTERDATEN_TYPEN.some(typ => p === tpl[typ]);
		}
		return false;
	}

	function sindAlleWetterQuellpfadeLeer() {
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			if (leseWetterdatenQuellpfad(WETTERDATEN_TYPEN[i])) {
				return false;
			}
		}
		return true;
	}

	function migriereWeatherUndergroundQuellpfade() {
		if (leseWetterAnbieter() !== 'weatherunderground.0') {
			return;
		}
		const tpl = baueWetterQuellpfade('weatherunderground.0', '');
		if (!tpl) {
			return;
		}

		for (const altPfad in WU_LEGACY_QUELLPFADE) {
			const typ = WU_LEGACY_QUELLPFADE[altPfad];
			const zielId = `${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`;
			const aktuell = leseWetterdatenQuellpfad(typ);
			const neu = tpl[typ] || '';
			if (aktuell === altPfad && neu && neu !== altPfad) {
				setIntern(zielId, neu);
				logInfo(`Weather Underground source path ${typ}: ${altPfad} → ${neu}`);
			}
		}
	}

	function autoPfadeBefuellen() {
		const anbieter = leseWetterAnbieter();
		if (!anbieter || anbieter === 'Eigene Daten') {
			planeSyncWetterdaten(300);
			return;
		}
		if (!istWetterAnbieterVerfuegbar(anbieter)) {
			planeSyncWetterdaten(300);
			return;
		}
		const ppfade = baueWetterQuellpfade(anbieter, leseOpenMeteoOrt());
		if (!ppfade) {
			planeSyncWetterdaten(300);
			return;
		}
		let gesetzt = 0;
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			const zielId = `${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`;
			const aktuell = leseWetterdatenQuellpfad(typ);
			const neu = ppfade[typ] || '';
			if (aktuell === neu) {
				continue;
			}
			setIntern(zielId, neu);
			gesetzt++;
		}
		if (gesetzt) {
			logInfo(`Weather data source paths for ${anbieter}: ${gesetzt} template assigned`);
		}
		speichereAnbieterKonfig(anbieter);
		planeSyncWetterdaten(500);
	}

	function behandleWetterAnbieterWechsel(obj) {
		const altAnbieter = String(obj?.oldState?.val || '').trim();
		const neuAnbieter = String(obj?.state?.val || leseWetterAnbieter()).trim();

		if (altAnbieter && altAnbieter !== neuAnbieter) {
			speichereAnbieterKonfig(altAnbieter);
		}

		if (neuAnbieter === 'Eigene Daten') {
			const gespeichert = leseAnbieterSpeicher()[neuAnbieter];
			if (hatGespeicherteAnbieterKonfig(gespeichert)) {
				wendeAnbieterKonfig(neuAnbieter, gespeichert);
				logInfo('Weather provider "Custom data": saved source paths restored');
			}
			planeSyncWetterdaten(500);
			return;
		}

		const gespeichert = leseAnbieterSpeicher()[neuAnbieter];
		if (hatGespeicherteAnbieterKonfig(gespeichert)) {
			wendeAnbieterKonfig(neuAnbieter, gespeichert);
			logInfo(`Weather provider ${neuAnbieter}: saved source paths restored`);
			planeSyncWetterdaten(500);
			return;
		}

		if (neuAnbieter === 'open-meteo-weather.0') {
			bereinigeOpenMeteoOrtSpeicher();
		} else {
			const id = `${WETTERDATEN_KONFIG}.openMeteoLocation`;
			const roh = String(leseWetterdatenVal(id, '') || '').trim();
			if (roh && !istGueltigerOpenMeteoOrt(roh)) {
				setIntern(id, OPEN_METEO_ORT_DEFAULT);
				logInfo(`openMeteoLocation reset: „${roh}“ → „${OPEN_METEO_ORT_DEFAULT}“`);
			}
		}
		autoPfadeBefuellen();
	}

	function behandleOpenMeteoOrtAenderung(obj) {
		if (leseWetterAnbieter() !== 'open-meteo-weather.0') {
			planeSyncWetterdaten(300);
			return;
		}
		const val = String(obj?.state?.val || '').trim();
		if (!istGueltigerOpenMeteoOrt(val)) {
			const fallback = leseOpenMeteoOrt();
			setState(obj.id, fallback, true);
			logWarn(`openMeteoLocation invalid „${val}“ – using „${fallback}“`);
		}
		autoPfadeBefuellen();
	}

	function sammleWetterQuellStateIds() {
		const ids = [];
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			const typ = WETTERDATEN_TYPEN[i];
			const quellPfad = leseWetterdatenQuellpfad(typ);
			if (!quellPfad) {
				continue;
			}
			if (typ === 'location' && istStandortInstanzPfad(quellPfad)) {
				continue;
			}
			ids.push(quellPfad);
		}
		return ids;
	}

	function planeSyncWetterdaten(delayMs) {
		if (wetterdatenSyncTimer) {
			merkeClearTimeout(wetterdatenSyncTimer);
		}
		wetterdatenSyncTimer = merkeTimeout(
			() => {
				wetterdatenSyncTimer = null;
				bindeWetterdatenQuellen();
				syncWetterdaten();
				for (const v of VENTILE) {
					startFeuchtigkeitSensor(v);
					startTemperaturSensor(v);
					startWasserSensor(v);
				}
			},
			delayMs == null ? 200 : delayMs,
		);
	}

	function bindeWetterdatenQuellen() {
		const ids = sammleWetterQuellStateIds();
		const key = ids.join('|');
		if (key === wetterdatenQuellCache.key) {
			return;
		}

		for (let i = 0; i < wetterdatenQuellCache.subs.length; i++) {
			if (wetterdatenQuellCache.subs[i]) {
				unsubscribe(wetterdatenQuellCache.subs[i]);
			}
		}
		wetterdatenQuellCache = { key, subs: [] };

		for (let i = 0; i < ids.length; i++) {
			const quellId = ids[i];
			wetterdatenQuellCache.subs.push(on({ id: quellId, change: 'any' }, () => planeSyncWetterdaten(150)));
			if (!existsState(quellId) && !wetterQuellWarnungGesendet.has(quellId)) {
				wetterQuellWarnungGesendet.add(quellId);
				logWarn(`Weather data-source still not present – Subscription active: ${quellId}`);
			}
		}
		if (ids.length) {
			logInfo(`Weather data sources verbunden: ${ids.join(', ')}`);
		}
	}

	function syncWetterdatenTyp(typ) {
		const quellPfad = leseWetterdatenQuellpfad(typ);
		const zielId = `${WETTERDATEN_MESSWERTE}.${typ}`;

		if (!quellPfad) {
			setIntern(zielId, null);
			return;
		}

		if (typ === 'location') {
			setIntern(zielId, leseStandortAnzeige(quellPfad));
			return;
		}

		const uebernehmen = val => {
			if (leseWetterdatenQuellpfad(typ) !== quellPfad) {
				return;
			}
			if (val !== null && val !== undefined && String(val).trim() !== '') {
				setIntern(zielId, val);
				return;
			}
			setIntern(zielId, null);
		};

		if (existsState(quellPfad)) {
			const stateObj = getState(quellPfad);
			uebernehmen(stateObj ? stateObj.val : null);
			return;
		}

		if (typeof holeFremdState === 'function') {
			holeFremdState(quellPfad).then(st => uebernehmen(st ? st.val : null));
			return;
		}

		setIntern(zielId, null);
		const anbieter = leseWetterAnbieter();
		const warnKey = `sync:${quellPfad}`;
		if (anbieter && istWetterAnbieterVerfuegbar(anbieter) && !wetterQuellWarnungGesendet.has(warnKey)) {
			wetterQuellWarnungGesendet.add(warnKey);
			logWarn(`Weather data ${typ}: source not found: ${quellPfad}`);
		}
	}

	function syncWetterdaten() {
		for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
			syncWetterdatenTyp(WETTERDATEN_TYPEN[i]);
		}

		berechneWetterdatenSchwellenwert();
		aktualisiereAlleVentilSensoren(true);
	}

	function berechneWetterdatenSchwellenwert() {
		const fAktiv = leseWetterdatenBool(`${WETTERDATEN_SCHWELLE}.humidityActive`, false);
		const fSchwellwert = parseFloat(leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.humidityValue`, 40));
		const tAktiv = leseWetterdatenBool(`${WETTERDATEN_SCHWELLE}.temperatureActive`, false);
		const tSchwellwert = parseFloat(leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.temperatureValue`, 25));
		const rHeuteAktiv = leseWetterdatenBool(`${WETTERDATEN_SCHWELLE}.rainTodayActive`, false);
		const rHeuteSchwellwert = parseFloat(leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.rainTodayValue`, 5));
		const rMorgenAktiv = leseWetterdatenBool(`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`, false);
		const rMorgenSchwellwert = parseFloat(leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.rainTomorrowValue`, 5));
		const richtungFallback = parseVergleichObereSchwelle(
			leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.comparison`, true),
			true,
		);
		const richtungVon = key => {
			const id = `${WETTERDATEN_SCHWELLE}.${key}`;
			if (!existsState(id)) {
				return richtungFallback;
			}
			return parseVergleichObereSchwelle(leseWetterdatenVal(id, richtungFallback), richtungFallback);
		};

		const liveFeuchte = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.humidity`, ''));
		const liveTemp = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.temperature`, ''));
		const liveRegenHeute = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.rainToday`, ''));
		const liveRegenMorgen = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.rainTomorrow`, ''));

		let fUeberschritten = false;
		let tUeberschritten = false;
		let rHeuteUeberschritten = false;
		let rMorgenUeberschritten = false;

		if (fAktiv) {
			fUeberschritten =
				isNaN(liveFeuchte) ||
				(richtungVon('humidityComparison') ? liveFeuchte > fSchwellwert : liveFeuchte < fSchwellwert);
		}
		if (tAktiv) {
			tUeberschritten =
				isNaN(liveTemp) ||
				(richtungVon('temperatureComparison') ? liveTemp > tSchwellwert : liveTemp < tSchwellwert);
		}
		if (rHeuteAktiv) {
			rHeuteUeberschritten =
				isNaN(liveRegenHeute) ||
				(richtungVon('rainTodayComparison')
					? liveRegenHeute > rHeuteSchwellwert
					: liveRegenHeute < rHeuteSchwellwert);
		}
		if (rMorgenAktiv) {
			rMorgenUeberschritten =
				isNaN(liveRegenMorgen) ||
				(richtungVon('rainTomorrowComparison')
					? liveRegenMorgen > rMorgenSchwellwert
					: liveRegenMorgen < rMorgenSchwellwert);
		}

		const schwellenStatus = [];
		if (fAktiv) {
			schwellenStatus.push(fUeberschritten);
		}
		if (tAktiv) {
			schwellenStatus.push(tUeberschritten);
		}
		if (rHeuteAktiv) {
			schwellenStatus.push(rHeuteUeberschritten);
		}
		if (rMorgenAktiv) {
			schwellenStatus.push(rMorgenUeberschritten);
		}

		let gesamtErgebnis = false;
		if (schwellenStatus.length > 0) {
			gesamtErgebnis = schwellenStatus.includes(true);
		}

		setIntern(DP.wetterdatenSchwelleUeberschritten, gesamtErgebnis);
		aktualisiereWetterdatenSchwelleSperre();
	}

	function setAutomatikSchalterIntern(ein) {
		setSchleifenAutomatikIntern(!!ein, { beiAus: false, grund: 'Wettersperre' });
	}

	function aktualisiereWetterdatenAutomatikSperre() {
		const ueberschritten = istWetterSchwelleSperreAktiv();

		for (const v of VENTILE) {
			aktualisiereSchwellePruefung(v);
		}

		if (ueberschritten) {
			if (!wetterAutomatikSperre.blockiert) {
				wetterAutomatikSperre.regelAktivVorher = alsBool(getVal(DP.schleifeAktiv, false), false);
				wetterAutomatikSperre.schleifeAktivVorher = wetterAutomatikSperre.regelAktivVorher;
				wetterAutomatikSperre.blockiert = true;
			}
			const schleifeAn = alsBool(getVal(DP.schleifeAktiv, false), false);
			if (schleifeAn) {
				setAutomatikSchalterIntern(false);
				logInfo('Weather threshold exceeded – loopControl.active/scheduleEnabled off');
			}
			schliesseBewaesserungWegenWetter();
			return;
		}

		if (wetterAutomatikSperre.blockiert) {
			setAutomatikSchalterIntern(wetterAutomatikSperre.regelAktivVorher);
			wetterAutomatikSperre.blockiert = false;
			logInfo('Weather threshold OK – loopControl.active/scheduleEnabled again free');
		}
	}

	function schliesseBewaesserungWegenWetter() {
		if (istSchleifeLaeuft()) {
			stopSchleifeMitVentilen('Wetterschwelle überschritten');
			schleifeSetzeAlleVentileZurueck('Wetterschwelle überschritten');
			logInfo('Watering stopped: weather threshold, no watering at Rain');
		}
		for (let i = 0; i < VENTILE.length; i += 1) {
			const v = VENTILE[i];
			if (!v || ventilInOffenerWartung(v)) {
				continue;
			}
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v) || ventilHardwareIstAn(v)) {
				ventilNurSchliessen(v, 'Wetterschwelle');
			}
		}
		halteWartungAusgaengeOffen();
	}

	function aktualisiereWetterdatenSchwelleSperre() {
		aktualisiereWetterdatenAutomatikSperre();
	}

	function leseWetterdatenQuellpfad(typ) {
		return String(leseWetterdatenVal(`${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`, '') || '').trim();
	}

	const WETTER_SCHWELLE_TRIGGER_IDS = [
		`${WETTERDATEN_SCHWELLE}.humidityActive`,
		`${WETTERDATEN_SCHWELLE}.humidityValue`,
		`${WETTERDATEN_SCHWELLE}.temperatureActive`,
		`${WETTERDATEN_SCHWELLE}.temperatureValue`,
		`${WETTERDATEN_SCHWELLE}.rainTodayActive`,
		`${WETTERDATEN_SCHWELLE}.rainTodayValue`,
		`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`,
		`${WETTERDATEN_SCHWELLE}.rainTomorrowValue`,
		`${WETTERDATEN_SCHWELLE}.comparison`,
		`${WETTERDATEN_SCHWELLE}.humidityComparison`,
		`${WETTERDATEN_SCHWELLE}.temperatureComparison`,
		`${WETTERDATEN_SCHWELLE}.rainTodayComparison`,
		`${WETTERDATEN_SCHWELLE}.rainTomorrowComparison`,
	].concat(WETTERDATEN_TYPEN.map(typ => `${WETTERDATEN_MESSWERTE}.${typ}`));

	function initWetterdatenSteuerung() {
		for (const s of WETTERDATEN_STATES_LIST) {
			if (!existsState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}

		const quellpfadIds = WETTERDATEN_TYPEN.map(typ => `${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(typ)}`);
		on({ id: `${WETTERDATEN_KONFIG}.weatherProvider`, change: 'ne' }, behandleWetterAnbieterWechsel);
		on({ id: `${WETTERDATEN_KONFIG}.openMeteoLocation`, change: 'ne' }, behandleOpenMeteoOrtAenderung);
		on({ id: quellpfadIds, change: 'ne' }, () => {
			speichereAnbieterKonfig(leseWetterAnbieter());
			planeSyncWetterdaten(300);
		});

		on({ id: WETTER_SCHWELLE_TRIGGER_IDS, change: 'ne' }, berechneWetterdatenSchwellenwert);

		migriereWetterdatenSchwelleBools();

		migriereWeatherUndergroundQuellpfade();
		migriereWetterKonfigLeerOhneAdapter();

		if (leseWetterAnbieter() === 'open-meteo-weather.0') {
			bereinigeOpenMeteoOrtSpeicher();
		}

		on({ id: DP.wetterdatenSchwelleUeberschritten, change: 'any' }, aktualisiereWetterdatenSchwelleSperre);

		const anbieter = leseWetterAnbieter();
		const gespeichert = leseAnbieterSpeicher()[anbieter];

		if (hatGespeicherteAnbieterKonfig(gespeichert)) {
			merkeTimeout(() => {
				wendeAnbieterKonfig(anbieter, gespeichert);
				planeSyncWetterdaten(300);
			}, 500);
		} else if (!sindAlleWetterQuellpfadeLeer()) {
			speichereAnbieterKonfig(anbieter);
			planeSyncWetterdaten(300);
		} else if (anbieter !== 'Eigene Daten') {
			merkeTimeout(autoPfadeBefuellen, 500);
		} else {
			planeSyncWetterdaten(300);
		}
		logInfo('Weather data module started');
	}

	// ─── VENTIL-SENSOREN ─────────────────────────────────────────────────────────

	function leseFeuchtigkeitSensorId(v) {
		const eigen = String(getVal(v.dp.feuchtSensor, '') || '').trim();
		if (eigen) {
			return eigen;
		}
		if (v.nr === 1) {
			const ausWetter = leseWetterdatenQuellpfad('humidity');
			if (ausWetter) {
				return ausWetter;
			}
		}
		return '';
	}

	function hatFeuchtigkeitssensor(v) {
		const id = leseFeuchtigkeitSensorId(v);
		return !!(id && existsState(id));
	}

	function leseTemperaturSensorId(v) {
		const eigen = String(getVal(v.dp.tempSensor, '') || '').trim();
		if (eigen) {
			return eigen;
		}
		if (v.nr === 1) {
			const ausWetter = leseWetterdatenQuellpfad('temperature');
			if (ausWetter) {
				return ausWetter;
			}
		}
		return '';
	}

	function leseTriggerId(v) {
		return leseFeuchtigkeitSensorId(v);
	}

	function formatFeuchtigkeitProzent(wert) {
		if (wert === null || wert === undefined || wert === '') {
			return '– %';
		}
		const n = parseFloat(wert);
		if (isNaN(n)) {
			return '– %';
		}
		return `${Math.round(n * 10) / 10} %`;
	}

	function leseSensorFeuchtigkeit(sensorId) {
		if (!sensorId || !existsState(sensorId)) {
			return null;
		}
		const val = getState(sensorId).val;
		if (val === null || val === undefined || val === '') {
			return null;
		}
		const n = parseFloat(val);
		return isNaN(n) ? null : n;
	}

	function pruefeSchwelleVentilStarts() {
		for (let i = 0; i < VENTILE.length; i++) {
			aktualisiereSchwellePruefung(VENTILE[i]);
		}
	}

	function aktualisiereFeuchtigkeit(v) {
		const feuchte = leseSensorFeuchtigkeit(leseFeuchtigkeitSensorId(v));
		setIntern(v.dp.feuchtAnzeige, formatFeuchtigkeitProzent(feuchte));
		aktualisiereSchwellePruefung(v);
	}

	function bindeFeuchtigkeitSensor(v) {
		const sensorId = leseFeuchtigkeitSensorId(v);
		if (sensorId === v.lauf.feuchtigkeitSensorAbo) {
			return;
		}
		if (v.lauf.feuchtigkeitSensorSub) {
			unsubscribe(v.lauf.feuchtigkeitSensorSub);
			v.lauf.feuchtigkeitSensorSub = null;
		}
		v.lauf.feuchtigkeitSensorAbo = sensorId;
		if (!sensorId) {
			aktualisiereFeuchtigkeit(v);
			return;
		}
		if (!existsState(sensorId)) {
			logWarn(`Valve ${v.nr}: humidity sensor not found: ${sensorId}`);
			setIntern(v.dp.feuchtAnzeige, '– %');
			return;
		}
		v.lauf.feuchtigkeitSensorSub = on({ id: sensorId, change: 'any' }, () => {
			aktualisiereFeuchtigkeit(v);
			pruefeSchwelleVentilStarts();
		});
		aktualisiereFeuchtigkeit(v);
		logInfo(`Valve ${v.nr}: Humidity sensor connected: ${sensorId}`);
	}

	function startFeuchtigkeitSensor(v) {
		const sensorId = leseFeuchtigkeitSensorId(v);
		if (!sensorId) {
			return;
		}
		if (!existsState(sensorId)) {
			setIntern(v.dp.feuchtAnzeige, '– %');
			return;
		}
		bindeFeuchtigkeitSensor(v);
	}

	function formatExternTempAnzeige(wert) {
		if (wert === null || wert === undefined || wert === '') {
			return '– °C';
		}
		const n = parseFloat(wert);
		if (!isNaN(n)) {
			return `${Math.round(n * 10) / 10} °C`;
		}
		return `${wert} °C`;
	}

	function leseSensorWert(sensorId) {
		if (!sensorId || !existsState(sensorId)) {
			return null;
		}
		const val = getState(sensorId).val;
		if (val === null || val === undefined || val === '') {
			return null;
		}
		const n = parseFloat(val);
		return isNaN(n) ? val : n;
	}

	function aktualisiereTemperatur(v) {
		const wert = leseSensorWert(leseTemperaturSensorId(v));
		setIntern(v.dp.externTempAnzeige, formatExternTempAnzeige(wert));
		aktualisiereSchwellePruefung(v);
	}

	function bindeTemperaturSensor(v) {
		const sensorId = leseTemperaturSensorId(v);
		if (sensorId === v.lauf.temperaturSensorAbo) {
			return;
		}
		if (v.lauf.temperaturSensorSub) {
			unsubscribe(v.lauf.temperaturSensorSub);
			v.lauf.temperaturSensorSub = null;
		}
		v.lauf.temperaturSensorAbo = sensorId;
		if (!sensorId) {
			setIntern(v.dp.externTempAnzeige, '– °C');
			return;
		}
		if (!existsState(sensorId)) {
			logWarn(`Valve ${v.nr}: temperature sensor not found: ${sensorId}`);
			setIntern(v.dp.externTempAnzeige, '– °C');
			return;
		}
		v.lauf.temperaturSensorSub = on({ id: sensorId, change: 'any' }, () => {
			aktualisiereTemperatur(v);
			pruefeSchwelleVentilStarts();
		});
		aktualisiereTemperatur(v);
		logInfo(`Valve ${v.nr}: Temperature sensor connected: ${sensorId}`);
	}

	function startTemperaturSensor(v) {
		const sensorId = leseTemperaturSensorId(v);
		if (!sensorId) {
			setIntern(v.dp.externTempAnzeige, '– °C');
			return;
		}
		if (!existsState(sensorId)) {
			if (typeof holeFremdState === 'function') {
				holeFremdState(sensorId)
					.then(() => {
						if (leseTemperaturSensorId(v) !== sensorId) {
							return;
						}
						if (existsState(sensorId)) {
							bindeTemperaturSensor(v);
						} else {
							setIntern(v.dp.externTempAnzeige, '– °C');
						}
					})
					.catch(() => setIntern(v.dp.externTempAnzeige, '– °C'));
				return;
			}
			setIntern(v.dp.externTempAnzeige, '– °C');
			return;
		}
		bindeTemperaturSensor(v);
	}

	function leseWasserSensorId(v) {
		return String(getVal(v.dp.wasserSensor, '') || '').trim();
	}

	function formatWasserAnzeige(wert) {
		if (wert === null || wert === undefined || wert === '' || !Number.isFinite(Number(wert))) {
			return '–';
		}
		return String(Math.round(Number(wert) * 10) / 10);
	}

	function wasserLageText(v) {
		if (!istSchwelleWasserAktiv(v)) {
			return 'aus';
		}
		if (!v.lauf.wasserGesperrt) {
			return 'Frei für Bewässerung';
		}
		return 'Gesperrt';
	}

	function analogSchalterEin(wert) {
		if (wert === null || wert === undefined || wert === '') {
			return null;
		}
		if (typeof wert === 'boolean') {
			return wert;
		}
		if (typeof wert === 'number') {
			return Number.isFinite(wert) ? wert !== 0 : null;
		}
		const text = String(wert).trim().toLowerCase();
		if (text === '1' || text === 'true' || text === 'ein' || text === 'on' || text === 'an') {
			return true;
		}
		if (text === '0' || text === 'false' || text === 'aus' || text === 'off') {
			return false;
		}
		const zahl = Number(text.replace(',', '.'));
		return Number.isFinite(zahl) ? zahl !== 0 : null;
	}

	function loescheWasserVerzoegerung(v) {
		if (!v || !v.lauf) {
			return;
		}
		v.lauf.wasserZielSeit = 0;
		v.lauf.wasserZielGesperrt = null;
		if (v.lauf.wasserVerzoegerTimer) {
			merkeClearTimeout(v.lauf.wasserVerzoegerTimer);
			v.lauf.wasserVerzoegerTimer = null;
		}
	}

	function wasserVerzoegerungSek(v, gesperrt) {
		const zeitId = v.dp.shwWasserZeit;
		const invert = !!(
			v.dp.shwWasserZeitInvertieren && alsBool(getVal(v.dp.shwWasserZeitInvertieren, false), false)
		);
		if (zeitId) {
			const zeit = Math.max(0, Number(getVal(zeitId, 0)) || 0);
			// Ohne Invertieren gilt die Zeit beim Sperren; mit Invertieren beim Freigeben.
			if (invert ? !gesperrt : gesperrt) {
				return zeit;
			}
			return 0;
		}
		const id = gesperrt ? v.dp.shwWasserVerzoegerungAus : v.dp.shwWasserVerzoegerung;
		if (!id) {
			return 0;
		}
		return Math.max(0, Number(getVal(id, 0)) || 0);
	}

	function wasserEinSperrt(v) {
		const raw = v && v.dp && v.dp.wasserZustand ? getVal(v.dp.wasserZustand, 'ein') : 'ein';
		const text = String(raw == null ? 'ein' : raw)
			.trim()
			.toLowerCase();
		return text !== 'aus' && text !== '0' && text !== 'false';
	}

	function istVentilflushMode(v) {
		return !!(v && v.dp && v.dp.spuelbetrieb && alsBool(getVal(v.dp.spuelbetrieb, false), false));
	}

	function spuelEinAusSek(v) {
		const ein = Math.max(0, Number(getVal(v && v.dp && v.dp.shwWasserVerzoegerung, 3)) || 0);
		const aus = Math.max(0, Number(getVal(v && v.dp && v.dp.shwWasserVerzoegerungAus, 3)) || 0);
		return { ein: ein > 0 ? ein : 3, aus: aus > 0 ? aus : 3 };
	}

	function merkeWasserGesperrt(v, gesperrt) {
		const wollen = !!gesperrt;
		if (wollen === !!v.lauf.wasserGesperrt) {
			loescheWasserVerzoegerung(v);
			return;
		}
		if (v.lauf.wasserZielGesperrt !== wollen) {
			if (v.lauf.wasserVerzoegerTimer) {
				merkeClearTimeout(v.lauf.wasserVerzoegerTimer);
				v.lauf.wasserVerzoegerTimer = null;
			}
			v.lauf.wasserZielSeit = 0;
			v.lauf.wasserZielGesperrt = wollen;
		}
		const sek = wasserVerzoegerungSek(v, wollen);
		if (!(sek > 0)) {
			loescheWasserVerzoegerung(v);
			v.lauf.wasserGesperrt = wollen;
			return;
		}
		const jetzt = Date.now();
		if (!v.lauf.wasserZielSeit) {
			v.lauf.wasserZielSeit = jetzt;
		}
		const rest = Math.max(0, sek * 1000 - (jetzt - v.lauf.wasserZielSeit));
		if (rest <= 0) {
			loescheWasserVerzoegerung(v);
			v.lauf.wasserGesperrt = wollen;
			return;
		}
		if (v.lauf.wasserVerzoegerTimer) {
			merkeClearTimeout(v.lauf.wasserVerzoegerTimer);
		}
		v.lauf.wasserVerzoegerTimer = merkeTimeout(() => {
			v.lauf.wasserVerzoegerTimer = null;
			aktualisiereWasserSchwelle(v);
		}, rest);
	}

	function wendeWasserAufSchleife() {
		const aktiv = schleifeAktivesVentil();
		const pause = !!(
			istSchleifeLaeuft() &&
			aktiv &&
			istSchwelleWasserAktiv(aktiv) &&
			aktiv.lauf &&
			aktiv.lauf.wasserGesperrt
		);
		let geaendert = false;
		if (pause) {
			if (!wasserPauseAktiv) {
				wasserPauseAktiv = true;
				if (!andereSchleifenPause('wasser')) {
					schleifePauseAnwenden(true);
				}
				geaendert = true;
			}
		} else if (wasserPauseAktiv) {
			wasserPauseAktiv = false;
			if (istSchleifeLaeuft() && !andereSchleifenPause('wasser')) {
				schleifePauseAnwenden(false);
			}
			geaendert = true;
		}
		if (geaendert) {
			steuereKonfiguriertePumpen();
		}
	}

	function wendeBandAufSchleife() {
		const aktiv = schleifeAktivesVentil();
		const schwelleHoch = !!(aktiv && hatAktiveSchwellePruefung(aktiv) && berechneSchwelleUeberschritten(aktiv));
		const lauf = !!(aktiv && istVentilBewaesserungLaeuft(aktiv));
		// Feuchte und Temperatur sind nur die Startbedingung. Im Sprühbereich steigt der
		// Messwert sofort und darf die schon laufende Bewässerung nicht mehr anhalten.
		if (aktiv && aktiv.lauf) {
			if (schwelleHoch && lauf && !aktiv.lauf.messpunktLaufIgnoriert) {
				aktiv.lauf.messpunktLaufIgnoriert = true;
				logInfo(
					`Valve ${aktiv.nr}: Humidity and temperature measurement via the Threshold – until the end of this watering run ignored`,
				);
			} else if (!lauf) {
				aktiv.lauf.messpunktLaufIgnoriert = false;
			}
		}
		if (!sensorPauseAktiv) {
			return;
		}
		sensorPauseAktiv = false;
		if (istSchleifeLaeuft() && !andereSchleifenPause('sensor')) {
			schleifePauseAnwenden(false);
		}
		steuereKonfiguriertePumpen();
	}

	function aktualisiereWasserSchwelle(v) {
		if (!v || !v.dp || !v.dp.wasserSensor) {
			return;
		}
		const wert = leseSensorWert(leseWasserSensorId(v));
		const analog = wasserArtVon(v) === 'analog';
		const ein = analog ? analogSchalterEin(wert) : null;
		if (v.dp.wasserAnzeige) {
			if (analog) {
				setIntern(v.dp.wasserAnzeige, ein === null ? '–' : ein ? 'Ein' : 'Aus');
			} else {
				setIntern(v.dp.wasserAnzeige, formatWasserAnzeige(wert));
			}
		}
		if (!istSchwelleWasserAktiv(v)) {
			loescheWasserVerzoegerung(v);
			v.lauf.wasserGesperrt = false;
		} else if (analog) {
			if (ein !== null) {
				const sperren = wasserEinSperrt(v) ? !!ein : !ein;
				merkeWasserGesperrt(v, sperren);
			}
		} else if (wert !== null && wert !== undefined && wert !== '' && Number.isFinite(Number(wert))) {
			loescheWasserVerzoegerung(v);
			const zahl = Number(wert);
			const unten = Number(getVal(v.dp.shwWasserUnten, 20));
			const oben = Number(getVal(v.dp.shwWasserOben, 90));
			const obenGewaehlt = istSchwelleObereGrenzeId(v, v.dp.shwWasserVergleich);
			const grenze = obenGewaehlt ? oben : unten;
			const gesperrt = Number.isFinite(grenze) && zahl < grenze;
			if (gesperrt !== !!v.lauf.wasserGesperrt) {
				logInfo(
					`Valve ${v.nr}: level ${zahl} ${gesperrt ? `below ${obenGewaehlt ? 'upper' : 'lower'} threshold → loop paused, pump on` : 'threshold reached → continue'}`,
				);
			}
			v.lauf.wasserGesperrt = gesperrt;
			v.lauf.pumpeFuellt = gesperrt;
		}
		if (v.dp.shwWasserLage) {
			setIntern(v.dp.shwWasserLage, wasserLageText(v));
		}
		steuerePegelPumpe(v);
		wendeWasserAufSchleife();
	}

	function steuerePegelPumpe(v) {
		if (engineStoppt) {
			return;
		}
		if (!v || !v.dp || !v.dp.pumpeSteuern) {
			return;
		}
		const ausgang = String(getVal(v.dp.pumpeAusgang, '') || '').trim();
		if (!ausgang) {
			return;
		}
		const steuern = alsBool(getVal(v.dp.pumpeSteuern, false), false);
		let an = false;
		if (!steuern || !istSchwelleWasserAktiv(v) || (allePumpenAus() && !tankBesitztAusgang(ausgang))) {
			v.lauf.pumpeFuellt = false;
		} else if (wasserArtVon(v) === 'analog') {
			an = !!v.lauf.wasserGesperrt;
		} else {
			an = !!v.lauf.wasserGesperrt;
		}
		if (v.lauf.pumpeAusgangAn !== an) {
			const vorher = v.lauf.pumpeAusgangAn;
			v.lauf.pumpeAusgangAn = an;
			if (vorher !== null || an) {
				logInfo(`Valve ${v.nr}: Pump ${an ? 'On, Tank fill until upper Threshold' : 'Off'}`);
			}
		}
		setHardware(ausgang, an);
	}

	function bindeWasserSensor(v) {
		const sensorId = leseWasserSensorId(v);
		if (sensorId === v.lauf.wasserSensorAbo) {
			aktualisiereWasserSchwelle(v);
			return;
		}
		if (v.lauf.wasserSensorSub) {
			unsubscribe(v.lauf.wasserSensorSub);
			v.lauf.wasserSensorSub = null;
		}
		v.lauf.wasserSensorAbo = sensorId;
		if (!sensorId || !existsState(sensorId)) {
			aktualisiereWasserSchwelle(v);
			return;
		}
		v.lauf.wasserSensorSub = on({ id: sensorId, change: 'any' }, () => aktualisiereWasserSchwelle(v));
		aktualisiereWasserSchwelle(v);
		logInfo(`Valve ${v.nr}: level control connected: ${sensorId}`);
	}

	function startWasserSensor(v) {
		if (!v || !v.dp || !v.dp.wasserSensor) {
			return;
		}
		bindeWasserSensor(v);
	}

	function startTrigger(v) {
		const triggerId = leseTriggerId(v);
		if (!triggerId || !existsState(triggerId)) {
			return;
		}
		if (v.lauf.automatikTriggerAbo === triggerId) {
			return;
		}
		v.lauf.automatikTriggerAbo = triggerId;
		logInfo(`Valve ${v.nr}: Threshold-Trigger active: ${triggerId}`);
	}

	function aktualisiereAlleVentilSensoren(mitSchwellenStart) {
		for (const v of VENTILE) {
			aktualisiereFeuchtigkeit(v);
			aktualisiereTemperatur(v);
			aktualisiereWasserSchwelle(v);
		}
		if (mitSchwellenStart) {
			pruefeSchwelleVentilStarts();
		}
	}

	function istSchwelleSperreAktiv(v) {
		return alsBool(getVal(v.dp.schwelleSperre, false), false);
	}

	function sollSchwelleSperreDurchsetzen() {
		return true;
	}

	function schleifeDarfAusAnEinschalten(v) {
		return istSchleifeLaeuft() && !schleifeLauf.stopAngefordert && !schleifeLauf.ausAnEin.has(v.nr);
	}

	function schleifeMarkiereAusAnGesendet(v) {
		if (!schleifeLauf.ausAnEin.has(v.nr)) {
			schleifeLauf.ausAnEin.add(v.nr);
		}
	}

	/**
	 * Ventil ist nicht das gerade bewässernde: Aus/An aus, damit die Vis nicht weiter „noch N×“ und ON zeigt.
	 *  ausAnEin wird gelöscht, damit ein späterer echter Start das Aus/An wieder setzen darf.
	 *
	 * @param v
	 */
	function ventilAnzeigeAusLauf(v) {
		if (!v) {
			return;
		}
		schleifeLauf.ausAnEin.delete(v.nr);
		setVentilAusAnSchalter(v, false, true);
		const schleifeId = leseSchleifeVentilDp(v.nr);
		if (existsState(schleifeId)) {
			setState(schleifeId, false, true);
		}
	}

	function setVentilAusAnSchalter(v, an, nurIntern) {
		let val = alsBool(an, false);

		if (val && istSchleifeLaeuft() && !schleifeLauf.stopAngefordert) {
			if (schleifeLauf.ausAnEin.has(v.nr)) {
				if (!leseVentilAusAnSchalter(v)) {
					logInfo(`Loop: Valve ${v.nr} Valve${v.nr}_OffOn=true blocked (only first loop pass)`);
				}
				return;
			}
			schleifeMarkiereAusAnGesendet(v);
		}

		if (!val && istSchleifeLaeuft() && !schleifeLauf.stopAngefordert) {
			if (schleifeLauf.ausAnEin.has(v.nr) && !schleifeLauf.ignoriert.has(v.nr)) {
				logInfo(`Loop: Valve ${v.nr} Valve${v.nr}_OffOn=false blocked (Loop running)`);
				return;
			}
		}

		if (val && istSchwelleSperreAktiv(v) && sollSchwelleSperreDurchsetzen()) {
			val = false;
		}

		if (existsState(v.dp.ausAn)) {
			setState(v.dp.ausAn, val, nurIntern === true);
		}
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			setState(V1_MANUELL_ALT, val, nurIntern === true);
		}
		setzeVentilAktiviertParallel(v, val);
		aktualisiereRestzeitAnzeige(v);
	}

	function ventilHatKeinenAusgang(nr) {
		const id = `${DP_BASE}.valve${nr}.config.valve${nr}Output`;
		const wert = String(existsState(id) ? getVal(id, '') : '').trim();
		return !wert || wert === `${DP_BASE}.valve${nr}`;
	}

	function sperreVentilOhneAusgang(nr) {
		if (!ventilHatKeinenAusgang(nr)) {
			return;
		}
		const ausAn = `${DP_BASE}.valve${nr}.control.valve${nr}OffOn`;
		const wartung = `${DP_BASE}.valve${nr}.config.underMaintenance`;
		if (existsState(ausAn) && alsBool(getVal(ausAn, false), false)) {
			setIntern(ausAn, false);
			logWarn(`Valve ${nr}: Off/On blocked – no Output`);
		}
		if (existsState(wartung) && alsBool(getVal(wartung, false), false)) {
			setIntern(wartung, false);
			logWarn(`Valve ${nr}: maintenance blocked – no Output, Valve remains off`);
		}
	}

	function starteSperreOhneAusgang() {
		const ids = [];
		const obergrenze = Math.max(VENTIL_ANZAHL || 1, 1);
		for (let nr = 1; nr <= obergrenze; nr += 1) {
			const ausAn = `${DP_BASE}.valve${nr}.control.valve${nr}OffOn`;
			const wartung = `${DP_BASE}.valve${nr}.config.underMaintenance`;
			const ausgang = `${DP_BASE}.valve${nr}.config.valve${nr}Output`;
			if (!existsState(ausAn) && !existsState(wartung)) {
				continue;
			}
			if (existsState(ausAn)) {
				ids.push(ausAn);
			}
			if (existsState(wartung)) {
				ids.push(wartung);
			}
			if (existsState(ausgang)) {
				ids.push(ausgang);
			}
			sperreVentilOhneAusgang(nr);
		}
		ids.push(
			`${DP_BASE}.valve*.control.valve*OffOn`,
			`${DP_BASE}.valve*.config.underMaintenance`,
			`${DP_BASE}.valve*.config.maintenance`,
			`${DP_BASE}.valve*.config.valve*Ausgang`,
		);
		on({ id: ids, change: 'ne' }, obj => {
			const treffer = String((obj && obj.id) || '').match(/valve(\d+)\./);
			if (!treffer) {
				return;
			}
			const nr = parseInt(treffer[1], 10);
			if (nr >= 1 && nr <= 32) {
				sperreVentilOhneAusgang(nr);
			}
		});
	}

	function behandleVentilAusAnWechselIntern(v, obj) {
		if (!istNutzerEingabe(obj)) {
			return;
		}
		const quelleId = obj.id;
		const manuellAn = alsBool(obj.state.val, false);
		if (manuellAn && !leseHardwareZiel(v)) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – no Output`);
			return;
		}
		if (manuellAn && istWetterSchwelleSperreAktiv() && !ventilInOffenerWartung(v)) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Switch on blocked – Weather threshold`);
			return;
		}
		if (
			manuellAn &&
			(wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) &&
			!ventilInOffenerWartung(v)
		) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Switch on blocked – tank filling`);
			return;
		}
		if (manuellAn && istAnlagenNachtruheAktiv()) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – Night quiet.`);
			meldeNachtruheSperre();
			return;
		}
		if (manuellAn && istVentilAblaufGesperrt(v)) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – ${ablaufSperrGrund(v)}.`);
			return;
		}
		if (manuellAn && (istZeitsteuerungAktiv() || istSchleifenModusEin())) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – time control running; start only through schedule.`);
			return;
		}
		if (manuellAn && istSchwelleSperreAktiv(v)) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – threshold lock active.`);
			return;
		}
		if (
			manuellAn &&
			istVentilPausiert(v) &&
			!(istSchleifeLaeuft() && schleifeLauf.manuellGestartet && !istVentilAktiv(v))
		) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – Pause active.`);
			return;
		}
		if (!manuellAn) {
			if (istSchleifeLaeuft() && ventilGehoertZumLauf(v)) {
				ablaufVentilEntfaellt(v, 'Aus/An aus');
				return;
			}
			if (istSchleifeLaeuft() && schleifeLauf.queue.some(eintrag => eintrag.nr === v.nr)) {
				// Wartende Ventile nur aus der Queue nehmen; aktives Ventil und Index unverändert lassen.
				schleifeLauf.ignoriert.add(v.nr);
				v.lauf.wiederholungAktuell = 0;
				setWiederholungenAktuel(v, 0);
				setIntern(v.dp.pause, false);
				setIntern(v.dp.zustand, ZUSTAND.BEREIT);
				ventilAnzeigeAusLauf(v);
				return;
			}
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v)) {
				ventilNurSchliessen(v, 'Aus/An aus');
			}
			if (existsState(v.dp.ausAn)) {
				setState(v.dp.ausAn, false, true);
			}
			if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
				setState(V1_MANUELL_ALT, false, true);
			}
			return;
		}
		if (schleifeIstNutzerPause()) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – Loop paused`);
			return;
		}
		if (istSchleifeLaeuft()) {
			if (schleifeLauf.manuellGestartet) {
				if (erweitereLaufendeManuelleSchleife(v)) {
					ausgangWiederAus(v, 'wartet auf aktiven Countdown');
					logInfo(`Manual: Valve ${v.nr} joins the running loop without changing its first Valve`);
				} else {
					setVentilAusAnSchalter(v, false, true);
				}
				return;
			}
			stopSchleifeMitVentilen('Manuell neue Schleife');
		}
		if (startSchleife('manualStart', v.nr)) {
			logInfo(`Manual: Valve ${v.nr} starts loop from valve ${v.nr}`);
			return;
		}
		if (existsState(v.dp.ausAn)) {
			setState(v.dp.ausAn, false, true);
		}
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			setState(V1_MANUELL_ALT, false, true);
		}
		logWarn(`Valve ${v.nr}: Loop not started (${quelleId})`);
	}

	function behandleVentilAusAnWechsel(v, obj) {
		if (!v) {
			return;
		}
		if (!istNutzerEingabe(obj)) {
			// Auch interne Lauf-, Abschluss- und Fail-Safe-Änderungen müssen den
			// gekoppelten Schleifen-Schalter unmittelbar nachziehen.
			if (obj?.state) {
				setzeVentilAktiviertParallel(v, leseVentilAusAnSchalter(v));
			}
			return;
		}
		behandleVentilAusAnWechselIntern(v, obj);
		if (leseVentilAusAnSchalter(v)) {
			// Auch eine wartende Gruppe wird in VIS vollständig markiert, aber nicht vorzeitig gestartet.
			zeigeParallelGruppeAktiv(parallelGruppeFuerVentil(v.nr));
		}
		// Schleife- und Aus/An-Schalter sind Klone und zeigen immer den wirksamen Zustand.
		setzeVentilAktiviertParallel(v, leseVentilAusAnSchalter(v));
	}

	function sperreSteuerungWennDeaktiviert(v) {
		if (istVentilFrei(v)) {
			return;
		}
		if (istVentilAktiv(v)) {
			ventilBeenden(v, 'Deaktiviert');
		}
		setVentilAusAnSchalter(v, false, true);
		setIntern(v.dp.pause, false);
		logInfo(`Valve ${v.nr} disabled – Off/On and Pause blocked`);
	}

	function setPauseAnzeige(v, pause) {
		const zyklusWechsel = !!pause && istSchleifeLaeuft() && ventilGehoertZumLauf(v);
		if (!!pause && !istVentilFrei(v) && !zyklusWechsel) {
			setIntern(v.dp.pause, false);
			return;
		}
		setIntern(v.dp.pause, !!pause);
		aktualisiereVentilSymbol(v);
	}

	function ventilPauseAktivieren(v) {
		if (!istVentilAktiv(v)) {
			setIntern(v.dp.zustand, ZUSTAND.PAUSE);
			aktualisiereVentilSymbol(v);
			logInfo(`Valve ${v.nr} POFFE (ready)`);
			return;
		}
		v.lauf.zyklusBeendetLaeuft = false;
		speichereLaufzustand(v);
		aktualisiereRestzeitAnzeige(v);
		stoppeLaufTimerOhneReset(v);
		stoppeSpuelTakt(v);
		const hw = leseHardwareZiel(v);
		if (!setHardware(hw, ZIEL_WERT_AUS)) {
			logWarn(`Valve ${v.nr}: Pause – Output not set (${hw || 'empty'})`);
		}
		setIntern(v.dp.zustand, ZUSTAND.PAUSE);
		aktualisiereVentilSymbol(v);
		logInfo(
			`Valve ${v.nr} POFFE – Display=${getVal(v.dp.restzeitAnzeige)}, Repetitions=${v.lauf.wiederholungAktuell}`,
		);
	}

	function ventilPauseDeaktivieren(v) {
		if (fortsetzenNachPause(v)) {
			return;
		}
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		logInfo(`Valve ${v.nr} Pause off`);
	}

	function ventilZyklusBeendet(v, grund) {
		const l = v.lauf;
		if (!istVentilAktiv(v) || l.zyklusBeendetLaeuft) {
			return;
		}
		l.zyklusBeendetLaeuft = true;
		speichereLaufzustand(v);
		stoppeZyklusCountdown(v);
		if (l.restzeitTicker) {
			merkeClearInterval(l.restzeitTicker);
			l.restzeitTicker = null;
		}
		l.gesamtEndeMs = 0;
		setRestzeitZyklus(v, 0);
		const inParallel = istSchleifeLaeuft() && ventilInParallelGruppe(v.nr);
		// Gruppenwiederholungen werden erst gemeinsam am Gruppenzyklusende abgezogen.
		if (!inParallel) {
			l.wiederholungAktuell = Math.max(0, l.wiederholungAktuell - 1);
		}
		logInfo(`Valve ${v.nr}: Remaining time 0 → currentRepetitions=${l.wiederholungAktuell} (${grund})`);
		setPauseAnzeige(v, true);
		stoppeSpuelTakt(v);
		setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
		l.zyklusRestBeiPause = 0;
		l.pauseGespeichert = false;
		setIntern(v.dp.aktiv, false);
		setIntern(v.dp.zustand, ZUSTAND.PAUSE);
		aktualisiereVentilSymbol(v);
		l.zyklusBeendetLaeuft = false;

		if (istSchleifeLaeuft() && (leseSchleifeAktuellesVentilNr() === v.nr || inParallel)) {
			setWiederholungenAktuelSchleife(v, l.wiederholungAktuell);
			behandleSchleifeNachVentilZyklus(v);
			return;
		}

		setWiederholungenAktuel(v, l.wiederholungAktuell);
		ventilBeenden(v, grund);
	}

	function ventilBeenden(v, grund) {
		if (istSchleifeLaeuft() && ventilGehoertZumLauf(v) && !schleifeLauf.stopAngefordert) {
			if (ablaufGrundStopptAlles(grund)) {
				stopSchleifeMitVentilen(`Ventil ${v.nr}: ${grund}`);
				return;
			}
			const normalEnde =
				grund === 'loopControl' || String(grund).includes('Timer') || String(grund).includes('Countdown');
			if (!normalEnde) {
				ablaufVentilEntfaellt(v, grund);
				return;
			}
		}
		stoppeCountdown(v);
		stoppeSpuelTakt(v);
		v.lauf.zyklusBeendetLaeuft = false;
		resetWiederholungenLauf(v);
		setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
		setIntern(v.dp.aktiv, false);
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		setRestzeitIdle(v);
		ventilAnzeigeAusLauf(v);
		logInfo(`Valve ${v.nr} OFF (${grund}) → ${leseHardwareZiel(v)}`);
		if (!schleifeLauf.stopAngefordert && !istSchleifeLaeuft()) {
			const endGrund = v.lauf.startGrund || (istManuellerGrund(v, grund) ? grund : grund);
			sendeBewaesserungEndeNachricht(endGrund, 'Einzel', v);
		}
		v.lauf.startGrund = '';
	}

	function istManuellerGrund(v, grund) {
		return grund === `valve${v.nr} Aus/An` || (v.nr === 1 && grund === 'manualOn');
	}

	function istDirektStartGrund(grund) {
		const g = String(grund || '');
		return (
			g === 'timer' ||
			g === 'Parallelbetrieb' ||
			g === 'loopControl' ||
			g === 'manualOn' ||
			/^valve\d+ Aus\/An$/.test(g)
		);
	}

	function setzeVentil(v, ein, grund) {
		const manuellReihe = schleifeLauf.manuellGestartet && (grund === 'loopControl' || grund === 'Parallelbetrieb');
		const zeitReihe =
			zeitsteuerungDarfTrotzManuellSperre() && (grund === 'loopControl' || grund === 'Parallelbetrieb');
		if (!istVentilFrei(v) && !manuellReihe && !zeitReihe && !istDirektStartGrund(grund)) {
			logWarn(`Valve ${v.nr} disabled (repair).`);
			return;
		}
		const an = ein === true;
		if (an && istWetterSchwelleSperreAktiv() && !ventilInOffenerWartung(v)) {
			logInfo(`Valve ${v.nr}: Switch on blocked – Weather threshold (${grund})`);
			return;
		}
		if (
			an &&
			(wassertankBefuellungLaeuft() || pumpenTankPauseAktiv || wassertankPauseAktiv) &&
			!ventilInOffenerWartung(v)
		) {
			logInfo(`Valve ${v.nr}: Switch on blocked – tank filling (${grund})`);
			return;
		}
		if (an && istAnlagenNachtruheAktiv()) {
			logWarn(`Valve ${v.nr}: ON blocked – Night quiet (${grund}).`);
			return;
		}
		if (an && istVentilInWartung(v)) {
			logWarn(`Valve ${v.nr}: ON blocked – maintenance (${grund}).`);
			return;
		}
		if (an && istVentilWartung(v)) {
			logWarn(`Valve ${v.nr}: ON blocked – repair (${grund}).`);
			return;
		}
		if (an && istSchwelleSperreAktiv(v)) {
			logWarn(`Valve ${v.nr}: ON blocked – threshold lock active (${grund}).`);
			return;
		}
		if (an && !schleifeLauf.manuellGestartet && allePumpenAus() && ventilHatPumpe(v)) {
			logWarn(`Valve ${v.nr}: ON blocked – Pumps off (${grund}).`);
			return;
		}
		if (an && istVentilPausiert(v) && grund !== 'loopControl') {
			logWarn(`Valve ${v.nr} paused – no Start.`);
			return;
		}
		if (!an) {
			ventilBeenden(v, grund);
			return;
		}
		if (istVentilAktiv(v) && ventilZyklusLaeuft(v)) {
			return;
		}
		if (istVentilAktiv(v)) {
			setIntern(v.dp.aktiv, false);
		}
		const hw = leseHardwareZiel(v);
		const dauerSek = leseCountdownSek(v);
		const wieder = leseWiederholungen(v);
		const gesamtSek = leseGesamtzeitSek(v);
		let gemeinsamOffen = [v.nr];
		if (grund === 'Parallelbetrieb' && ventilInParallelGruppe(v.nr)) {
			gemeinsamOffen = parallelGruppeNrs();
		} else if (grund === 'loopControl' && !schleifeLauf.manuellGestartet && istVentilParallel(v)) {
			gemeinsamOffen = [v.nr].concat(leseAktiveParallelPartnerNrs(v));
		}
		manuellAndereAusgaengeAus(v.nr, gemeinsamOffen);
		loescheLaufzustand(v);
		v.lauf.startGrund = grund;
		if (grund === 'loopControl' || grund === 'Parallelbetrieb') {
			const wiederDp = parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
			if (wiederDp > 0) {
				v.lauf.wiederholungAktuell = wiederDp;
			} else {
				startWiederholungenLauf(v);
			}
		} else {
			startWiederholungenLauf(v);
		}
		v.lauf.gesamtEndeMs = Date.now() + gesamtSek * 1000;
		schreibeSollsekunden(v.nr);
		setPauseAnzeige(v, false);
		starteRestzeitTicker(v);
		setIntern(v.dp.aktiv, true);
		setzeZustandBewaesserung(v);
		aktualisiereVentilSymbol(v);
		starteCountdown(v, grund);
		if (hw) {
			if (!setHardware(hw, ZIEL_WERT_EIN)) {
				logWarn(`Valve ${v.nr}: Output not written: ${hw}`);
			}
		} else {
			logWarn(`Valve ${v.nr}: no Output – Countdown starts nevertheless`);
		}
		if (istVentilflushMode(v)) {
			aktualisiereSpuelTakt(v);
		}
		if (an && istManuellerGrund(v, grund)) {
			setVentilAusAnSchalter(v, true, true);
		}
		logInfo(
			`Valve ${v.nr} ON (${grund}) → ${hw}, cycle ${dauerSek} s, total ${gesamtSek} s, ${wieder} Repetition(en)`,
		);
		if (istManuellerGrund(v, grund) && !istSchleifeLaeuft()) {
			sendeBewaesserungStartNachricht(grund, 'Einzel');
		}
	}

	function parseAnzeigeZahl(anzeige) {
		const s = String(anzeige ?? '').trim();
		const m = s.match(/-?\d+(?:[.,]\d+)?/);
		if (!m) {
			return null;
		}
		const n = parseFloat(m[0].replace(',', '.'));
		return isNaN(n) ? null : n;
	}

	function istSchwelleObereGrenze(v) {
		return parseVergleichObereSchwelle(getVal(v.dp.shwVergleich, true), true);
	}

	function istSchwelleObereGrenzeId(v, id) {
		if (id && existsState(id)) {
			return parseVergleichObereSchwelle(getVal(id, true), true);
		}
		return istSchwelleObereGrenze(v);
	}

	function istSchwelleFeuchtigkeitAktiv(v) {
		return alsBool(getVal(v.dp.shwFeuchtAktiv, false), false);
	}

	function istSchwelleTemperaturAktiv(v) {
		return alsBool(getVal(v.dp.shwTempAktiv, false), false);
	}

	function hatAktiveSchwellePruefung(v) {
		return istSchwelleFeuchtigkeitAktiv(v) || istSchwelleTemperaturAktiv(v);
	}

	function berechneSchwelleUeberschritten(v) {
		const feuchtAktiv = istSchwelleFeuchtigkeitAktiv(v);
		const tempAktiv = istSchwelleTemperaturAktiv(v);
		if (!feuchtAktiv && !tempAktiv) {
			return false;
		}
		let gesperrt = false;
		if (feuchtAktiv) {
			const feucht = parseAnzeigeZahl(getVal(v.dp.feuchtAnzeige, ''));
			const feuchtOben = istSchwelleObereGrenzeId(v, v.dp.shwFeuchtVergleich);
			const grenze = feuchtOben ? getVal(v.dp.shwFeuchtWert, 40) : getVal(v.dp.shwFeuchtUnten, 0);
			gesperrt =
				gesperrt ||
				(feucht !== null && (feuchtOben ? feucht > parseFloat(grenze) : feucht >= parseFloat(grenze)));
		}
		if (tempAktiv) {
			const temp = parseAnzeigeZahl(getVal(v.dp.externTempAnzeige, ''));
			const tempOben = istSchwelleObereGrenzeId(v, v.dp.shwTempVergleich);
			const grenze = tempOben ? getVal(v.dp.shwTempWert, 25) : getVal(v.dp.shwTempUnten, 0);
			gesperrt =
				gesperrt || (temp !== null && (tempOben ? temp > parseFloat(grenze) : temp >= parseFloat(grenze)));
		}
		return gesperrt;
	}

	function istWetterSchwelleSperreAktiv() {
		return alsBool(getVal(DP.wetterdatenSchwelleUeberschritten, false), false);
	}

	/**
	 * Ventil-Feuchte und Ventil-Temperatur gelten nicht während der eigenen Bewässerung. Die Wetterschwelle gilt immer.
	 *
	 * @param v
	 */
	function berechneVentilSchwelleSperre(v) {
		if (istWetterSchwelleSperreAktiv()) {
			return true;
		}
		if (istVentilBewaesserungLaeuft(v)) {
			return false;
		}
		if (!hatAktiveSchwellePruefung(v)) {
			return false;
		}
		return berechneSchwelleUeberschritten(v);
	}

	const schwellePruefungInProgress = new Set();

	function durchsetzeSchwelleSperre(v) {
		if (istVentilBewaesserungLaeuft(v)) {
			return;
		}
		if (!istSchwelleSperreAktiv(v) || !sollSchwelleSperreDurchsetzen()) {
			return;
		}

		if (leseVentilAusAnSchalter(v)) {
			setVentilAusAnSchalter(v, false, true);
			logInfo(`Valve ${v.nr}: threshold lock active – Off/On on Off`);
		}

		if (istVentilAktiv(v)) {
			if (istSchleifeLaeuft() && ventilGehoertZumLauf(v)) {
				ablaufVentilEntfaellt(v, 'thresholdLock');
				logInfo(`Loop: Valve ${v.nr} thresholdLock → skipped, next Valve`);
			} else {
				ventilBeenden(v, 'SchwelleSPERRE');
				logInfo(`Valve ${v.nr}: threshold lock → OFF (Active=false, Hardware Off)`);
			}
			return;
		}

		setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
	}

	function aktualisiereSchwellePruefung(v) {
		if (schwellePruefungInProgress.has(v.nr)) {
			return berechneSchwelleUeberschritten(v);
		}
		schwellePruefungInProgress.add(v.nr);
		try {
			const ventilErgebnis = berechneSchwelleUeberschritten(v);
			const ueberschrittenAnzeige = ventilErgebnis || istWetterSchwelleSperreAktiv();
			setIntern(v.dp.shwUeberschritten, ueberschrittenAnzeige);
			setIntern(v.dp.schwelleSperre, berechneVentilSchwelleSperre(v));
			durchsetzeSchwelleSperre(v);
			wendeBandAufSchleife();
			return ventilErgebnis;
		} finally {
			schwellePruefungInProgress.delete(v.nr);
		}
	}

	function migriereVentilAktiviertBool(v) {
		if (!existsState(v.dp.aktiviert)) {
			return;
		}
		const obj = typeof getObject === 'function' ? getObject(v.dp.aktiviert) : null;
		const rolle = obj?.common?.role;
		const schreibbar = obj?.common?.write !== false;
		const hatSchalterStates = !!(obj?.common?.states && typeof obj.common.states === 'object');
		const hatMaterialize = !!obj?.common?.custom?.materialize;
		if (rolle === 'indicator' && !schreibbar && !hatSchalterStates && !hatMaterialize) {
			return;
		}

		const wert = alsBool(getVal(v.dp.aktiviert, false), false);
		const common = {
			name: `Ventil ${v.nr} freigeben`,
			desc: 'Nur Wert true/false (Anzeige) – bedienen über loopControl.valveN',
			type: 'boolean',
			role: 'indicator',
			read: true,
			write: false,
			def: false,
		};
		try {
			deleteState(v.dp.aktiviert);
		} catch (e) {
			logWarn(`deleteState ${v.dp.aktiviert}: ${e}`);
			return;
		}
		createStateBw(v.dp.aktiviert, wert, common);
		logInfo(`Valve ${v.nr}: config.enabled → Display true/false (no switch)`);
	}

	function migriereKonfigDefaults(_v) {
		/* Keine Auto-Zuweisung von Test-Datenpunkten bei Erststart */
	}

	function migriereVentilAusgang(v) {
		if (!existsState(v.dp.ausgang)) {
			return;
		}
		const aktuell = String(getVal(v.dp.ausgang, '') || '').trim();
		if (aktuell !== ventilKanalId(v.nr)) {
			return;
		}
		setIntern(v.dp.ausgang, '');
		logInfo(`Valve ${v.nr}: internal placeholder removed, configured output retained`);
	}

	function migriereLetzteBewaesserung(v) {
		if (!existsState(v.dp.letzteBewaesserung)) {
			return;
		}
		const val = getVal(v.dp.letzteBewaesserung, '');
		const n = parseInt(val, 10);
		if (n > 1000000000000) {
			setIntern(v.dp.letzteBewaesserung, formatDatumKurzDe(n));
			logInfo(`Valve ${v.nr}: lastWatering migrated → ${getVal(v.dp.letzteBewaesserung)}`);
		}
	}

	function migriereWetterdatenSchwelleBools() {
		const boolDefs = [
			[`${WETTERDATEN_SCHWELLE}.humidityActive`, false],
			[`${WETTERDATEN_SCHWELLE}.temperatureActive`, false],
			[`${WETTERDATEN_SCHWELLE}.rainTodayActive`, false],
			[`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`, false],
		];
		for (const [id, fallback] of boolDefs) {
			if (!existsState(id)) {
				continue;
			}
			const wert = alsBool(getVal(id, fallback), fallback);
			if (getVal(id, fallback) !== wert) {
				setIntern(id, wert);
				logInfo(`Weather data-threshold normalized: ${id} → ${wert}`);
			}
		}
		const vergleichId = `${WETTERDATEN_SCHWELLE}.comparison`;
		if (existsState(vergleichId)) {
			const wert = parseVergleichObereSchwelle(getVal(vergleichId, true), true);
			if (getVal(vergleichId, true) !== wert) {
				setIntern(vergleichId, wert);
				logInfo(`Weather data-threshold normalized: ${vergleichId} → ${wert}`);
			}
		}
	}

	function migriereSchwelleVergleich(v) {
		const boolDefs = [
			[v.dp.shwFeuchtAktiv, false],
			[v.dp.shwTempAktiv, false],
		];
		for (const [id, fallback] of boolDefs) {
			if (!existsState(id)) {
				continue;
			}
			const wert = alsBool(getVal(id, fallback), fallback);
			if (getVal(id, fallback) !== wert) {
				setIntern(id, wert);
				logInfo(`Valve ${v.nr} threshold normalized: ${id} → ${wert}`);
			}
		}
		if (existsState(v.dp.shwVergleich)) {
			const wert = parseVergleichObereSchwelle(getVal(v.dp.shwVergleich, true), true);
			if (getVal(v.dp.shwVergleich, true) !== wert) {
				setIntern(v.dp.shwVergleich, wert);
				logInfo(
					`Valve ${v.nr} threshold normalized: ${v.dp.shwVergleich} → ${wert} (${wert ? 'upper' : 'lower'} Threshold)`,
				);
			}
		}
	}

	function migriereSchwelleAlt() {
		const altAktiv = `${V1}.threshold.active`;
		const altWert = `${V1}.threshold.Wert`;
		if (!existsState(altAktiv)) {
			return;
		}
		const v = VENTILE[0];
		const warAktiv = alsBool(getVal(altAktiv, false), false);
		if (warAktiv) {
			setIntern(v.dp.shwFeuchtAktiv, true);
			setIntern(v.dp.shwTempAktiv, true);
			if (existsState(altWert)) {
				const w = parseInt(getVal(altWert, 40), 10) || 40;
				setIntern(v.dp.shwFeuchtWert, w);
			}
			logInfo('Valve 1: threshold.active=true → humidityActive + temperatureActive on');
		} else {
			setIntern(v.dp.shwFeuchtAktiv, false);
			setIntern(v.dp.shwTempAktiv, false);
			logInfo('Valve 1: threshold.active=false → humidityActive + temperatureActive off');
		}
	}

	function stelleDatenpunkteSicherVentil(v) {
		if (v.nr === 1) {
			const altManuell = V1_MANUELL_ALT;
			const neuVentil = v.dp.ausAn;
			const ventilCommon = {
				name: 'Ventil1 Aus/An',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
				states: { false: 'Aus', true: 'An' },
			};
			if (existsState(altManuell)) {
				const val = alsBool(getVal(altManuell, false), false);
				try {
					createStateBw(neuVentil, val, ventilCommon);
					logInfo(`Valve 1: manualOn → ${neuVentil} applied (${val ? 'On' : 'Off'})`);
				} catch {
					if (existsState(neuVentil)) {
						setVentilAusAnSchalter(v, val, true);
					}
					logInfo(`Valve 1: manualOn Value → ${neuVentil}`);
				}
				try {
					createStateBw(altManuell, val, ventilCommon);
				} catch {
					/* Alias manualOn bleibt als Spiegel */
				}
			} else if (existsState(neuVentil)) {
				try {
					createStateBw(neuVentil, getVal(neuVentil, false), ventilCommon);
				} catch (e) {
					logInfo(`Valve 1: valve1_OffOn Metadata: ${e}`);
				}
			}
		}

		for (const s of v.states) {
			if (!existsState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}
		setRestzeitZyklus(v, 0);
		setWiederholungenAktuel(v, 0);
		aktualisiereRestzeitAnzeige(v);
		sperreSteuerungWennDeaktiviert(v);
	}

	function istProduktivPfad(id) {
		return id === DP_BASE || (typeof id === 'string' && id.startsWith(`${DP_BASE}.`));
	}

	function sammleKanaeleAusPfad(id, prefix, ziel) {
		if (!id || !prefix || istProduktivPfad(id)) {
			return;
		}
		const parts = String(id).split('.');
		for (let i = parts.length; i >= 1; i--) {
			const ch = parts.slice(0, i).join('.');
			if (ch.length >= prefix.length && ch.startsWith(prefix) && !istProduktivPfad(ch)) {
				ziel.add(ch);
			}
		}
	}

	function loescheStateSicher(id) {
		if (!id || istProduktivPfad(id) || !existsState(id)) {
			return false;
		}
		try {
			deleteState(id);
			logInfo(`removed (State): ${id}`);
			return true;
		} catch {
			logInfo(`Skip Delete State: ${id}`);
			return false;
		}
	}

	function loescheKanalSicher(id) {
		if (!id || istProduktivPfad(id)) {
			return false;
		}
		let obj = null;
		try {
			if (typeof existsObject === 'function' && !existsObject(id)) {
				return false;
			}
			obj = typeof getObject === 'function' ? getObject(id) : null;
		} catch {
			return false;
		}
		if (obj && obj.type && obj.type !== 'channel') {
			return false;
		}
		if (typeof deleteChannel !== 'function') {
			return false;
		}
		try {
			deleteChannel(id);
			logInfo(`removed (Channel): ${id}`);
			return true;
		} catch {
			logInfo(`Skip Delete Channel: ${id}`);
			return false;
		}
	}

	const MEINEBEWAESSERUNG_EXTRA_STATES = [
		'steuerung.wetterdaten.config.weatherProvider',
		'steuerung.wetterdaten.config.openMeteoLocation',
	];

	function sammleIdsUnterPrefix(prefix) {
		const stateIdSet = new Set();
		const channelIds = new Set();
		sammleKanaeleAusPfad(prefix, prefix, channelIds);

		const addState = id => {
			if (!id || istProduktivPfad(id)) {
				return;
			}
			stateIdSet.add(id);
			sammleKanaeleAusPfad(id, prefix, channelIds);
		};

		for (let i = 0; i < VERALTETE_STATES.length; i++) {
			const id = VERALTETE_STATES[i];
			if (id === prefix || id.startsWith(`${prefix}.`)) {
				addState(id);
			}
		}

		if (prefix === VERALTETES_DP_BASIS) {
			for (let i = 0; i < MEINEBEWAESSERUNG_EXTRA_STATES.length; i++) {
				addState(`${prefix}.${MEINEBEWAESSERUNG_EXTRA_STATES[i]}`);
			}
		}

		// getObjects gibt es im javascript.0-Skript oft nicht – nur nutzen wenn vorhanden
		if (typeof getObjects === 'function') {
			try {
				const escaped = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
				const result = getObjects(`^${escaped}(\\..+)?$`, null);
				if (result && typeof result === 'object') {
					const ids = Object.keys(result);
					for (let i = 0; i < ids.length; i++) {
						const id = ids[i];
						if (istProduktivPfad(id)) {
							continue;
						}
						const typ = result[id]?.type;
						if (typ === 'channel') {
							channelIds.add(id);
							sammleKanaeleAusPfad(id, prefix, channelIds);
						} else if (typ === 'state' || existsState(id)) {
							addState(id);
						} else {
							sammleKanaeleAusPfad(id, prefix, channelIds);
						}
					}
				}
			} catch (e) {
				logWarn(`getObjects ${prefix}: ${e}`);
			}
		}

		return { stateIds: Array.from(stateIdSet), channelIds };
	}

	function loescheDatenpunktZweig(prefix) {
		if (!prefix || istProduktivPfad(prefix)) {
			return;
		}

		const gesammelt = sammleIdsUnterPrefix(prefix);
		const stateIds = gesammelt.stateIds.sort((a, b) => b.length - a.length);

		let geloeschtStates = 0;
		for (let i = 0; i < stateIds.length; i++) {
			if (loescheStateSicher(stateIds[i])) {
				geloeschtStates++;
			}
		}
		if (!stateIds.length && existsState(prefix) && loescheStateSicher(prefix)) {
			geloeschtStates++;
		}

		const kanaele = Array.from(gesammelt.channelIds).sort((a, b) => b.length - a.length);
		let geloeschtKanaele = 0;
		for (let i = 0; i < kanaele.length; i++) {
			if (loescheKanalSicher(kanaele[i])) {
				geloeschtKanaele++;
			}
		}

		if (geloeschtStates || geloeschtKanaele) {
			logInfo(`State branch ${prefix}: ${geloeschtStates} States, ${geloeschtKanaele} channels deleted`);
		} else {
			logInfo(`State branch ${prefix}: already empty`);
		}
	}

	function loescheVeralteteDatenpunkte() {
		for (const id of VERALTETE_STATES) {
			if (istProduktivPfad(id)) {
				continue;
			}
			loescheStateSicher(id);
		}
		loescheDatenpunktZweig(VERALTETES_DP_BASIS);
		loescheDatenpunktZweig(LEGACY_DP_BASE);
		loescheDatenpunktZweig(ALT_DP_BASE);
	}

	function migriereWerteVonPrefix(altPrefix) {
		let kopiert = 0;
		for (let i = 0; i < EIGENE_STATES.length; i++) {
			const s = EIGENE_STATES[i];
			const altId = String(s.id || '').replace(DP_BASE, altPrefix);
			if (altId === s.id) {
				continue;
			}
			if (!existsState(altId)) {
				continue;
			}
			const altVal = getVal(altId, null);
			if (altVal === null || altVal === undefined) {
				continue;
			}

			if (!existsState(s.id)) {
				createStateBw(s.id, altVal, s.common);
				logInfo(`Namespace migrated: ${altId} → ${s.id}`);
				kopiert++;
				continue;
			}
			const neuVal = getVal(s.id, s.val);
			if (JSON.stringify(neuVal) === JSON.stringify(s.val) && JSON.stringify(altVal) !== JSON.stringify(s.val)) {
				setIntern(s.id, altVal);
				logInfo(`Namespace-Value: ${altId} → ${s.id}`);
				kopiert++;
			}
		}
		return kopiert;
	}

	function migriereAlleLegacyNamespaces() {
		const vonUserdata = migriereWerteVonPrefix(LEGACY_DP_BASE);
		const vonMeineBw = migriereWerteVonPrefix(ALT_DP_BASE);
		if (vonUserdata > 0) {
			logInfo(`0_userdata → ${DP_BASE}: ${vonUserdata} States applied`);
		}
		if (vonMeineBw > 0) {
			logInfo(`MeineBewaesserung → ${DP_BASE}: ${vonMeineBw} States applied`);
		}
	}

	/** @deprecated – nutze migriereAlleLegacyNamespaces */

	function migriereTankWertAktuel() {
		if (!existsState(TANK_DP_PFAD_AUSWAHL_ISTWERT)) {
			return;
		}

		const obj = typeof getObject === 'function' ? getObject(TANK_DP_PFAD_AUSWAHL_ISTWERT) : null;
		const rolle = obj?.common?.role;
		const aliasId = obj?.common?.alias?.id;
		const hatFehlerAlias = !!(aliasId && typeof aliasId === 'object');
		const descOk = (obj?.common?.desc || '') === TANK_WERT_AKTUEL_BESCHREIBUNG;

		if (rolle === 'text' && !hatFehlerAlias && descOk) {
			return;
		}

		let wert = normalisiereStateId(String(getVal(TANK_DP_PFAD_AUSWAHL_ISTWERT, '') || '').trim());
		if (!siehtAusWieStateId(wert)) {
			wert = '';
		}

		const common = {
			name: 'Datenpfad für aktuellen Tank-Istwert',
			desc: TANK_WERT_AKTUEL_BESCHREIBUNG,
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		};

		logInfo(`${TANK_DP_PFAD_AUSWAHL_ISTWERT}: note/description updated`);
		try {
			deleteState(TANK_DP_PFAD_AUSWAHL_ISTWERT);
		} catch (e) {
			logWarn(`deleteState ${TANK_DP_PFAD_AUSWAHL_ISTWERT}: ${e}`);
			return;
		}
		createStateBw(TANK_DP_PFAD_AUSWAHL_ISTWERT, wert, common);
	}

	function migriereZeitsteuerungObjekt() {
		/* RegelAktiv-Metadaten: main.js migrateRegelAktivSchalter */
	}

	function migriereWetterdatenQuellpfade() {
		const quellMap = [
			[`${DP_BASE}.config.EigeneFeuchtigkeit`, `${WETTERDATEN_KONFIG}.sourcePathHumidity`],
			[`${DP_BASE}.config.EigeneTemperatur`, `${WETTERDATEN_KONFIG}.sourcePathTemperature`],
			[`${DP_BASE}.config.EigeneNiederschlag`, `${WETTERDATEN_KONFIG}.sourcePathRainToday`],
			[`${STEUERUNG_BASE}.measurements.config.EigeneFeuchtigkeit`, `${WETTERDATEN_KONFIG}.sourcePathHumidity`],
			[`${STEUERUNG_BASE}.measurements.config.EigeneTemperatur`, `${WETTERDATEN_KONFIG}.sourcePathTemperature`],
			[`${STEUERUNG_BASE}.measurements.config.EigeneNiederschlag`, `${WETTERDATEN_KONFIG}.sourcePathRainToday`],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathLocation',
				`${WETTERDATEN_KONFIG}.sourcePathLocation`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathRainToday',
				`${WETTERDATEN_KONFIG}.sourcePathRainToday`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathRainTomorrow',
				`${WETTERDATEN_KONFIG}.sourcePathRainTomorrow`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathTemperature',
				`${WETTERDATEN_KONFIG}.sourcePathTemperature`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.sourcePathHumidity',
				`${WETTERDATEN_KONFIG}.sourcePathHumidity`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.weatherProvider',
				`${WETTERDATEN_KONFIG}.weatherProvider`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.config.openMeteoLocation',
				`${WETTERDATEN_KONFIG}.openMeteoLocation`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.config.sourcePathLocation`,
				`${WETTERDATEN_KONFIG}.sourcePathLocation`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.config.sourcePathRainToday`,
				`${WETTERDATEN_KONFIG}.sourcePathRainToday`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.config.sourcePathRainTomorrow`,
				`${WETTERDATEN_KONFIG}.sourcePathRainTomorrow`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.config.sourcePathTemperature`,
				`${WETTERDATEN_KONFIG}.sourcePathTemperature`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.config.sourcePathHumidity`,
				`${WETTERDATEN_KONFIG}.sourcePathHumidity`,
			],
			[`${ALT_DP_BASE}.control.weatherData.config.weatherProvider`, `${WETTERDATEN_KONFIG}.weatherProvider`],
			[`${ALT_DP_BASE}.control.weatherData.config.openMeteoLocation`, `${WETTERDATEN_KONFIG}.openMeteoLocation`],
		];
		for (const [alt, neu] of quellMap) {
			if (!existsState(alt)) {
				continue;
			}
			const altVal = String(getVal(alt, '') || '').trim();
			if (!altVal) {
				continue;
			}
			const neuVal = String(getVal(neu, '') || '').trim();
			if (neuVal) {
				continue;
			}
			setIntern(neu, altVal);
			logInfo(`Weather data migrated: ${alt} → ${neu}`);
		}

		const schwelleMap = [
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.humidityActive',
				`${WETTERDATEN_SCHWELLE}.humidityActive`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.humidityValue',
				`${WETTERDATEN_SCHWELLE}.humidityValue`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.temperatureActive',
				`${WETTERDATEN_SCHWELLE}.temperatureActive`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.temperatureValue',
				`${WETTERDATEN_SCHWELLE}.temperatureValue`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTodayActive',
				`${WETTERDATEN_SCHWELLE}.rainTodayActive`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTodayValue',
				`${WETTERDATEN_SCHWELLE}.rainTodayValue`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTomorrowActive',
				`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.rainTomorrowValue',
				`${WETTERDATEN_SCHWELLE}.rainTomorrowValue`,
			],
			[
				'0_userdata.0.meinebewaesserung.steuerung.wetterdaten.threshold.comparison',
				`${WETTERDATEN_SCHWELLE}.comparison`,
			],
			[`${ALT_DP_BASE}.control.weatherData.threshold.humidityActive`, `${WETTERDATEN_SCHWELLE}.humidityActive`],
			[`${ALT_DP_BASE}.control.weatherData.threshold.humidityValue`, `${WETTERDATEN_SCHWELLE}.humidityValue`],
			[
				`${ALT_DP_BASE}.control.weatherData.threshold.temperatureActive`,
				`${WETTERDATEN_SCHWELLE}.temperatureActive`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.threshold.temperatureValue`,
				`${WETTERDATEN_SCHWELLE}.temperatureValue`,
			],
			[`${ALT_DP_BASE}.control.weatherData.threshold.rainTodayActive`, `${WETTERDATEN_SCHWELLE}.rainTodayActive`],
			[`${ALT_DP_BASE}.control.weatherData.threshold.rainTodayValue`, `${WETTERDATEN_SCHWELLE}.rainTodayValue`],
			[
				`${ALT_DP_BASE}.control.weatherData.threshold.rainTomorrowActive`,
				`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`,
			],
			[
				`${ALT_DP_BASE}.control.weatherData.threshold.rainTomorrowValue`,
				`${WETTERDATEN_SCHWELLE}.rainTomorrowValue`,
			],
			[`${ALT_DP_BASE}.control.weatherData.threshold.comparison`, `${WETTERDATEN_SCHWELLE}.comparison`],
		];
		for (const [alt, neu] of schwelleMap) {
			if (!existsState(alt) || !existsState(neu)) {
				continue;
			}
			const neuVal = getVal(neu, null);
			if (neuVal !== null && neuVal !== undefined && neuVal !== '' && neuVal !== false && neuVal !== 0) {
				continue;
			}
			const altVal = getVal(alt, null);
			if (altVal === null || altVal === undefined) {
				continue;
			}
			setIntern(neu, altVal);
			logInfo(`Weather data threshold migrated: ${alt} → ${neu}`);
		}
	}

	function stelleDatenpunkteSicherSchleife() {
		for (const s of SCHLEIFE_STATES_LIST) {
			if (!existsState(s.id) && !istSmartWateringState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}
	}

	function stelleDatenpunkteSicherTank() {
		for (const s of TANK_STATES_LIST) {
			if (!existsState(s.id) && !istSmartWateringState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}
	}

	function stelleDatenpunkteSicherGartenpumpe() {
		for (const s of GARTEN_STATES_LIST) {
			if (!existsState(s.id) && !istSmartWateringState(s.id)) {
				createStateBw(s.id, s.val, s.common);
				logDpAngelegt(s.id);
			}
		}
	}

	const NACHRICHTEN_PFAD_MIGRATION = [
		[`${NACHRICHTEN_KONFIG}.WhatsApp.active`, `${NACHRICHTEN_KONFIG}.whatsAppActive`],
		[`${NACHRICHTEN_KONFIG}.WhatsApp.Instanz`, `${NACHRICHTEN_KONFIG}.whatsAppInstance`],
		[`${NACHRICHTEN_KONFIG}.WhatsApp.TestSenden`, `${NACHRICHTEN_KONFIG}.whatsAppSendTest`],
		[`${NACHRICHTEN_KONFIG}.Telegram.active`, `${NACHRICHTEN_KONFIG}.telegramActive`],
		[`${NACHRICHTEN_KONFIG}.Telegram.Instanz`, `${NACHRICHTEN_KONFIG}.telegramInstance`],
		[`${NACHRICHTEN_KONFIG}.Telegram.User`, `${NACHRICHTEN_KONFIG}.telegramUser`],
		[`${NACHRICHTEN_KONFIG}.Telegram.ChatId`, `${NACHRICHTEN_KONFIG}.telegramChatId`],
		[`${NACHRICHTEN_KONFIG}.Telegram.TestSenden`, `${NACHRICHTEN_KONFIG}.telegramSendTest`],
		[`${NACHRICHTEN_KONFIG}.Email.active`, `${NACHRICHTEN_KONFIG}.emailActive`],
		[`${NACHRICHTEN_KONFIG}.Email.Adresse`, `${NACHRICHTEN_KONFIG}.emailAddress`],
		[`${NACHRICHTEN_KONFIG}.Email.TestSenden`, `${NACHRICHTEN_KONFIG}.emailSendTest`],
	];

	function migriereNachrichtenKonfigPfade() {
		for (let i = 0; i < NACHRICHTEN_PFAD_MIGRATION.length; i++) {
			const alt = NACHRICHTEN_PFAD_MIGRATION[i][0];
			const neu = NACHRICHTEN_PFAD_MIGRATION[i][1];
			if (!existsState(alt) || existsState(neu)) {
				continue;
			}
			const def = NACHRICHTEN_STATES_LIST.find(x => x.id === neu);
			if (!def) {
				continue;
			}
			const wert = getVal(alt, def.val);
			if (!erstelleDatenpunktWennFehlt({ id: neu, val: wert, common: def.common })) {
				continue;
			}
			if (wert !== def.val) {
				setIntern(neu, wert);
			}
			logInfo(`Notifications migrated: ${alt} → ${neu}`);
		}
	}

	function pruefeNachrichtenKonfigVollstaendig() {
		const pflicht = [
			`${NACHRICHTEN_KONFIG}.whatsAppActive`,
			`${NACHRICHTEN_KONFIG}.whatsAppInstance`,
			`${NACHRICHTEN_KONFIG}.whatsAppSendTest`,
			`${NACHRICHTEN_KONFIG}.telegramActive`,
			`${NACHRICHTEN_KONFIG}.telegramInstance`,
			`${NACHRICHTEN_KONFIG}.telegramSendTest`,
			`${NACHRICHTEN_KONFIG}.emailActive`,
			`${NACHRICHTEN_KONFIG}.emailInstance`,
			`${NACHRICHTEN_KONFIG}.emailAddress`,
			`${NACHRICHTEN_KONFIG}.emailSendTest`,
			`${NACHRICHTEN_KONFIG}.pushoverActive`,
			`${NACHRICHTEN_KONFIG}.pushoverInstance`,
			`${NACHRICHTEN_KONFIG}.pushoverSendTest`,
		];
		const fehlend = [];
		for (let i = 0; i < pflicht.length; i++) {
			if (!existsState(pflicht[i])) {
				fehlend.push(pflicht[i]);
			}
		}
		if (fehlend.length) {
			if (!existsState(`${DP_BASE}.control.status`)) {
				return false;
			}
			logWarn(`${fehlend.length} Notifications-DPs missing`);
			return false;
		}
		logInfo('Notifications.Config: WhatsApp, Telegram, E-Mail and Pushover fully created');
		return true;
	}

	function stelleDatenpunkteSicherNachrichten() {
		migriereNachrichtenKonfigPfade();
		for (const s of NACHRICHTEN_STATES_LIST) {
			erstelleDatenpunktWennFehlt(s);
		}
		pruefeNachrichtenKonfigVollstaendig();
	}

	function stelleDatenpunkteSicher() {
		for (const s of GLOBAL_STATES_LIST) {
			if (!existsState(s.id)) {
				if (istSmartWateringState(s.id)) {
					continue;
				}
				if (createStateBw(s.id, s.val, s.common)) {
					logDpAngelegt(s.id);
				}
			}
		}
		stelleDatenpunkteSicherSchleife();
		stelleDatenpunkteSicherTank();
		stelleDatenpunkteSicherGartenpumpe();
		stelleDatenpunkteSicherNachrichten();
		for (const v of VENTILE) {
			stelleDatenpunkteSicherVentil(v);
		}
		aktualisiereStatusNaechsteBewaesserung();
		aktualisiereSchaltzeitAnzeigen();
		for (const v of VENTILE) {
			aktualisiereVentilSymbol(v);
		}
		aktualisiereGartenpumpeSymbol();
		aktualisiereTankSymbol();
		aktualisiereBrunnenpumpeSymbol();
		pruefeAdapterDatenpunkte();
	}

	function behandleReparaturWechsel(v, obj) {
		if (!obj?.state) {
			return;
		}
		const an = alsBool(obj.state.val, false);
		if (an) {
			if (istVentilInWartung(v)) {
				setIntern(v.dp.inWartung, false);
			}
			if (istVentilAktiv(v) || ventilZyklusLaeuft(v) || leseVentilAusAnSchalter(v)) {
				ventilBeenden(v, 'repair');
				return;
			}
			setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
			setVentilAusAnSchalter(v, false, true);
			return;
		}
		if (istVentilInWartung(v)) {
			logInfo(`Valve ${v.nr}: repair off → remains in the maintenance`);
			return;
		}
		schleifeLauf.ignoriert.delete(v.nr);
		if (istSchleifeLaeuft() && !schleifeLauf.stopAngefordert) {
			if (leseWiederholungenAktuelDp(v) <= 0) {
				startWiederholungenLauf(v);
			}
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			setIntern(v.dp.pause, false);
			if (leseSchleifeAktuellesVentilNr() !== v.nr || !ventilZyklusLaeuft(v)) {
				ventilAnzeigeAusLauf(v);
			}
			logInfo(`Valve ${v.nr}: repair off → returned to active loop, off/on remains off until its own start`);
			return;
		}
		logInfo(`Valve ${v.nr}: repair off → control released`);
	}

	function startVentilEvents(v) {
		on({ id: v.dp.pause, change: 'any' }, obj => {
			if (!istNutzerEingabe(obj)) {
				return;
			}
			const pause = !!obj.state.val;
			const vorher = obj.oldState ? !!obj.oldState.val : !pause;
			if (vorher === pause) {
				return;
			}
			if (!istVentilFrei(v)) {
				setState(v.dp.pause, false, true);
				logWarn(`Valve ${v.nr}: Pause blocked – disabled.`);
				return;
			}
			setState(v.dp.pause, pause, true);
			if (pause) {
				ventilPauseAktivieren(v);
			} else {
				ventilPauseDeaktivieren(v);
			}
		});

		const ausAnIds = [v.dp.ausAn];
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			ausAnIds.push(V1_MANUELL_ALT);
		}

		on({ id: ausAnIds, change: 'any' }, obj => behandleVentilAusAnWechsel(v, obj));

		on({ id: v.dp.wartung, change: 'ne' }, obj => behandleReparaturWechsel(v, obj));
		if (v.dp.inWartung) {
			on({ id: v.dp.inWartung, change: 'ne' }, obj => {
				if (!obj?.state) {
					return;
				}
				const an = alsBool(obj.state.val, false);
				if (an && istAnlagenNachtruheAktiv()) {
					setIntern(v.dp.inWartung, false);
					setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
					meldeNachtruheSperre();
					logWarn(`Valve ${v.nr}: maintenance blocked – Night quiet, watering not possible.`);
					return;
				}
				if (an && !leseHardwareZiel(v)) {
					setIntern(v.dp.inWartung, false);
					logWarn(`Valve ${v.nr}: maintenance blocked – no Output, Valve remains off`);
					return;
				}
				if (!an) {
					stoppeSpuelTakt(v);
					setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
					if (!istVentilAktiv(v) && !ventilZyklusLaeuft(v)) {
						ventilAnzeigeAusLauf(v);
					}
					logInfo(`Valve ${v.nr}: maintenance off → Output off, no Loop started`);
					return;
				}
				if (istVentilWartung(v)) {
					setIntern(v.dp.wartung, false);
				}
				ventilPruefungOhneAblauf(v, 'maintenance');
				aktualisiereSpuelTakt(v);
			});
			if (istVentilInWartung(v) && !leseHardwareZiel(v)) {
				setIntern(v.dp.inWartung, false);
				logWarn(`Valve ${v.nr}: maintenance off – no Output, Valve remains off`);
			}
		}
		if (v.dp.spuelbetrieb) {
			on({ id: v.dp.spuelbetrieb, change: 'ne' }, () => {
				aktualisiereSpuelTakt(v);
			});
		}
		if (v.dp.aktiv) {
			on({ id: v.dp.aktiv, change: 'ne' }, () => {
				aktualisiereSpuelTakt(v);
			});
		}
		starteVentilSymbolAnzeige(v);
	}

	function aktualisiereVentilSymbol(v) {
		if (!v || !v.dp || !v.dp.symbol) {
			return;
		}
		const laeuft = istVentilAktiv(v) || ventilZyklusLaeuft(v);
		const wert = berechneVentilSymbol({
			zeitraum: istZeitraumStoppAktiv(),
			reparatur: istVentilWartung(v),
			wartung: istVentilInWartung(v) && !!leseHardwareZiel(v),
			sperre: istSchwelleSperreAktiv(v),
			pause: istVentilPausiert(v) || (istZustandPause(v) && laeuft),
			laeuft,
		});
		setIntern(v.dp.symbol, wert);
	}

	function starteVentilSymbolAnzeige(v) {
		const ids = [
			v.dp.wartung,
			v.dp.inWartung,
			v.dp.pause,
			v.dp.zustand,
			v.dp.aktiv,
			v.dp.ausAn,
			v.dp.schwelleSperre,
		].filter(Boolean);
		// change any: der Adapter schreibt Pause und Zustand selbst. Der Cache steht dann schon auf dem neuen Wert, deshalb würde „ne“ die Anzeige nicht nachziehen.
		on({ id: ids, change: 'any' }, () => aktualisiereVentilSymbol(v));
		aktualisiereVentilSymbol(v);
	}

	function aktualisiereVentilSymbolByNr(nr) {
		const n = parseInt(nr, 10);
		if (!Number.isFinite(n) || n < 1) {
			return;
		}
		const bekannt = VENTILE.find(eintrag => eintrag && eintrag.nr === n);
		if (bekannt) {
			aktualisiereVentilSymbol(bekannt);
			return;
		}
		const base = `${DP_BASE}.valve${n}`;
		const symbolId = `${base}.display.Symbol`;
		if (!existsState(symbolId)) {
			return;
		}
		const aktiv = alsBool(getVal(`${base}.control.active`, false), false);
		const laeuft = aktiv;
		const pauseSchalter = alsBool(getVal(`${base}.control.pause`, false), false);
		const zustandPause = parseInt(getVal(`${base}.control.state`, 1), 10) === 0;
		setIntern(
			symbolId,
			berechneVentilSymbol({
				zeitraum: istZeitraumStoppAktiv(),
				reparatur: alsBool(getVal(`${base}.config.maintenance`, false), false),
				wartung: alsBool(getVal(`${base}.config.underMaintenance`, false), false),
				sperre: alsBool(getVal(`${base}.control.thresholdLock`, false), false),
				pause: pauseSchalter || (zustandPause && laeuft),
				laeuft,
			}),
		);
	}

	function sollsekundenId(nr) {
		return `${DP_BASE}.valve${nr}.display.targetSeconds`;
	}

	function schreibeSollsekunden(nr) {
		const n = parseInt(nr, 10);
		if (!Number.isFinite(n) || n < 1) {
			return;
		}
		const dauerId = `${DP_BASE}.valve${n}.config.wateringDuration`;
		const ziel = sollsekundenId(n);
		if (!existsState(dauerId) || !existsState(ziel)) {
			return;
		}
		const minuten = parseInt(getVal(dauerId, KONFIG_DAUER_DEFAULT), 10);
		const begrenzt = Math.max(1, Math.min(120, isNaN(minuten) ? KONFIG_DAUER_DEFAULT : minuten));
		const sekunden = begrenzt * 60;
		setIntern(ziel, sekunden);
		const sektId = `${DP_BASE}.valve${n}.display.sections`;
		if (existsState(sektId)) {
			setIntern(sektId, Math.max(1, Math.min(240, Math.round(sekunden / 5))));
		}
	}

	function starteSollsekundenAnzeige() {
		for (let nr = 1; nr <= 32; nr += 1) {
			schreibeSollsekunden(nr);
		}
	}

	function starteSymboleFuerNeueVentile() {
		on(
			{
				id: [
					`${DP_BASE}.valve*.config.maintenance`,
					`${DP_BASE}.valve*.config.underMaintenance`,
					`${DP_BASE}.valve*.control.pause`,
					`${DP_BASE}.valve*.control.state`,
					`${DP_BASE}.valve*.control.active`,
					`${DP_BASE}.valve*.control.*OffOn`,
					`${DP_BASE}.valve*.control.thresholdLock`,
				],
				change: 'any',
			},
			obj => {
				const m = String((obj && obj.id) || '').match(/\.valve(\d+)\./);
				if (!m) {
					return;
				}
				aktualisiereVentilSymbolByNr(m[1]);
			},
		);
		for (let nr = 1; nr <= 32; nr += 1) {
			aktualisiereVentilSymbolByNr(nr);
		}
	}

	function schreibePumpeSymbol(nr, wert) {
		const id = `${DP_BASE}.${pumpSymbolRel(nr)}`;
		if (!existsState(id)) {
			createStateBw(id, wert, {
				name: `Pumpe ${nr} Symbol`,
				desc: 'Nur für vis. 0 Aus, 1 Ein, 2 Nachtruhe, 3 Wartung, 4 Reparatur. Ändert keine Steuerung.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: PUMPE_SYMBOL.AUS,
				min: 0,
				max: 4,
				states: PUMPE_SYMBOL_STATES,
			});
			return;
		}
		setIntern(id, wert);
	}

	const ZS_READONLY_DPS = new Set([DP.zsZeit1Anzeige, DP.zsZeit2Anzeige]);

	function startZeitschaltuhrEvents() {
		on({ id: DP.zeitsteuerung, change: 'any' }, obj => {
			if (!obj?.state || obj.state.ack !== false) {
				return;
			}
			const schleife = alsBool(getVal(DP.schleifeAktiv, false), false);
			const ein = alsBool(obj.state.val, false);
			if (ein !== schleife) {
				setState(DP.zeitsteuerung, schleife, true);
				logWarn('scheduleEnabled is read-only status – please loopControl.active use');
			}
		});

		on({ id: `${DP_BASE}.control.timer.*`, change: 'any' }, obj => {
			const id = obj.id;
			if (ZS_READONLY_DPS.has(id) || /\.display$/.test(String(id || ''))) {
				return;
			}
			if (obj?.state && obj.state.ack === false) {
				const zeitNrMatch = String(id).match(/\.schedule(\d+)\.time$/);
				const istZeit = !!zeitNrMatch;
				const istOffset =
					id === DP.zsZeit1AstroOffset ||
					id === DP.zsZeit2AstroOffset ||
					/\.Schaltzeit\d+\.AstroOffset$/.test(id);
				const istAstroTyp =
					id === DP.zsZeit1AstroTyp || id === DP.zsZeit2AstroTyp || /\.Schaltzeit\d+\.astroType$/.test(id);
				const istKalender = id === DP.zsFeiertagKalender || /\.holidayCalendar$/.test(id);
				let val = obj.state.val;
				if (istOffset) {
					val = parseInt(obj.state.val, 10) || 0;
				} else if (istKalender) {
					val = String(obj.state.val == null ? '' : obj.state.val).trim();
				} else if (!istZeit && !istAstroTyp) {
					val = alsBool(obj.state.val, true);
				}
				if (istZeit) {
					const nr = parseInt(zeitNrMatch[1], 10);
					if (blockiereFesteZeitWennAstro(nr, id, obj.state.val)) {
						zeitschaltuhrZuletzt = '';
						aktualisiereSchaltzeitAnzeigen();
						aktualisiereStatusNaechsteBewaesserung();
						return;
					}
				}
				setState(id, val, true);
			}
			zeitschaltuhrZuletzt = '';
			aktualisiereSchaltzeitAnzeigen();
			aktualisiereStatusNaechsteBewaesserung();
		});
	}

	function startScheduler() {
		if (schedulerGestartet) {
			return;
		}
		schedulerGestartet = true;
		schedule('* * * * *', () => {
			pruefeZeitschaltuhr();
			steuereGartenpumpe('Minuten-Scheduler');
		});
		schedule('*/5 * * * *', () => {
			syncWetterdaten();
			for (const v of VENTILE) {
				if (leseFeuchtigkeitSensorId(v)) {
					startFeuchtigkeitSensor(v);
				}
				startTemperaturSensor(v);
				startWasserSensor(v);
				aktualisiereSchwellePruefung(v);
			}
			pruefeSchwelleVentilStarts();
		});
	}

	function tankNummern() {
		const zeilen = Array.isArray(TANK_EVENTS) ? TANK_EVENTS : [];
		let max = zeilen.length;
		for (let i = 1; i <= 16; i += 1) {
			if (existsState(tankFullId(DP_BASE, i, 'active'))) {
				max = Math.max(max, i);
			}
		}
		const nrs = [];
		for (let n = 1; n <= max; n += 1) {
			nrs.push(n);
		}
		return nrs;
	}

	function leseTankCfg(nr) {
		const cfg = {};
		for (let i = 0; i < TANK_FELDER.length; i += 1) {
			const feld = TANK_FELDER[i];
			const id = tankFullId(DP_BASE, nr, feld.key);
			let val = getVal(id, feld.def);
			if (feld.type === 'boolean') {
				val = alsBool(val, feld.def === true);
			} else if (feld.type === 'number') {
				val = tankZahl(val, Number(feld.def));
			} else {
				val = val == null ? '' : String(val);
			}
			cfg[feld.key] = val;
		}
		return cfg;
	}

	function beobachteTankQuelle(oid) {
		const hw = String(oid || '').trim();
		if (!hw) {
			return;
		}
		if (!tankQuelleAbo[hw]) {
			tankQuelleAbo[hw] = true;
			on({ id: hw, change: 'any' }, () => aktualisiereTanks());
		}
		if (existsState(hw) || tankQuelleHolt[hw] || typeof holeFremdState !== 'function') {
			return;
		}
		tankQuelleHolt[hw] = true;
		Promise.resolve(holeFremdState(hw))
			.then(() => {
				tankQuelleHolt[hw] = false;
				if (existsState(hw)) {
					merkeTimeout(() => aktualisiereTanks(), 0);
				}
			})
			.catch(() => {
				tankQuelleHolt[hw] = false;
			});
	}

	function leseBekanntenSchalter(id) {
		if (!id || !existsState(id)) {
			return null;
		}
		const wert = getVal(id, null);
		if (wert == null || wert === '') {
			return null;
		}
		const an = alsBool(wert, null);
		return an === true || an === false ? an : null;
	}

	function schalteTankPumpe(nr, ausgang, an, warteSek, hinweis) {
		const ziel = !!an;
		const schluessel = String(ausgang || '').trim();
		const jetzt = leseBekanntenSchalter(schluessel);
		if (jetzt === ziel) {
			if (tankSchaltTimer[schluessel]) {
				merkeClearTimeout(tankSchaltTimer[schluessel]);
				tankSchaltTimer[schluessel] = null;
			}
			tankSchaltPlan[schluessel] = null;
			return;
		}
		const ms = Math.max(0, Number(warteSek) || 0) * 1000;
		if (ms <= 0) {
			if (tankSchaltTimer[schluessel]) {
				merkeClearTimeout(tankSchaltTimer[schluessel]);
				tankSchaltTimer[schluessel] = null;
			}
			tankSchaltPlan[schluessel] = null;
			logInfo(`Tank ${nr}: ${hinweis || `Pump ${ziel ? 'On' : 'Off'}`} → ${schluessel}`);
			setPumpeAusgang(schluessel, ziel);
			aktualisiereWassertankSchleifenPause();
			return;
		}
		if (tankSchaltPlan[schluessel] && tankSchaltPlan[schluessel].an === ziel) {
			return;
		}
		if (tankSchaltTimer[schluessel]) {
			merkeClearTimeout(tankSchaltTimer[schluessel]);
		}
		tankSchaltPlan[schluessel] = { an: ziel };
		tankSchaltTimer[schluessel] = merkeTimeout(() => {
			tankSchaltTimer[schluessel] = null;
			tankSchaltPlan[schluessel] = null;
			logInfo(`Tank ${nr}: ${hinweis || `Pump ${ziel ? 'On' : 'Off'}`} → ${schluessel}`);
			setPumpeAusgang(schluessel, ziel);
			aktualisiereWassertankSchleifenPause();
		}, ms);
	}

	function wassertankBefuellungLaeuft() {
		const nrs = tankNummern();
		for (let i = 0; i < nrs.length; i += 1) {
			const nr = nrs[i];
			const cfg = leseTankCfg(nr);
			if (tankPegelZustand[nr] !== true) {
				continue;
			}
			if (tankGebundenePumpen(cfg).some(z => z.pause)) {
				return true;
			}
		}
		return false;
	}

	function ventilHardwareIstAn(v) {
		const hw = leseHardwareZiel(v);
		if (!hw || !existsState(hw)) {
			return false;
		}
		return alsBool(getVal(hw, false), false) === true;
	}

	function ventilInOffenerWartung(v) {
		return !!(v && istVentilInWartung(v) && !istVentilWartung(v));
	}

	function schliesseVentilWegenBefuellung(v) {
		if (!v) {
			return;
		}
		if (ventilInOffenerWartung(v)) {
			halteWartungAusgangOffen(v);
			return;
		}
		const laeuft =
			ventilZyklusLaeuft(v) ||
			(istVentilAktiv(v) && !(istVentilPausiert(v) || (v.lauf && v.lauf.pauseGespeichert)));
		if (laeuft) {
			v.lauf.zyklusBeendetLaeuft = false;
			speichereLaufzustand(v);
			aktualisiereRestzeitAnzeige(v);
			stoppeLaufTimerOhneReset(v);
			setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
			setIntern(v.dp.pause, true);
			setIntern(v.dp.zustand, ZUSTAND.PAUSE);
			aktualisiereVentilSymbol(v);
			befuellungPauseNrs.add(v.nr);
			logInfo(`Valve ${v.nr} POFFE – tank filling, Display=${getVal(v.dp.restzeitAnzeige)}`);
			return;
		}
		if (ventilHardwareIstAn(v)) {
			setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
			logInfo(`Valve ${v.nr}: Output off – tank filling`);
		}
	}

	function halteZwischenventilWegenBefuellung() {
		if (!schleifeLauf.pauseTimer) {
			return;
		}
		merkeClearTimeout(schleifeLauf.pauseTimer);
		schleifeLauf.pauseTimer = null;
		zwischenventilOffen = true;
	}

	function schleifeNachBefuellungWeiter() {
		if (!istSchleifeLaeuft()) {
			return;
		}
		const v = schleifeAktivesVentil();
		const gehalten = !!(v && (istVentilPausiert(v) || (v.lauf && v.lauf.pauseGespeichert)));
		if (gehalten) {
			schleifePauseAnwenden(false);
			return;
		}
		if (!schleifeHatLaufendenZyklus()) {
			schleifeStarteAktuellesVentil();
		}
	}

	function setzeBewaesserungNachBefuellungFort() {
		const gap = zwischenventilOffen;
		zwischenventilOffen = false;
		const nrs = Array.from(befuellungPauseNrs);
		befuellungPauseNrs.clear();
		let fortgesetzt = false;
		for (let i = 0; i < nrs.length; i += 1) {
			const v = findeVentilZuNr(nrs[i]);
			if (!v || !v.lauf || !v.lauf.pauseGespeichert) {
				continue;
			}
			if (!fortsetzenNachPause(v)) {
				continue;
			}
			fortgesetzt = true;
			setIntern(v.dp.pause, false);
			logInfo(`Valve ${v.nr} resumes after tank filling`);
		}
		if (!istSchleifeLaeuft() || fortgesetzt) {
			return;
		}
		if (gap) {
			schleifeStarteAktuellesVentil();
		}
	}

	function aktualisiereWassertankSchleifenPause() {
		const pause = wassertankBefuellungLaeuft();
		if (pause) {
			const neu = !wassertankPauseAktiv;
			wassertankPauseAktiv = true;
			halteZwischenventilWegenBefuellung();
			for (let i = 0; i < VENTILE.length; i += 1) {
				schliesseVentilWegenBefuellung(VENTILE[i]);
			}
			halteWartungAusgaengeOffen();
			if (neu) {
				logInfo('Watering paused: tank filling');
			}
			return;
		}
		if (!wassertankPauseAktiv) {
			return;
		}
		wassertankPauseAktiv = false;
		if (!andereSchleifenPause('wassertank')) {
			setzeBewaesserungNachBefuellungFort();
		}
		if (istSchleifeLaeuft() || VENTILE.some(v => v.lauf && ventilZyklusLaeuft(v))) {
			logInfo('Watering resumes: tank filling stopped');
		}
	}

	function setzeTankBildWennGeaendert(id, wert) {
		if (!id || !existsState(id)) {
			return;
		}
		const bisher = getVal(id, null);
		if (typeof wert === 'number') {
			if (Number(bisher) === wert) {
				return;
			}
		} else if (String(bisher == null ? '' : bisher) === String(wert)) {
			return;
		}
		setState(id, wert, true);
	}

	function aktualisiereTankBild(nr, ist) {
		const bild = loeseTankBild(leseTankCfg(nr).image, ist);
		setzeTankBildWennGeaendert(tankAnzeigeFull(DP_BASE, nr, 'imageEmpty'), bild.leer);
		setzeTankBildWennGeaendert(tankAnzeigeFull(DP_BASE, nr, 'imageFull'), bild.voll);
		setzeTankBildWennGeaendert(tankAnzeigeFull(DP_BASE, nr, 'imageClip'), bild.schnitt);
	}

	function loescheTankAnzeige(nr) {
		const ziel = tankAnzeigeFull(DP_BASE, nr);
		if (existsState(ziel)) {
			setzeTankAnzeigeWennGeaendert(ziel, 0);
		}
		if (nr === 1) {
			setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, 0);
		}
	}

	function tankFuellstandOhneSensor(nr) {
		const befuellung = tankGebundenePumpen(leseTankCfg(nr)).some(ziel => {
			const roh = leseBekanntenSchalter(ziel.ausgang);
			return roh != null && (ziel.invertieren ? !roh : roh);
		});
		return befuellung ? 100 : 5;
	}

	function spiegleTankAnzeige(nr, oid) {
		const ohneSensor = !String(oid || '').trim() && leseTankCfg(nr).waterType === 'analog';
		if (!ohneSensor && (!oid || !existsState(oid))) {
			loescheTankAnzeige(nr);
			return null;
		}
		// Ohne Füllstandssensor ist der logische Zustand der gebundenen
		// Befüllungspumpe die einzige verfügbare Tankinformation. Dieser
		// Ersatzwert steuert die Pumpe nicht selbst und verhindert so ein
		// staendiges Ein/Aus zwischen den simulierten Werten 5 und 100.
		const wert = ohneSensor ? tankFuellstandOhneSensor(nr) : tankRundeWert(getVal(oid, 0));
		const ziel = tankAnzeigeFull(DP_BASE, nr);
		if (existsState(ziel)) {
			setzeTankAnzeigeWennGeaendert(ziel, wert);
		}
		if (nr === 1) {
			setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, wert);
		}
		return wert;
	}

	function tankBesitztAusgang(id) {
		const hw = String(id || '').trim();
		if (!hw) {
			return false;
		}
		const nrs = tankNummern();
		for (let i = 0; i < nrs.length; i += 1) {
			const cfg = leseTankCfg(nrs[i]);
			if (tankGebundenePumpen(cfg).some(z => z.ausgang === hw)) {
				return true;
			}
		}
		return false;
	}

	function tankRohwert(oid) {
		if (!oid || !existsState(oid)) {
			return null;
		}
		const wert = getVal(oid, null);
		if (wert == null || wert === '') {
			return null;
		}
		return wert;
	}

	function tankPumpenNummern(wert) {
		const gesehen = {};
		const liste = [];
		String(wert || '')
			.split(/[^0-9]+/)
			.forEach(teil => {
				const n = parseInt(teil, 10) || 0;
				if (n > 0 && !gesehen[n]) {
					gesehen[n] = true;
					liste.push(n);
				}
			});
		return liste;
	}

	function tankGebundenePumpen(cfg) {
		if (!cfg || cfg.controlPump !== true) {
			return [];
		}
		const ziele = [];
		tankPumpenNummern(cfg.pumps).forEach(pnr => {
			const p = lesePumpeCfg(pnr);
			if (p.active !== true || p.repair === true || p.maintenance === true) {
				return;
			}
			const ausgang = String(p.output || '').trim();
			if (!ausgang) {
				return;
			}
			ziele.push({
				pumpNr: pnr,
				ausgang,
				invertieren: p.inverted === true,
				pause: p.pauseLoopForTank !== false,
			});
		});
		return ziele;
	}

	function steuereTankPegel(nr, oid, ist) {
		const cfg = leseTankCfg(nr);
		const ziele = tankGebundenePumpen(cfg);
		const bisherZiele = tankPegelAusgaenge[nr] || [];
		const entfernt = bisherZiele
			.filter(alt => !ziele.some(ziel => ziel.ausgang === alt.ausgang))
			.map(alt => ({
				nr,
				ausgang: alt.ausgang,
				an: false,
				invertieren: alt.invertieren,
				erster: true,
				verzoegerung: 0,
				verzoegerungAus: 0,
			}));
		tankPegelAusgaenge[nr] = ziele;
		if (!ziele.length || !oid) {
			return entfernt;
		}
		const analog = cfg.waterType === 'analog';
		const bindung = ziele.map(z => `${z.pumpNr}:${z.ausgang}:${z.invertieren ? 1 : 0}`).join(',');
		const sig = `${oid}|${bindung}|${cfg.waterLower}|${cfg.waterUpper}|${cfg.waterType}|${cfg.waterDelay}|${cfg.waterDelayOff}`;
		if (tankPegelSignatur[nr] !== sig) {
			tankPegelSignatur[nr] = sig;
			logInfo(
				`Tank ${nr}: Pegelsteuerung gesichert. Under ${cfg.waterLower} Pump on, ab ${cfg.waterUpper} Pump off. Pumps ${ziele.map(z => z.pumpNr).join(', ')}.`,
			);
		}
		let bisher = tankPegelZustand[nr];
		if (bisher == null && !analog) {
			const erste = ziele[0];
			const roh = leseBekanntenSchalter(erste.ausgang);
			if (roh != null) {
				bisher = erste.invertieren ? !roh : roh;
			}
		}
		const entscheid = tankPumpeBefehl({
			art: analog ? 'analog' : 'wert',
			fuellstand: ist,
			unten: cfg.waterLower,
			oben: cfg.waterUpper,
			bisher,
			invertieren: false,
			schalter: analog ? getVal(oid, null) : null,
		});
		if (entscheid.an == null) {
			return entfernt;
		}
		const erster = !tankPegelSofortErledigt[nr];
		tankPegelSofortErledigt[nr] = true;
		tankPegelZustand[nr] = entscheid.an;
		return entfernt.concat(ziele.map(z => ({
			nr,
			ausgang: z.ausgang,
			an: entscheid.an,
			invertieren: z.invertieren,
			erster,
			verzoegerung: cfg.waterDelay,
			verzoegerungAus: cfg.waterDelayOff,
		})));
	}

	function schreibeTankAusgaenge(wuensche) {
		const gruppen = {};
		(wuensche || []).forEach(wunsch => {
			if (!wunsch || !wunsch.ausgang || (wunsch.an !== true && wunsch.an !== false)) {
				return;
			}
			if (!gruppen[wunsch.ausgang]) {
				gruppen[wunsch.ausgang] = [];
			}
			gruppen[wunsch.ausgang].push(wunsch);
		});
		Object.keys(gruppen).forEach(ausgang => {
			const stimmen = gruppen[ausgang];
			const soll = tankAusgangSoll(stimmen);
			if (soll.an == null || soll.hardware == null) {
				return;
			}
			if (soll.invertKonflikt && !tankInvertWarnung[ausgang]) {
				tankInvertWarnung[ausgang] = true;
				logWarn(
					`Output ${ausgang}: On/off invertieren is not at jedem Tank gleich. The Output geht on On, solange on Tank filling braucht.`,
				);
			}
			const massgebend = stimmen.find(s => s.an === soll.an) || stimmen[0];
			stimmen.forEach(s => {
				if (s.nr === massgebend.nr) {
					return;
				}
				if (tankSchaltTimer[ausgang] && s.ausgang === ausgang) {
					merkeClearTimeout(tankSchaltTimer[ausgang]);
					tankSchaltTimer[ausgang] = null;
					tankSchaltPlan[ausgang] = null;
				}
			});
			const warte = massgebend.erster ? 0 : soll.an ? massgebend.verzoegerung : massgebend.verzoegerungAus;
			const hinweis = `Pumpe ${soll.an ? 'Ein' : 'Aus'}${soll.invertKonflikt ? '' : massgebend.invertieren ? ' (Ausgang invertiert)' : ''}${stimmen.length > 1 ? `, ${stimmen.length} Tanks, Befüllung hat Vorrang` : ''}`;
			schalteTankPumpe(massgebend.nr, ausgang, soll.hardware, warte, hinweis);
		});
	}

	function aktualisiereTanks() {
		if (engineStoppt) {
			return;
		}
		const wuensche = [];
		tankNummern().forEach(nr => {
			const oid = String(getVal(tankFullId(DP_BASE, nr, 'displayObjectId'), '') || '').trim();
			if (oid) {
				beobachteTankQuelle(oid);
			}
			const ist = spiegleTankAnzeige(nr, oid);
			if (ist == null) {
				aktualisiereTankBild(nr, 0);
				return;
			}
			aktualisiereTankBild(nr, ist);
			if (!oid) {
				tankPegelZustand[nr] = ist === 100;
			}
			steuereTankPegel(nr, oid, tankRohwert(oid)).forEach(wunsch => wuensche.push(wunsch));
		});
		schreibeTankAusgaenge(wuensche);
		aktualisiereWassertankSchleifenPause();
	}

	function startTankVerwaltung() {
		const zeilen = Array.isArray(TANK_EVENTS) ? TANK_EVENTS : [];
		for (let i = 0; i < zeilen.length; i += 1) {
			const nr = i + 1;
			const row = zeilen[i] || {};
			const aktivId = tankFullId(DP_BASE, nr, 'active');
			const nameId = tankFullId(DP_BASE, nr, 'name');
			const oidId = tankFullId(DP_BASE, nr, 'displayObjectId');
			const name = String(row.sprinkleName || '').trim();
			const oid = String(row.name || '').trim();
			if (existsState(aktivId) && alsBool(getVal(aktivId, false), false) !== !!row.enabled) {
				setState(aktivId, !!row.enabled, true);
			}
			if (name && existsState(nameId) && String(getVal(nameId, '') || '') !== name) {
				setState(nameId, name, true);
			}
			// Die Instanzeinstellungen sind bei einem Neustart die massgebliche
			// Benutzerwahl. Ein früher gespeicherter Test- oder Anzeige-Sensor
			// darf eine hier geänderte Objekt-ID nicht wieder überstimmen.
			if (oid && existsState(oidId) && String(getVal(oidId, '') || '').trim() !== oid) {
				setState(oidId, oid, true);
			}
		}
		tankNummern().forEach(nr => {
			Object.keys(TANK_LEGACY_FELDER).forEach(key => {
				const id = tankFullId(DP_BASE, nr, key);
				if (existsState(id)) tankLegacyZuletzt[id] = getVal(id, undefined);
			});
		});
		on({ id: `${TANK_BASE}.Tank*.config.*`, change: 'ne' }, obj => {
			const match = obj && String(obj.id || '').match(/\.Tank(\d+)\.config\.([^.]+)$/);
			const zielKey = match ? TANK_LEGACY_FELDER[match[2]] : '';
			if (zielKey && obj.state) {
				const legacyId = String(obj.id);
				const bekannt = Object.prototype.hasOwnProperty.call(tankLegacyZuletzt, legacyId);
				const bisher = tankLegacyZuletzt[legacyId];
				tankLegacyZuletzt[legacyId] = obj.state.val;
				// Das erstmalige Anlegen durch eine alte Admin-Seite ist keine
				// Benutzerwahl und darf gespeicherte kanonische Werte nicht ersetzen.
				if (bekannt && bisher !== obj.state.val) {
					const zielId = tankFullId(DP_BASE, Number(match[1]), zielKey);
					if (getVal(zielId, undefined) !== obj.state.val) {
						setState(zielId, obj.state.val, true);
					}
				}
			}
			aktualisiereTanks();
		});
		if (tankVerwaltungTimer) {
			merkeClearInterval(tankVerwaltungTimer);
		}
		tankVerwaltungTimer = merkeInterval(() => aktualisiereTanks(), 2000);
		aktualisiereTanks();
		logInfo('Water tanks active');
	}

	function startPumpenSzenarien() {
		const zeilen = Array.isArray(PUMP_EVENTS) ? PUMP_EVENTS : [];
		for (let i = 0; i < zeilen.length; i += 1) {
			const nr = i + 1;
			const row = zeilen[i] || {};
			const aktivId = pumpFullId(DP_BASE, nr, 'active');
			const ausgangId = pumpFullId(DP_BASE, nr, 'output');
			const name = String(row.name || '').trim();
			if (existsState(aktivId) && alsBool(getVal(aktivId, false), false) !== !!row.enabled) {
				setState(aktivId, !!row.enabled, true);
			}
			if (name && existsState(ausgangId) && String(getVal(ausgangId, '') || '') !== name) {
				setState(ausgangId, name, true);
			}
		}
		on({ id: `${DP_BASE}.pumps.*`, change: 'ne' }, obj => {
			if (!obj || !obj.id || String(obj.id).indexOf('.displays.') >= 0) {
				return;
			}
			steuereKonfiguriertePumpen();
			aktualisiereTanks();
		});
		if (pumpenSzenarioTimer) {
			merkeClearInterval(pumpenSzenarioTimer);
		}
		pumpenSzenarioTimer = merkeInterval(() => steuereKonfiguriertePumpen(), 2000);
		steuereKonfiguriertePumpen();
		logInfo('Pump scenarios active');
	}

	function pumpenNummern() {
		let max = Array.isArray(PUMP_EVENTS) ? PUMP_EVENTS.length : 0;
		for (let i = 1; i <= 16; i += 1) {
			if (existsState(pumpFullId(DP_BASE, i, 'active')) || existsState(pumpFullId(DP_BASE, i, 'active'))) {
				max = Math.max(max, i);
			}
		}
		const nrs = [];
		for (let n = 1; n <= max; n += 1) {
			nrs.push(n);
		}
		return nrs;
	}

	function lesePumpeCfg(nr) {
		const cfg = {};
		for (let i = 0; i < PUMP_FELDER.length; i += 1) {
			const feld = PUMP_FELDER[i];
			const id = pumpFullId(DP_BASE, nr, feld.key);
			let val = getVal(id, feld.def);
			if (feld.type === 'boolean') {
				val = alsBool(val, feld.def === true);
			}
			if (feld.type === 'number') {
				val = Number(val);
			}
			cfg[feld.key] = val;
		}
		return cfg;
	}

	function beobachtePumpenId(id, prefix) {
		const hw = String(id || '').trim();
		if (!hw) {
			return;
		}
		const key = prefix + hw;
		if (pumpeBeobachtet[key]) {
			return;
		}
		pumpeBeobachtet[key] = true;
		on({ id: hw, change: 'ne' }, () => {
			if (istEigenesHardwareEcho(hw)) {
				return;
			}
			steuereKonfiguriertePumpen();
		});
		if (typeof holeFremdState === 'function') {
			holeFremdState(hw);
		}
	}

	function setPumpeAusgang(id, an) {
		const hw = String(id || '').trim();
		if (!hw) {
			return;
		}
		beobachtePumpenId(hw, 'aus:');
		if (!existsState(hw)) {
			setState(hw, !!an, false);
			return;
		}
		setHardware(hw, !!an);
	}

	function schalterIstAn(val) {
		return val === true || val === 1 || val === '1' || val === 'true' || val === 'on';
	}

	function lesePumpenKontakt(id, prefix) {
		const pfad = String(id || '').trim();
		if (!pfad) {
			return null;
		}
		beobachtePumpenId(pfad, prefix);
		if (!existsState(pfad)) {
			return null;
		}
		return getVal(pfad, null);
	}

	function sensorKontextPumpe(cfg) {
		const aus = {
			sensorBekannt: false,
			sensorWert: NaN,
			schalterBekannt: false,
			schalterAn: false,
			flussBekannt: false,
			flussWert: NaN,
		};
		if (cfg.tankActive) {
			const wert = lesePumpenKontakt(cfg.tankSensor, 'sen:');
			const zahl = Number(wert);
			if (Number.isFinite(zahl)) {
				aus.sensorBekannt = true;
				aus.sensorWert = zahl;
			}
		}
		if (cfg.switchActive) {
			const wert = lesePumpenKontakt(cfg.switchSensor, 'sch:');
			if (wert != null) {
				aus.schalterBekannt = true;
				aus.schalterAn = schalterIstAn(wert);
			}
		}
		if (cfg.flowActive) {
			const wert = lesePumpenKontakt(cfg.flowSensor, 'fluss:');
			const zahl = Number(wert);
			if (Number.isFinite(zahl)) {
				aus.flussBekannt = true;
				aus.flussWert = zahl;
			}
		}
		return aus;
	}

	function ventilHardwareBeobachten(ventil) {
		if (!ventil) {
			return false;
		}
		const ausgang = leseHardwareZiel(ventil);
		if (ausgang) {
			beobachtePumpenId(ausgang, 'ventil:');
		}
		return leseVentilHardwareZustand(ventil);
	}

	function gewaehlteVentileSteuernPumpe(nr, cfg) {
		if (!cfg) {
			return false;
		}
		if (cfg.valveControlled === true) {
			const nums = String(cfg.valves || '').split(/[^0-9]+/);
			let an = false;
			for (let i = 0; i < nums.length; i += 1) {
				const ventilNr = parseInt(nums[i], 10) || 0;
				if (ventilNr < 1) {
					continue;
				}
				const ventil = VENTILE.find(v => v && v.nr === ventilNr);
				if (ventilHardwareBeobachten(ventil)) {
					an = true;
				}
			}
			return an;
		}
		if (nr !== 1) {
			return false;
		}
		let an = false;
		for (let i = 0; i < VENTILE.length; i += 1) {
			if (ventilHardwareBeobachten(VENTILE[i])) {
				an = true;
			}
		}
		return an;
	}

	function schreibeGemeinsamePumpenAusgaenge(plan) {
		const gruppen = {};
		(plan || []).forEach(eintrag => {
			const ausgang = String((eintrag.cfg && eintrag.cfg.output) || '').trim();
			if (!ausgang || tankBesitztAusgang(ausgang)) {
				return;
			}
			if (!gruppen[ausgang]) {
				gruppen[ausgang] = [];
			}
			const gefuehrt = !!eintrag.parallelGefuehrt;
			const aktiv = !!(eintrag.cfg && eintrag.cfg.active === true);
			const an = !aktiv ? false : gefuehrt ? !!eintrag.parallelAn : !!(eintrag.entscheid && eintrag.entscheid.an);
			gruppen[ausgang].push({
				an,
				invertieren: aktiv && !!(eintrag.cfg && eintrag.cfg.inverted),
				aktiv,
			});
		});
		Object.keys(gruppen).forEach(ausgang => {
			const stimmen = gruppen[ausgang];
			const aktive = stimmen.filter(s => s.aktiv);
			if (!aktive.length) {
				pumpenAusgangZuletzt[ausgang] = false;
				setPumpeAusgang(ausgang, false);
				return;
			}
			const basis = aktive;
			const soll = tankAusgangSoll(basis);
			if (soll.hardware == null) {
				return;
			}
			const vorher = pumpenAusgangZuletzt[ausgang];
			pumpenAusgangZuletzt[ausgang] = !!soll.hardware;
			if (vorher !== !!soll.hardware && soll.an === true && basis.length > 1) {
				logInfo(`Output ${ausgang}: Pump On, ${basis.length} Pumps, filling has priority`);
			}
			setPumpeAusgang(ausgang, soll.hardware);
		});
	}

	function steuereKonfiguriertePumpen() {
		if (engineStoppt || pumpenSteuert) {
			return;
		}
		pumpenSteuert = true;
		let nachzug = false;
		try {
			const nrs = pumpenNummern();
			let pause = false;
			const ventilWartung = VENTILE.some(v => istVentilInWartung(v));
			const ventilHardwareAn = istIrgendeinVentilHardwareAn();
			const schleifeLaeuft = istSchleifeLaeuft();
			const pumpenPlan = [];
			for (let i = 0; i < nrs.length; i += 1) {
				const nr = nrs[i];
				const cfg = lesePumpeCfg(nr);
				const sensor = sensorKontextPumpe(cfg);
				if (!pumpenTankLauf[nr]) {
					pumpenTankLauf[nr] = {
						an: false,
						seit: 0,
						gestartet: false,
						timerStopp: false,
						erholBis: 0,
						flussStopp: false,
						flussSeit: 0,
						einschaltSeit: 0,
						ausschaltSeit: 0,
						verzoegertAn: false,
						sicherheitFrei: false,
						sicherheitEinSeit: 0,
						sicherheitAusSeit: 0,
						warAktiv: false,
					};
				}
				const entscheid = bewertePumpe(cfg, {
					sensorBekannt: sensor.sensorBekannt,
					sensorWert: sensor.sensorWert,
					schalterBekannt: sensor.schalterBekannt,
					schalterAn: sensor.schalterAn,
					flussBekannt: sensor.flussBekannt,
					flussWert: sensor.flussWert,
					ventilGesteuertAn: gewaehlteVentileSteuernPumpe(nr, cfg),
					schleifeLaeuft,
					schleifePausiert: istSchleifePausiert(),
					ventilHardwareAn,
					ventilWartung,
					jetzt: new Date(),
					lauf: pumpenTankLauf[nr],
					anlagenNachtruhe: istGartenpumpeNachtruheAktiv(),
				});
				if (entscheid.pause) {
					pause = true;
				}
				pumpenPlan.push({
					nr,
					cfg,
					entscheid,
					hardware: !!entscheid.hardware,
					parallelGefuehrt: false,
					parallelAn: false,
					parallelNacht: false,
				});
			}
			weiseParallelZu(pumpenPlan);
			schreibeGemeinsamePumpenAusgaenge(pumpenPlan);
			pumpenPlan.forEach(eintrag => {
				const { nr, cfg, entscheid } = eintrag;
				const ausgang = String(cfg.output || '').trim();
				const tankRoh = ausgang && tankBesitztAusgang(ausgang) ? leseBekanntenSchalter(ausgang) : null;
				const tankEin = tankRoh == null ? false : (cfg.inverted === true ? !tankRoh : !!tankRoh);
				const nacht = !tankEin && (eintrag.parallelNacht || entscheid.status === 'Nachtruhe');
				const ein = tankEin || (eintrag.parallelGefuehrt ? !!eintrag.parallelAn : !!entscheid.an);
				let status = entscheid.status;
				if (tankEin) {
					status = 'Ein, Tankbefüllung';
				} else if (nacht) {
					status = 'Nachtruhe';
				} else if (eintrag.parallelGefuehrt) {
					status = `${ein ? 'Ein' : 'Aus'}, Parallel mit Pumpe ${eintrag.parallelGefuehrt}`;
				}
				const statusId = pumpStatusFull(DP_BASE, nr);
				if (existsState(statusId) && pumpenStatusZuletzt[nr] !== status) {
					pumpenStatusZuletzt[nr] = status;
					setIntern(statusId, status);
				}
				schreibePumpeSymbol(
					nr,
					berechnePumpeSymbol({
						reparatur: cfg.repair === true,
						wartung: cfg.maintenance === true && !eintrag.parallelGefuehrt,
						nachtruhe: nacht,
						ein,
					}),
				);
			});
			aktualisiereGartenpumpeAnzeigeFallback();
			if (pause) {
				const neu = !pumpenTankPauseAktiv;
				pumpenTankPauseAktiv = true;
				halteZwischenventilWegenBefuellung();
				for (const v of VENTILE) {
					schliesseVentilWegenBefuellung(v);
				}
				if (neu) {
					logInfo('Watering paused: tank filling (pump control)');
				}
			} else if (pumpenTankPauseAktiv) {
				pumpenTankPauseAktiv = false;
				pumpenPauseVentilNr = 0;
				if (!andereSchleifenPause('tank')) {
					setzeBewaesserungNachBefuellungFort();
				}
				aktualisiereBrunnenpumpePause();
				logInfo('Watering resumes: tank filling stopped (pump control)');
				nachzug = true;
			}
			wendeAnlagenNachtruhe();
		} finally {
			pumpenSteuert = false;
		}
		halteVentileMitPumpeWennPumpenAus();
		if (nachzug) {
			steuereKonfiguriertePumpen();
		}
	}

	function registriereEventHandler() {
		startGlobaleVentilKonfigEvents();
		startGlobaleVentilRestzeitEvents();
		startGlobaleSchwelleEvents();
		starteSollsekundenAnzeige();
		starteSymboleFuerNeueVentile();
		for (const v of VENTILE) {
			startVentilEvents(v);
			startFeuchtigkeitSensor(v);
			startTemperaturSensor(v);
			startWasserSensor(v);
			startTrigger(v);
		}
		startZeitschaltuhrEvents();
		startBewaesserungPauseEvents();
		startSchleifenEvents();
		startGartenpumpeEvents();
		startPumpenSzenarien();
		startTankVerwaltung();
		startPumpeVisSteuerungEvents();
		startScheduler();
		aktualisiereSchleifenModusHinweis();
		logInfo('Event-Handler active (Loop, Valves, Timer)');
	}

	const fsEngine = require('node:fs');
	const pathEngine = require('node:path');
	const osEngine = require('node:os');
	let engineFuehrungWarteTimer = null;
	let engineFuehrungFreiGegeben = false;

	function engineFuehrungPfad() {
		return pathEngine.join(osEngine.tmpdir(), 'smart-watering-engine.lock');
	}

	function pidLebt(pid) {
		if (!pid || pid === process.pid) {
			return false;
		}
		try {
			process.kill(pid, 0);
			return true;
		} catch {
			return false;
		}
	}

	function gibEngineFuehrungFrei() {
		if (engineFuehrungFreiGegeben) {
			return;
		}
		engineFuehrungFreiGegeben = true;
		try {
			const cur = parseInt(fsEngine.readFileSync(engineFuehrungPfad(), 'utf8'), 10) || 0;
			if (cur === process.pid) {
				fsEngine.unlinkSync(engineFuehrungPfad());
			}
		} catch {
			// Lock gehört einer anderen Instanz
		}
	}

	function beansprucheEngineFuehrung() {
		const p = engineFuehrungPfad();
		for (let versuch = 0; versuch < 2; versuch += 1) {
			try {
				const fd = fsEngine.openSync(p, 'wx');
				fsEngine.writeSync(fd, String(process.pid));
				fsEngine.closeSync(fd);
				if (!engineFuehrungFreiGegeben) {
					process.once('exit', gibEngineFuehrungFrei);
				}
				engineFuehrungFreiGegeben = false;
				return true;
			} catch {
				let fremd = 0;
				try {
					fremd = parseInt(fsEngine.readFileSync(p, 'utf8'), 10) || 0;
				} catch {
					fremd = 0;
				}
				if (fremd === process.pid) {
					return true;
				}
				if (fremd && pidLebt(fremd)) {
					return false;
				}
				try {
					fsEngine.unlinkSync(p);
				} catch {
					return false;
				}
			}
		}
		return false;
	}

	function initScript() {
		if (!beansprucheEngineFuehrung()) {
			logInfo(
				`Engine: this Instance (pid ${process.pid}) is not controlling; another instance is already running`,
			);
			return new Promise((resolve, reject) => {
				if (engineFuehrungWarteTimer) {
					return;
				}
				engineFuehrungWarteTimer = merkeInterval(() => {
					if (!beansprucheEngineFuehrung()) {
						return;
					}
					merkeClearInterval(engineFuehrungWarteTimer);
					engineFuehrungWarteTimer = null;
					logInfo(`Engine: leadership applied (pid ${process.pid})`);
					Promise.resolve(initScriptInhalt()).then(resolve, reject);
				}, 2000);
			});
		}
		return initScriptInhalt();
	}

	async function initScriptInhalt() {
		try {
			logInfo(`=== smart-watering started (${DP_BASE}) ===`);
			logInfo(`valve count: ${VENTIL_ANZAHL} (Admin events[] / existing valve channels)`);
			schreibeVentilAnzahl();
			await ladeVentilAusgaenge();
			registriereEventHandler();

			migriereAlleLegacyNamespaces();
			stelleDatenpunkteSicher();
			migriereSchleifeAktivLabels();
			migriereZeitsteuerungObjekt();
			for (const v of VENTILE) {
				migriereLetzteBewaesserung(v);
				migriereVentilAktiviertBool(v);
				migriereKonfigDefaults(v);
				migriereVentilAusgang(v);
				migriereSchwelleVergleich(v);
			}
			migriereSchwelleAlt();
			migriereWetterdatenQuellpfade();
			migriereWetterdatenSchwelleBools();
			migriereNachtruheZeitformat();
			migriereTankWertAktuel();
			stelleTankHardwareTestDatenpunkteSicher();
			bereinigeAlleTankKonfigPfade();
			loescheVeralteteDatenpunkte();
			setzeSchleifenUndVentileStartwerte();
			syncAlleVentilAktiviertParallel();
			aktualisiereSchleifenGesamtzeitUeberwachung({ initial: true });

			initWassertankSteuerung();
			startWartungDirekt();
			starteSperreOhneAusgang();
			initNachrichtenSteuerung();
			initWetterdatenSteuerung();

			for (const v of VENTILE) {
				aktualisiereSchwellePruefung(v);
				const sensorId = leseFeuchtigkeitSensorId(v);
				if (!sensorId) {
					logInfo(`Valve ${v.nr}: no humidity sensor; off/on and countdown still work.`);
				} else if (!hatFeuchtigkeitssensor(v)) {
					logInfo(`Valve ${v.nr}: waiting on humidity sensor: ${sensorId}`);
				} else {
					logInfo(`Valve ${v.nr}: humidity sensor active: ${sensorId}`);
				}
				const tempSensorId = leseTemperaturSensorId(v);
				if (!tempSensorId) {
					logInfo(`Valve ${v.nr}: no temperature sensor configured.`);
				} else if (!existsState(tempSensorId)) {
					logInfo(`Valve ${v.nr}: waiting on temperature sensor: ${tempSensorId}`);
				} else {
					logInfo(`Valve ${v.nr}: temperature sensor active: ${tempSensorId}`);
				}
			}

			aktualisiereStatusNaechsteBewaesserung();
			const schleifeInit = alsBool(getVal(DP.schleifeAktiv, false), false);
			if (existsState(DP.zeitsteuerung)) {
				const regelInit = alsBool(getVal(DP.zeitsteuerung, false), false);
				if (regelInit !== schleifeInit) {
					setState(DP.zeitsteuerung, schleifeInit, true);
					logInfo(`scheduleEnabled Status → ${schleifeInit ? 'On' : 'Off'} (mirror loopControl.active)`);
				}
			}
			schliesseAlleVentileBeimStart();
			pruefeEindeutigeAusgaenge();
			synchronisiereWartungAusAusgaengen();
			pruefeZeitschaltuhr();
			starteAblaufTakt();
			steuereGartenpumpe('Init');
			logInfo(`Astro coordinates: ${leseAstroKoordinatenInfo()}`);
			logInfo(
				`Structure: control.weatherData + loopControl + waterTankControl + gardenPumpControl + notifications + valve1..${VENTIL_ANZAHL}`,
			);
		} catch (err) {
			log(`[smart-watering] Initialization error: ${err}`, 'error');
		}
	}

	function testRaeumeTimer() {
		for (let i = 0; i < VENTILE.length; i += 1) {
			const l = VENTILE[i].lauf;
			if (l.endeTimer) {
				merkeClearTimeout(l.endeTimer);
			}
			if (l.restzeitTicker) {
				merkeClearInterval(l.restzeitTicker);
			}
			l.endeTimer = null;
			l.restzeitTicker = null;
			l.laufEndeMs = 0;
		}
	}

	function testSetzeLauf(patch) {
		Object.assign(schleifeLauf, patch || {});
	}

	const ausgabe = { initScript, stopEngine };
	if (g && g.funktionstest === true) {
		ausgabe.test = {
			ventile: VENTILE,
			dp: DP,
			schleifeUeberspringGrund,
			ablaufSperrGrund,
			setzeVentil,
			schleifeSetzeWiederholungenZumStart,
			sollNachrichtBeiStart,
			sollNachrichtBeiEnde,
			baueBewaesserungNachricht,
			textWartungNachricht,
			versendeNachrichten,
			sendeBewaesserungStartNachricht,
			startSchleife,
			starteVentilDirekt,
			starteVentileOhneSchleife,
			starteZeitventile,
			behandleAusgangNutzerWechsel,
			ablaufPruefe,
			behandleVentilAusAnWechsel,
			behandleReparaturWechsel,
			sperreVentilOhneAusgang,
			ventilPauseAktivieren,
			aktualisiereSpuelTakt,
			planeSpuelTakt,
			stoppeSpuelTakt,
			schleifePauseAnwenden,
			ventilPruefungOhneAblauf,
			ventilBeenden,
			ventilZyklusBeendet,
			steuereKonfiguriertePumpen,
			startTankVerwaltung,
			aktualisiereTanks,
			aktualisiereBrunnenpumpePause,
			aktualisiereWasserSchwelle,
			aktualisiereSchwellePruefung,
			verteileVorgabe,
			wasserVerzoegerungSek,
			testSetzeLauf,
			testRaeumeTimer,
			testLauf: () => schleifeLauf,
			migriereSchleifeAktivLabels,
			getVal,
			schaltzeitNummern,
			leseSchaltzeitFest,
			istSchaltzeitWochentagAktiv,
			hatAktiveSchaltzeit,
			hatAktivenBewaesserungstag,
			berechneNaechsteGeplanteSchaltzeit,
			schaltzeitFeldId,
			schaltzeitTagDpId,
			schleifenVentilNrAusId,
			behandleSchleifenVentilWechsel,
			syncAlleVentilAktiviertParallel,
			stopEngine,
		};
	}
	return ausgabe;
};
