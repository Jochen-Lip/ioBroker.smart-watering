'use strict';

const FARBE = {
	AN: '#4caf50',
	AUS: '#f44336',
	WARN: '#ff9800',
	INFO: '#2196f3',
	NEUTRAL: '#9e9e9e',
};

const WETTER_ANBIETER_DEFAULT = '';
const OPEN_METEO_ORT_DEFAULT = '';
const WETTERDATEN_TYPEN = ['location', 'rainToday', 'rainTomorrow', 'temperature', 'humidity'];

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
const KONFIG_DAUER_DEFAULT = 1;
const KONFIG_WIEDERHOLUNGEN_DEFAULT = 2;
/** Erstinstallation: Tab 1 mit einer Zeile (valve1); weitere valvee per + oder vorhandene DPs */
const VENTIL_ANZAHL = 4;
const VENTIL_ANZAHL_MIN = 1;
const VENTIL_ANZAHL_MAX = 32;
const VENTIL_ANZAHL_DEFAULT = 1;
/** Test-Aktoren unter smart-watering.0.Test – unabhängig von Tab-Zeilen */
const TEST_VENTIL_ANZAHL = 5;
const VENTIL_INSTALL_ROWS = 1;
const SCHALTZEIT_ANZAHL_MAX = 32;
const NACHTRUHE_VON_DEFAULT = '22:00 Uhr';
const NACHTRUHE_BIS_DEFAULT = '07:00 Uhr';
const WHATSAPP_INSTANZ_DEFAULT = '';
const TELEGRAM_INSTANZ_DEFAULT = '';
const WHATSAPP_ADAPTER_NAMEN = ['whatsapp-cmb', 'whatsapp'];
const TELEGRAM_ADAPTER_NAME = 'telegram';

const TANK_WERT_AKTUEL_BESCHREIBUNG =
	'Quell-Datenpunkt für den aktuellen Füllstand. Einrichten: Rechtsklick, dann Wert bearbeiten, State-ID eintragen (ID unter Objekt bearbeiten kopieren).';

/** Nur Migration / Aufräumen alter Installationen – keine aktiven Datenpunkte */
const LEGACY_DP_BASE = '0_userdata.0.Beregnungswerk';
const ALT_DP_BASE = '0_userdata.0.MeineBewaesserung';
const LEGACY_TEST_DP_BASE = '0_userdata.0.DatenPunkte_Bewässerung_(TEST)';
const VERALTETES_DP_BASIS = '0_userdata.0.meinebewaesserung';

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

const ZUSTAND = { PAUSE: 0, BEREIT: 1, BEWAESSERUNG: 2 };

/**
 * Kanal pro Tab-Zeile: control.timer.schedule{N}
 *
 * @param nr
 */
function schaltzeitChannelRel(nr) {
	return `control.timer.schedule${parseInt(nr, 10)}`;
}

/**
 * State unter Schaltzeit-Kanal, z. B. …schedule1.time
 *
 * @param nr
 * @param field
 */
function schaltzeitFieldRel(nr, field) {
	return `${schaltzeitChannelRel(nr)}.${field}`;
}

/**
 * Wochentag unter Schaltzeit-Kanal: …Schaltzeit{N}.TagMo
 *
 * @param nr
 * @param tagSuffix
 */
function schaltzeitTagRel(nr, tagSuffix) {
	return `${schaltzeitChannelRel(nr)}.${tagSuffix}`;
}

/**
 * Legacy: globale Tag-DPs unter Zeitschaltuhr (Migration)
 *
 * @param tagSuffix
 */
function zeitschaltuhrGlobalTagRel(tagSuffix) {
	return `control.timer.${tagSuffix}`;
}

const ZS_TAG_SUFFIX = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

const ZS_TAG_NAMES = {
	monday: 'Montag',
	tuesday: 'Dienstag',
	wednesday: 'Mittwoch',
	thursday: 'Donnerstag',
	friday: 'Freitag',
	saturday: 'Samstag',
	sunday: 'Sonntag',
};

const ZS_TAG_DEFAULTS = {
	monday: true,
	tuesday: true,
	wednesday: true,
	thursday: true,
	friday: true,
	saturday: false,
	sunday: false,
};

const SCHALTZEIT_STATE_FIELDS = [
	'time',
	'active',
	'Astro',
	'astroType',
	'AstroOffset',
	'weekendHoliday',
	'display',
	...ZS_TAG_SUFFIX,
];

const SCHALTZEIT_LEGACY_SUFFIX = {
	time: '',
	active: 'active',
	Astro: 'Astro',
	astroType: 'astroType',
	AstroOffset: 'AstroOffset',
	weekendHoliday: 'weekendHoliday',
	display: 'display',
};

/**
 * Alte flache IDs (Migration): …Schaltzeit1, …Schaltzeit1Aktiv
 *
 * @param nr
 * @param field
 */
function schaltzeitLegacyFlatRel(nr, field) {
	const n = parseInt(nr, 10);
	const suffix = SCHALTZEIT_LEGACY_SUFFIX[field];
	if (suffix === '') {
		return `control.timer.schedule${n}`;
	}
	return `control.timer.schedule${n}${suffix}`;
}

