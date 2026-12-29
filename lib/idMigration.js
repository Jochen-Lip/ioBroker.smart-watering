'use strict';

/**
 * Canonical English object IDs. Keep this table for upgrades from versions
 * which created German object IDs. Native configuration keys are not affected.
 */
const LEGACY_ID_SEGMENTS = {
	Aktiv: 'active',
	Aktiviert: 'enabled',
	AktuellesVentil: 'currentValve',
	AlleAktiv: 'allActive',
	AnbieterSpeicher: 'providerSelection',
	Anzeige: 'display',
	Anzeigen: 'displays',
	Anzeige_Aktuell: 'showCurrent',
	Anzeige_Astro: 'showAstro',
	Anzeige_Dauer: 'showDuration',
	Anzeige_Frei: 'showCustom',
	Anzeige_Frei_Aktiv: 'showCustomActive',
	Anzeige_Naechster: 'showNext',
	Anzeige_Pause: 'showPause',
	Anzeige_Pumpe: 'showPump',
	Anzeige_Schaltzeit: 'showSchedule',
	Anzeige_Start: 'showStart',
	Anzeige_Stopp: 'showStop',
	Anzeige_Tank: 'showTank',
	Anzeige_Tankanzeige: 'showTankDisplay',
	Anzeige_Uhrzeit: 'showTime',
	Anzeige_Ventil: 'showValve',
	Anzeige_Ventile: 'showValves',
	Anzeige_Wartung: 'showMaintenance',
	Anzeige_Wiederholungen: 'showRepetitions',
	AstroTyp: 'astroType',
	BeiManuell: 'onManual',
	BeiZeitgesteuert: 'onScheduled',
	Bewaesserungsdauer: 'wateringDuration',
	Bis: 'to',
	Brunnenpumpe: 'wellPump',
	BrunnenpumpePauseSek: 'wellPumpPauseSec',
	BrunnenpumpeSymbol: 'wellPumpSymbol',
	Direkt: 'direct',
	Email_Adresse: 'emailAddress',
	Email_Aktiv: 'emailActive',
	Email_Instanz: 'emailInstance',
	Email_InstanzenVerfuegbar: 'emailInstancesAvailable',
	Email_TestSenden: 'emailSendTest',
	ExternTempAnzeige: 'externalTemperatureDisplay',
	FeiertagKalender: 'holidayCalendar',
	FeuchtigkeitAktiv: 'humidityActive',
	FeuchtigkeitAnzeige: 'humidityDisplay',
	FeuchtigkeitSensor: 'humiditySensor',
	FeuchtigkeitUnten: 'humidityLower',
	FeuchtigkeitVergleich: 'humidityComparison',
	FeuchtigkeitWert: 'humidityValue',
	Gartenpumpe: 'gardenPump',
	GartenpumpeAusgang: 'gardenPumpOutput',
	GartenpumpeSteuerung: 'gardenPumpControl',
	GesamtzeitAnzeige: 'totalTimeDisplay',
	GesamtzeitFehler: 'totalTimeError',
	GesamtzeitMaxMin: 'totalTimeMaxMin',
	GesamtzeitSek: 'totalTimeSec',
	Historie: 'history',
	InWartung: 'underMaintenance',
	Konfig: 'config',
	Laeuft: 'running',
	LetzteBewaesserung: 'lastWatering',
	LetzteNachricht: 'lastMessage',
	LetzterVersand: 'lastSent',
	Luftfeuchtigkeit: 'humidity',
	ManuellPumpe: 'manualPump',
	ManuellStart: 'manualStart',
	ManuellStopp: 'manualStop',
	Messwerte: 'measurements',
	Nachrichten: 'notifications',
	NachtruheAktiv: 'nightQuietActive',
	NachtruheBis: 'nightQuietUntil',
	NachtruheGeradeAktiv: 'nightQuietCurrentlyActive',
	NachtruheVon: 'nightQuietFrom',
	NiederschlagHeuteAktiv: 'rainTodayActive',
	NiederschlagHeuteVergleich: 'rainTodayComparison',
	NiederschlagHeuteWert: 'rainTodayValue',
	NiederschlagMorgenAktiv: 'rainTomorrowActive',
	NiederschlagMorgenVergleich: 'rainTomorrowComparison',
	NiederschlagMorgenWert: 'rainTomorrowValue',
	Niederschlag_Heute: 'rainToday',
	Niederschlag_Morgen: 'rainTomorrow',
	NurFehler: 'errorsOnly',
	OpenMeteoOrt: 'openMeteoLocation',
	ParallelPumpen: 'parallelPumps',
	ParallelVentile: 'parallelValves',
	PauseAus: 'pauseOff',
	PauseEin: 'pauseOn',
	PauseZwischenSek: 'pauseBetweenSec',
	PauseZwischenSek_Hinweis: 'pauseBetweenSecHint',
	PumpeAusgang: 'pumpOutput',
	PumpeSteuern: 'controlPump',
	PumpeVisSteuerung: 'pumpVisControl',
	Pumpen: 'pumps',
	Pushover_Aktiv: 'pushoverActive',
	Pushover_Instanz: 'pushoverInstance',
	Pushover_InstanzenVerfuegbar: 'pushoverInstancesAvailable',
	Pushover_TestSenden: 'pushoverSendTest',
	Quellpfad_Luftfeuchtigkeit: 'sourcePathHumidity',
	Quellpfad_Niederschlag_Heute: 'sourcePathRainToday',
	Quellpfad_Niederschlag_Morgen: 'sourcePathRainTomorrow',
	Quellpfad_Standort: 'sourcePathLocation',
	Quellpfad_Temperatur: 'sourcePathTemperature',
	Quellpfad_location: 'sourcePathLocation',
	Quellpfad_rainToday: 'sourcePathRainToday',
	Quellpfad_rainTomorrow: 'sourcePathRainTomorrow',
	Quellpfad_temperature: 'sourcePathTemperature',
	Quellpfad_humidity: 'sourcePathHumidity',
	RegelAktiv: 'scheduleEnabled',
	Restzeit: 'remainingTime',
	RestzeitAnzeige: 'remainingTimeDisplay',
	Saison: 'season',
	SchleifenSteuerung: 'loopControl',
	Schwelle: 'threshold',
	SchwelleSperre: 'thresholdLock',
	Sektionen: 'sections',
	Sollsekunden: 'targetSeconds',
	Sommer: 'summer',
	SommerBis: 'summerUntil',
	SommerVon: 'summerFrom',
	Sonnenaufgang: 'sunrise',
	Sonnenuntergang: 'sunset',
	Standort: 'location',
	Steuerung: 'control',
	Stil: 'style',
	Still: 'silent',
	TagMo: 'monday',
	TagDi: 'tuesday',
	TagMi: 'wednesday',
	TagDo: 'thursday',
	TagFr: 'friday',
	TagSa: 'saturday',
	TagSo: 'sunday',
	'Tank-unten': 'tankBottom',
	'tank-oben': 'tankTop',
	TankIstwert: 'tankActualValue',
	TankIstwert_Anzeige: 'tankActualValueDisplay',
	Tank_Obene_Schalter: 'tankUpperSwitch',
	Tank_Untere_Schalter: 'tankLowerSwitch',
	Tank_Wert_Aktuel: 'tankCurrentValue',
	Tank_oben_Soll: 'tankUpperTarget',
	Tank_unten_Soll: 'tankLowerTarget',
	Tankstand_Aktuell: 'currentTankLevel',
	Tankstand_InNachricht: 'tankLevelInMessage',
	Telegram_Aktiv: 'telegramActive',
	Telegram_AuthInfo: 'telegramAuthInfo',
	Telegram_ChatId: 'telegramChatId',
	Telegram_Instanz: 'telegramInstance',
	Telegram_InstanzenVerfuegbar: 'telegramInstancesAvailable',
	Telegram_TestSenden: 'telegramSendTest',
	Telegram_User: 'telegramUser',
	VentilAnzahl: 'valveCount',
	Temperatur: 'temperature',
	TemperaturAktiv: 'temperatureActive',
	TemperaturUnten: 'temperatureLower',
	TemperaturVergleich: 'temperatureComparison',
	TemperaturWert: 'temperatureValue',
	Temperatursensor: 'temperatureSensor',
	Ueberschritten: 'exceeded',
	Ventil: 'valve',
	Ventile: 'valves',
	Schaltzeiten: 'schedules',
	Vergleich: 'comparison',
	Von: 'from',
	Vorgabe: 'preset',
	WartenSekunden: 'waitSeconds',
	Wartung: 'maintenance',
	WasserAktiv: 'waterActive',
	WasserZustand: 'waterState',
	WasserZeit: 'waterTime',
	WasserZeitInvertieren: 'invertWaterTime',
	Spuelbetrieb: 'flushMode',
	ManuellEin: 'manualOn',
	ManuellAus: 'manualOff',
	startGesperrt: 'startBlocked',
	WasserAnzeige: 'waterDisplay',
	WasserArt: 'waterType',
	WasserLage: 'waterPosition',
	WasserOben: 'waterUpper',
	WasserSensor: 'waterSensor',
	WasserUnten: 'waterLower',
	WasserVergleich: 'waterComparison',
	WasserVerzoegerung: 'waterDelay',
	WasserVerzoegerungAus: 'waterDelayOff',
	WassertankSteuerung: 'waterTankControl',
	WeFeiertag: 'weekendHoliday',
	Wetter_Anbieter: 'weatherProvider',
	Wetterdaten: 'weatherData',
	WhatsApp_Aktiv: 'whatsAppActive',
	WhatsApp_Instanz: 'whatsAppInstance',
	WhatsApp_InstanzenVerfuegbar: 'whatsAppInstancesAvailable',
	WhatsApp_TestSenden: 'whatsAppSendTest',
	Wiederholungen: 'repetitions',
	WiederholungenAktuel: 'currentRepetitions',
	WinterBis: 'winterUntil',
	WinterVon: 'winterFrom',
	Zeit: 'time',
	Zeitmodus: 'timeMode',
	Zeitschaltuhr: 'timer',
	ZeitschaltuhrAusgeloest: 'timerTriggered',
	ZeitschaltuhrLetzteAusloesung: 'timerLastTrigger',
	Zustand: 'state',
	luft: 'humidity',
};

