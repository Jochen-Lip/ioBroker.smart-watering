function weatherSourcePathSegment(type) {
	const key = String(type || '').trim();
	const names = {
		Standort: 'sourcePathLocation',
		location: 'sourcePathLocation',
		Niederschlag_Heute: 'sourcePathRainToday',
		rainToday: 'sourcePathRainToday',
		Niederschlag_Morgen: 'sourcePathRainTomorrow',
		rainTomorrow: 'sourcePathRainTomorrow',
		Temperatur: 'sourcePathTemperature',
		temperature: 'sourcePathTemperature',
		Luftfeuchtigkeit: 'sourcePathHumidity',
		humidity: 'sourcePathHumidity',
	};
	return names[key] || `sourcePath${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

// =============================================================================
// BEREGNUNGSWERK – ioBroker JavaScript-Adapter (alles in einem Skript)
// =============================================================================
//
// ZWECK
//   Automatische Bewässerung: dynamische valveanzahl (Admin events[] / vorhandene Ventil-Kanäle).
//   Schleifenmodus (valvee nacheinander), Feuchte-/Temperatur-Schwellen, Wetterdaten.
//
// HAUPTSCHALTER
//   loopControl.active     … Schalter Automatik/Manuell
//   control.scheduleEnabled         … Nur-Status (spiegelt loopControl.active)
//   Aus = rot, Ein = grün (Materialize-Farben in common.custom)
//
// OBJEKTBAUM
//   smart-watering.0  (Adapter-Instanz – alle Datenpunkte hier)
//   Legacy-Migration von 0_userdata.0.Beregnungswerk / MeineBewaesserung beim Start
//   ├── Steuerung           (RegelAktiv, Zeitschaltuhr, Status, Wetterdaten)
//   │   └── Wetterdaten     (Konfig, Messwerte, Schwelle)
//   ├── SchleifenSteuerung  (Aktiv, Manuell, Pause-Taster, Ventil1..N)
//   ├── WassertankSteuerung (dynamische Pfade, Brunnenpumpe, Schwellen)
//   ├── GartenpumpeSteuerung (Nachtruhe, Gartenpumpe-Ausgang)
//   ├── Nachrichten          (WhatsApp, Telegram, E-Mail bei Bewässerungsstart)
//   └── Ventil1 … VentilN
//       ├── config / Steuerung / measurements / Schwelle
//
//   MODULE (Reihenfolge im Skript)
//   1. Konfiguration & Datenpunkt-Listen
//   2. Hilfsfunktionen (Log, setIntern, Bool)
//   3. timer / Astro
//   4. Schleifen-Steuerung
//   5. Wassertank / Gartenpumpe
//   6. Ventil-Kern (Countdown, Hardware)
//   7. Wetterdaten (Konfig → Messwerte → Schwelle → Automatik-Sperre)
//   8. Ventil-Sensoren & Schwellen
//   9. Init & Scheduler (1×/min + 1×/5min)
//
// ioBroker: Skript als smart-watering.js anlegen; Adapter smart-watering.0 installiert & gestartet.
//
// START: Skript startet sofort (wie 0_userdata-Version). Adapter legt DPs unter smart-watering.0 an.
//
// =============================================================================

/* global getObject, existsObject, getObjects, getState, setState, existsState, createState, deleteState, deleteChannel, on, unsubscribe, schedule, sendTo, log, getAstroDate, getInstancesOfAdapter, instance */

('use strict');

const SKRIPT_TIMEOUT = setTimeout;
const SKRIPT_INTERVAL = setInterval;

// ─── KONFIGURATION ───────────────────────────────────────────────────────────

const DP_BASE = /*__DP_BASE__*/ 'smart-watering.0';
const LEGACY_DP_BASE = '0_userdata.0.Beregnungswerk';
const ALT_DP_BASE = '0_userdata.0.MeineBewaesserung';
const STEUERUNG_BASE = `${DP_BASE}.control`;
const WETTERDATEN_BASE = `${STEUERUNG_BASE}.weatherData`;
const WETTERDATEN_KONFIG = `${WETTERDATEN_BASE}.config`;
const WETTERDATEN_MESSWERTE = `${WETTERDATEN_BASE}.measurements`;
const WETTERDATEN_SCHWELLE = `${WETTERDATEN_BASE}.threshold`;
const WETTERDATEN_TYPEN = ['location', 'rainToday', 'rainTomorrow', 'temperature', 'humidity'];
const WETTER_ANBIETER_DEFAULT = 'open-meteo-weather.0';
const ANBIETER_SPEICHER_ID = `${WETTERDATEN_KONFIG}.providerSelection`;
const OPEN_METEO_ORT_DEFAULT = '';
const SCHLEIFE_BASE = `${DP_BASE}.loopControl`;
const V1 = `${DP_BASE}.valve1`;
const VENTIL_ANZAHL_MIN = 1;
const VENTIL_ANZAHL_MAX = 32;
const VENTIL_ANZAHL_DEFAULT = 1;

function baueAktuellesVentilAnzeigeStates(anzahl) {
	const states = { 0: '–' };
	for (let nr = 1; nr <= anzahl; nr += 1) {
		states[nr] = `valve${nr}`;
	}
	return states;
}

function resolveVentilAnzahl() {
	let count = VENTIL_ANZAHL_DEFAULT;
	try {
		if (typeof getObject === 'function') {
			const inst = getObject(`system.adapter.${DP_BASE}`);
			const native = inst && inst.native;
			if (native) {
				const events = Array.isArray(native.events) ? native.events : [];
				const ventile = Array.isArray(native.ventile) ? native.ventile : [];
				count = Math.max(count, events.length, ventile.length);
			}
		}
	} catch {
		// Adapter-Instanz nicht lesbar
	}
	if (typeof existsState === 'function') {
		for (let nr = 1; nr <= VENTIL_ANZAHL_MAX; nr += 1) {
			if (existsState(`${DP_BASE}.valve${nr}.config.wateringDuration`)) {
				count = Math.max(count, nr);
			}
		}
	}
	return Math.min(Math.max(count, VENTIL_ANZAHL_MIN), VENTIL_ANZAHL_MAX);
}

const VENTIL_ANZAHL = resolveVentilAnzahl();

const TEST_DP_BASE = `${DP_BASE}.Test`;
const FEUCHT_SENSOR_DEFAULT = `${TEST_DP_BASE}.humidity`;
const TEMP_SENSOR_DEFAULT = `${TEST_DP_BASE}.temp`;

const TANK_BASE = `${DP_BASE}.waterTankControl`;
const TANK_KONFIG = `${TANK_BASE}.config`;
const TANK_ANZEIGEN = `${TANK_BASE}.displays`;
const TANK_DP_PFAD_AUSWAHL_UNTEN = `${TANK_KONFIG}.tankLowerSwitch`;
const TANK_DP_PFAD_AUSWAHL_OBEN = `${TANK_KONFIG}.tankUpperSwitch`;
const TANK_DP_PFAD_AUSWAHL_ISTWERT = `${TANK_KONFIG}.tankCurrentValue`;
const TANK_DP_BRUNNENPUMPE_KONFIG = `${TANK_KONFIG}.wellPump`;
const TANK_DP_ANZEIGE_UNTEN = `${TANK_ANZEIGEN}.tankLowerTarget`;
const TANK_DP_ANZEIGE_OBEN = `${TANK_ANZEIGEN}.tankUpperTarget`;
const TANK_DP_ANZEIGE_ISTWERT = `${TANK_ANZEIGEN}.tankActualValueDisplay`;
const TANK_DP_MANUELL_PUMPE = `${TANK_KONFIG}.manualPump`;
const TANK_DP_PUMPE = `${TEST_DP_BASE}.wellPump`;
const TANK_DP_UNTEN_TEST = `${TEST_DP_BASE}.tankBottom`;
const TANK_DP_OBEN_TEST = `${TEST_DP_BASE}.tankTop`;
const TANK_ISTWERT_SENSOR_DEFAULT = `${TEST_DP_BASE}.tankActualValue`;

const GARTEN_BASE = `${DP_BASE}.gardenPumpControl`;
const GARTEN_KONFIG = `${GARTEN_BASE}.config`;
const GARTEN_ANZEIGEN = `${GARTEN_BASE}.displays`;
const GARTENPUMPE_AUSGANG_DEFAULT = `${TEST_DP_BASE}.gardenPump`;
const NACHTRUHE_VON_DEFAULT = '22:00 Uhr';
const NACHTRUHE_BIS_DEFAULT = '07:00 Uhr';

const NACHRICHTEN_BASE = `${DP_BASE}.notifications`;
const NACHRICHTEN_KONFIG = `${NACHRICHTEN_BASE}.config`;
const NACHRICHTEN_ANZEIGEN = `${NACHRICHTEN_BASE}.displays`;
const WHATSAPP_ADAPTER_NAMEN = ['whatsapp-cmb', 'whatsapp'];
const TELEGRAM_ADAPTER_NAME = 'telegram';
const WHATSAPP_INSTANZ_DEFAULT = 'whatsapp-cmb.0';
const TELEGRAM_INSTANZ_DEFAULT = 'telegram.0';

const KONFIG_DAUER_DEFAULT = 1;
const KONFIG_WIEDERHOLUNGEN_DEFAULT = 2;

/** UI-Farben für Schalter/Anzeigen (ioBroker Materialize: common.custom.materialize) */
const FARBE = {
	AN: '#4caf50', // grün – ein / aktiv / frei
	AUS: '#f44336', // rot  – aus / gesperrt
	WARN: '#ff9800', // orange – Pause / Hinweis
	INFO: '#2196f3', // blau – Taster
	NEUTRAL: '#9e9e9e', // grau – inaktiv / bereit
};

/* Schreibbarer Schalter: Aus=rot, Ein=grün */
function commonSchalter(name, desc, def = false, labels = { false: 'Aus', true: 'Ein' }) {
	return {
		name,
		desc,
		type: 'boolean',
		role: 'switch',
		read: true,
		write: true,
		def,
		states: labels,
		custom: { materialize: { false: FARBE.AUS, true: FARBE.AN } },
	};
}

const TANK_WERT_AKTUEL_BESCHREIBUNG =
	'Quell-Datenpunkt für den aktuellen Füllstand. Einrichten: Rechtsklick, dann Wert bearbeiten, State-ID eintragen (ID unter Objekt bearbeiten kopieren).';

function siehtAusWieStateId(text) {
	const s = normalisiereStateId(text);
	return !!(s && s.includes('.'));
}

/* Leerzeichen in State-IDs entfernen (häufiger Tippfehler in VIS/Konfig). */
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
	const fallback = TANK_ISTWERT_SENSOR_DEFAULT;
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

/* Nur display (vom Skript): Aus=rot, An=grün */
function commonAnzeige(name, desc, def = false, labels = { false: 'Aus', true: 'An' }) {
	return {
		name,
		desc,
		type: 'boolean',
		role: 'indicator',
		read: true,
		write: false,
		def,
		states: labels,
		custom: { materialize: { false: FARBE.AUS, true: FARBE.AN } },
	};
}

/**
 * Taster (setzt kurz true, Skript quittiert)
 *
 * @param name
 * @param desc
 * @param label
 */
function commonTaster(name, desc, label) {
	return {
		name,
		desc,
		type: 'boolean',
		role: 'button',
		read: true,
		write: true,
		def: false,
		states: { false: label, true: label },
		custom: { materialize: { false: FARBE.INFO, true: FARBE.INFO } },
	};
}

/* Sperre/Hinweis: frei=grün, gesperrt=rot */
function commonSperre(name, desc) {
	return {
		name,
		desc,
		type: 'boolean',
		role: 'indicator',
		read: true,
		write: false,
		def: false,
		states: { false: 'Frei', true: 'Gesperrt' },
		custom: { materialize: { false: FARBE.AN, true: FARBE.AUS } },
	};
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

const ASTRO_TYP_STATES = {
	sunrise: 'sunrise',
	sunriseEnd: 'Sonnenaufgang Ende',
	sunset: 'sunset',
	sunsetStart: 'Sonnenuntergang Beginn',
	dawn: 'Morgendämmerung',
	dusk: 'Abenddämmerung',
	goldenHour: 'Goldene Stunde (Abend)',
	goldenHourEnd: 'Goldene Stunde (Morgen)',
	solarNoon: 'Sonnenhöchststand',
	night: 'Nachtbeginn',
	nightEnd: 'Nachtende',
};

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
	'0_userdata.0.Beregnungswerk.valve1.config.HardwareAusgang',
	'0_userdata.0.Bewaesserung.valve1.config.HardwareAusgang',
	`${V1}.config.ExternSensor`,
	`${V1}.measurements.ExternSensorAktuell`,
	`${V1}.measurements.ExternSensorAnzeige`,
	`${V1}.measurements.FeuchtigkeitAktuell`,
	`${V1}.threshold.active`,
	`${V1}.threshold.Wert`,
	`${SCHLEIFE_BASE}.ManuellPause`,
	`${SCHLEIFE_BASE}.PauseSchalter`,
	`${DP_BASE}.config.WetterQuelle`,
	`${DP_BASE}.config.DasWetterInstanz`,
	`${DP_BASE}.config.OpenMeteoInstanz`,
	`${DP_BASE}.config.openMeteoLocation`,
	`${DP_BASE}.config.EigeneFeuchtigkeit`,
	`${DP_BASE}.config.EigeneTemperatur`,
	`${DP_BASE}.config.EigeneNiederschlag`,
	`${DP_BASE}.measurements.WetterQuelleAnzeige`,
	`${DP_BASE}.measurements.humidityDisplay`,
	`${DP_BASE}.measurements.TemperaturAnzeige`,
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
	`${STEUERUNG_BASE}.measurements.TemperaturAnzeige`,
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
	`${TANK_KONFIG}.SchwelleUnten`,
	`${TANK_KONFIG}.SchwelleOben`,
	`${TANK_KONFIG}.SchwelleUntenZahl`,
	`${TANK_KONFIG}.SchwelleObenZahl`,
	`${TANK_KONFIG}.TankUntenSensor`,
	`${TANK_KONFIG}.TankObenSensor`,
	`${TANK_KONFIG}.TankIstwertSensor`,
	`${TANK_KONFIG}.BrunnenpumpeAusgang`,
	`${TANK_ANZEIGEN}.TankUnten`,
	`${TANK_ANZEIGEN}.TankOben`,
	`${TANK_ANZEIGEN}.tankActualValue`,
	`${TANK_ANZEIGEN}.wellPump`,
];

const VERALTETES_DP_BASIS = '0_userdata.0.meinebewaesserung';

const V1_MANUELL_ALT = `${V1}.control.manualOn`;

function ventilZielDefault(nr) {
	return `${TEST_DP_BASE}.valve${nr}`;
}

function erzeugeVentilStates(nr) {
	const base = `${DP_BASE}.valve${nr}`;
	const dpZiel = ventilZielDefault(nr);
	return [
		{
			id: `${base}.config.enabled`,
			val: false,
			common: {
				name: `Ventil ${nr} freigeben`,
				desc: 'Nur Wert true/false (Anzeige) – bedienen über loopControl.valveN',
				type: 'boolean',
				role: 'indicator',
				read: true,
				write: false,
				def: false,
			},
		},
		{
			id: `${base}.config.wateringDuration`,
			val: KONFIG_DAUER_DEFAULT,
			common: {
				name: `Ventil ${nr} Bewässerungsdauer`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: KONFIG_DAUER_DEFAULT,
				min: 1,
				max: 120,
				unit: 'min',
			},
		},
		{
			id: `${base}.config.repetitions`,
			val: KONFIG_WIEDERHOLUNGEN_DEFAULT,
			common: {
				name: `Ventil ${nr} Wiederholungen`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: KONFIG_WIEDERHOLUNGEN_DEFAULT,
				min: 1,
				max: 99,
			},
		},
		{
			id: `${base}.config.humiditySensor`,
			val: FEUCHT_SENSOR_DEFAULT,
			common: {
				name: `Ventil ${nr} Feuchtigkeitssensor (Datenpunkt-ID)`,
				desc: `z. B. ${FEUCHT_SENSOR_DEFAULT}`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: FEUCHT_SENSOR_DEFAULT,
			},
		},
		{
			id: `${base}.config.temperatureSensor`,
			val: TEMP_SENSOR_DEFAULT,
			common: {
				name: `Ventil ${nr} Temperatursensor`,
				desc: 'Datenpunkt-ID für measurements.externalTemperatureDisplay',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: TEMP_SENSOR_DEFAULT,
			},
		},
		{
			id: `${base}.config.maintenance`,
			val: false,
			common: {
				name: `Ventil ${nr} Wartung/Reparatur`,
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
			},
		},
		{
			id: `${base}.config.Parallel`,
			val: false,
			common: {
				name: `Ventil ${nr} Parallelbetrieb`,
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
			},
		},
		{
			id: `${base}.config.parallelValves`,
			val: '',
			common: {
				name: `Ventil ${nr} Parallel-Ventile`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
			},
		},
		{
			id: `${base}.config.valve${nr}Output`,
			val: dpZiel,
			common: {
				name: `Ventil ${nr} Ausgang`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: dpZiel,
			},
		},
		{
			id: `${base}.control.valve${nr}OffOn`,
			val: false,
			common: commonSchalter(`Ventil${nr} Aus/An`, 'Manueller Start/Stopp', false, { false: 'Aus', true: 'An' }),
		},
		{
			id: `${base}.control.Pause`,
			val: false,
			common: {
				...commonSchalter(`Ventil ${nr} Pause`, 'Bewässerung anhalten', false, {
					false: 'Läuft',
					true: 'Pause',
				}),
				custom: { materialize: { false: FARBE.AN, true: FARBE.WARN } },
			},
		},
		{
			id: `${base}.control.state`,
			val: ZUSTAND.BEREIT,
			common: {
				name: `Ventil ${nr} Zustand`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: ZUSTAND.BEREIT,
				min: 0,
				max: 2,
				states: { 0: 'Pause', 1: 'Bereit', 2: 'Bewässerung' },
			},
		},
		{
			id: `${base}.control.active`,
			val: false,
			common: commonAnzeige(`Ventil ${nr} Aktiv`, 'Intern: Bewässerung läuft gerade (vom Skript)', false, {
				false: 'Nein',
				true: 'Ja',
			}),
		},
		{
			id: `${base}.control.thresholdLock`,
			val: false,
			common: commonSperre(
				`Ventil ${nr} SchwelleSPERRE`,
				'true = Schwelle überschritten → Ventil Aus/An gesperrt',
			),
		},
		{
			id: `${base}.control.remainingTime`,
			val: 0,
			common: {
				name: `Ventil ${nr} Restzeit`,
				desc: 'Countdown in Sekunden = config.wateringDuration (min) × 60',
				type: 'number',
				role: 'value.interval',
				read: true,
				write: false,
				def: 0,
				min: 0,
				unit: 's',
			},
		},
		{
			id: `${base}.control.remainingTimeDisplay`,
			val: '0',
			common: {
				name: `Ventil ${nr} Restzeit Anzeige`,
				desc: 'Gesamtzeit in Sekunden = WiederholungenAktuel × config.wateringDuration (min) × 60; 0 wenn VentilN_AusAn=false',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '0',
			},
		},
		{
			id: `${base}.control.currentRepetitions`,
			val: 0,
			common: {
				name: `Ventil ${nr} Wiederholung aktuell`,
				desc: 'Verbleibende Wiederholungen (Start = config.repetitions, 0 = fertig)',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: 0,
				min: 0,
			},
		},
		{
			id: `${base}.measurements.humidityDisplay`,
			val: '– %',
			common: {
				name: `Ventil ${nr} Feuchtigkeit Anzeige`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '– %',
			},
		},
		{
			id: `${base}.measurements.externalTemperatureDisplay`,
			val: '– °C',
			common: {
				name: `Ventil ${nr} Extern Temp Anzeige`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '– °C',
			},
		},
		{
			id: `${base}.measurements.lastWatering`,
			val: '–',
			common: {
				name: `Ventil ${nr} Letzte Bewässerung`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '–',
			},
		},
		{
			id: `${base}.threshold.comparison`,
			val: true,
			common: {
				name: `Ventil ${nr} Schwellen-Vergleich`,
				desc: 'false = untere Schwelle, true = obere Schwelle',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: true,
				states: { false: 'untere Schwelle', true: 'obere Schwelle' },
			},
		},
		{
			id: `${base}.threshold.humidityActive`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Schwelle Feuchtigkeit aktiv`, 'Feuchte-Schwelle ein/aus'),
		},
		{
			id: `${base}.threshold.humidityValue`,
			val: 40,
			common: {
				name: `Ventil ${nr} Schwellwert Feuchtigkeit`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 40,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: `${base}.threshold.temperatureActive`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Schwelle Temperatur aktiv`, 'Temperatur-Schwelle ein/aus'),
		},
		{
			id: `${base}.threshold.temperatureValue`,
			val: 25,
			common: {
				name: `Ventil ${nr} Schwellwert Temperatur`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 25,
				min: 0,
				max: 100,
				unit: '°C',
			},
		},
		{
			id: `${base}.threshold.exceeded`,
			val: false,
			common: commonAnzeige(
				`Ventil ${nr} Schwelle überschritten`,
				'Berechnet aus Feuchte/Temperatur-Schwellen',
				false,
				{ false: 'Nein', true: 'Ja' },
			),
		},
	];
}

function erzeugeVentilDP(nr) {
	const base = `${DP_BASE}.valve${nr}`;
	return {
		aktiviert: `${base}.config.enabled`,
		dauer: `${base}.config.wateringDuration`,
		wiederholungen: `${base}.config.repetitions`,
		feuchtSensor: `${base}.config.humiditySensor`,
		tempSensor: `${base}.config.temperatureSensor`,
		wasserSensor: `${base}.config.waterSensor`,
		wasserArt: `${base}.config.waterType`,
		wasserZustand: `${base}.config.waterState`,
		spuelbetrieb: `${base}.config.flushMode`,
		pumpeSteuern: `${base}.config.controlPump`,
		pumpeAusgang: `${base}.config.pumpOutput`,
		ausgang: `${base}.config.valve${nr}Output`,
		wartung: `${base}.config.maintenance`,
		inWartung: `${base}.config.underMaintenance`,
		parallel: `${base}.config.Parallel`,
		parallelVentile: `${base}.config.parallelValves`,
		ausAn: `${base}.control.valve${nr}OffOn`,
		pause: `${base}.control.Pause`,
		zustand: `${base}.control.state`,
		aktiv: `${base}.control.active`,
		schwelleSperre: `${base}.control.thresholdLock`,
		restzeit: `${base}.control.remainingTime`,
		restzeitAnzeige: `${base}.control.remainingTimeDisplay`,
		wiederholungenAktuel: `${base}.control.currentRepetitions`,
		feuchtAnzeige: `${base}.measurements.humidityDisplay`,
		externTempAnzeige: `${base}.measurements.externalTemperatureDisplay`,
		wasserAnzeige: `${base}.measurements.waterDisplay`,
		letzteBewaesserung: `${base}.measurements.lastWatering`,
		shwVergleich: `${base}.threshold.comparison`,
		shwFeuchtAktiv: `${base}.threshold.humidityActive`,
		shwFeuchtUnten: `${base}.threshold.humidityLower`,
		shwFeuchtWert: `${base}.threshold.humidityValue`,
		shwFeuchtVergleich: `${base}.threshold.humidityComparison`,
		shwTempAktiv: `${base}.threshold.temperatureActive`,
		shwTempUnten: `${base}.threshold.temperatureLower`,
		shwTempWert: `${base}.threshold.temperatureValue`,
		shwTempVergleich: `${base}.threshold.temperatureComparison`,
		shwWasserAktiv: `${base}.threshold.waterActive`,
		shwWasserUnten: `${base}.threshold.waterLower`,
		shwWasserOben: `${base}.threshold.waterUpper`,
		shwWasserVergleich: `${base}.threshold.waterComparison`,
		shwWasserZeit: `${base}.threshold.waterTime`,
		shwWasserZeitInvertieren: `${base}.threshold.invertWaterTime`,
		shwWasserVerzoegerung: `${base}.threshold.waterDelay`,
		shwWasserVerzoegerungAus: `${base}.threshold.waterDelayOff`,
		shwWasserLage: `${base}.threshold.waterPosition`,
		shwUeberschritten: `${base}.threshold.exceeded`,
	};
}

function erzeugeVentilLaufzustand() {
	return {
		feuchtigkeitSensorAbo: '',
		temperaturSensorAbo: '',
		wasserSensorAbo: '',
		automatikTriggerAbo: '',
		feuchtigkeitSensorSub: null,
		temperaturSensorSub: null,
		wasserSensorSub: null,
		wasserGesperrt: false,
		pumpeFuellt: false,
		pumpeAusgangAn: null,
		wasserZielSeit: 0,
		wasserZielGesperrt: null,
		wasserVerzoegerTimer: null,
		spuelTimer: null,
		spuelPhaseEin: false,
		endeTimer: null,
		restzeitTicker: null,
		laufEndeMs: 0,
		gesamtEndeMs: 0,
		wiederholungAktuell: 0,
		zyklusBeendetLaeuft: false,
		pauseGespeichert: false,
		gesamtRestBeiPause: 0,
		zyklusRestBeiPause: 0,
		startGrund: '',
	};
}

const VENTILE = [];
for (let nr = 1; nr <= VENTIL_ANZAHL; nr++) {
	VENTILE.push({
		nr,
		name: `Ventil ${nr}`,
		base: `${DP_BASE}.valve${nr}`,
		manuellAlt: nr === 1 ? V1_MANUELL_ALT : null,
		zielDefault: ventilZielDefault(nr),
		states: erzeugeVentilStates(nr),
		dp: erzeugeVentilDP(nr),
		lauf: erzeugeVentilLaufzustand(),
	});
}

const GLOBAL_STATES_LIST = [
	// ── Global ──
	{
		id: `${DP_BASE}.control.Status`,
		val: 'Zeitsteuerung aus',
		common: {
			name: 'Status gesamt',
			desc: 'Nächste geplante Bewässerung (Uhrzeit dd.mm.jjjj)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: 'Zeitsteuerung aus',
		},
	},
	{
		id: `${DP_BASE}.control.scheduleEnabled`,
		val: false,
		common: commonAnzeige(
			'Zeitsteuerung / Automatik (Status)',
			'Spiegelt loopControl.active – Steuerung nur über loopControl.active',
			false,
			{ false: 'Aus', true: 'Ein' },
		),
	},
	{
		id: `${DP_BASE}.control.timeMode`,
		val: 0,
		common: {
			name: 'Zeitmodus nächste Schaltzeit',
			desc: 'Automatisch: Modus der nächsten geplanten Bewässerung (0=fest, 1=Astro)',
			type: 'number',
			role: 'value',
			read: true,
			write: false,
			def: 0,
			states: { 0: 'Nächste: Feste Zeit', 1: 'Nächste: Astro-Zeit' },
		},
	},
	{
		id: `${DP_BASE}.control.timerTriggered`,
		val: false,
		common: commonAnzeige('Zeitschaltuhr ausgelöst', 'Kurzimpuls bei Auslösung (ca. 5 Sek. true)', false, {
			false: 'Nein',
			true: 'Ja',
		}),
	},
	{
		id: `${DP_BASE}.control.timerLastTrigger`,
		val: '–',
		common: {
			name: 'Zeitschaltuhr letzte Auslösung',
			desc: 'Zeitpunkt der letzten Auslösung (HH:MM dd.mm)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.time`,
		val: '',
		common: {
			name: 'Schaltzeit 1',
			desc: 'Feste Uhrzeit (HH:MM) – deaktiviert wenn Schaltzeit1Astro = true',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.active`,
		val: true,
		common: commonSchalter('Schaltzeit 1 aktiv', 'Erste tägliche Schaltzeit ein/aus', true),
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.Astro`,
		val: false,
		common: {
			name: 'Schaltzeit 1 Astro',
			desc: 'true = Astro-Zeit (Typ + Verschiebung), feste Schaltzeit1 wird deaktiviert',
			type: 'boolean',
			role: 'switch',
			read: true,
			write: true,
			def: false,
			states: { false: 'Fest', true: 'Astro' },
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.astroType`,
		val: 'sunrise',
		common: {
			name: 'Schaltzeit 1 Astro-Typ',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: 'sunrise',
			states: ASTRO_TYP_STATES,
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.AstroOffset`,
		val: 0,
		common: {
			name: 'Schaltzeit 1 Astro-Verschiebung',
			desc: 'Minuten +/- zur Astro-Zeit (z. B. +15 oder -10)',
			type: 'number',
			role: 'level',
			read: true,
			write: true,
			def: 0,
			min: -180,
			max: 180,
			unit: 'min',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule1.display`,
		val: '–',
		common: {
			name: 'Schaltzeit 1 berechnet',
			desc: 'Aktuelle Schaltzeit heute (fest oder Astro)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.time`,
		val: '',
		common: {
			name: 'Schaltzeit 2',
			desc: 'Feste Uhrzeit (HH:MM) – deaktiviert wenn Schaltzeit2Astro = true',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.active`,
		val: true,
		common: commonSchalter('Schaltzeit 2 aktiv', 'Zweite tägliche Schaltzeit ein/aus', true),
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.Astro`,
		val: false,
		common: {
			name: 'Schaltzeit 2 Astro',
			desc: 'true = Astro-Zeit statt fester Uhrzeit (Koordinaten: JavaScript-Adapter)',
			type: 'boolean',
			role: 'switch',
			read: true,
			write: true,
			def: false,
			states: { false: 'Fest', true: 'Astro' },
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.astroType`,
		val: 'sunset',
		common: {
			name: 'Schaltzeit 2 Astro-Typ',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: 'sunset',
			states: ASTRO_TYP_STATES,
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.AstroOffset`,
		val: 0,
		common: {
			name: 'Schaltzeit 2 Astro-Verschiebung',
			desc: 'Minuten +/- zur Astro-Zeit (z. B. +15 oder -10)',
			type: 'number',
			role: 'level',
			read: true,
			write: true,
			def: 0,
			min: -180,
			max: 180,
			unit: 'min',
		},
	},
	{
		id: `${DP_BASE}.control.timer.schedule2.display`,
		val: '–',
		common: {
			name: 'Schaltzeit 2 berechnet',
			desc: 'Aktuelle Schaltzeit heute (fest oder Astro)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
];

const WETTERDATEN_STATES_LIST = (() => {
	const states = [
		{
			id: `${WETTERDATEN_KONFIG}.weatherProvider`,
			val: WETTER_ANBIETER_DEFAULT,
			common: {
				name: 'Wetter-Anbieter Datenquelle',
				type: 'string',
				role: 'value',
				read: true,
				write: true,
				def: WETTER_ANBIETER_DEFAULT,
				states: {
					'daswetter.0': 'daswetter.0',
					'weatherunderground.0': 'weatherunderground.0',
					'open-meteo-weather.0': 'open-meteo-weather.0',
					'Eigene Daten': 'Eigene Daten',
				},
			},
		},
		{
			id: `${WETTERDATEN_KONFIG}.openMeteoLocation`,
			val: OPEN_METEO_ORT_DEFAULT,
			common: {
				name: 'Open-Meteo Ort',
				desc: 'Nur Ortsname für open-meteo-weather.0 (z. B. Neu_Wulmstorf) – keine State-ID eintragen',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: OPEN_METEO_ORT_DEFAULT,
			},
		},
		{
			id: ANBIETER_SPEICHER_ID,
			val: '{}',
			common: {
				name: 'Gespeicherte Anbieter-Konfiguration',
				desc: 'Intern: Quellpfade und OpenMeteoOrt je Wetter-Anbieter',
				type: 'string',
				role: 'json',
				read: true,
				write: false,
				def: '{}',
			},
		},
	];
	for (let i = 0; i < WETTERDATEN_TYPEN.length; i++) {
		const p = WETTERDATEN_TYPEN[i];
		states.push({
			id: `${WETTERDATEN_KONFIG}.${weatherSourcePathSegment(p)}`,
			val: '',
			common: {
				name: `Source path: ${p.replace(/_/g, ' ')}`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
			},
		});
	}
	states.push(
		{
			id: `${WETTERDATEN_MESSWERTE}.location`,
			val: 'Keine Daten',
			common: { name: 'location', type: 'string', role: 'text', read: true, write: true, def: 'Keine Daten' },
		},
		{
			id: `${WETTERDATEN_MESSWERTE}.rainToday`,
			val: 'Keine Daten',
			common: {
				name: 'Niederschlag Heute',
				type: 'mixed',
				role: 'value.precipitation',
				unit: 'mm',
				read: true,
				write: true,
				def: 'Keine Daten',
			},
		},
		{
			id: `${WETTERDATEN_MESSWERTE}.rainTomorrow`,
			val: 'Keine Daten',
			common: {
				name: 'Niederschlag Morgen',
				type: 'mixed',
				role: 'value.precipitation',
				unit: 'mm',
				read: true,
				write: true,
				def: 'Keine Daten',
			},
		},
		{
			id: `${WETTERDATEN_MESSWERTE}.temperature`,
			val: 'Keine Daten',
			common: {
				name: 'temperature',
				type: 'mixed',
				role: 'value.temperature',
				unit: '°C',
				read: true,
				write: true,
				def: 'Keine Daten',
			},
		},
		{
			id: `${WETTERDATEN_MESSWERTE}.humidity`,
			val: 'Keine Daten',
			common: {
				name: 'humidity',
				type: 'mixed',
				role: 'value.humidity',
				unit: '%',
				read: true,
				write: true,
				def: 'Keine Daten',
			},
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.humidityActive`,
			val: false,
			common: commonSchalter('Wetterschwelle Feuchtigkeit aktiv', 'Luftfeuchte-Schwelle ein/aus'),
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.humidityValue`,
			val: 40,
			common: {
				name: 'Wetterschwellwert Feuchtigkeit',
				type: 'number',
				role: 'value.humidity',
				unit: '%',
				read: true,
				write: true,
				def: 40,
			},
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.temperatureActive`,
			val: false,
			common: commonSchalter('Wetterschwelle Temperatur aktiv', 'Temperatur-Schwelle ein/aus'),
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.temperatureValue`,
			val: 25,
			common: {
				name: 'Wetterschwellwert Temperatur',
				type: 'number',
				role: 'value.temperature',
				unit: '°C',
				read: true,
				write: true,
				def: 25,
			},
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.rainTodayActive`,
			val: false,
			common: commonSchalter('Wetterschwelle Niederschlag heute aktiv', 'Regen-heute-Schwelle ein/aus'),
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.rainTodayValue`,
			val: 5,
			common: {
				name: 'Wetterschwellwert Niederschlag heute',
				type: 'number',
				role: 'value.precipitation',
				unit: 'mm',
				read: true,
				write: true,
				def: 5,
			},
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.rainTomorrowActive`,
			val: false,
			common: commonSchalter('Wetterschwelle Niederschlag morgen aktiv', 'Regen-morgen-Schwelle ein/aus'),
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.rainTomorrowValue`,
			val: 5,
			common: {
				name: 'Wetterschwellwert Niederschlag morgen',
				type: 'number',
				role: 'value.precipitation',
				unit: 'mm',
				read: true,
				write: true,
				def: 5,
			},
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.exceeded`,
			val: false,
			common: commonAnzeige(
				'Wetterschwelle überschritten',
				'Berechnet aus Feuchte/Temperatur/Regen-Schwellen; sperrt RegelAktiv + loopControl.active',
				false,
				{ false: 'Nein', true: 'Ja' },
			),
		},
		{
			id: `${WETTERDATEN_SCHWELLE}.comparison`,
			val: true,
			common: commonSchalter(
				'Wetterschwellen-Vergleich',
				'false = untere Schwelle (Wert kleiner als Grenzwert), true = obere Schwelle (Wert größer als Grenzwert)',
				true,
				{ false: 'untere Schwelle', true: 'obere Schwelle' },
			),
		},
	);
	return states;
})();

const SCHLEIFE_STATES_LIST = (function () {
	const aktuellesVentilStates = baueAktuellesVentilAnzeigeStates(VENTIL_ANZAHL);
	const list = [
		{
			id: `${SCHLEIFE_BASE}.active`,
			val: false,
			common: commonSchalter(
				'Automatik / Schleifenmodus',
				'Automatik = Schleife über Zeitschaltuhr; Manuell = nur ManuellStart',
				false,
				{ false: 'Manuell', true: 'Automatik' },
			),
		},
		{
			id: `${SCHLEIFE_BASE}.Status`,
			val: 'Bereit',
			common: {
				name: 'Schleifen-Status',
				desc: 'Aktueller Schleifenzustand (vom Skript)',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Bereit',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.running`,
			val: false,
			common: commonAnzeige(
				'Schleife läuft',
				'true solange mindestens ein Ventil noch Wiederholungen hat',
				false,
				{ false: 'Nein', true: 'Ja' },
			),
		},
		{
			id: `${SCHLEIFE_BASE}.currentValve`,
			val: 0,
			common: {
				name: 'Schleife aktuelles Ventil',
				desc: `0 = Pause zwischen Ventilen, 1–${VENTIL_ANZAHL} = Ventil mit VentilN_AusAn=true`,
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: 0,
				min: 0,
				max: VENTIL_ANZAHL,
				states: aktuellesVentilStates,
			},
		},
		{
			id: `${SCHLEIFE_BASE}.pauseBetweenSec`,
			val: 5,
			common: {
				name: 'Pause zwischen Ventilen',
				desc: 'Wartezeit in Sekunden zwischen zwei Ventilen in der Schleife (gilt bei zeitgesteuertem und manuellem Lauf)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 5,
				min: 0,
				max: 3600,
				unit: 's',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.pauseBetweenSecHint`,
			val: 'Manuell → ManuellStart',
			common: {
				name: 'Startmodus',
				desc: 'Kurzhinweis je nach loopControl.active',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Manuell → ManuellStart',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.totalTimeSec`,
			val: 0,
			common: {
				name: 'Schleife Gesamtzeit (berechnet)',
				desc: 'Summe Bewässerung + Pausen zwischen Ventilen + Brunnenpumpe-Pause (Sekunden)',
				type: 'number',
				role: 'value.interval',
				read: true,
				write: false,
				def: 0,
				min: 0,
				unit: 's',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.totalTimeMaxMin`,
			val: 5,
			common: {
				name: 'Schleife Max-Gesamtzeit',
				desc: 'Grenzwert in Minuten – bei Überschreitung GesamtzeitFehler=true und Nachricht',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 5,
				min: 1,
				max: 600,
				unit: 'min',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.wellPumpPauseSec`,
			val: 30,
			common: {
				name: 'Brunnenpumpe Pause pro Zyklus',
				desc: 'Geschätzte Extra-Pause in Sekunden je Bewässerungszyklus (wenn Pumpe läuft)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 30,
				min: 0,
				max: 3600,
				unit: 's',
			},
		},
		{
			id: `${SCHLEIFE_BASE}.totalTimeError`,
			val: false,
			common: {
				name: 'Schleife Gesamtzeit Fehler',
				desc: 'true = berechnete Gesamtzeit überschreitet GesamtzeitMaxMin',
				type: 'boolean',
				role: 'indicator',
				read: true,
				write: false,
				def: false,
				states: { false: 'OK', true: 'Fehler' },
				custom: { materialize: { false: FARBE.AN, true: FARBE.AUS } },
			},
		},
		{
			id: `${SCHLEIFE_BASE}.totalTimeDisplay`,
			val: '0 s (Limit 5 min)',
			common: {
				name: 'Schleife Gesamtzeit Anzeige',
				desc: 'Kurztext: berechnete Dauer vs. Limit',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '0 s (Limit 5 min)',
			},
		},
	];
	for (let nr = 1; nr <= VENTIL_ANZAHL; nr += 1) {
		list.push({
			id: `${SCHLEIFE_BASE}.valve${nr}`,
			val: false,
			common: commonSchalter(
				`Ventil${nr} in Schleife`,
				`Schalter – spiegelt Ventil${nr}.config.enabled (true/false)`,
				false,
			),
		});
	}
	list.push(
		{
			id: `${SCHLEIFE_BASE}.manualStart`,
			val: false,
			common: commonTaster('Schleife manuell starten', 'Schleife sofort starten', 'Start'),
		},
		{
			id: `${SCHLEIFE_BASE}.manualStop`,
			val: false,
			common: commonTaster('Schleife manuell stoppen', 'Schleife sofort beenden', 'Stopp'),
		},
		{
			id: `${SCHLEIFE_BASE}.pauseOn`,
			val: false,
			common: commonTaster('Schleife Pause ein', 'Aktives Ventil pausieren', 'Pause Ein'),
		},
		{
			id: `${SCHLEIFE_BASE}.pauseOff`,
			val: false,
			common: commonTaster('Schleife Pause aus', 'Bewässerung am aktiven Ventil fortsetzen', 'Pause Aus'),
		},
	);
	return list;
})();

const TANK_STATES_LIST = [
	{
		id: `${TANK_ANZEIGEN}.Status`,
		val: 'Standby',
		common: {
			name: 'Status Tanksteuerung',
			desc: 'Aktueller Steuerungszustand (vom Skript)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: 'Standby',
		},
	},
	{
		id: TANK_DP_MANUELL_PUMPE,
		val: true,
		common: commonSchalter('Automatik Schalter', 'false = Reparatur/AUS, true = Automatik EIN', true, {
			false: 'Reparatur/AUS',
			true: 'Automatik EIN',
		}),
	},
	{
		id: TANK_DP_ANZEIGE_UNTEN,
		val: 20,
		common: {
			name: 'Einschaltpunkt (Unten)',
			desc: 'Sollwert Einschaltpunkt in % (Pumpensteuerung)',
			type: 'number',
			role: 'value.min',
			read: true,
			write: true,
			def: 20,
			min: 0,
			max: 100,
			unit: '%',
		},
	},
	{
		id: TANK_DP_ANZEIGE_OBEN,
		val: 90,
		common: {
			name: 'Ausschaltpunkt (Oben)',
			desc: 'Sollwert Ausschaltpunkt in % (Pumpensteuerung)',
			type: 'number',
			role: 'value.max',
			read: true,
			write: true,
			def: 90,
			min: 0,
			max: 100,
			unit: '%',
		},
	},
	{
		id: TANK_DP_ANZEIGE_ISTWERT,
		val: 0,
		common: {
			name: 'Anzeige Aktueller Tank-Istwert',
			desc: 'Gerundeter aktueller Füllstand in %',
			type: 'number',
			role: 'value',
			read: true,
			write: false,
			def: 0,
			min: 0,
			max: 100,
			unit: '%',
		},
	},
	{
		id: TANK_DP_PFAD_AUSWAHL_UNTEN,
		val: TANK_DP_ANZEIGE_UNTEN,
		common: {
			name: 'Datenpfad für Einschaltpunkt (Unten)',
			desc: 'Quell-Datenpunkt für den unteren Schaltpunkt',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: TANK_DP_ANZEIGE_UNTEN,
		},
	},
	{
		id: TANK_DP_PFAD_AUSWAHL_OBEN,
		val: TANK_DP_ANZEIGE_OBEN,
		common: {
			name: 'Datenpfad für Ausschaltpunkt (Oben)',
			desc: 'Quell-Datenpunkt für den oberen Schaltpunkt',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: TANK_DP_ANZEIGE_OBEN,
		},
	},
	{
		id: TANK_DP_PFAD_AUSWAHL_ISTWERT,
		val: TANK_ISTWERT_SENSOR_DEFAULT,
		common: {
			name: 'Datenpfad für aktuellen Tank-Istwert',
			desc: TANK_WERT_AKTUEL_BESCHREIBUNG,
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: TANK_ISTWERT_SENSOR_DEFAULT,
		},
	},
	{
		id: TANK_DP_BRUNNENPUMPE_KONFIG,
		val: TANK_DP_PUMPE,
		common: {
			name: 'Datenpfad für Aktor Brunnenpumpe',
			desc: 'Quell-Datenpunkt für die Brunnenpumpe (Aktor)',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: TANK_DP_PUMPE,
		},
	},
];

const GARTEN_STATES_LIST = [
	{
		id: `${GARTEN_BASE}.active`,
		val: false,
		common: commonAnzeige(
			'Gartenpumpe aktiv (Automatik)',
			'Automatisch: Ein außerhalb Nachtruhe, Aus während Nachtruhe (vom Skript). Ohne Nachtruhe bleibt die Pumpe aus.',
			false,
			{ false: 'Aus', true: 'Ein' },
		),
	},
	{
		id: `${GARTEN_KONFIG}.gardenPumpOutput`,
		val: GARTENPUMPE_AUSGANG_DEFAULT,
		common: {
			name: 'Gartenpumpe Ausgang (Datenpunkt-ID)',
			desc: `Hardware-Ausgang der Gartenpumpe, z. B. ${GARTENPUMPE_AUSGANG_DEFAULT}`,
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: GARTENPUMPE_AUSGANG_DEFAULT,
		},
	},
	{
		id: `${GARTEN_KONFIG}.nightQuietFrom`,
		val: NACHTRUHE_VON_DEFAULT,
		common: {
			name: 'Nachtruhe von',
			desc: 'Start der Nachtruhe – nur Format HH:MM Uhr (z. B. 22:00 Uhr)',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: NACHTRUHE_VON_DEFAULT,
		},
	},
	{
		id: `${GARTEN_KONFIG}.nightQuietUntil`,
		val: NACHTRUHE_BIS_DEFAULT,
		common: {
			name: 'Nachtruhe bis',
			desc: 'Ende der Nachtruhe – nur Format HH:MM Uhr (z. B. 07:00 Uhr)',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: NACHTRUHE_BIS_DEFAULT,
		},
	},
	{
		id: `${GARTEN_KONFIG}.nightQuietActive`,
		val: true,
		common: commonSchalter(
			'Nachtruhe aktiv',
			'Ein = Pumpe während Nachtruhe-Fenster zwangsweise ausschalten',
			true,
			{ false: 'Aus', true: 'Ein' },
		),
	},
	{
		id: `${GARTEN_ANZEIGEN}.nightQuietCurrentlyActive`,
		val: false,
		common: commonAnzeige('Nachtruhe gerade aktiv', 'Anzeige: aktuell Nachtruhe-Fenster (Pumpe gesperrt)', false, {
			false: 'Nein',
			true: 'Ja',
		}),
	},
	{
		id: `${GARTEN_ANZEIGEN}.gardenPump`,
		val: false,
		common: commonAnzeige('gardenPump', 'Aktueller Pumpenzustand am Hardware-Ausgang', false, {
			false: 'Aus',
			true: 'Ein',
		}),
	},
	{
		id: `${GARTEN_ANZEIGEN}.pumpVisControl`,
		val: false,
		common: commonAnzeige(
			'pumpVisControl',
			'true = mindestens ein Ventil-Ausgang (Ventil1..4 config.valveNoutput) ist angesteuert',
			false,
			{ false: 'Aus', true: 'Ein' },
		),
	},
	{
		id: `${GARTEN_ANZEIGEN}.Status`,
		val: 'Inaktiv',
		common: {
			name: 'Gartenpumpe-Status',
			desc: 'Aktueller Steuerungszustand (vom Skript)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: 'Inaktiv',
		},
	},
];

const NACHRICHTEN_STATES_LIST = [
	{
		id: `${NACHRICHTEN_KONFIG}.whatsAppActive`,
		val: false,
		common: commonSchalter('WhatsApp aktiv', 'Nachrichten über WhatsApp senden'),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.whatsAppInstance`,
		val: WHATSAPP_INSTANZ_DEFAULT,
		common: {
			name: 'WhatsApp Instanz',
			desc: 'Adapter-Instanz, Standard: whatsapp-cmb.0 (siehe WhatsApp_InstanzenVerfuegbar)',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: WHATSAPP_INSTANZ_DEFAULT,
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.whatsAppSendTest`,
		val: false,
		common: commonTaster('WhatsApp Test senden', 'Testnachricht über die gewählte WhatsApp-Instanz senden', 'Test'),
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.whatsAppInstancesAvailable`,
		val: WHATSAPP_INSTANZ_DEFAULT,
		common: {
			name: 'WhatsApp Instanzen verfügbar',
			desc: 'Automatisch erkannte Adapter-Instanzen (nur Anzeige)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: WHATSAPP_INSTANZ_DEFAULT,
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.telegramActive`,
		val: false,
		common: commonSchalter('Telegram aktiv', 'Nachrichten über Telegram senden'),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.telegramInstance`,
		val: TELEGRAM_INSTANZ_DEFAULT,
		common: {
			name: 'Telegram Instanz',
			desc: 'Adapter-Instanz, Standard: telegram.0 (siehe Telegram_InstanzenVerfuegbar)',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: TELEGRAM_INSTANZ_DEFAULT,
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.telegramUser`,
		val: '',
		common: {
			name: 'Telegram User',
			desc: 'Optional: Telegram-Name (z. B. Jochen_Li) – leer = alle authentifizierten User',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.telegramChatId`,
		val: '',
		common: {
			name: 'Telegram Chat-ID',
			desc: 'Optional: chatId aus telegram.0 – nur nötig wenn User-Liste leer',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.telegramSendTest`,
		val: false,
		common: commonTaster('Telegram Test senden', 'Testnachricht über die gewählte Telegram-Instanz senden', 'Test'),
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.telegramInstancesAvailable`,
		val: TELEGRAM_INSTANZ_DEFAULT,
		common: {
			name: 'Telegram Instanzen verfügbar',
			desc: 'Automatisch erkannte Adapter-Instanzen (nur Anzeige)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: TELEGRAM_INSTANZ_DEFAULT,
		},
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.telegramAuthInfo`,
		val: '–',
		common: {
			name: 'Telegram Auth-Status',
			desc: 'Authentifizierte User aus telegram.0 – Vorbedingung für Nachrichtenversand',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.emailActive`,
		val: false,
		common: commonSchalter('E-Mail aktiv', 'Nachrichten per E-Mail senden'),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.emailAddress`,
		val: '',
		common: {
			name: 'E-Mail Adresse',
			desc: 'Empfänger-Adresse für Bewässerungs-Nachrichten',
			type: 'string',
			role: 'text',
			read: true,
			write: true,
			def: '',
		},
	},
	{
		id: `${NACHRICHTEN_KONFIG}.emailSendTest`,
		val: false,
		common: commonTaster('E-Mail Test senden', 'Testnachricht an die konfigurierte E-Mail-Adresse senden', 'Test'),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.onManual`,
		val: true,
		common: commonSchalter(
			'Bei manuellem Start',
			'Nachricht bei ManuellStart, Ventil Aus/An – Start und Ende',
			true,
		),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.onScheduled`,
		val: true,
		common: commonSchalter('Bei zeitgesteuertem Start', 'Nachricht bei Zeitschaltuhr – Start und Ende', true),
	},
	{
		id: `${NACHRICHTEN_KONFIG}.tankLevelInMessage`,
		val: true,
		common: commonSchalter(
			'Tankstand in Nachricht',
			'Füllstand aus waterTankControl.config.tankCurrentValue in jede Nachricht aufnehmen',
			true,
		),
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.lastMessage`,
		val: '',
		common: {
			name: 'Letzte Nachricht',
			desc: 'Text der zuletzt versuchten Nachricht',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '',
		},
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.lastSent`,
		val: '–',
		common: {
			name: 'Letzter Versand',
			desc: 'Zeitpunkt und Kanal des letzten Versands',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.Status`,
		val: 'Bereit',
		common: {
			name: 'Nachrichten-Status',
			desc: 'Ergebnis des letzten Versands',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: 'Bereit',
		},
	},
	{
		id: `${NACHRICHTEN_ANZEIGEN}.currentTankLevel`,
		val: '–',
		common: {
			name: 'Tankstand aktuell',
			desc: 'Aktueller Füllstand aus waterTankControl.config.tankCurrentValue (nur Anzeige)',
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: '–',
		},
	},
];

const EIGENE_STATES = GLOBAL_STATES_LIST.concat(WETTERDATEN_STATES_LIST)
	.concat(SCHLEIFE_STATES_LIST)
	.concat(TANK_STATES_LIST)
	.concat(GARTEN_STATES_LIST)
	.concat(NACHRICHTEN_STATES_LIST)
	.concat(VENTILE.flatMap(v => v.states));

const DP = {
	status: `${DP_BASE}.control.Status`,
	zeitsteuerung: `${DP_BASE}.control.scheduleEnabled`,
	zeitmodus: `${DP_BASE}.control.timeMode`,
	zsAusgeloest: `${DP_BASE}.control.timerTriggered`,
	zsLetzteAusloesung: `${DP_BASE}.control.timerLastTrigger`,
	zsZeit1: `${DP_BASE}.control.timer.schedule1.time`,
	zsZeit1Aktiv: `${DP_BASE}.control.timer.schedule1.active`,
	zsZeit1Astro: `${DP_BASE}.control.timer.schedule1.Astro`,
	zsZeit1AstroTyp: `${DP_BASE}.control.timer.schedule1.astroType`,
	zsZeit1AstroOffset: `${DP_BASE}.control.timer.schedule1.AstroOffset`,
	zsZeit1Anzeige: `${DP_BASE}.control.timer.schedule1.display`,
	zsZeit2: `${DP_BASE}.control.timer.schedule2.time`,
	zsZeit2Aktiv: `${DP_BASE}.control.timer.schedule2.active`,
	zsZeit2Astro: `${DP_BASE}.control.timer.schedule2.Astro`,
	zsZeit2AstroTyp: `${DP_BASE}.control.timer.schedule2.astroType`,
	zsZeit2AstroOffset: `${DP_BASE}.control.timer.schedule2.AstroOffset`,
	zsZeit2Anzeige: `${DP_BASE}.control.timer.schedule2.display`,
	schleifeAktiv: `${SCHLEIFE_BASE}.active`,
	schleifeStatus: `${SCHLEIFE_BASE}.Status`,
	schleifeLaeuft: `${SCHLEIFE_BASE}.running`,
	schleifeAktuellesVentil: `${SCHLEIFE_BASE}.currentValve`,
	schleifePauseZwischenSek: `${SCHLEIFE_BASE}.pauseBetweenSec`,
	schleifePauseZwischenHinweis: `${SCHLEIFE_BASE}.pauseBetweenSecHint`,
	schleifeGesamtzeitSek: `${SCHLEIFE_BASE}.totalTimeSec`,
	schleifeGesamtzeitMaxMin: `${SCHLEIFE_BASE}.totalTimeMaxMin`,
	schleifeBrunnenpumpePauseSek: `${SCHLEIFE_BASE}.wellPumpPauseSec`,
	schleifeGesamtzeitFehler: `${SCHLEIFE_BASE}.totalTimeError`,
	schleifeGesamtzeitAnzeige: `${SCHLEIFE_BASE}.totalTimeDisplay`,
	schleifeManuellStart: `${SCHLEIFE_BASE}.manualStart`,
	schleifeManuellStopp: `${SCHLEIFE_BASE}.manualStop`,
	schleifePauseEin: `${SCHLEIFE_BASE}.pauseOn`,
	schleifePauseAus: `${SCHLEIFE_BASE}.pauseOff`,
	tankAnzStatus: `${TANK_ANZEIGEN}.Status`,
	tankManuellPumpe: TANK_DP_MANUELL_PUMPE,
	tankAnzUnten: TANK_DP_ANZEIGE_UNTEN,
	tankAnzOben: TANK_DP_ANZEIGE_OBEN,
	tankAnzIstwert: TANK_DP_ANZEIGE_ISTWERT,
	tankPfadUnten: TANK_DP_PFAD_AUSWAHL_UNTEN,
	tankPfadOben: TANK_DP_PFAD_AUSWAHL_OBEN,
	tankPfadIstwert: TANK_DP_PFAD_AUSWAHL_ISTWERT,
	tankBrunnenpumpeKonfig: TANK_DP_BRUNNENPUMPE_KONFIG,
	tankUntenTest: TANK_DP_UNTEN_TEST,
	tankObenTest: TANK_DP_OBEN_TEST,
	gartenAktiv: `${GARTEN_BASE}.active`,
	gartenPumpeAusgang: `${GARTEN_KONFIG}.gardenPumpOutput`,
	gartenNachtruheVon: `${GARTEN_KONFIG}.nightQuietFrom`,
	gartenNachtruheBis: `${GARTEN_KONFIG}.nightQuietUntil`,
	gartenNachtruheAktiv: `${GARTEN_KONFIG}.nightQuietActive`,
	gartenAnzNachtruhe: `${GARTEN_ANZEIGEN}.nightQuietCurrentlyActive`,
	gartenAnzPumpe: `${GARTEN_ANZEIGEN}.gardenPump`,
	gartenAnzPumpeVisSteuerung: `${GARTEN_ANZEIGEN}.pumpVisControl`,
	gartenAnzStatus: `${GARTEN_ANZEIGEN}.Status`,
	nachrichtenWhatsAppAktiv: `${NACHRICHTEN_KONFIG}.whatsAppActive`,
	nachrichtenWhatsAppInstanz: `${NACHRICHTEN_KONFIG}.whatsAppInstance`,
	nachrichtenWhatsAppInstanzen: `${NACHRICHTEN_ANZEIGEN}.whatsAppInstancesAvailable`,
	nachrichtenTelegramAktiv: `${NACHRICHTEN_KONFIG}.telegramActive`,
	nachrichtenTelegramInstanz: `${NACHRICHTEN_KONFIG}.telegramInstance`,
	nachrichtenTelegramUser: `${NACHRICHTEN_KONFIG}.telegramUser`,
	nachrichtenTelegramChatId: `${NACHRICHTEN_KONFIG}.telegramChatId`,
	nachrichtenTelegramInstanzen: `${NACHRICHTEN_ANZEIGEN}.telegramInstancesAvailable`,
	nachrichtenTelegramAuthInfo: `${NACHRICHTEN_ANZEIGEN}.telegramAuthInfo`,
	nachrichtenEmailAktiv: `${NACHRICHTEN_KONFIG}.emailActive`,
	nachrichtenEmailAdresse: `${NACHRICHTEN_KONFIG}.emailAddress`,
	nachrichtenBeiManuell: `${NACHRICHTEN_KONFIG}.onManual`,
	nachrichtenBeiZeit: `${NACHRICHTEN_KONFIG}.onScheduled`,
	nachrichtenTankstand: `${NACHRICHTEN_KONFIG}.tankLevelInMessage`,
	nachrichtenWhatsAppTest: `${NACHRICHTEN_KONFIG}.whatsAppSendTest`,
	nachrichtenTelegramTest: `${NACHRICHTEN_KONFIG}.telegramSendTest`,
	nachrichtenEmailTest: `${NACHRICHTEN_KONFIG}.emailSendTest`,
	nachrichtenAnzLetzte: `${NACHRICHTEN_ANZEIGEN}.lastMessage`,
	nachrichtenAnzVersand: `${NACHRICHTEN_ANZEIGEN}.lastSent`,
	nachrichtenAnzStatus: `${NACHRICHTEN_ANZEIGEN}.Status`,
	nachrichtenAnzTankstand: `${NACHRICHTEN_ANZEIGEN}.currentTankLevel`,
	wetterdatenSchwelleUeberschritten: `${WETTERDATEN_SCHWELLE}.exceeded`,
};
for (let nr = 1; nr <= VENTIL_ANZAHL; nr += 1) {
	DP[`schleifeVentil${nr}`] = `${SCHLEIFE_BASE}.valve${nr}`;
}

let wetterdatenSyncTimer = null;
let wetterdatenQuellCache = { key: '', subs: [] };
let wetterAutomatikSperre = {
	blockiert: false,
	regelAktivVorher: false,
	schleifeAktivVorher: false,
};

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
};

let zeitschaltuhrZuletzt = '';
let zeitschaltuhrAusgeloestTimer = null;
let schedulerGestartet = false;

let gartenpumpeLauf = {
	erzwungenAus: false,
};

let pumpeVisSteuerungSubs = [];

const ZS_WOCHENTAG = [
	{ dow: 0, suffix: 'sunday' },
	{ dow: 1, suffix: 'monday' },
	{ dow: 2, suffix: 'tuesday' },
	{ dow: 3, suffix: 'wednesday' },
	{ dow: 4, suffix: 'thursday' },
	{ dow: 5, suffix: 'friday' },
	{ dow: 6, suffix: 'saturday' },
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
		logWarn(
			`${fehlend}/${EIGENE_STATES.length} States missing under ${DP_BASE}${beispiel} – ` +
				'Adapter neu starten: iobroker restart smart-watering.0',
		);
	}
	return fehlend;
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

function adapterDatenpunkteBereit() {
	return existsState(`${DP_BASE}.control.Status`);
}

function fordereAdapterDatenpunkteAn(callback) {
	let erledigt = false;
	const timeout = SKRIPT_TIMEOUT(() => {
		if (erledigt) {
			return;
		}
		erledigt = true;
		if (typeof callback === 'function') {
			callback({ error: 'Adapter smart-watering.0 antwortet nicht' });
		}
	}, 4000);

	sendTo('smart-watering.0', 'ensureStates', {}, res => {
		if (erledigt) {
			return;
		}
		erledigt = true;
		clearTimeout(timeout);
		if (typeof callback === 'function') {
			callback(res || {});
		}
	});
}

/**
 * Wartet per setTimeout; fordert alle 5 s State-Anlage beim Adapter an.
 *
 * @param versuch
 */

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
	if (!hw || !existsState(hw)) {
		return false;
	}
	try {
		const ziel = konvertiereHardwareWert(hw, val);
		const cur = getState(hw);
		if (cur && String(cur.val) === String(ziel)) {
			return true;
		}
		setState(hw, ziel, false);
		return true;
	} catch (err) {
		logWarn(`Hardware setState failed (${hw}): ${err}`);
		return false;
	}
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

function leseSchaltzeitFest(nr) {
	const id = nr === 1 ? DP.zsZeit1 : DP.zsZeit2;
	const fallback = nr === 1 ? '' : '';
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
	const id = nr === 1 ? DP.zsZeit1Astro : DP.zsZeit2Astro;
	return alsBool(getVal(id, false), false);
}

function blockiereFesteZeitWennAstro(nr, zeitId, neuerWert) {
	if (!istSchaltzeitAstro(nr)) {
		return false;
	}
	const alt = getVal(zeitId, neuerWert);
	if (String(alt) !== String(neuerWert)) {
		logInfo(`Schedule ${nr}: feste time ignored (Astro active) – nutze Schedule${nr}Display`);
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
		clearTimeout(zeitschaltuhrAusgeloestTimer);
	}
	zeitschaltuhrAusgeloestTimer = SKRIPT_TIMEOUT(() => {
		setIntern(DP.zsAusgeloest, false);
		zeitschaltuhrAusgeloestTimer = null;
	}, 5000);
	logInfo(`Timer triggered: Schedule ${nr} (${istSchaltzeitAstro(nr) ? 'Astro' : 'fest'})`);
}

function leseAstroTyp(nr) {
	const id = nr === 1 ? DP.zsZeit1AstroTyp : DP.zsZeit2AstroTyp;
	const def = nr === 1 ? 'sunrise' : 'sunset';
	const typ = String(getVal(id, def) || def).trim();
	return ASTRO_TYPEN.includes(typ) ? typ : def;
}

function leseAstroOffset(nr) {
	const id = nr === 1 ? DP.zsZeit1AstroOffset : DP.zsZeit2AstroOffset;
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
	const inst = typeof instance !== 'undefined' ? instance : 0;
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
		logWarn(`Astro Schedule ${nr} missing (${leseAstroKoordinatenInfo()}) – Fallback fest`);
	}

	const fest = leseSchaltzeitFest(nr);
	const d = datumMitZeit(tag, fest.h, fest.min);
	return { nr, h: fest.h, min: fest.min, ms: d.getTime(), astro: false };
}

function formatSchaltzeitAnzeige(nr, basisDatum) {
	if (!istSchaltzeitAktiv(nr)) {
		return '– (aus)';
	}
	const pad = n => String(n).padStart(2, '0');
	if (istSchaltzeitAstro(nr)) {
		const offset = leseAstroOffset(nr);
		const typ = leseAstroTyp(nr);
		const typName = ASTRO_TYP_STATES[typ] || typ;
		const offStr = offset > 0 ? `+${offset}` : String(offset);
		const astroDate = berechneAstroZeit(nr, basisDatum);
		if (!astroDate) {
			const typName = ASTRO_TYP_STATES[leseAstroTyp(nr)] || leseAstroTyp(nr);
			return `Fehler: ${typName} (${leseAstroKoordinatenInfo()})`;
		}
		const zeit = `${pad(astroDate.getHours())}:${pad(astroDate.getMinutes())}`;
		return `${zeit} – ${typName}, Offset ${offStr} min`;
	}
	const z = leseSchaltzeitFuerTag(nr, basisDatum);
	return `${pad(z.h)}:${pad(z.min)} (fest)`;
}

function schaltzeitZeitDpId(nr) {
	return nr === 1 ? DP.zsZeit1 : DP.zsZeit2;
}

function schaltzeitAnzeigeDpId(nr) {
	return nr === 1 ? DP.zsZeit1Anzeige : DP.zsZeit2Anzeige;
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

function aktualisiereSchaltzeitAnzeigen() {
	const heute = new Date();
	aktualisiereSchaltzeitAnzeige(1, heute);
	aktualisiereSchaltzeitAnzeige(2, heute);
}

function defaultWochentagAktiv(dayIndex) {
	return dayIndex >= 1 && dayIndex <= 5;
}

function schaltzeitTagDpId(nr, dayIndex) {
	const tag = ZS_WOCHENTAG.find(t => t.dow === dayIndex);
	if (!tag) {
		return '';
	}
	return `${STEUERUNG_BASE}.timer.schedule${nr}.${tag.suffix}`;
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

function istSchaltzeitAktiv(nr) {
	if (!schaltzeitSlotExistiert(nr)) {
		return false;
	}
	const id = nr === 1 ? DP.zsZeit1Aktiv : DP.zsZeit2Aktiv;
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
	const liste = [];
	if (istSchaltzeitAktiv(1)) {
		liste.push(leseSchaltzeitFuerTag(1, basisDatum));
	}
	if (istSchaltzeitAktiv(2)) {
		liste.push(leseSchaltzeitFuerTag(2, basisDatum));
	}
	liste.sort((a, b) => a.ms - b.ms);
	return liste;
}

function hatAktiveSchaltzeit() {
	return istSchaltzeitAktiv(1) || istSchaltzeitAktiv(2);
}

function hatAktivenBewaesserungstag() {
	if (istSchaltzeitAktiv(1) && ZS_WOCHENTAG.some(t => istSchaltzeitWochentagAktiv(1, t.dow))) {
		return true;
	}
	if (istSchaltzeitAktiv(2) && ZS_WOCHENTAG.some(t => istSchaltzeitWochentagAktiv(2, t.dow))) {
		return true;
	}
	return false;
}

function datumMitZeit(basis, h, min) {
	const d = new Date(basis);
	d.setHours(h, min, 0, 0);
	return d;
}

function berechneNaechsteSchaltzeit(abMs) {
	if (!istZeitsteuerungAktiv() || !hatAktivenBewaesserungstag() || !hatAktiveSchaltzeit()) {
		return null;
	}

	const start = new Date(abMs || Date.now());

	for (let offset = 0; offset < 14; offset++) {
		const tag = new Date(start);
		tag.setDate(tag.getDate() + offset);
		const dayIndex = tag.getDay();
		const hatSchaltzeit =
			(istSchaltzeitAktiv(1) && istSchaltzeitWochentagAktiv(1, dayIndex)) ||
			(istSchaltzeitAktiv(2) && istSchaltzeitWochentagAktiv(2, dayIndex));
		if (!hatSchaltzeit) {
			continue;
		}

		for (const z of leseAktiveSchaltzeitenFuerTag(tag)) {
			if (z.ms > start.getTime()) {
				return { zeit: new Date(z.ms), nr: z.nr, astro: !!z.astro };
			}
		}
	}
	return null;
}

function formatNaechsteBewaesserung(d) {
	const pad = n => String(n).padStart(2, '0');
	const zeit = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	const datum = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
	return `Nächste Bewässerung ${zeit} ${datum}`;
}

function aktualisiereStatusNaechsteBewaesserung(aktivOverride) {
	const aktiv = typeof aktivOverride === 'boolean' ? aktivOverride : istZeitsteuerungAktiv();
	if (!aktiv) {
		setIntern(DP.status, 'Zeitsteuerung aus');
		setIntern(DP.zeitmodus, 0);
		return;
	}
	if (!hatAktivenBewaesserungstag()) {
		setIntern(DP.status, 'Kein Bewässerungstag gewählt');
		setIntern(DP.zeitmodus, 0);
		return;
	}
	if (!hatAktiveSchaltzeit()) {
		setIntern(DP.status, 'Keine Schaltzeit aktiv');
		setIntern(DP.zeitmodus, 0);
		return;
	}
	const naechste = berechneNaechsteSchaltzeit(Date.now());
	if (!naechste) {
		setIntern(DP.status, 'Keine Schaltzeit geplant');
		setIntern(DP.zeitmodus, 0);
		return;
	}
	setIntern(DP.status, formatNaechsteBewaesserung(naechste.zeit));
	setIntern(DP.zeitmodus, naechste.astro ? 1 : 0);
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

function pruefeZeitschaltuhr() {
	const ein = spiegleZeitsteuerungAusSchleife();
	aktualisiereSchaltzeitAnzeigen();
	aktualisiereStatusNaechsteBewaesserung(ein);
	if (!ein) {
		return;
	}

	const now = new Date();
	const dayIndex = now.getDay();

	let slot = null;
	let nrTreffer = 0;
	if (istSchaltzeitAktiv(1) && istSchaltzeitWochentagAktiv(1, dayIndex)) {
		const z1 = leseSchaltzeitFuerTag(1, now);
		if (now.getHours() === z1.h && now.getMinutes() === z1.min) {
			slot = 'S1';
			nrTreffer = 1;
		}
	}
	if (!slot && istSchaltzeitAktiv(2) && istSchaltzeitWochentagAktiv(2, dayIndex)) {
		const z2 = leseSchaltzeitFuerTag(2, now);
		if (now.getHours() === z2.h && now.getMinutes() === z2.min) {
			slot = 'S2';
			nrTreffer = 2;
		}
	}
	if (!slot) {
		return;
	}

	const pad = n => String(n).padStart(2, '0');
	const merker = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}:${pad(now.getMinutes())}-${slot}`;
	if (merker === zeitschaltuhrZuletzt) {
		return;
	}
	zeitschaltuhrZuletzt = merker;

	markiereZeitschaltuhrAusgeloest(nrTreffer);

	if (startSchleife('timer')) {
		logInfo(`Timer ${slot} → cycle aufsteigend started`);
	} else if (!istSchleifeLaeuft()) {
		logWarn(`Timer ${slot}: cycle not started (no Valve free or Configuration)`);
	} else {
		logInfo(`Timer ${slot}: cycle is already running`);
	}
}

// ─── SCHLEIFEN-STEUERUNG ─────────────────────────────────────────────────────
// Ventile nacheinander; Start über Zeitschaltuhr oder ManuellStart.
// Voraussetzung pro Ventil: config.enabled=true, SchwelleSperre=false.

function leseSchleifeVentilDp(nr) {
	const key = `schleifeVentil${nr}`;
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

function behandleVentilAktiviertWechsel(v, an, quelle) {
	if (!an) {
		const warSchleifeAktuell = istSchleifeLaeuft() && leseSchleifeAktuellesVentilNr() === v.nr;
		sperreSteuerungWennDeaktiviert(v);
		if (warSchleifeAktuell) {
			logInfo(`Loop: Valve ${v.nr} disabled (${quelle}) → skip`);
			plankeNaechstesSchleifenVentil('Aktiviert=false');
		}
	}
}

function syncAlleVentilAktiviertParallel() {
	for (const v of VENTILE) {
		const schleifeId = leseSchleifeVentilDp(v.nr);
		let ziel = true;
		if (existsState(schleifeId)) {
			ziel = alsBool(getVal(schleifeId, true), true);
		} else if (existsState(v.dp.aktiviert)) {
			ziel = alsBool(getVal(v.dp.aktiviert, true), true);
		}
		setzeVentilAktiviertParallel(v, ziel);
	}
	logInfo(`Valve Enabled: loopControl.valve1..${VENTIL_ANZAHL} ↔ config.enabled synchronized`);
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
		if (existsState(v.dp.ausAn)) {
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
	if (schleifeLauf.pauseTimer) {
		clearTimeout(schleifeLauf.pauseTimer);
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

function leseSchleifeAktuellesVentilNr() {
	return parseInt(getVal(DP.schleifeAktuellesVentil, 0), 10) || 0;
}

function istVentilInSchleifeAktiv(nr) {
	return alsBool(getVal(leseSchleifeVentilDp(nr), true), true);
}

function istVentilSchwelleGesperrt(v) {
	return istSchwelleSperreAktiv(v);
}

function leseWiederholungenAktuelDp(v) {
	return parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
}

function istVentilSchleifeErledigt(v) {
	return (
		schleifeLauf.ignoriert &&
		schleifeLauf.ignoriert.has(v.nr) &&
		leseWiederholungenAktuelDp(v) === 0 &&
		istZustandBereit(v)
	);
}

function schleifeVorbereiteManuellStart(liste) {
	for (const v of liste || leseSchleifenVentilListe()) {
		startWiederholungenLauf(v);
		setIntern(v.dp.zustand, ZUSTAND.BEREIT);
		setIntern(v.dp.pause, false);
		schleifeLauf.ignoriert.delete(v.nr);
	}
}

function schleifeUeberspringGrund(v) {
	if (!istVentilInSchleifeAktiv(v.nr) && !schleifeLauf.manuellGestartet) {
		return 'nicht in Schleife';
	}
	if (istVentilInWartung(v)) {
		return 'maintenance';
	}
	if (istVentilWartung(v)) {
		return 'maintenance';
	}
	if (!istVentilFrei(v) && !schleifeLauf.manuellGestartet) {
		return 'Aktiviert=false';
	}
	if (istSchwelleWasserAktiv(v) && v.lauf.wasserGesperrt) {
		return wasserArtVon(v) === 'analog' ? 'Analog Aus' : 'Digital gesperrt';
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
	const liste = leseSchleifenVentilListe();
	if (!liste.length) {
		return true;
	}
	return liste.every(v => {
		if (!istVentilFrei(v) || istVentilSchwelleGesperrt(v) || istVentilWartung(v)) {
			return true;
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

function leseSchleifenVentilListe() {
	const liste = [];
	for (const v of VENTILE) {
		if (!istVentilInSchleifeAktiv(v.nr)) {
			continue;
		}
		liste.push(v);
	}
	return liste;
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

function schleifeStarteAktuellesVentil() {
	if (!schleifeLauf.aktiv || schleifeLauf.stopAngefordert) {
		return;
	}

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
		stopSchleife('alle Ventile der Schleife übersprungen');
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

	setSchleifeAnzeige(`Ventil ${v.nr} läuft`, true, v.nr);

	const ersterSchleifenDurchlauf = schleifeDarfAusAnEinschalten(v);
	if (ersterSchleifenDurchlauf) {
		setVentilAusAnSchalter(v, true, true);
		logInfo(`Loop: Valve ${v.nr} Valve${v.nr}_OffOn=true (only first loop pass)`);
	} else if (schleifeLauf.ausAnEin.has(v.nr)) {
		logInfo(`Loop: Valve ${v.nr} erneuter Pass – Valve${v.nr}_OffOn is not again set`);
	}

	if (alsBool(getVal(v.dp.pause, false), false)) {
		setIntern(v.dp.pause, false);
	}
	if (istVentilAktiv(v)) {
		logInfo(`Loop: Valve ${v.nr} is already running (eigene Logik)`);
		schleifeStarteParallelPartner(v);
		return;
	}
	if (!ersterSchleifenDurchlauf && fortsetzenNachPause(v)) {
		logInfo(`Loop: Valve ${v.nr} resumed (eigene Logik, OffOn unchanged)`);
		schleifeStarteParallelPartner(v);
		return;
	}
	setzeVentil(v, true, 'loopControl');
	schleifeStarteParallelPartner(v);
}

function loescheParallelGruppe() {
	schleifeLauf.parallelVon = 0;
	schleifeLauf.parallelMit = 0;
	schleifeLauf.parallelMitListe = [];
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

function leseAktiveParallelPartnerNrs(v) {
	return leseParallelPartnerNrs(v).filter(nr => schleifeLauf.queue.some(eintrag => eintrag.nr === nr));
}

function ventilInParallelGruppe(nr) {
	const n = parseInt(nr, 10) || 0;
	if (!n || !schleifeLauf.parallelVon) {
		return false;
	}
	if (schleifeLauf.parallelVon === n) {
		return true;
	}
	return (schleifeLauf.parallelMitListe || []).indexOf(n) >= 0;
}

function parallelGruppeNrs() {
	const lead = schleifeLauf.parallelVon || 0;
	if (!lead) {
		return [];
	}
	return [lead].concat(schleifeLauf.parallelMitListe || []);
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
	const nrs = parallelGruppeNrs();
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

function schleifeStarteParallelPartner(v) {
	loescheParallelGruppe();
	if (schleifeLauf.manuellGestartet) {
		return;
	}
	if (!istVentilParallel(v)) {
		return;
	}
	const nrs = leseAktiveParallelPartnerNrs(v);
	if (!nrs.length) {
		logInfo(`parallel operation: Valve ${v.nr} without selected Valves in the current loop queue`);
		return;
	}
	const gestartet = [];
	schleifeLauf.parallelVon = v.nr;
	schleifeLauf.parallelMitListe = [];
	for (let i = 0; i < nrs.length; i++) {
		const partner = findeVentilZuNr(nrs[i]);
		if (!partner) {
			continue;
		}
		if (leseWiederholungenAktuelDp(partner) <= 0) {
			startWiederholungenLauf(partner);
			setIntern(partner.dp.zustand, ZUSTAND.BEREIT);
			setIntern(partner.dp.pause, false);
			schleifeLauf.ignoriert.delete(partner.nr);
		}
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
		loescheParallelGruppe();
		logInfo(`parallel operation: Valve ${v.nr} has no free selected Valve`);
		return;
	}
	logInfo(`parallel operation: Valve ${v.nr} together with Valve ${gestartet.join(', ')}`);
}

function parallelVentilErledigtMarkieren(v) {
	setIntern(v.dp.pause, false);
	setIntern(v.dp.zustand, ZUSTAND.BEREIT);
	schleifeLauf.ignoriert.add(v.nr);
	setVentilAusAnSchalter(v, false, true);
	logInfo(`parallel operation: Valve ${v.nr} erledigt (WiederholungenAktuel=0)`);
}

function behandleParallelGruppeNachZyklus(v) {
	const leadNr = schleifeLauf.parallelVon || 0;
	if (leseWiederholungenAktuelDp(v) <= 0) {
		parallelVentilErledigtMarkieren(v);
	}
	const noch = parallelGruppeLaeuftNoch(v.nr);
	if (noch) {
		setSchleifeAnzeige(`Ventil ${noch.nr} läuft (Parallel)`, true, noch.nr);
		return;
	}
	const leadIdx = schleifeLauf.queue.findIndex(k => k.nr === leadNr);
	loescheParallelGruppe();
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
		logInfo(`Loop: Valve ${v.nr} erledigt (WiederholungenAktuel=0, State=Ready)`);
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
			logInfo('Loop: neue Round');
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
		clearTimeout(schleifeLauf.pauseTimer);
	}
	schleifeLauf.pauseTimer = SKRIPT_TIMEOUT(() => {
		schleifeLauf.pauseTimer = null;
		schleifeStarteAktuellesVentil();
	}, pauseSek * 1000);
}

function stopSchleife(grund) {
	const warAktiv = schleifeLauf.aktiv === true;
	const startGrund = schleifeLauf.startGrund || (schleifeLauf.manuellGestartet ? 'manualStart' : 'timer');
	if (schleifeLauf.pauseTimer) {
		clearTimeout(schleifeLauf.pauseTimer);
		schleifeLauf.pauseTimer = null;
	}
	schleifeLauf.aktiv = false;
	schleifeLauf.stopAngefordert = false;
	schleifeLauf.manuellGestartet = false;
	schleifeLauf.queue = [];
	schleifeLauf.index = 0;
	schleifeLauf.ignoriert = new Set();
	schleifeLauf.ausAnEin = new Set();
	schleifeLauf.startGrund = '';
	loescheParallelGruppe();
	const status = grund === 'manualStop' ? 'Gestoppt' : `Beendet (${grund})`;
	setSchleifeAnzeige(status, false, 0);
	setIntern(DP.schleifeManuellStart, tasterRuhewert(DP.schleifeManuellStart));
	setIntern(DP.schleifeManuellStopp, tasterRuhewert(DP.schleifeManuellStopp));
	setIntern(DP.schleifePauseEin, tasterRuhewert(DP.schleifePauseEin));
	setIntern(DP.schleifePauseAus, tasterRuhewert(DP.schleifePauseAus));
	schleifeLauf.manuellPausiertNr = 0;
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

function startSchleife(grund, startNr) {
	if (schleifeLauf.aktiv) {
		logInfo(`Loop: Start (${grund}) skipped – is already running`);
		return false;
	}

	if (grund === 'manualStart') {
		if (istSchleifenModusEin()) {
			logInfo('Loop: manualStart skipped – loopControl.active=Automatic (on Manual stellen)');
			return false;
		}
	} else if (!istSchleifenModusEin()) {
		logInfo(`Loop: Start (${grund}) skipped – loopControl.active off (only manualStart)`);
		return false;
	}

	schleifeLauf.manuellGestartet = grund === 'manualStart';
	const von = parseInt(startNr, 10) || 0;
	const einzelStart = schleifeLauf.manuellGestartet && von > 0;
	const angefordert = einzelStart ? findeVentilZuNr(von) : null;
	const gewaehlt = leseSchleifenVentilListe();
	let liste = gewaehlt;
	if (einzelStart) {
		const folge = gewaehlt.filter(v => v.nr !== von);
		liste = angefordert
			? [angefordert].concat(
					folge.filter(v => v.nr > von),
					folge.filter(v => v.nr < von),
				)
			: [];
	}
	if (!liste.length) {
		logWarn(`Loop: no Valve selected or requested Valve ${von} unavailable`);
		setSchleifeAnzeige('Kein Ventil in Schleife konfiguriert', false, 0);
		return false;
	}

	if (schleifeLauf.manuellGestartet) {
		schleifeVorbereiteManuellStart(liste);
	}
	if (einzelStart) {
		const startSperre = schleifeUeberspringGrund(angefordert);
		if (startSperre) {
			schleifeLauf.manuellGestartet = false;
			logWarn(`Loop: manual Valve ${von} blocked (${startSperre})`);
			setSchleifeAnzeige('Kein Ventil frei in Schleife', false, 0);
			return false;
		}
	}
	if (!liste.some(v => istVentilFuerSchleifeErlaubt(v))) {
		schleifeLauf.manuellGestartet = false;
		logWarn('Loop: no Valve released (Enabled=true, thresholdLock=false required)');
		setSchleifeAnzeige('Kein Ventil frei in Schleife', false, 0);
		return false;
	}

	const zeitCheck = aktualisiereSchleifenGesamtzeitUeberwachung({ nachrichtErzwingen: true });
	if (zeitCheck.fehler) {
		logWarn(
			`Loop: Start (${grund}) despite total time-Error (${formatSchleifenDauerKurz(zeitCheck.berechnung.gesamtSek)})`,
		);
	}

	schleifeLauf.aktiv = true;
	schleifeLauf.stopAngefordert = false;
	schleifeLauf.queue = liste;
	schleifeLauf.index = 0;
	schleifeLauf.ignoriert = new Set();
	schleifeLauf.ausAnEin = new Set();
	schleifeLauf.startGrund = grund;
	setSchleifeAnzeige(`Start (${grund})`, true, 0);
	logInfo(`Loop started (${grund}) – Valves: ${liste.map(x => x.nr).join(', ')}`);
	sendeBewaesserungStartNachricht(grund, 'Schleife');
	schleifeStarteAktuellesVentil();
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

function schleifePauseAnwenden(pause) {
	const v = schleifeAktivesVentil();
	if (!v) {
		return false;
	}
	if (!istVentilFrei(v)) {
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
		logInfo(`Loop PauseOn → Valve ${v.nr}.control.Pause=true`);
	} else {
		schleifePauseAusschalten(v);
		if (istSchleifeLaeuft()) {
			setSchleifeAnzeige(`Ventil ${v.nr} läuft`, true, v.nr);
		}
		logInfo(`Loop PauseOff → Valve ${v.nr}.control.Pause=false`);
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
	const obj = typeof getObject === 'function' ? getObject(DP.schleifeAktiv) : null;
	const labelFalse = obj?.common?.states?.false;
	const labelTrue = obj?.common?.states?.true;
	if (labelFalse === 'Manuell' && labelTrue === 'Automatik') {
		return;
	}
	const wert = alsBool(getVal(DP.schleifeAktiv, false), false);
	const def = SCHLEIFE_STATES_LIST.find(s => s.id === DP.schleifeAktiv);
	if (!def) {
		return;
	}
	try {
		deleteState(DP.schleifeAktiv);
	} catch (e) {
		logWarn(`deleteState ${DP.schleifeAktiv}: ${e}`);
		return;
	}
	createStateBw(DP.schleifeAktiv, wert, def.common);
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

function berechneSchleifenGesamtzeit() {
	const liste = leseSchleifenVentilListe();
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

let schleifeGesamtzeitFehlerVorher = false;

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

function aktualisiereSchleifenGesamtzeitUeberwachung(optionen) {
	const opts = typeof optionen === 'object' && optionen !== null ? optionen : {};
	const berechnung = berechneSchleifenGesamtzeit();
	const maxSek = leseSchleifenGesamtzeitMaxSek();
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
		clearTimeout(zeitschaltuhrAusgeloestTimer);
		zeitschaltuhrAusgeloestTimer = null;
	}
	setIntern(DP.zsAusgeloest, false);
	aktualisiereStatusNaechsteBewaesserung(!!ein);

	if (!ein && beiAus) {
		behandleAutomatikAus(`${grund} aus`);
		logInfo('loopControl.active=0 – Automatic off, only manualStart');
	} else if (ein) {
		logInfo('loopControl.active=1 – Loop only via Timer');
	}
	aktualisiereSchleifenModusHinweis();
}

const VORGABE_ALLE = `${STEUERUNG_BASE}.preset.allActive`;
const VORGABE_DAUER = `${STEUERUNG_BASE}.preset.wateringDuration`;
const VORGABE_WDH = `${STEUERUNG_BASE}.preset.repetitions`;

function alleVorgabeAn() {
	const wert = getVal(VORGABE_ALLE, false);
	return wert === true || wert === 'true';
}

function verteileVorgabe(feld, min, max) {
	if (!alleVorgabeAn()) {
		return;
	}
	const quelle = feld === 'wateringDuration' ? VORGABE_DAUER : VORGABE_WDH;
	const n = parseInt(getVal(quelle, 0), 10);
	if (!Number.isFinite(n) || n < min) {
		return;
	}
	const wert = Math.min(max, n);
	for (const v of VENTILE) {
		const ziel = `${DP_BASE}.valve${v.nr}.config.${feld}`;
		if (existsState(ziel) && parseInt(getVal(ziel, NaN), 10) !== wert) {
			setState(ziel, wert, true);
		}
	}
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

	on({ id: VENTILE.map(v => leseSchleifeVentilDp(v.nr)), change: 'any' }, obj => {
		if (!istNutzerEingabe(obj) || ventilAktiviertSyncGuard) {
			return;
		}
		const v = findeVentilZuNr(parseInt(String(obj.id || '').replace(/.*valve(\d+)$/, '$1'), 10));
		if (!v) {
			return;
		}
		const an = alsBool(obj.state.val, false);
		const vorher = obj.oldState ? alsBool(obj.oldState.val, !an) : !an;
		if (vorher === an) {
			return;
		}
		setzeVentilAktiviertParallel(v, an);
		behandleVentilAktiviertWechsel(v, an, 'loopControl');
		aktualisiereSchleifenGesamtzeitUeberwachung();
	});

	on(
		{
			id: [DP.schleifePauseZwischenSek, DP.schleifeGesamtzeitMaxMin, DP.schleifeBrunnenpumpePauseSek],
			change: 'ne',
		},
		() => {
			aktualisiereSchleifenGesamtzeitUeberwachung();
		},
	);

	on({ id: `${DP_BASE}.Ventil*.config.wateringDuration`, change: 'ne' }, () => {
		aktualisiereSchleifenGesamtzeitUeberwachung();
	});
	on({ id: `${DP_BASE}.Ventil*.config.repetitions`, change: 'ne' }, () => {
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
	return leseTankKonfigPfad(DP.tankBrunnenpumpeKonfig, TANK_DP_PUMPE);
}

function aktualisiereBrunnenpumpePause() {
	if (!istSchleifeLaeuft()) {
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

let tankTriggerUnten = null;
let tankTriggerOben = null;
let tankTriggerIstwert = null;
let tankTriggerBrunnenpumpe = null;
let tankPfadeCache = { unten: '', oben: '', istwert: '', pumpe: '' };
let tankSchedulerGestartet = false;
let tankPfadHinweisGesendet = new Set();

function tankRundeWert(val) {
	return Math.round(Number(val) || 0);
}

function setzeTankAnzeigeWennGeaendert(id, wert) {
	if (!id || !existsState(id)) {
		return;
	}
	if (getVal(id, null) !== wert) {
		setState(id, wert, true);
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

function behandleTankSensorIstwert(obj) {
	const wertGerundet = tankRundeWert(obj.state.val);
	setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, wertGerundet);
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
	leseTankKonfigPfad(TANK_DP_PFAD_AUSWAHL_ISTWERT, TANK_ISTWERT_SENSOR_DEFAULT);
	leseTankKonfigPfad(DP.tankBrunnenpumpeKonfig, TANK_DP_PUMPE);
}

function logTankPfadHinweis(rolle, pfad) {
	if (!tankPfadHinweisGesendet.has(pfad)) {
		tankPfadHinweisGesendet.add(pfad);
		logInfo(`Tank ${rolle}: Path „${pfad}“ waiting on Onlage – Subscription active`);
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
		if (existsState(pfadIstwert)) {
			setzeTankAnzeigeWennGeaendert(DP.tankAnzIstwert, tankRundeWert(getVal(pfadIstwert, 0)));
		} else {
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
	const pfadIstwert = leseTankWertAktuelPfad();
	const istwert = pfadIstwert && existsState(pfadIstwert) ? tankRundeWert(getVal(pfadIstwert, 0)) : 0;
	const limitUnten = tankRundeWert(getVal(DP.tankAnzUnten, 20));
	const limitOben = tankRundeWert(getVal(DP.tankAnzOben, 90));
	const automatikAktiv = alsBool(getVal(DP.tankManuellPumpe, true), true);
	const pumpePfad = leseBrunnenpumpeAusgang();

	if (!pumpePfad || !existsState(pumpePfad)) {
		return;
	}

	const pumpeAn = alsBool(getVal(pumpePfad, false), false);

	if (!automatikAktiv) {
		if (pumpeAn) {
			setState(pumpePfad, false);
			setzeTankAnzeigeWennGeaendert(DP.tankAnzStatus, 'Reparatur / AUS');
			logWarn('maintenance mode active: Well pump was for repairarbeiten zwangsabgeschaltet.');
		}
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
			logInfo(`Water tank voll (${istwert}% >= ${limitOben}%). Pump automatically STOPPED.`);
			aktualisiereBrunnenpumpePause();
		}
	}
}

function stelleTankHardwareTestDatenpunkteSicher() {
	const liste = [
		{
			id: TANK_ISTWERT_SENSOR_DEFAULT,
			val: 0,
			common: {
				name: 'Tank Istwert (Test)',
				type: 'number',
				role: 'value',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: TANK_DP_PUMPE,
			val: false,
			common: commonSchalter('Brunnenpumpe (Test)', 'Test-Aktor Brunnenpumpe', false),
		},
		{
			id: TANK_DP_UNTEN_TEST,
			val: 20,
			common: {
				name: 'Tank unten (Test)',
				type: 'number',
				role: 'value',
				read: true,
				write: true,
				def: 20,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: TANK_DP_OBEN_TEST,
			val: 90,
			common: {
				name: 'Tank oben (Test)',
				type: 'number',
				role: 'value',
				read: true,
				write: true,
				def: 90,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
	];
	for (let i = 0; i < liste.length; i++) {
		erstelleDatenpunktWennFehlt(liste[i]);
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
		logInfo(ein ? 'Water tank: automatic mode ON' : 'Water tank: maintenance mode (pump OFF)');
		pruefeTankstand();
		aktualisiereBrunnenpumpePause();
	});

	on({ id: DP.tankAnzUnten, change: 'any' }, obj =>
		behandleTankSollAenderung(DP.tankAnzUnten, DP.tankUntenTest, obj),
	);
	on({ id: DP.tankAnzOben, change: 'any' }, obj => behandleTankSollAenderung(DP.tankAnzOben, DP.tankObenTest, obj));

	initialisiereDynamischeTrigger();
	pruefeTankstand();
	aktualisiereBrunnenpumpePause();
	startTankSchedulerBackup();
}

// ─── GARTENPUMPE / NACHTRUHE ─────────────────────────────────────────────────
// Automatik: NachtruheVon–NachtruheBis (z. B. 22:00 Uhr–07:00 Uhr) → Pumpe Aus.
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
		logWarn(`Night quiet-time invalid „${s}“ – verwende ${fb}`);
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
	return alsBool(getVal(DP.gartenNachtruheAktiv, true), true);
}

function istGartenpumpeNachtruheAktiv() {
	if (!istGartenpumpeNachtruheKonfigAktiv()) {
		return false;
	}
	const vonMin = nachtruheZeitZuMinuten(leseNachtruheZeit('gartenNachtruheVon', NACHTRUHE_VON_DEFAULT));
	const bisMin = nachtruheZeitZuMinuten(leseNachtruheZeit('gartenNachtruheBis', NACHTRUHE_BIS_DEFAULT));
	return istInNachtfensterMinuten(new Date(), vonMin, bisMin);
}

function aktualisiereNachtruheAnzeige() {
	const nachtGerade = istGartenpumpeNachtruheAktiv();
	setIntern(DP.gartenAnzNachtruhe, nachtGerade);
	return nachtGerade;
}

function leseGartenpumpeAusgang() {
	return (
		String(getVal(DP.gartenPumpeAusgang, GARTENPUMPE_AUSGANG_DEFAULT) || '').trim() || GARTENPUMPE_AUSGANG_DEFAULT
	);
}

function leseGartenpumpeHardwareZustand() {
	const ausgang = leseGartenpumpeAusgang();
	if (!ausgang || !existsState(ausgang)) {
		return false;
	}
	return alsBool(getVal(ausgang, false), false);
}

function setzeGartenpumpeHardware(an, grund) {
	const ausgang = leseGartenpumpeAusgang();
	const ziel = an === true;
	const vorher = leseGartenpumpeHardwareZustand();
	if (ausgang) {
		setHardware(ausgang, ziel);
	}
	setIntern(DP.gartenAnzPumpe, ziel);
	if (vorher !== ziel) {
		logInfo(`Garden pump: ${ziel ? 'ON' : 'OFF'} (${grund}) → ${ausgang}`);
	}
}

function steuereGartenpumpe(grund) {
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
		return;
	}

	if (gartenpumpeLauf.erzwungenAus) {
		gartenpumpeLauf.erzwungenAus = false;
		logInfo('Garden pump: Night quiet stopped – Pump again On');
	}

	setIntern(DP.gartenAktiv, true);
	setzeGartenpumpeHardware(true, grund || 'Tagbetrieb');
	setIntern(DP.gartenAnzStatus, `Aktiv – Tagbetrieb (${nachtruheZeitfensterText()})`);
}

function migriereNachtruheZeitformat() {
	const zeitDefs = GARTEN_STATES_LIST.filter(s => s.id === DP.gartenNachtruheVon || s.id === DP.gartenNachtruheBis);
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
			val = alsBool(obj.state.val, true);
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
	for (let i = 0; i < VENTILE.length; i++) {
		const hw = leseHardwareZiel(VENTILE[i]);
		if (hw && existsState(hw)) {
			ids.push(hw);
		}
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

function startPumpeVisSteuerungEvents() {
	on({ id: VENTILE.map(v => v.dp.ausgang), change: 'ne' }, () => bindePumpeVisSteuerungQuellen());
	bindePumpeVisSteuerungQuellen();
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
		alsBool(getVal(DP.nachrichtenEmailAktiv, false), false)
	);
}

function formatZeitstempelNachricht(d) {
	const dt = d || new Date();
	const pad = n => String(n).padStart(2, '0');
	return `${pad(dt.getDate())}.${pad(dt.getMonth() + 1)}.${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function leseVentilNachrichtenStatus(v, kontext) {
	if (!istVentilFrei(v)) {
		return { aktiv: false, hinweis: 'gesperrt (deaktiviert)' };
	}
	if (istVentilSchwelleGesperrt(v)) {
		return { aktiv: false, hinweis: 'gesperrt (Schwelle)' };
	}

	if (kontext === 'Schleife') {
		if (!istVentilInSchleifeAktiv(v.nr)) {
			return { aktiv: false, hinweis: 'gesperrt (nicht in Schleife)' };
		}
		const skip = schleifeUeberspringGrund(v);
		if (skip) {
			const kurz = skip
				.replace('SchwelleSperre=true', 'threshold')
				.replace('Aktiviert=false', 'deaktiviert')
				.replace('nicht in Schleife', 'nicht in Schleife');
			return { aktiv: false, hinweis: `gesperrt (${kurz})` };
		}
		return { aktiv: true, hinweis: 'aktiv' };
	}

	if (istVentilPausiert(v) || istVentilAktiv(v)) {
		return { aktiv: false, hinweis: 'gesperrt (läuft/pausiert)' };
	}
	return { aktiv: true, hinweis: 'aktiv' };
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
	return alsBool(getVal(DP.nachrichtenBeiManuell, true), true) || alsBool(getVal(DP.nachrichtenBeiZeit, true), true);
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

function baueBewaesserungNachricht(grund, kontext, typ, einzelVentil) {
	const istEnde = typ === 'Ende';
	const ausloesung = formatAusloesungNachricht(grund, typ);
	const zeilen = [
		istEnde ? 'smart-watering beendet' : 'smart-watering gestartet',
		`Auslösung: ${ausloesung}`,
		`Zeit: ${formatZeitstempelNachricht()}`,
	];
	if (alsBool(getVal(DP.nachrichtenTankstand, true), true)) {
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
	try {
		sendTo(instanz, 'send', payload, nachVersand);
	} catch (e) {
		setIntern(DP.nachrichtenAnzStatus, `Telegram Fehler: ${e}`);
		logWarn(`Notifications: Telegram ${e}`);
	}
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
	try {
		sendTo(instanz, 'send', { text }, nachVersand);
	} catch (e) {
		setIntern(DP.nachrichtenAnzStatus, `WhatsApp Fehler: ${e}`);
		logWarn(`Notifications: WhatsApp ${e}`);
	}
}

function sendeEmailNachricht(text, test) {
	const adresse = String(getVal(DP.nachrichtenEmailAdresse, '') || '').trim();
	if (!adresse) {
		setIntern(DP.nachrichtenAnzStatus, 'E-Mail: keine Adresse eingetragen');
		if (test) {
			logInfo('Notifications: E-Mail Test – please Email_Adresse eintragen');
		} else {
			logWarn('Notifications: E-Mail – no Address konfiguriert');
		}
		return;
	}
	const betreff = test ? 'smart-watering – Testnachricht' : 'smart-watering – Start';
	const nachVersand = (arg1, arg2) => {
		const ergebnis = werteNachrichtenVersandErgebnis('E-Mail', arg1, arg2);
		meldeNachrichtenVersand('E-Mail', adresse, test, ergebnis);
	};
	try {
		sendTo(
			'email',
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
}

function versendeNachrichten(text, test) {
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
	versendeNachrichten(text, false);
	logInfo(`Notifications: watering end (${grund})`);
}

function baueNachrichtenTestText(kanal) {
	return `smart-watering – Testnachricht (${kanal})\n\nDies ist eine Test-Nachricht vom smart-watering-Skript.`;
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
	on({ id: `${DP_BASE}.Ventil*.config.*`, change: 'any' }, obj => {
		const v = findeVentilZuDp(obj.id);
		if (v) {
			behandleVentilKonfigAenderung(v, obj);
		}
	});
}

function startGlobaleVentilRestzeitEvents() {
	on({ id: `${DP_BASE}.Ventil*.control.currentRepetitions`, change: 'any' }, obj => {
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
			v.dp.shwWasserVergleich,
			v.dp.shwWasserZeit,
			v.dp.shwWasserZeitInvertieren,
			v.dp.shwWasserVerzoegerung,
			v.dp.shwWasserVerzoegerungAus,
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

function leseHardwareZiel(v) {
	const hw = String(getVal(v.dp.ausgang, v.zielDefault) || '').trim();
	return hw || v.zielDefault;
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

function istVentilParallel(v) {
	return alsBool(getVal(v.dp.parallel, false), false);
}

function istVentilflushMode(v) {
	return !!(v && v.dp.spuelbetrieb && alsBool(getVal(v.dp.spuelbetrieb, false), false));
}

function spuelEinAusSek(v) {
	const ein = Math.max(0, Number(getVal(v.dp.shwWasserVerzoegerung, 3)) || 0);
	const aus = Math.max(0, Number(getVal(v.dp.shwWasserVerzoegerungAus, 3)) || 0);
	return { ein: ein > 0 ? ein : 3, aus: aus > 0 ? aus : 3 };
}

function stoppeSpuelTakt(v) {
	if (!v || !v.lauf) {
		return;
	}
	if (v.lauf.spuelTimer) {
		clearTimeout(v.lauf.spuelTimer);
		v.lauf.spuelTimer = null;
	}
	v.lauf.spuelPhaseEin = false;
}

function sollSpuelTakt(v) {
	if (!v || !istVentilflushMode(v) || istVentilWartung(v)) {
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
	if (!sollSpuelTakt(v)) {
		stoppeSpuelTakt(v);
		return;
	}
	const dauern = spuelEinAusSek(v);
	const einPhase = !v.lauf.spuelPhaseEin;
	v.lauf.spuelPhaseEin = einPhase;
	setHardware(leseHardwareZiel(v), einPhase ? ZIEL_WERT_EIN : ZIEL_WERT_AUS);
	if (v.lauf.spuelTimer) {
		clearTimeout(v.lauf.spuelTimer);
	}
	v.lauf.spuelTimer = SKRIPT_TIMEOUT(
		() => {
			v.lauf.spuelTimer = null;
			planeSpuelTakt(v);
		},
		Math.max(0.2, einPhase ? dauern.ein : dauern.aus) * 1000,
	);
}

function aktualisiereSpuelTakt(v) {
	if (sollSpuelTakt(v)) {
		if (!v.lauf.spuelTimer) {
			v.lauf.spuelPhaseEin = false;
			planeSpuelTakt(v);
		}
	} else {
		stoppeSpuelTakt(v);
	}
}

function istVentilPausiert(v) {
	return getVal(v.dp.pause, false) === true;
}

function istZustandPause(v) {
	return parseInt(getVal(v.dp.zustand, ZUSTAND.BEREIT), 10) === ZUSTAND.PAUSE;
}

function istZustandBereit(v) {
	return parseInt(getVal(v.dp.zustand, ZUSTAND.BEREIT), 10) === ZUSTAND.BEREIT;
}

function pruefeLaufBeendet(v) {
	const wieder = parseInt(getVal(v.dp.wiederholungenAktuel, 0), 10) || 0;
	if (wieder === 0 && istZustandPause(v)) {
		if (istSchleifeLaeuft() && schleifeLauf.ausAnEin.has(v.nr) && !schleifeLauf.ignoriert.has(v.nr)) {
			return;
		}
		setVentilAusAnSchalter(v, false, true);
		setIntern(v.dp.pause, false);
		logInfo(`Valve ${v.nr}: WiederholungenAktuel=0 + State=Pause → Off/On=false, Pause=false`);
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
	const w = parseInt(getVal(v.dp.wiederholungen, KONFIG_WIEDERHOLUNGEN_DEFAULT), 10);
	return Math.max(1, Math.min(99, isNaN(w) ? KONFIG_WIEDERHOLUNGEN_DEFAULT : w));
}

function leseBewaesserungsdauerMin(v) {
	const d = parseInt(getVal(v.dp.dauer, KONFIG_DAUER_DEFAULT), 10);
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
		clearTimeout(l.endeTimer);
		l.endeTimer = null;
	}
	if (l.restzeitTicker) {
		clearInterval(l.restzeitTicker);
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
	l.restzeitTicker = SKRIPT_INTERVAL(() => tickRestzeiten(v), 1000);
}

function starteCountdown(v, grund) {
	const l = v.lauf;
	if (l.endeTimer) {
		clearTimeout(l.endeTimer);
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
	l.endeTimer = SKRIPT_TIMEOUT(() => ventilZyklusBeendet(v, `Timer (${dauerSek} s, ${grund})`), zyklusMs);
	logInfo(`Valve ${v.nr}: Countdown ${dauerSek} s (${dauerMin} min, ${grund})`);
}

function stoppeZyklusCountdown(v) {
	const l = v.lauf;
	if (l.endeTimer) {
		clearTimeout(l.endeTimer);
		l.endeTimer = null;
	}
	l.laufEndeMs = 0;
}

function stoppeCountdown(v) {
	stoppeLaufTimerOhneReset(v);
	loescheLaufzustand(v);
}

function fortsetzenNachPause(v) {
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
		logInfo(`Valve ${v.nr} resumed – Summen-Countdown (${getVal(v.dp.restzeitAnzeige)} s)`);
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
		leseWetterdatenVal(`${WETTERDATEN_KONFIG}.weatherProvider`, WETTER_ANBIETER_DEFAULT) || WETTER_ANBIETER_DEFAULT,
	).trim();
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
			key === 'open-meteo-weather.0' && istGueltigerOpenMeteoOrt(konfig?.OpenMeteoOrt)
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
	const ortName = String(ort || OPEN_METEO_ORT_DEFAULT).trim() || OPEN_METEO_ORT_DEFAULT;
	if (anbieter === 'open-meteo-weather.0') {
		return {
			Standort: `open-meteo-weather.0.${ortName}`,
			Niederschlag_Heute: `open-meteo-weather.0.${ortName}.weather.current.precipitation`,
			Niederschlag_Morgen: `open-meteo-weather.0.${ortName}.weather.forecast.day1.precipitation_sum`,
			Temperatur: `open-meteo-weather.0.${ortName}.weather.current.temperature_2m`,
			Luftfeuchtigkeit: `open-meteo-weather.0.${ortName}.weather.current.relative_humidity_2m`,
		};
	}
	if (anbieter === 'daswetter.0') {
		return {
			Standort: 'daswetter.0.NextHours.Location',
			Niederschlag_Heute: 'daswetter.0.NextHours.Rain',
			Niederschlag_Morgen: 'daswetter.0.Forecast.Day2.Rain',
			Temperatur: 'daswetter.0.NextHours.Temperature',
			Luftfeuchtigkeit: 'daswetter.0.NextHours.Humidity',
		};
	}
	if (anbieter === 'weatherunderground.0') {
		return {
			Standort: 'weatherunderground.0.forecast.current.displayLocationFull',
			Niederschlag_Heute: 'weatherunderground.0.forecast.current.precipitationDay',
			Niederschlag_Morgen: 'weatherunderground.0.forecast.1d.precipitationAllDay',
			Temperatur: 'weatherunderground.0.forecast.current.temp',
			Luftfeuchtigkeit: 'weatherunderground.0.forecast.current.relativeHumidity',
		};
	}
	if (anbieter === 'Eigene Daten') {
		return {
			Standort: '',
			Niederschlag_Heute: '',
			Niederschlag_Morgen: '',
			Temperatur: '',
			Luftfeuchtigkeit: '',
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
			logInfo(`Weather Underground Source path ${typ}: ${altPfad} → ${neu}`);
		}
	}
}

function autoPfadeBefuellen() {
	const anbieter = leseWetterAnbieter();
	if (!anbieter || anbieter === 'Eigene Daten') {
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
		logWarn(`openMeteoLocation invalid „${val}“ – verwende „${fallback}“`);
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
		clearTimeout(wetterdatenSyncTimer);
	}
	wetterdatenSyncTimer = SKRIPT_TIMEOUT(
		() => {
			wetterdatenSyncTimer = null;
			bindeWetterdatenQuellen();
			syncWetterdaten();
			for (const v of VENTILE) {
				startFeuchtigkeitSensor(v);
				startTemperaturSensor(v);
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
		if (!existsState(quellId)) {
			logWarn(`Weather data-Source still not present – Subscription active: ${quellId}`);
		}
	}
	if (ids.length) {
		logInfo(`Weather data-Quellen verbunden: ${ids.join(', ')}`);
	}
}

function syncWetterdatenTyp(typ) {
	const quellPfad = leseWetterdatenQuellpfad(typ);
	const zielId = `${WETTERDATEN_MESSWERTE}.${typ}`;

	if (!quellPfad) {
		setIntern(zielId, 'Keine Daten');
		return;
	}

	if (typ === 'location') {
		setIntern(zielId, leseStandortAnzeige(quellPfad));
		return;
	}

	if (existsState(quellPfad)) {
		const stateObj = getState(quellPfad);
		if (stateObj && stateObj.val !== null && stateObj.val !== undefined && stateObj.val !== '') {
			setIntern(zielId, stateObj.val);
			return;
		}
		setIntern(zielId, 'Keine Daten');
		return;
	}

	setIntern(zielId, 'Keine Daten');
	logWarn(`Weather data ${typ}: Source not found: ${quellPfad}`);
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
	const richtungOben = parseVergleichObereSchwelle(
		leseWetterdatenVal(`${WETTERDATEN_SCHWELLE}.comparison`, true),
		true,
	);

	const liveFeuchte = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.humidity`, ''));
	const liveTemp = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.temperature`, ''));
	const liveRegenHeute = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.rainToday`, ''));
	const liveRegenMorgen = parseFloat(leseWetterdatenVal(`${WETTERDATEN_MESSWERTE}.rainTomorrow`, ''));

	let fUeberschritten = false;
	let tUeberschritten = false;
	let rHeuteUeberschritten = false;
	let rMorgenUeberschritten = false;

	if (fAktiv && !isNaN(liveFeuchte)) {
		fUeberschritten = richtungOben ? liveFeuchte > fSchwellwert : liveFeuchte < fSchwellwert;
	}
	if (tAktiv && !isNaN(liveTemp)) {
		tUeberschritten = richtungOben ? liveTemp > tSchwellwert : liveTemp < tSchwellwert;
	}
	if (rHeuteAktiv && !isNaN(liveRegenHeute)) {
		rHeuteUeberschritten = richtungOben ? liveRegenHeute > rHeuteSchwellwert : liveRegenHeute < rHeuteSchwellwert;
	}
	if (rMorgenAktiv && !isNaN(liveRegenMorgen)) {
		rMorgenUeberschritten = richtungOben
			? liveRegenMorgen > rMorgenSchwellwert
			: liveRegenMorgen < rMorgenSchwellwert;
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
		if (istSchleifeLaeuft() && !schleifeLauf.manuellGestartet) {
			stopSchleifeMitVentilen('Wetterschwelle überschritten');
			schleifeSetzeAlleVentileZurueck('Wetterschwelle überschritten');
		}
		return;
	}

	if (wetterAutomatikSperre.blockiert) {
		setAutomatikSchalterIntern(wetterAutomatikSperre.regelAktivVorher);
		wetterAutomatikSperre.blockiert = false;
		logInfo('Weather threshold OK – loopControl.active/scheduleEnabled again free');
	}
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

	if (leseWetterAnbieter() === 'open-meteo-weather.0') {
		bereinigeOpenMeteoOrtSpeicher();
	}

	on({ id: DP.wetterdatenSchwelleUeberschritten, change: 'any' }, aktualisiereWetterdatenSchwelleSperre);

	const anbieter = leseWetterAnbieter();
	const gespeichert = leseAnbieterSpeicher()[anbieter];

	if (hatGespeicherteAnbieterKonfig(gespeichert)) {
		SKRIPT_TIMEOUT(() => {
			wendeAnbieterKonfig(anbieter, gespeichert);
			planeSyncWetterdaten(300);
		}, 500);
	} else if (!sindAlleWetterQuellpfadeLeer()) {
		speichereAnbieterKonfig(anbieter);
		planeSyncWetterdaten(300);
	} else if (anbieter !== 'Eigene Daten') {
		SKRIPT_TIMEOUT(autoPfadeBefuellen, 500);
	} else {
		planeSyncWetterdaten(300);
	}
	logInfo('Weather data module started');
}

// ─── VENTIL-SENSOREN ─────────────────────────────────────────────────────────

function leseFeuchtigkeitSensorId(v) {
	if (v.nr === 1) {
		const ausWetter = leseWetterdatenQuellpfad('humidity');
		if (ausWetter) {
			return ausWetter;
		}
	}
	return String(getVal(v.dp.feuchtSensor, FEUCHT_SENSOR_DEFAULT) || FEUCHT_SENSOR_DEFAULT).trim();
}

function hatFeuchtigkeitssensor(v) {
	const id = leseFeuchtigkeitSensorId(v);
	return !!(id && existsState(id));
}

function leseTemperaturSensorId(v) {
	if (v.nr === 1) {
		const ausWetter = leseWetterdatenQuellpfad('temperature');
		if (ausWetter) {
			return ausWetter;
		}
	}
	return String(getVal(v.dp.tempSensor, TEMP_SENSOR_DEFAULT) || TEMP_SENSOR_DEFAULT).trim();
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
	for (const v of VENTILE) {
		if (!istVentilFrei(v) || istVentilPausiert(v)) {
			continue;
		}
		if (!hatAktiveSchwellePruefung(v)) {
			continue;
		}
		const ventilErgebnis = aktualisiereSchwellePruefung(v);
		if (istSchwelleSperreAktiv(v) || !ventilErgebnis || istVentilAktiv(v)) {
			continue;
		}
		if (istSchwelleObereGrenze(v)) {
			continue;
		}
		setzeVentil(v, true, 'Schwelle überschritten');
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
		logWarn(`Valve ${v.nr}: Feuchtigkeitssensor not found: ${sensorId}`);
		setIntern(v.dp.feuchtAnzeige, '– %');
		return;
	}
	v.lauf.feuchtigkeitSensorSub = on({ id: sensorId, change: 'any' }, () => {
		aktualisiereFeuchtigkeit(v);
		pruefeSchwelleVentilStarts();
	});
	aktualisiereFeuchtigkeit(v);
	logInfo(`Valve ${v.nr}: Feuchtigkeitssensor verbunden: ${sensorId}`);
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
		logWarn(`Valve ${v.nr}: Temperatursensor not found: ${sensorId}`);
		setIntern(v.dp.externTempAnzeige, '– °C');
		return;
	}
	v.lauf.temperaturSensorSub = on({ id: sensorId, change: 'any' }, () => {
		aktualisiereTemperatur(v);
		pruefeSchwelleVentilStarts();
	});
	aktualisiereTemperatur(v);
	logInfo(`Valve ${v.nr}: Temperatursensor verbunden: ${sensorId}`);
}

function startTemperaturSensor(v) {
	const sensorId = leseTemperaturSensorId(v);
	if (!sensorId) {
		setIntern(v.dp.externTempAnzeige, '– °C');
		return;
	}
	if (!existsState(sensorId)) {
		setIntern(v.dp.externTempAnzeige, '– °C');
		return;
	}
	bindeTemperaturSensor(v);
}

function wasserArtVon(v) {
	return String(getVal(v && v.dp && v.dp.wasserArt, 'tank') || 'tank').trim() === 'analog' ? 'analog' : 'tank';
}

function istSchwelleWasserAktiv(v) {
	return !!(v && v.dp && v.dp.shwWasserAktiv && alsBool(getVal(v.dp.shwWasserAktiv, false), false));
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
	return v.lauf.wasserGesperrt ? 'Gesperrt' : 'Frei für Bewässerung';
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
	if (['1', 'true', 'ein', 'on', 'an'].includes(text)) {
		return true;
	}
	if (['0', 'false', 'aus', 'off'].includes(text)) {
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
		clearTimeout(v.lauf.wasserVerzoegerTimer);
		v.lauf.wasserVerzoegerTimer = null;
	}
}

function wasserVerzoegerungSek(v, gesperrt) {
	const invert = alsBool(getVal(v.dp.shwWasserZeitInvertieren, false), false);
	const zeit = Math.max(0, Number(getVal(v.dp.shwWasserZeit, 0)) || 0);
	return (invert ? !gesperrt : gesperrt) ? zeit : 0;
}

function wasserEinSperrt(v) {
	const text = String(getVal(v.dp.wasserZustand, 'ein') ?? 'ein')
		.trim()
		.toLowerCase();
	return text !== 'aus' && text !== '0' && text !== 'false';
}

function merkeWasserGesperrt(v, gesperrt) {
	const wollen = !!gesperrt;
	if (wollen === !!v.lauf.wasserGesperrt) {
		loescheWasserVerzoegerung(v);
		return;
	}
	if (v.lauf.wasserZielGesperrt !== wollen) {
		if (v.lauf.wasserVerzoegerTimer) {
			clearTimeout(v.lauf.wasserVerzoegerTimer);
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
	if (!v.lauf.wasserZielSeit) {
		v.lauf.wasserZielSeit = Date.now();
	}
	const rest = Math.max(0, sek * 1000 - (Date.now() - v.lauf.wasserZielSeit));
	if (rest <= 0) {
		loescheWasserVerzoegerung(v);
		v.lauf.wasserGesperrt = wollen;
		return;
	}
	if (v.lauf.wasserVerzoegerTimer) {
		clearTimeout(v.lauf.wasserVerzoegerTimer);
	}
	v.lauf.wasserVerzoegerTimer = SKRIPT_TIMEOUT(() => {
		v.lauf.wasserVerzoegerTimer = null;
		aktualisiereWasserSchwelle(v);
	}, rest);
}

let wasserPauseAktiv = false;

function wendeWasserAufSchleife() {
	const aktiv = schleifeAktivesVentil();
	const pause = !!(istSchleifeLaeuft() && aktiv && istSchwelleWasserAktiv(aktiv) && aktiv.lauf.wasserGesperrt);
	if (pause && !wasserPauseAktiv) {
		wasserPauseAktiv = true;
		schleifePauseAnwenden(true);
		steuereGartenpumpe('Wasserschwelle');
	} else if (!pause && wasserPauseAktiv) {
		wasserPauseAktiv = false;
		if (istSchleifeLaeuft()) {
			schleifePauseAnwenden(false);
		}
		steuereGartenpumpe('Wasserschwelle');
	}
}

function steuerePegelPumpe(v) {
	const ausgang = String(getVal(v.dp.pumpeAusgang, '') || '').trim();
	if (!ausgang) {
		return;
	}
	const an = !!(
		alsBool(getVal(v.dp.pumpeSteuern, false), false) &&
		istSchwelleWasserAktiv(v) &&
		v.lauf.wasserGesperrt
	);
	if (v.lauf.pumpeAusgangAn !== an) {
		v.lauf.pumpeAusgangAn = an;
		logInfo(`Valve ${v.nr}: Pump ${an ? 'On, Tank fill' : 'Off'}`);
	}
	setHardware(ausgang, an);
}

function aktualisiereWasserSchwelle(v) {
	if (!v || !v.dp || !v.dp.wasserSensor) {
		return;
	}
	const wert = leseSensorWert(leseWasserSensorId(v));
	const analog = wasserArtVon(v) === 'analog';
	const ein = analog ? analogSchalterEin(wert) : null;
	if (analog) {
		setIntern(v.dp.wasserAnzeige, ein === null ? '–' : ein ? 'Ein' : 'Aus');
	} else {
		setIntern(v.dp.wasserAnzeige, formatWasserAnzeige(wert));
	}
	if (!istSchwelleWasserAktiv(v)) {
		loescheWasserVerzoegerung(v);
		v.lauf.wasserGesperrt = false;
	} else if (analog) {
		if (ein !== null) {
			merkeWasserGesperrt(v, wasserEinSperrt(v) ? !!ein : !ein);
		}
	} else if (wert !== null && wert !== undefined && wert !== '' && Number.isFinite(Number(wert))) {
		loescheWasserVerzoegerung(v);
		const zahl = Number(wert);
		const obenGewaehlt = istSchwelleObereGrenzeId(v, v.dp.shwWasserVergleich);
		const grenze = Number(getVal(obenGewaehlt ? v.dp.shwWasserOben : v.dp.shwWasserUnten, obenGewaehlt ? 90 : 20));
		v.lauf.wasserGesperrt = Number.isFinite(grenze) && zahl < grenze;
		v.lauf.pumpeFuellt = v.lauf.wasserGesperrt;
	}
	setIntern(v.dp.shwWasserLage, wasserLageText(v));
	steuerePegelPumpe(v);
	wendeWasserAufSchleife();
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
}

function startWasserSensor(v) {
	if (v && v.dp && v.dp.wasserSensor) {
		bindeWasserSensor(v);
	}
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
	aktualisiereRestzeitAnzeige(v);
}

function schliesseWartendenAusgang(v) {
	const hw = leseHardwareZiel(v);
	if (v && !istVentilAktiv(v) && hw && existsState(hw)) {
		setHardware(hw, ZIEL_WERT_AUS);
	}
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
			schliesseWartendenAusgang(v);
		}
		return true;
	}
	schleifeVorbereiteManuellStart([v]);
	const sperre = schleifeUeberspringGrund(v);
	if (sperre) {
		return false;
	}
	const aktuell = schleifeLauf.queue[schleifeLauf.index] || schleifeAktivesVentil();
	const alle = schleifeLauf.queue.concat(v).sort((a, b) => a.nr - b.nr);
	const startIndex = aktuell ? alle.findIndex(eintrag => eintrag.nr === aktuell.nr) : 0;
	const offset = startIndex >= 0 ? startIndex : 0;
	schleifeLauf.queue = alle.slice(offset).concat(alle.slice(0, offset));
	schleifeLauf.index = 0;
	setVentilAusAnSchalter(v, true, true);
	schliesseWartendenAusgang(v);
	return true;
}

function behandleVentilAusAnWechsel(v, obj) {
	if (!istNutzerEingabe(obj)) {
		return;
	}
	const quelleId = obj.id;
	const manuellAn = alsBool(obj.state.val, false);
	if (manuellAn && istSchwelleSperreAktiv(v)) {
		setVentilAusAnSchalter(v, false, true);
		logWarn(`Valve ${v.nr}: Off/On blocked – SchwelleSPERRE active.`);
		return;
	}
	if (manuellAn && istSchleifeLaeuft() && schleifeLauf.ausAnEin.has(v.nr) && istVentilAktiv(v)) {
		logWarn(`Valve ${v.nr}: OffOn manual blocked – already in first loop pass set`);
		const aktuell = leseVentilAusAnSchalter(v);
		if (existsState(v.dp.ausAn)) {
			setState(v.dp.ausAn, aktuell, true);
		}
		if (v.nr === 1 && existsState(V1_MANUELL_ALT)) {
			setState(V1_MANUELL_ALT, aktuell, true);
		}
		return;
	}
	if (!istVentilFrei(v) && !(manuellAn && !istSchleifenModusEin())) {
		setVentilAusAnSchalter(v, false, true);
		logWarn(`Valve ${v.nr}: Off/On blocked – disabled (repair).`);
		return;
	}
	const warAn = obj.oldState?.val === true || obj.oldState?.val === 1 || obj.oldState?.val === '1';
	if (!manuellAn && warAn && istVentilPausiert(v)) {
		setVentilAusAnSchalter(v, false, true);
		beendeManuellUndPause(v);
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
	setVentilAusAnSchalter(v, manuellAn, true);
	if (v.nr === 1) {
		if (quelleId === V1_MANUELL_ALT && existsState(v.dp.ausAn)) {
			setState(v.dp.ausAn, manuellAn, true);
		} else if (quelleId === v.dp.ausAn && existsState(V1_MANUELL_ALT)) {
			setState(V1_MANUELL_ALT, manuellAn, true);
		}
	}
	if (manuellAn) {
		if (istSchleifenModusEin()) {
			setVentilAusAnSchalter(v, false, true);
			logWarn(`Valve ${v.nr}: Off/On blocked – automatic loop active.`);
			return;
		}
		if (istSchleifeLaeuft()) {
			if (!erweitereLaufendeManuelleSchleife(v)) {
				setVentilAusAnSchalter(v, false, true);
			}
			return;
		}
		if (!startSchleife('manualStart', v.nr)) {
			setVentilAusAnSchalter(v, false, true);
		}
		return;
	}
	setzeVentil(v, false, `Ventil${v.nr} Aus/An`);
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
	if (!!pause && !istVentilFrei(v)) {
		setIntern(v.dp.pause, false);
		return;
	}
	setIntern(v.dp.pause, !!pause);
}

function ventilPauseAktivieren(v) {
	if (!istVentilAktiv(v)) {
		setIntern(v.dp.zustand, ZUSTAND.PAUSE);
		logInfo(`Valve ${v.nr} POFFE (ready)`);
		return;
	}
	v.lauf.zyklusBeendetLaeuft = false;
	speichereLaufzustand(v);
	stoppeLaufTimerOhneReset(v);
	stoppeSpuelTakt(v);
	const hw = leseHardwareZiel(v);
	if (!setHardware(hw, ZIEL_WERT_AUS)) {
		logWarn(`Valve ${v.nr}: Pause – Output not set (${hw || 'empty'})`);
	}
	setIntern(v.dp.zustand, ZUSTAND.PAUSE);
	logInfo(`Valve ${v.nr} POFFE – Display=${getVal(v.dp.restzeitAnzeige)}, Repetitions=${v.lauf.wiederholungAktuell}`);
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
		clearInterval(l.restzeitTicker);
		l.restzeitTicker = null;
	}
	l.gesamtEndeMs = 0;
	setRestzeitZyklus(v, 0);
	l.wiederholungAktuell = Math.max(0, l.wiederholungAktuell - 1);
	logInfo(`Valve ${v.nr}: Remaining time 0 → WiederholungenAktuel=${l.wiederholungAktuell} (${grund})`);
	setPauseAnzeige(v, true);
	stoppeSpuelTakt(v);
	setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
	l.zyklusRestBeiPause = 0;
	l.pauseGespeichert = false;
	setIntern(v.dp.aktiv, false);
	setIntern(v.dp.zustand, ZUSTAND.PAUSE);
	l.zyklusBeendetLaeuft = false;

	if (istSchleifeLaeuft() && leseSchleifeAktuellesVentilNr() === v.nr) {
		setWiederholungenAktuelSchleife(v, l.wiederholungAktuell);
		behandleSchleifeNachVentilZyklus(v);
		return;
	}

	setWiederholungenAktuel(v, l.wiederholungAktuell);
	if (l.wiederholungAktuell > 0) {
		l.pauseGespeichert = true;
		logInfo(`Valve ${v.nr}: Pause – still ${l.wiederholungAktuell} Repetition(en)`);
		return;
	}
	ventilBeenden(v, grund);
}

function beendeManuellUndPause(v) {
	stoppeCountdown(v);
	stoppeSpuelTakt(v);
	v.lauf.zyklusBeendetLaeuft = false;
	v.lauf.wiederholungAktuell = 0;
	setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
	setIntern(v.dp.aktiv, false);
	setVentilAusAnSchalter(v, false, true);
	setIntern(v.dp.pause, false);
	setIntern(v.dp.zustand, ZUSTAND.BEREIT);
	setRestzeitIdle(v);
	setWiederholungenAktuel(v, 0);
	logInfo(`Valve ${v.nr}: Off/On=false at Pause → Reset`);
}

function ventilBeenden(v, grund) {
	if (istSchleifeLaeuft() && leseSchleifeAktuellesVentilNr() === v.nr && !schleifeLauf.stopAngefordert) {
		const normalEnde =
			grund === 'loopControl' || String(grund).includes('Timer') || String(grund).includes('Countdown');
		const schleifeWeiter =
			grund === 'Deaktiviert' ||
			String(grund).includes('Schleife Aktiviert') ||
			String(grund).includes('Schleife SchwelleSperre');
		const manuellAbbruch = !normalEnde && !schleifeWeiter;
		if (manuellAbbruch) {
			stopSchleifeMitVentilen(`Ventil ${v.nr}: ${grund}`);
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
	setVentilAusAnSchalter(v, false, true);
	logInfo(`Valve ${v.nr} OFF (${grund}) → ${leseHardwareZiel(v)}`);
	if (!schleifeLauf.stopAngefordert && !istSchleifeLaeuft()) {
		const endGrund = v.lauf.startGrund || (istManuellerGrund(v, grund) ? grund : grund);
		sendeBewaesserungEndeNachricht(endGrund, 'Einzel', v);
	}
	v.lauf.startGrund = '';
}

function istManuellerGrund(v, grund) {
	return grund === `Ventil${v.nr} Aus/An` || (v.nr === 1 && grund === 'manualOn');
}

function schliesseAndereVentilAusgaenge(aktivNr, behaltenNrs) {
	const behalten = new Set((behaltenNrs || []).map(nr => parseInt(nr, 10) || 0));
	for (const anderer of VENTILE) {
		if (anderer.nr === aktivNr || behalten.has(anderer.nr)) {
			continue;
		}
		if (istVentilAktiv(anderer)) {
			stoppeCountdown(anderer);
			setIntern(anderer.dp.aktiv, false);
			setIntern(anderer.dp.zustand, ZUSTAND.BEREIT);
		}
		const hw = leseHardwareZiel(anderer);
		if (hw && existsState(hw) && !(istVentilInWartung(anderer) && !istVentilWartung(anderer))) {
			setHardware(hw, ZIEL_WERT_AUS);
		}
	}
}

function setzeVentil(v, ein, grund) {
	const manuellReihe = schleifeLauf.manuellGestartet && (grund === 'loopControl' || grund === 'Parallelbetrieb');
	if (!istVentilFrei(v) && !manuellReihe && !istManuellerGrund(v, grund)) {
		logWarn(`Valve ${v.nr} disabled (repair).`);
		return;
	}
	const an = ein === true;
	if (an && istVentilInWartung(v)) {
		logWarn(`Valve ${v.nr}: ON blocked – maintenance (${grund}).`);
		return;
	}
	if (an && istVentilWartung(v)) {
		logWarn(`Valve ${v.nr}: ON blocked – maintenance/repair (${grund}).`);
		return;
	}
	if (an && istSchwelleWasserAktiv(v) && v.lauf.wasserGesperrt) {
		logWarn(`Valve ${v.nr}: ON blocked – water threshold active (${grund}).`);
		return;
	}
	if (an && istSchwelleSperreAktiv(v)) {
		logWarn(`Valve ${v.nr}: ON blocked – SchwelleSPERRE active (${grund}).`);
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
	if (istVentilAktiv(v)) {
		return;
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
	schliesseAndereVentilAusgaenge(v.nr, gemeinsamOffen);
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
	setPauseAnzeige(v, false);
	starteRestzeitTicker(v);
	setIntern(v.dp.aktiv, true);
	setzeZustandBewaesserung(v);
	starteCountdown(v, grund);
	if (!existsState(hw)) {
		logWarn(`Valve ${v.nr}: output does not exist: ${hw} – countdown starts anyway`);
	} else {
		setHardware(hw, ZIEL_WERT_EIN);
	}
	if (an && istManuellerGrund(v, grund)) {
		setVentilAusAnSchalter(v, true, true);
	}
	logInfo(`Valve ${v.nr} ON (${grund}) → ${hw}, cycle ${dauerSek} s, Summe ${gesamtSek} s, ${wieder} Repetition(en)`);
	if (istManuellerGrund(v, grund) && !istSchleifeLaeuft()) {
		sendeBewaesserungStartNachricht(grund, 'Einzel');
	}
	if (istVentilflushMode(v)) {
		aktualisiereSpuelTakt(v);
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

function istEinzelSchwelleErfuellt(wert, grenze, obere) {
	if (wert === null || wert === undefined) {
		return false;
	}
	const g = parseFloat(grenze);
	if (isNaN(g)) {
		return false;
	}
	// Obere Schwelle: Wert darüber sperrt. Untere Schwelle: nur ein Wert darunter erlaubt den Start.
	if (obere) {
		return wert > g;
	}
	return wert >= g;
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
		const obere = istSchwelleObereGrenzeId(v, v.dp.shwFeuchtVergleich);
		const grenze = obere ? getVal(v.dp.shwFeuchtWert, 40) : getVal(v.dp.shwFeuchtUnten, 0);
		gesperrt = gesperrt || istEinzelSchwelleErfuellt(feucht, grenze, obere);
	}
	if (tempAktiv) {
		const temp = parseAnzeigeZahl(getVal(v.dp.externTempAnzeige, ''));
		const obere = istSchwelleObereGrenzeId(v, v.dp.shwTempVergleich);
		const grenze = obere ? getVal(v.dp.shwTempWert, 25) : getVal(v.dp.shwTempUnten, 0);
		gesperrt = gesperrt || istEinzelSchwelleErfuellt(temp, grenze, obere);
	}
	return gesperrt;
}

function istWetterSchwelleSperreAktiv() {
	return alsBool(getVal(DP.wetterdatenSchwelleUeberschritten, false), false);
}

/**
 * SchwelleSperre folgt Ueberschritten (V1 zusätzlich Wetter), nicht während laufender Bewässerung.
 *
 * @param v
 */
function berechneVentilSchwelleSperre(v) {
	if (istVentilBewaesserungLaeuft(v)) {
		return false;
	}
	const ventilErgebnis = berechneSchwelleUeberschritten(v);
	if (v.nr === 1) {
		return istWetterSchwelleSperreAktiv() || ventilErgebnis;
	}
	if (!hatAktiveSchwellePruefung(v)) {
		return false;
	}
	return ventilErgebnis;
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
		logInfo(`Valve ${v.nr}: SchwelleSPERRE active – Off/On on Off`);
	}

	if (istVentilAktiv(v)) {
		const inSchleifeAktiv = istSchleifeLaeuft() && leseSchleifeAktuellesVentilNr() === v.nr;
		if (inSchleifeAktiv) {
			ventilBeenden(v, 'Schleife SchwelleSperre');
			logInfo(`Loop: Valve ${v.nr} thresholdLock → stopped, next Valve`);
			plankeNaechstesSchleifenVentil('thresholdLock');
		} else {
			ventilBeenden(v, 'SchwelleSPERRE');
			logInfo(`Valve ${v.nr}: SchwelleSPERRE → OFF (Active=false, Hardware Off)`);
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
		const ueberschrittenAnzeige = v.nr === 1 ? ventilErgebnis || istWetterSchwelleSperreAktiv() : ventilErgebnis;
		setIntern(v.dp.shwUeberschritten, ueberschrittenAnzeige);
		setIntern(v.dp.schwelleSperre, berechneVentilSchwelleSperre(v));
		durchsetzeSchwelleSperre(v);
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

function migriereKonfigDefaults(v) {
	const feucht = String(getVal(v.dp.feuchtSensor, '') || '').trim();
	if (!feucht) {
		setIntern(v.dp.feuchtSensor, FEUCHT_SENSOR_DEFAULT);
		logInfo(`Valve ${v.nr}: FeuchtigkeitSensor → ${FEUCHT_SENSOR_DEFAULT}`);
	}
	const temp = String(getVal(v.dp.tempSensor, '') || '').trim();
	if (!temp) {
		setIntern(v.dp.tempSensor, TEMP_SENSOR_DEFAULT);
		logInfo(`Valve ${v.nr}: Temperatursensor → ${TEMP_SENSOR_DEFAULT}`);
	}
	const aus = String(getVal(v.dp.ausgang, '') || '').trim();
	if (!aus) {
		setIntern(v.dp.ausgang, v.zielDefault);
		logInfo(`Valve ${v.nr}: Valve${v.nr}Output → ${v.zielDefault}`);
	}
}

function migriereVentilAusgang(v) {
	if (!existsState(v.dp.ausgang)) {
		return;
	}
	const aktuell = String(getVal(v.dp.ausgang, '') || '').trim();
	const alteDefaults = ['mqtt.0.valve1.set', 'mqtt.0.valve2.set', 'mqtt.0.valve3.set', 'mqtt.0.valve4.set', ''];
	if (aktuell && !alteDefaults.includes(aktuell) && aktuell !== v.zielDefault) {
		return;
	}
	const quellen = [v.zielDefault];
	if (v.nr === 1) {
		quellen.push(
			'0_userdata.0.Beregnungswerk.valve1.config.HardwareAusgang',
			'0_userdata.0.Bewaesserung.valve1.config.HardwareAusgang',
		);
	}
	for (const q of quellen) {
		if (!q) {
			continue;
		}
		if (q !== v.zielDefault && !existsState(q)) {
			continue;
		}
		setIntern(v.dp.ausgang, q);
		logInfo(`Valve ${v.nr}: Valve${v.nr}Output → ${q}`);
		return;
	}
}

function migriereLetzteBewaesserung(v) {
	if (!existsState(v.dp.letzteBewaesserung)) {
		return;
	}
	const val = getVal(v.dp.letzteBewaesserung, '');
	const n = parseInt(val, 10);
	if (n > 1000000000000) {
		setIntern(v.dp.letzteBewaesserung, formatDatumKurzDe(n));
		logInfo(`Valve ${v.nr}: LetzteBewaesserung migrated → ${getVal(v.dp.letzteBewaesserung)}`);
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
			logInfo(`Weather data-Threshold normalized: ${id} → ${wert}`);
		}
	}
	const vergleichId = `${WETTERDATEN_SCHWELLE}.comparison`;
	if (existsState(vergleichId)) {
		const wert = parseVergleichObereSchwelle(getVal(vergleichId, true), true);
		if (getVal(vergleichId, true) !== wert) {
			setIntern(vergleichId, wert);
			logInfo(`Weather data-Threshold normalized: ${vergleichId} → ${wert}`);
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
			logInfo(`Valve ${v.nr} Threshold normalized: ${id} → ${wert}`);
		}
	}
	if (existsState(v.dp.shwVergleich)) {
		const wert = parseVergleichObereSchwelle(getVal(v.dp.shwVergleich, true), true);
		if (getVal(v.dp.shwVergleich, true) !== wert) {
			setIntern(v.dp.shwVergleich, wert);
			logInfo(
				`Valve ${v.nr} Threshold normalized: ${v.dp.shwVergleich} → ${wert} (${wert ? 'upper' : 'lower'} Threshold)`,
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
		logInfo('Valve 1: Threshold.Active=true → FeuchtigkeitAktiv + TemperaturAktiv on');
	} else {
		setIntern(v.dp.shwFeuchtAktiv, false);
		setIntern(v.dp.shwTempAktiv, false);
		logInfo('Valve 1: Threshold.Active=false → FeuchtigkeitAktiv + TemperaturAktiv off');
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
				logInfo(`Valve 1: Ventil1_OffOn Metadata: ${e}`);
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

	let wert = normalisiereStateId(
		String(getVal(TANK_DP_PFAD_AUSWAHL_ISTWERT, TANK_ISTWERT_SENSOR_DEFAULT) || '').trim(),
	);
	if (!siehtAusWieStateId(wert)) {
		wert = TANK_ISTWERT_SENSOR_DEFAULT;
	}

	const common = {
		name: 'Datenpfad für aktuellen Tank-Istwert',
		desc: TANK_WERT_AKTUEL_BESCHREIBUNG,
		type: 'string',
		role: 'text',
		read: true,
		write: true,
		def: TANK_ISTWERT_SENSOR_DEFAULT,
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
	/* Metadaten nur über EIGENE_STATES/createState */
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
		[`${ALT_DP_BASE}.control.weatherData.config.sourcePathLocation`, `${WETTERDATEN_KONFIG}.sourcePathLocation`],
		[`${ALT_DP_BASE}.control.weatherData.config.sourcePathRainToday`, `${WETTERDATEN_KONFIG}.sourcePathRainToday`],
		[
			`${ALT_DP_BASE}.control.weatherData.config.sourcePathRainTomorrow`,
			`${WETTERDATEN_KONFIG}.sourcePathRainTomorrow`,
		],
		[
			`${ALT_DP_BASE}.control.weatherData.config.sourcePathTemperature`,
			`${WETTERDATEN_KONFIG}.sourcePathTemperature`,
		],
		[`${ALT_DP_BASE}.control.weatherData.config.sourcePathHumidity`, `${WETTERDATEN_KONFIG}.sourcePathHumidity`],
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
		[`${ALT_DP_BASE}.control.weatherData.threshold.temperatureActive`, `${WETTERDATEN_SCHWELLE}.temperatureActive`],
		[`${ALT_DP_BASE}.control.weatherData.threshold.temperatureValue`, `${WETTERDATEN_SCHWELLE}.temperatureValue`],
		[`${ALT_DP_BASE}.control.weatherData.threshold.rainTodayActive`, `${WETTERDATEN_SCHWELLE}.rainTodayActive`],
		[`${ALT_DP_BASE}.control.weatherData.threshold.rainTodayValue`, `${WETTERDATEN_SCHWELLE}.rainTodayValue`],
		[
			`${ALT_DP_BASE}.control.weatherData.threshold.rainTomorrowActive`,
			`${WETTERDATEN_SCHWELLE}.rainTomorrowActive`,
		],
		[`${ALT_DP_BASE}.control.weatherData.threshold.rainTomorrowValue`, `${WETTERDATEN_SCHWELLE}.rainTomorrowValue`],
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
		logInfo(`Weather data-Threshold migrated: ${alt} → ${neu}`);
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
		`${NACHRICHTEN_KONFIG}.emailAddress`,
		`${NACHRICHTEN_KONFIG}.emailSendTest`,
	];
	const fehlend = [];
	for (let i = 0; i < pflicht.length; i++) {
		if (!existsState(pflicht[i])) {
			fehlend.push(pflicht[i]);
		}
	}
	if (fehlend.length) {
		if (!existsState(`${DP_BASE}.control.Status`)) {
			return false;
		}
		logWarn(`${fehlend.length} Notifications-DPs missing`);
		return false;
	}
	logInfo('Notifications.Config: WhatsApp, Telegram and E-Mail fully created');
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
	pruefeAdapterDatenpunkte();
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

	on({ id: v.dp.wartung, change: 'ne' }, obj => {
		if (!obj?.state) {
			return;
		}
		const an = alsBool(obj.state.val, false);
		if (an) {
			if (istVentilAktiv(v)) {
				ventilBeenden(v, 'maintenance');
				return;
			}
			setHardware(leseHardwareZiel(v), ZIEL_WERT_AUS);
			return;
		}
		schleifeLauf.ignoriert.delete(v.nr);
		if (istSchleifeLaeuft() && !schleifeLauf.stopAngefordert) {
			if (leseWiederholungenAktuelDp(v) <= 0) {
				startWiederholungenLauf(v);
			}
			setIntern(v.dp.zustand, ZUSTAND.BEREIT);
			setIntern(v.dp.pause, false);
			logInfo(`Valve ${v.nr}: maintenance off → again in the laufenden Loop`);
			return;
		}
		logInfo(`Valve ${v.nr}: maintenance off → Steuerung free`);
	});
	on({ id: [v.dp.spuelbetrieb, v.dp.aktiv], change: 'ne' }, () => aktualisiereSpuelTakt(v));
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
		if (ZS_READONLY_DPS.has(id)) {
			return;
		}
		if (obj?.state && obj.state.ack === false) {
			const istZeit = id === DP.zsZeit1 || id === DP.zsZeit2;
			const istOffset = id === DP.zsZeit1AstroOffset || id === DP.zsZeit2AstroOffset;
			const istAstroTyp = id === DP.zsZeit1AstroTyp || id === DP.zsZeit2AstroTyp;
			const istKalender = /\.FeiertagKalender$/.test(id);
			let val = obj.state.val;
			if (istOffset) {
				val = parseInt(obj.state.val, 10) || 0;
			} else if (istKalender) {
				val = String(obj.state.val == null ? '' : obj.state.val).trim();
			} else if (!istZeit && !istAstroTyp) {
				val = alsBool(obj.state.val, true);
			}
			if (istZeit) {
				const nr = id === DP.zsZeit1 ? 1 : 2;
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

function registriereEventHandler() {
	startGlobaleVentilKonfigEvents();
	startGlobaleVentilRestzeitEvents();
	startGlobaleSchwelleEvents();
	for (const v of VENTILE) {
		startVentilEvents(v);
		startFeuchtigkeitSensor(v);
		startTemperaturSensor(v);
		startWasserSensor(v);
		startTrigger(v);
	}
	startZeitschaltuhrEvents();
	startSchleifenEvents();
	startGartenpumpeEvents();
	startPumpeVisSteuerungEvents();
	startScheduler();
	aktualisiereSchleifenModusHinweis();
	logInfo('Event-Handler active (Loop, Valves, Timer)');
}

function erzwingeVentilAusgangsSperren() {
	for (const v of VENTILE) {
		const hw = leseHardwareZiel(v);
		if (!hw || !existsState(hw)) {
			continue;
		}
		const wartungDarfOffen = istVentilInWartung(v) && !istVentilWartung(v) && !istGartenpumpeNachtruheAktiv();
		if (istVentilAktiv(v) && !ventilZyklusLaeuft(v) && !wartungDarfOffen) {
			ventilBeenden(v, 'Aktiv ohne Countdown');
			continue;
		}
		if (alsBool(getVal(hw, false), false) && !istVentilAktiv(v) && !ventilZyklusLaeuft(v) && !wartungDarfOffen) {
			setHardware(hw, ZIEL_WERT_AUS);
			logWarn(`Valve ${v.nr}: Output without active Countdown → forced off`);
		}
	}
}

function initScript() {
	try {
		logInfo(`=== smart-watering started (${DP_BASE}) ===`);
		logInfo(`valve count: ${VENTIL_ANZAHL} (Admin events[] / existing valve channels)`);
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
		initNachrichtenSteuerung();
		initWetterdatenSteuerung();

		for (const v of VENTILE) {
			aktualisiereSchwellePruefung(v);
			const sensorId = leseFeuchtigkeitSensorId(v);
			if (!sensorId) {
				logInfo(`Valve ${v.nr}: no humidity sensor; off/on and countdown still work.`);
			} else if (!hatFeuchtigkeitssensor(v)) {
				logInfo(`Valve ${v.nr}: waiting on Feuchtigkeitssensor: ${sensorId}`);
			} else {
				logInfo(`Valve ${v.nr}: Feuchtigkeitssensor active: ${sensorId}`);
			}
			const tempSensorId = leseTemperaturSensorId(v);
			if (!tempSensorId) {
				logInfo(`Valve ${v.nr}: no temperature sensor configured.`);
			} else if (!existsState(tempSensorId)) {
				logInfo(`Valve ${v.nr}: waiting on Temperatursensor: ${tempSensorId}`);
			} else {
				logInfo(`Valve ${v.nr}: Temperatursensor active: ${tempSensorId}`);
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
		pruefeZeitschaltuhr();
		steuereGartenpumpe('Init');
		logInfo(`Astro coordinates: ${leseAstroKoordinatenInfo()}`);
		logInfo(
			`Structure: control.weatherData + loopControl + waterTankControl + gardenPumpControl + notifications + valve1..${VENTIL_ANZAHL}`,
		);
	} catch (err) {
		log(`[smart-watering] Init-Fehler: ${err}`, 'error');
	}
}

if (!adapterDatenpunkteBereit()) {
	logWarn(`Note: ${DP_BASE}.control.Status missing – fordere Adapter on, starte Logik nevertheless`);
	fordereAdapterDatenpunkteAn(() => {});
}
initScript();
SKRIPT_INTERVAL(erzwingeVentilAusgangsSperren, 1000);