function buildPaths(namespace) {
	const DP_BASE = namespace;
	const STEUERUNG_BASE = `${DP_BASE}.control`;
	const WETTERDATEN_BASE = `${STEUERUNG_BASE}.weatherData`;
	const SCHLEIFE_BASE = `${DP_BASE}.loopControl`;
	const TANK_BASE = `${DP_BASE}.waterTankControl`;
	const GARTEN_BASE = `${DP_BASE}.gardenPumpControl`;
	const NACHRICHTEN_BASE = `${DP_BASE}.notifications`;
	const TEST_BASE = `${DP_BASE}.Test`;

	return {
		DP_BASE,
		STEUERUNG_BASE,
		WETTERDATEN_BASE,
		WETTERDATEN_KONFIG: `${WETTERDATEN_BASE}.config`,
		WETTERDATEN_MESSWERTE: `${WETTERDATEN_BASE}.measurements`,
		WETTERDATEN_SCHWELLE: `${WETTERDATEN_BASE}.threshold`,
		ANBIETER_SPEICHER_ID: `${WETTERDATEN_BASE}.config.providerSelection`,
		SCHLEIFE_BASE,
		TANK_BASE,
		TANK_KONFIG: `${TANK_BASE}.config`,
		TANK_ANZEIGEN: `${TANK_BASE}.displays`,
		TANK_DP_PFAD_AUSWAHL_UNTEN: `${TANK_BASE}.config.tankLowerSwitch`,
		TANK_DP_PFAD_AUSWAHL_OBEN: `${TANK_BASE}.config.tankUpperSwitch`,
		TANK_DP_PFAD_AUSWAHL_ISTWERT: `${TANK_BASE}.config.tankCurrentValue`,
		TANK_DP_BRUNNENPUMPE_KONFIG: `${TANK_BASE}.config.wellPump`,
		TANK_DP_ANZEIGE_UNTEN: `${TANK_BASE}.displays.tankLowerTarget`,
		TANK_DP_ANZEIGE_OBEN: `${TANK_BASE}.displays.tankUpperTarget`,
		TANK_DP_ANZEIGE_ISTWERT: `${TANK_BASE}.displays.tankActualValueDisplay`,
		TANK_DP_MANUELL_PUMPE: `${TANK_BASE}.config.manualPump`,
		TANK_DP_PUMPE: `${TEST_BASE}.wellPump`,
		TANK_DP_UNTEN_TEST: `${TEST_BASE}.tankBottom`,
		TANK_DP_OBEN_TEST: `${TEST_BASE}.tankTop`,
		TANK_ISTWERT_SENSOR_DEFAULT: `${TEST_BASE}.tankActualValue`,
		GARTEN_BASE,
		GARTEN_KONFIG: `${GARTEN_BASE}.config`,
		GARTEN_ANZEIGEN: `${GARTEN_BASE}.displays`,
		GARTENPUMPE_AUSGANG_DEFAULT: `${TEST_BASE}.gardenPump`,
		NACHRICHTEN_BASE,
		NACHRICHTEN_KONFIG: `${NACHRICHTEN_BASE}.config`,
		NACHRICHTEN_ANZEIGEN: `${NACHRICHTEN_BASE}.displays`,
		TEST_BASE,
		FEUCHT_SENSOR_DEFAULT: `${TEST_BASE}.humidity`,
		TEMP_SENSOR_DEFAULT: `${TEST_BASE}.temp`,
		ventilBase: nr => `${DP_BASE}.valve${nr}`,
		ventilZielDefault: nr => `${TEST_BASE}.valve${nr}`,
	};
}

module.exports = {
	FARBE,
	WETTER_ANBIETER_DEFAULT,
	OPEN_METEO_ORT_DEFAULT,
	WETTERDATEN_TYPEN,
	weatherSourcePathSegment,
	KONFIG_DAUER_DEFAULT,
	KONFIG_WIEDERHOLUNGEN_DEFAULT,
	VENTIL_ANZAHL,
	VENTIL_ANZAHL_MIN,
	VENTIL_ANZAHL_MAX,
	VENTIL_ANZAHL_DEFAULT,
	VENTIL_INSTALL_ROWS,
	SCHALTZEIT_ANZAHL_MAX,
	TEST_VENTIL_ANZAHL,
	NACHTRUHE_VON_DEFAULT,
	NACHTRUHE_BIS_DEFAULT,
	WHATSAPP_INSTANZ_DEFAULT,
	TELEGRAM_INSTANZ_DEFAULT,
	WHATSAPP_ADAPTER_NAMEN,
	TELEGRAM_ADAPTER_NAME,
	TANK_WERT_AKTUEL_BESCHREIBUNG,
	LEGACY_DP_BASE,
	ALT_DP_BASE,
	LEGACY_TEST_DP_BASE,
	VERALTETES_DP_BASIS,
	ASTRO_TYP_STATES,
	ZUSTAND,
	buildPaths,
	schaltzeitChannelRel,
	schaltzeitFieldRel,
	schaltzeitLegacyFlatRel,
	schaltzeitTagRel,
	zeitschaltuhrGlobalTagRel,
	SCHALTZEIT_STATE_FIELDS,
	SCHALTZEIT_LEGACY_SUFFIX,
	ZS_TAG_SUFFIX,
	ZS_TAG_NAMES,
	ZS_TAG_DEFAULTS,
};