Object.assign(LEGACY_ID_SEGMENTS, {
	Art: 'type',
	Name: 'name',
	Ausgang: 'output',
	TankAktiv: 'tankActive',
	TankSensor: 'tankSensor',
	TankSchwelle: 'tankThreshold',
	TankVergleich: 'tankComparison',
	TankSchwelleUnten: 'tankLowerThreshold',
	TankSchwelleOben: 'tankUpperThreshold',
	SchalterAktiv: 'switchActive',
	SchalterSensor: 'switchSensor',
	FlussAktiv: 'flowActive',
	FlussSensor: 'flowSensor',
	FlussMindest: 'minimumFlow',
	TimerAktiv: 'timerActive',
	TimerMinuten: 'timerMinutes',
	TimerSekunden: 'timerSeconds',
	EinschaltAktiv: 'switchOnDelayActive',
	EinschaltMinuten: 'switchOnDelayMinutes',
	EinschaltSekunden: 'switchOnDelaySeconds',
	AusschaltAktiv: 'switchOffDelayActive',
	AusschaltMinuten: 'switchOffDelayMinutes',
	AusschaltSekunden: 'switchOffDelaySeconds',
	ErholSekunden: 'recoverySeconds',
	TankPauseSchleife: 'pauseLoopForTank',
	Invertieren: 'inverted',
	Reparatur: 'repair',
	Parallel: 'parallel',
	ParallelPumpen: 'parallelPumps',
	Ventilgesteuert: 'valveControlled',
	Sicherheit: 'safety',
	SicherheitSensor: 'safetySensor',
	SicherheitVerzoegerung: 'safetyOnDelay',
	SicherheitVerzoegerungAus: 'safetyOffDelay',
	BeiWartung: 'onMaintenance',
	BeiSchleife: 'onLoop',
	Druckschalter: 'pressureSwitch',
	AnzeigeOid: 'displayObjectId',
	Bild: 'image',
	BildMitPegel: 'imageWithLevel',
	DarstellungAktiv: 'displayActive',
	PauseSchleife: 'pauseLoop',
	PumpeSteuern: 'controlPump',
	PumpeAusgang: 'pumpOutput',
	Pumpen: 'pumps',
	BildLeer: 'imageEmpty',
	BildVoll: 'imageFull',
	BildSchnitt: 'imageClip',
	Fuellstand: 'level',
	Pause: 'pause',
	Status: 'status',
	HardwareAusgang: 'hardwareOutput',
});

// Used for numbered and compound IDs which are not separate dump segments.
const LEGACY_ID_PARTS = {
	Schaltzeit: 'schedule',
	Ventil: 'valve',
	Pumpe: 'pump',
	Ausgang: 'output',
	Aktiv: 'active',
	Anzeige: 'display',
	Nachricht: 'message',
	Dauer: 'duration',
	Wert: 'value',
	Werte: 'values',
	Unter: 'lower',
	Oben: 'upper',
};

function migrateSegment(segment) {
	const flatSchedule = segment.match(/^Schaltzeit(\d+)$/);
	if (flatSchedule) {
		return `schedule${flatSchedule[1]}.time`;
	}
	if (Object.prototype.hasOwnProperty.call(LEGACY_ID_SEGMENTS, segment)) {
		return LEGACY_ID_SEGMENTS[segment];
	}
	let match = segment.match(/^Ventil(\d+)Ausgang$/);
	if (match) {
		return `valve${match[1]}Output`;
	}
	match = segment.match(/^Ventil(\d+)_AusAn$/);
	if (match) {
		return `valve${match[1]}OffOn`;
	}
	match = segment.match(/^Schaltzeit(\d+)(Aktiv|Astro|AstroTyp|AstroOffset|WeFeiertag|Anzeige)$/);
	if (match) {
		const suffix = {
			Aktiv: 'active',
			Astro: 'Astro',
			AstroTyp: 'astroType',
			AstroOffset: 'AstroOffset',
			WeFeiertag: 'weekendHoliday',
			Anzeige: 'display',
		}[match[2]];
		return `schedule${match[1]}.${suffix}`;
	}
	match = segment.match(/^Anzeige_Ventil(\d+)$/);
	if (match) {
		return `showValve${match[1]}`;
	}
	let result = segment;
	for (const [legacy, english] of Object.entries(LEGACY_ID_PARTS)) {
		result = result.split(legacy).join(english);
	}
	const anzeigeVentil = result.match(/^display_valve(\d+)$/);
	if (anzeigeVentil) {
		return `showValve${anzeigeVentil[1]}`;
	}
	const ventilAusAn = result.match(/^valve(\d+)_AusAn$/);
	if (ventilAusAn) {
		return `valve${ventilAusAn[1]}OffOn`;
	}
	return result;
}

function migrateId(id, objectType) {
	return String(id || '')
		.split('.')
		.map((segment, index, segments) => {
			const channel = segment.match(/^Schaltzeit(\d+)$/);
			if (channel && (index < segments.length - 1 || (objectType && objectType !== 'state'))) {
				return `schedule${channel[1]}`;
			}
			return migrateSegment(segment);
		})
		.join('.');
}

function hasCustomConfiguration(obj) {
	return !!(obj && obj.common && obj.common.custom && Object.keys(obj.common.custom).length);
}

/**
 * Protect user-managed logging/history links, not adapter-owned UI metadata.
 *
 * @param obj
 */
function hasProtectedCustomConfiguration(obj) {
	const custom = obj && obj.common && obj.common.custom;
	return !!(custom && Object.keys(custom).some(key => key !== 'materialize'));
}

function shouldRestoreLegacyState(oldState, targetState, targetObject) {
	if (!targetState) {
		return true;
	}
	if (JSON.stringify(oldState.val) === JSON.stringify(targetState.val)) {
		return false;
	}
	// A previous interrupted migration may have created the canonical object
	// with its factory default while the real setting still exists at the old
	// ID. In that specific case the legacy value is the recoverable user data.
	if (
		targetObject?.common &&
		Object.prototype.hasOwnProperty.call(targetObject.common, 'def') &&
		JSON.stringify(targetState.val) === JSON.stringify(targetObject.common.def)
	) {
		return true;
	}
	// Ein vorhandener kanonischer Wert ist die gespeicherte Konfiguration. Ein
	// spaeter von einer alten Admin-Seite neu erzeugter Legacy-State darf ihn
	// nicht allein aufgrund des neueren Zeitstempels ueberschreiben.
	return false;
}

/**
 * Move existing objects to canonical English IDs without losing states,
 * logging configuration, ACLs or adapter-specific metadata.
 *
 * @param adapter
 */
async function migrateAdapterObjectIds(adapter) {
	let objects;
	if (typeof adapter.getObjectListAsync === 'function') {
		const list = await adapter.getObjectListAsync({
			startkey: `${adapter.namespace}.`,
			endkey: `${adapter.namespace}.\u9999`,
			include_docs: true,
		});
		const rows = Array.isArray(list) ? list : list?.rows || [];
		objects = {};
		for (const row of rows) {
			const obj = row?.doc || row?.value || row;
			const id = row?.id || obj?._id;
			if (id && obj) {
				objects[id] = obj;
			}
		}
	} else {
		objects = await adapter.getForeignObjectsAsync(`${adapter.namespace}.*`);
	}
	const entries = Object.entries(objects || {})
		.filter(([id]) => id.startsWith(`${adapter.namespace}.`))
		.map(([id, obj]) => ({ id, obj, relative: id.slice(adapter.namespace.length + 1) }))
		.filter(entry => migrateId(entry.relative, entry.obj.type) !== entry.relative)
		.sort((a, b) => a.relative.split('.').length - b.relative.split('.').length);

	let migrated = 0;
	for (const entry of entries) {
		const newRelative = migrateId(entry.relative, entry.obj.type);
		const newId = `${adapter.namespace}.${newRelative}`;
		try {
			const oldState = entry.obj.type === 'state' ? await adapter.getStateAsync(entry.relative) : null;
			const existing = await adapter.getObjectAsync(newRelative);
			if (!existing) {
				const moved = { ...entry.obj, _id: newId };
				await adapter.setObjectAsync(newRelative, moved);
			} else if (hasCustomConfiguration(entry.obj)) {
				const custom = { ...(entry.obj.common.custom || {}), ...(existing.common?.custom || {}) };
				await adapter.extendObjectAsync(newRelative, { common: { custom } });
			}
			if (entry.obj.type === 'state' && oldState) {
				const targetState = await adapter.getStateAsync(newRelative);
				if (shouldRestoreLegacyState(oldState, targetState, existing)) {
					await adapter.setStateAsync(newRelative, {
						...oldState,
						val: oldState.val,
						ack: oldState.ack === true,
					});
				}
			}
			migrated++;
		} catch (error) {
			adapter.log.error(`Could not migrate object ${entry.id} to ${newId}: ${error.message || error}`);
		}
	}

	// Delete only after every target object has been created. Custom settings
	// were copied above, so this does not discard History/SQL/InfluxDB links.
	for (const entry of entries.sort((a, b) => b.relative.split('.').length - a.relative.split('.').length)) {
		const newRelative = migrateId(entry.relative, entry.obj.type);
		try {
			if (await adapter.getObjectAsync(newRelative)) {
				await adapter.delObjectAsync(entry.relative);
			}
		} catch (error) {
			adapter.log.warn(`Could not remove legacy object ${entry.id}: ${error.message || error}`);
		}
	}
	if (migrated) {
		adapter.log.info(`Migrated ${migrated} objects to canonical English IDs`);
	}
	return { migrated, total: entries.length };
}

module.exports = {
	LEGACY_ID_SEGMENTS,
	migrateSegment,
	migrateId,
	hasCustomConfiguration,
	hasProtectedCustomConfiguration,
	migrateAdapterObjectIds,
};
