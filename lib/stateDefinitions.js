'use strict';

const C = require('./constants');
const weatherSourcePathSegment = C.weatherSourcePathSegment;
const { buildAktuellesVentilStates } = require('./resolveVentilCount');
const {
	SYMBOL,
	SYMBOL_STATES,
	PUMPE_SYMBOL,
	PUMPE_SYMBOL_STATES,
	TANK_SYMBOL,
	TANK_SYMBOL_STATES,
	BRUNNEN_SYMBOL,
	BRUNNEN_SYMBOL_STATES,
} = require('./ventilSymbol');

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
		custom: { materialize: { false: C.FARBE.AUS, true: C.FARBE.AN } },
	};
}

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
		custom: { materialize: { false: C.FARBE.AUS, true: C.FARBE.AN } },
	};
}

function commonTaster(name, desc, label) {
	return {
		name,
		desc,
		type: 'boolean',
		role: 'button',
		read: false,
		write: true,
		def: false,
		states: { false: label, true: label },
		custom: { materialize: { false: C.FARBE.INFO, true: C.FARBE.INFO } },
	};
}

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
		custom: { materialize: { false: C.FARBE.AN, true: C.FARBE.AUS } },
	};
}

function buildSteuerungStates(P) {
	const S = P.STEUERUNG_BASE;
	const ZS = `${S}.timer`;
	return [
		{
			id: `${S}.Status`,
			val: 'Zeitsteuerung aus',
			common: {
				name: 'Status gesamt',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Zeitsteuerung aus',
			},
		},
		{
			id: `${S}.scheduleEnabled`,
			val: false,
			common: commonSchalter(
				'Zeitsteuerung / Automatik',
				'Schaltet Automatikbetrieb ein/aus (Spiegel loopControl.active)',
			),
		},
		{
			id: `${S}.timeMode`,
			val: 0,
			common: {
				name: 'timeMode',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: 0,
				states: { 0: 'Nächste: Feste Zeit', 1: 'Nächste: Astro-Zeit' },
			},
		},
		{
			id: `${S}.timerTriggered`,
			val: false,
			common: commonAnzeige('Zeitschaltuhr ausgelöst', 'Kurzimpuls bei Auslösung'),
		},
		{
			id: `${S}.timerLastTrigger`,
			val: '–',
			common: { name: 'Letzte Auslösung', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		{
			id: `${S}.season.summer`,
			val: false,
			common: commonAnzeige('Sommerbetrieb', 'true = heute liegt im Sommerzeitraum', false, {
				false: 'Winter',
				true: 'summer',
			}),
		},
		{
			id: `${S}.season.summerFrom`,
			val: '31.03',
			common: { name: 'Sommer von', type: 'string', role: 'text', read: true, write: true, def: '31.03' },
		},
		{
			id: `${S}.season.summerUntil`,
			val: '31.10',
			common: { name: 'Sommer bis', type: 'string', role: 'text', read: true, write: true, def: '31.10' },
		},
		{
			id: `${S}.season.winterFrom`,
			val: '01.11',
			common: { name: 'Winter von', type: 'string', role: 'text', read: true, write: true, def: '01.11' },
		},
		{
			id: `${S}.season.winterUntil`,
			val: '28.02',
			common: { name: 'Winter bis', type: 'string', role: 'text', read: true, write: true, def: '28.02' },
		},
		{
			id: `${S}.Pause.active`,
			val: false,
			common: commonSchalter('Winterpause', 'true = im festgelegten Zeitraum wird nicht bewässert', false, {
				false: 'Aus',
				true: 'Winterpause',
			}),
		},
		{
			id: `${S}.Pause.from`,
			val: '',
			common: { name: 'Winterpause von', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${S}.Pause.to`,
			val: '',
			common: { name: 'Winterpause bis', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${S}.preset.allActive`,
			val: false,
			common: commonSchalter(
				'Alle Ventile',
				'Dauer und Wiederholungen gelten für alle Ventile und für später angelegte Ventile',
			),
		},
		{
			id: `${S}.preset.wateringDuration`,
			val: 0,
			common: {
				name: 'Vorgabe Bewässerungsdauer',
				desc: '0 = keine gemeinsame Vorgabe. Ab 1 Minuten gilt der Wert für alle Ventile und für später angelegte Ventile.',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 120,
				unit: 'min',
			},
		},
		{
			id: `${S}.preset.repetitions`,
			val: 0,
			common: {
				name: 'Vorgabe Wiederholungen',
				desc: '0 = keine gemeinsame Vorgabe. Ab 1 gilt der Wert für alle Ventile und für später angelegte Ventile.',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 99,
			},
		},
		{
			id: `${ZS}.holidayCalendar`,
			val: '',
			common: {
				name: 'Feiertag ja/nein',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
				desc: 'Leer = kein Feiertag. Sonst die ID eines Zustands, der an einem Feiertag true ist. Die Quelle wählst du selbst.',
			},
		},
		...buildSchaltzeitSlotStates(P, 1),
		...buildSchaltzeitSlotStates(P, 2),
	];
}

function buildSchleifeStates(P, ventilAnzahl) {
	const S = P.SCHLEIFE_BASE;
	const anzahl = Math.min(
		Math.max(parseInt(ventilAnzahl, 10) || C.VENTIL_ANZAHL, C.VENTIL_ANZAHL_MIN),
		C.VENTIL_ANZAHL_MAX,
	);
	const states = [
		{
			id: `${S}.active`,
			val: false,
			common: commonSchalter('Automatik / Schleifenmodus', 'Automatik = Schleife', false, {
				false: 'Manuell',
				true: 'Automatik',
			}),
		},
		{
			id: `${S}.Status`,
			val: 'Bereit',
			common: { name: 'Schleifen-Status', type: 'string', role: 'text', read: true, write: false, def: 'Bereit' },
		},
		{
			id: `${S}.running`,
			val: false,
			common: commonAnzeige('Schleife läuft', 'true solange mindestens ein Ventil läuft'),
		},
		{
			id: `${S}.currentValve`,
			val: 0,
			common: {
				name: 'Aktuelles Ventil',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: 0,
				min: 0,
				max: anzahl,
				states: buildAktuellesVentilStates(anzahl),
			},
		},
		{
			id: `${S}.pauseBetweenSec`,
			val: 5,
			common: {
				name: 'Pause zwischen Ventilen',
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
			id: `${S}.pauseBetweenSecHint`,
			val: 'Manuell → ManuellStart',
			common: {
				name: 'Startmodus',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Manuell → ManuellStart',
			},
		},
		{
			id: `${S}.wellPumpPauseSec`,
			val: 30,
			common: {
				name: 'Brunnenpumpe Pause pro Zyklus',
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
			id: `${S}.totalTimeSec`,
			val: 0,
			common: {
				name: 'Gesamtzeit (berechnet)',
				type: 'number',
				role: 'value.interval',
				read: true,
				write: false,
				def: 0,
				unit: 's',
			},
		},
		{
			id: `${S}.totalTimeMaxMin`,
			val: 5,
			common: {
				name: 'Max-Gesamtzeit',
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
			id: `${S}.totalTimeError`,
			val: false,
			common: {
				name: 'Gesamtzeit Fehler',
				type: 'boolean',
				role: 'indicator',
				read: true,
				write: false,
				def: false,
				states: { false: 'OK', true: 'Fehler' },
			},
		},
		{
			id: `${S}.totalTimeDisplay`,
			val: '0 s (Limit 5 min)',
			common: {
				name: 'Gesamtzeit Anzeige',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '0 s (Limit 5 min)',
			},
		},
		{
			id: `${S}.manualStart`,
			val: false,
			common: commonTaster('Manuell starten', 'Schleife sofort starten', 'Start'),
		},
		{ id: `${S}.manualStop`, val: false, common: commonTaster('Manuell stoppen', 'Schleife beenden', 'Stopp') },
		{ id: `${S}.pauseOn`, val: false, common: commonTaster('Pause ein', 'Aktives Ventil pausieren', 'Pause Ein') },
		{ id: `${S}.pauseOff`, val: false, common: commonTaster('Pause aus', 'Fortsetzen', 'Pause Aus') },
	];
	for (let nr = 1; nr <= anzahl; nr++) {
		states.push({
			id: `${S}.valve${nr}`,
			val: false,
			common: commonSchalter(`Ventil${nr} in Schleife`, `Ventil ${nr} in Schleife`, false),
		});
	}
	return states;
}

function buildTankStates(P) {
	return [
		{
			id: `${P.TANK_ANZEIGEN}.Status`,
			val: 'Standby',
			common: {
				name: 'Status Tanksteuerung',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Standby',
			},
		},
		{
			id: `${P.TANK_ANZEIGEN}.Symbol`,
			val: TANK_SYMBOL.LEER,
			common: {
				name: 'Tank Symbol',
				desc: 'Nur für vis. 0 Leer, 1 Halb, 2 Voll. Ändert keine Steuerung.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: TANK_SYMBOL.LEER,
				min: 0,
				max: 2,
				states: TANK_SYMBOL_STATES,
			},
		},
		{
			id: `${P.TANK_ANZEIGEN}.wellPumpSymbol`,
			val: BRUNNEN_SYMBOL.AUS,
			common: {
				name: 'Brunnenpumpe Symbol',
				desc: 'Nur für vis. 0 Aus, 1 Ein, 2 Reparatur. Ändert keine Steuerung.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: BRUNNEN_SYMBOL.AUS,
				min: 0,
				max: 2,
				states: BRUNNEN_SYMBOL_STATES,
			},
		},
		{
			id: P.TANK_DP_MANUELL_PUMPE,
			val: true,
			common: commonSchalter('Automatik Schalter', 'false=Reparatur, true=Automatik', true, {
				false: 'Reparatur/AUS',
				true: 'Automatik EIN',
			}),
		},
		{
			id: P.TANK_DP_ANZEIGE_UNTEN,
			val: 20,
			common: {
				name: 'Einschaltpunkt (Unten)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 20,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: P.TANK_DP_ANZEIGE_OBEN,
			val: 90,
			common: {
				name: 'Ausschaltpunkt (Oben)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 90,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: P.TANK_DP_ANZEIGE_ISTWERT,
			val: 0,
			common: {
				name: 'Tank-Istwert',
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
			id: P.TANK_DP_PFAD_AUSWAHL_UNTEN,
			val: P.TANK_DP_ANZEIGE_UNTEN,
			common: {
				name: 'Datenpfad Unten',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: P.TANK_DP_ANZEIGE_UNTEN,
			},
		},
		{
			id: P.TANK_DP_PFAD_AUSWAHL_OBEN,
			val: P.TANK_DP_ANZEIGE_OBEN,
			common: {
				name: 'Datenpfad Oben',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: P.TANK_DP_ANZEIGE_OBEN,
			},
		},
		{
			id: P.TANK_DP_PFAD_AUSWAHL_ISTWERT,
			val: '',
			common: { name: 'Datenpfad Istwert', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: P.TANK_DP_BRUNNENPUMPE_KONFIG,
			val: '',
			common: { name: 'Datenpfad Brunnenpumpe', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
	];
}

function buildGartenStates(P) {
	return [
		{
			id: `${P.GARTEN_BASE}.active`,
			val: false,
			common: commonAnzeige(
				'Gartenpumpe aktiv',
				'Automatik außerhalb Nachtruhe; ohne Nachtruhe bleibt die Pumpe aus',
				false,
			),
		},
		{
			id: `${P.GARTEN_KONFIG}.gardenPumpOutput`,
			val: '',
			common: { name: 'Gartenpumpe Ausgang', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${P.GARTEN_KONFIG}.nightQuietFrom`,
			val: C.NACHTRUHE_VON_DEFAULT,
			common: {
				name: 'Nachtruhe von',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.NACHTRUHE_VON_DEFAULT,
			},
		},
		{
			id: `${P.GARTEN_KONFIG}.nightQuietUntil`,
			val: C.NACHTRUHE_BIS_DEFAULT,
			common: {
				name: 'Nachtruhe bis',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.NACHTRUHE_BIS_DEFAULT,
			},
		},
		{
			id: `${P.GARTEN_KONFIG}.nightQuietActive`,
			val: false,
			common: commonSchalter('Nachtruhe aktiv', 'Pumpe während Nachtruhe aus', false),
		},
		{
			id: `${P.GARTEN_ANZEIGEN}.nightQuietCurrentlyActive`,
			val: false,
			common: commonAnzeige('Nachtruhe gerade aktiv', 'display'),
		},
		{
			id: `${P.GARTEN_ANZEIGEN}.gardenPump`,
			val: false,
			common: commonAnzeige('gardenPump', 'Aktueller Pumpenzustand'),
		},
		{
			id: `${P.GARTEN_ANZEIGEN}.pumpVisControl`,
			val: false,
			common: commonAnzeige('pumpVisControl', 'Ventil-Ausgang angesteuert'),
		},
		{
			id: `${P.GARTEN_ANZEIGEN}.Status`,
			val: 'Inaktiv',
			common: {
				name: 'Gartenpumpe-Status',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Inaktiv',
			},
		},
		{
			id: `${P.GARTEN_ANZEIGEN}.Symbol`,
			val: PUMPE_SYMBOL.AUS,
			common: {
				name: 'Gartenpumpe Symbol',
				desc: 'Nur für vis. 0 Aus, 1 Ein, 2 Nachtruhe, 3 Wartung, 4 Reparatur. Ändert keine Steuerung.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: PUMPE_SYMBOL.AUS,
				min: 0,
				max: 4,
				states: PUMPE_SYMBOL_STATES,
			},
		},
	];
}

function buildNachrichtenStates(P) {
	const K = P.NACHRICHTEN_KONFIG;
	const A = P.NACHRICHTEN_ANZEIGEN;
	return [
		{
			id: `${K}.whatsAppActive`,
			val: false,
			common: commonSchalter('WhatsApp aktiv', 'Nachrichten über WhatsApp'),
		},
		{
			id: `${K}.whatsAppInstance`,
			val: C.WHATSAPP_INSTANZ_DEFAULT,
			common: {
				name: 'WhatsApp Instanz',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.WHATSAPP_INSTANZ_DEFAULT,
			},
		},
		{
			id: `${K}.whatsAppSendTest`,
			val: false,
			common: commonTaster('WhatsApp Test', 'Testnachricht WhatsApp', 'Test'),
		},
		{
			id: `${A}.whatsAppInstancesAvailable`,
			val: C.WHATSAPP_INSTANZ_DEFAULT,
			common: {
				name: 'WhatsApp Instanzen',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: C.WHATSAPP_INSTANZ_DEFAULT,
			},
		},
		{
			id: `${K}.telegramActive`,
			val: false,
			common: commonSchalter('Telegram aktiv', 'Nachrichten über Telegram'),
		},
		{
			id: `${K}.telegramInstance`,
			val: C.TELEGRAM_INSTANZ_DEFAULT,
			common: {
				name: 'Telegram Instanz',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.TELEGRAM_INSTANZ_DEFAULT,
			},
		},
		{
			id: `${K}.telegramUser`,
			val: '',
			common: { name: 'Telegram User', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${K}.telegramChatId`,
			val: '',
			common: { name: 'Telegram ChatId', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${K}.telegramSendTest`,
			val: false,
			common: commonTaster('Telegram Test', 'Testnachricht Telegram', 'Test'),
		},
		{
			id: `${A}.telegramInstancesAvailable`,
			val: C.TELEGRAM_INSTANZ_DEFAULT,
			common: {
				name: 'Telegram Instanzen',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: C.TELEGRAM_INSTANZ_DEFAULT,
			},
		},
		{
			id: `${A}.telegramAuthInfo`,
			val: '',
			common: { name: 'Telegram Auth-Info', type: 'string', role: 'text', read: true, write: false, def: '' },
		},
		{ id: `${K}.emailActive`, val: false, common: commonSchalter('E-Mail aktiv', 'Nachrichten per E-Mail') },
		{
			id: `${K}.emailInstance`,
			val: '',
			common: { name: 'E-Mail Instanz', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${K}.emailAddress`,
			val: '',
			common: { name: 'E-Mail Adresse', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${K}.emailSendTest`,
			val: false,
			common: commonTaster('E-Mail Test', 'Testnachricht E-Mail', 'Test'),
		},
		{
			id: `${A}.emailInstancesAvailable`,
			val: '',
			common: { name: 'E-Mail Instanzen', type: 'string', role: 'text', read: true, write: false, def: '' },
		},
		{
			id: `${K}.pushoverActive`,
			val: false,
			common: commonSchalter('Pushover aktiv', 'Nachrichten über Pushover'),
		},
		{
			id: `${K}.pushoverInstance`,
			val: '',
			common: { name: 'Pushover Instanz', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${K}.pushoverSendTest`,
			val: false,
			common: commonTaster('Pushover Test', 'Testnachricht Pushover', 'Test'),
		},
		{
			id: `${K}.style`,
			val: 'normal',
			common: {
				name: 'Benachrichtigungsstil',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: 'normal',
			},
		},
		{
			id: `${K}.waitSeconds`,
			val: 0,
			common: {
				name: 'Warten auf den Versand',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				unit: 's',
				min: 0,
				max: 300,
			},
		},
		{
			id: `${K}.silent`,
			val: false,
			common: commonSchalter('Stille Nachricht', 'Nachricht ohne Ton, soweit der Dienst das kann'),
		},
		{
			id: `${K}.errorsOnly`,
			val: false,
			common: commonSchalter(
				'Nur bei Fehler',
				'Nachricht nur wenn ein Ventil gesperrt ist oder Parameter fehlen',
			),
		},
		{
			id: `${K}.showNext`,
			val: false,
			common: commonSchalter('Nächster Start', 'Nächsten Start in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showCurrent`,
			val: false,
			common: commonSchalter('Gerade angesteuert', 'Aktuelles Ventil in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showStart`,
			val: false,
			common: commonSchalter('Start', 'Startzeile in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showStop`,
			val: false,
			common: commonSchalter('Stopp', 'Stoppzeile in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showTime`,
			val: false,
			common: commonSchalter('Uhrzeit', 'Uhrzeit in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showTank`,
			val: false,
			common: commonSchalter('Wassertank', 'Wassertank in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showValves`,
			val: false,
			common: commonSchalter(
				'Alle aktiven Ventile',
				'Status jedes angelegten Ventils in der eigenen Auswahl senden',
			),
		},
		{
			id: `${K}.showValve1`,
			val: false,
			common: commonSchalter('Ventil 1', 'Status von Ventil 1 in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showValve2`,
			val: false,
			common: commonSchalter('Ventil 2', 'Status von Ventil 2 in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showValve3`,
			val: false,
			common: commonSchalter('Ventil 3', 'Status von Ventil 3 in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showValve4`,
			val: false,
			common: commonSchalter('Ventil 4', 'Status von Ventil 4 in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showDuration`,
			val: false,
			common: commonSchalter(
				'Eingestellte Dauer',
				'Eingestellte Bewässerungsdauer je Ventil in der eigenen Auswahl senden',
			),
		},
		{
			id: `${K}.showRepetitions`,
			val: false,
			common: commonSchalter(
				'Schleife Wiederholungen',
				'Eingestellte und noch offene Wiederholungen in der eigenen Auswahl senden',
			),
		},
		{
			id: `${K}.showTankDisplay`,
			val: false,
			common: commonSchalter('Tankanzeige', 'Tank-Istwert, Grenzen und Status in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showPump`,
			val: false,
			common: commonSchalter('Pumpenstatus', 'Garten- und Brunnenpumpe in der eigenen Auswahl senden'),
		},
		{
			id: `${K}.showPause`,
			val: false,
			common: commonSchalter('Zeitraum ohne Bewässerung anzeigen', 'Pause von–bis in der Nachricht'),
		},
		{
			id: `${K}.showValve`,
			val: false,
			common: commonSchalter(
				'Ventil-Einstellungen anzeigen',
				'Dauer, Wiederholungen und Ausgang in der Nachricht',
			),
		},
		{
			id: `${K}.showAstro`,
			val: false,
			common: commonSchalter('Astro anzeigen', 'Aktive Astro-Schaltzeiten in der Nachricht'),
		},
		{
			id: `${K}.showSchedule`,
			val: false,
			common: commonSchalter('Schaltzeiten anzeigen', 'Aktive Schaltzeiten in der Nachricht'),
		},
		{
			id: `${K}.showMaintenance`,
			val: false,
			common: commonSchalter('Wartung anzeigen', 'Ventile in Wartung in der Nachricht'),
		},
		{
			id: `${K}.showCustomActive`,
			val: false,
			common: commonSchalter('Eigene Anzeige', 'Eigenen Text oder Objekt-IDs in der Nachricht anzeigen'),
		},
		{
			id: `${K}.showCustom`,
			val: '',
			common: { name: 'Eigene Anzeige Text', type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${A}.pushoverInstancesAvailable`,
			val: '',
			common: { name: 'Pushover Instanzen', type: 'string', role: 'text', read: true, write: false, def: '' },
		},
		{ id: `${K}.onManual`, val: true, common: commonSchalter('Bei manuell', 'Nachricht bei manuellem Start') },
		{
			id: `${K}.onScheduled`,
			val: true,
			common: commonSchalter('Bei Zeitsteuerung', 'Nachricht bei Zeitschaltuhr'),
		},
		{
			id: `${K}.tankLevelInMessage`,
			val: false,
			common: commonSchalter('Tankstand in Nachricht', 'Tank-Istwert mitsenden'),
		},
		{
			id: `${A}.lastMessage`,
			val: '',
			common: { name: 'Letzte Nachricht', type: 'string', role: 'text', read: true, write: false, def: '' },
		},
		{
			id: `${A}.lastSent`,
			val: '–',
			common: { name: 'Letzter Versand', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		{
			id: `${A}.currentTankLevel`,
			val: '–',
			common: { name: 'Tankstand aktuell', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		{
			id: `${A}.Status`,
			val: 'Bereit',
			common: {
				name: 'Nachrichten-Status',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'Bereit',
			},
		},
	];
}

function buildWetterStates(P) {
	const K = P.WETTERDATEN_KONFIG;
	const M = P.WETTERDATEN_MESSWERTE;
	const W = P.WETTERDATEN_SCHWELLE;
	const states = [
		{
			id: `${K}.weatherProvider`,
			val: C.WETTER_ANBIETER_DEFAULT,
			common: {
				name: 'Wetter-Anbieter',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.WETTER_ANBIETER_DEFAULT,
			},
		},
		{
			id: `${K}.openMeteoLocation`,
			val: C.OPEN_METEO_ORT_DEFAULT,
			common: {
				name: 'Open-Meteo Ort',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: C.OPEN_METEO_ORT_DEFAULT,
			},
		},
		{
			id: P.ANBIETER_SPEICHER_ID,
			val: '{}',
			common: { name: 'Anbieter-Speicher', type: 'string', role: 'json', read: true, write: false, def: '{}' },
		},
		{
			id: `${M}.location`,
			val: 'Keine Daten',
			common: { name: 'location', type: 'string', role: 'text', read: true, write: true, def: 'Keine Daten' },
		},
		{
			id: `${M}.temperature`,
			val: 'Keine Daten',
			common: {
				name: 'temperature',
				type: 'string',
				role: 'text',
				unit: '°C',
				read: true,
				write: false,
				def: 'Keine Daten',
			},
		},
		{
			id: `${M}.rainToday`,
			val: 'Keine Daten',
			common: {
				name: 'Niederschlag heute',
				type: 'string',
				role: 'text',
				unit: 'mm',
				read: true,
				write: false,
				def: 'Keine Daten',
			},
		},
		{
			id: `${M}.rainTomorrow`,
			val: 'Keine Daten',
			common: {
				name: 'Niederschlag morgen',
				type: 'string',
				role: 'text',
				unit: 'mm',
				read: true,
				write: false,
				def: 'Keine Daten',
			},
		},
		{
			id: `${M}.humidity`,
			val: 'Keine Daten',
			common: {
				name: 'humidity',
				type: 'string',
				role: 'text',
				unit: '%',
				read: true,
				write: false,
				def: 'Keine Daten',
			},
		},
		{
			id: `${M}.sunrise`,
			val: '–',
			common: { name: 'sunrise', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		{
			id: `${M}.sunset`,
			val: '–',
			common: { name: 'sunset', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		{
			id: `${W}.humidityActive`,
			val: false,
			common: commonSchalter('Schwelle Feuchtigkeit aktiv', 'Wetter-Feuchteschwelle'),
		},
		{
			id: `${W}.humidityValue`,
			val: 40,
			common: {
				name: 'Schwellwert Feuchtigkeit',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 40,
				unit: '%',
			},
		},
		{
			id: `${W}.humidityComparison`,
			val: true,
			common: {
				name: 'Feuchte Vergleich',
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
			id: `${W}.temperatureActive`,
			val: false,
			common: commonSchalter('Schwelle Temperatur aktiv', 'Wetter-Temperaturschwelle'),
		},
		{
			id: `${W}.temperatureValue`,
			val: 25,
			common: {
				name: 'Schwellwert Temperatur',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 25,
				unit: '°C',
			},
		},
		{
			id: `${W}.temperatureComparison`,
			val: true,
			common: {
				name: 'Temperatur Vergleich',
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
			id: `${W}.rainTodayActive`,
			val: false,
			common: commonSchalter('Schwelle Regen heute aktiv', 'Niederschlag heute'),
		},
		{
			id: `${W}.rainTodayValue`,
			val: 5,
			common: {
				name: 'Schwellwert Regen heute',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 5,
				unit: 'mm',
			},
		},
		{
			id: `${W}.rainTodayComparison`,
			val: true,
			common: {
				name: 'Regen heute Vergleich',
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
			id: `${W}.rainTomorrowActive`,
			val: false,
			common: commonSchalter('Schwelle Regen morgen aktiv', 'Niederschlag morgen'),
		},
		{
			id: `${W}.rainTomorrowValue`,
			val: 5,
			common: {
				name: 'Schwellwert Regen morgen',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 5,
				unit: 'mm',
			},
		},
		{
			id: `${W}.rainTomorrowComparison`,
			val: true,
			common: {
				name: 'Regen morgen Vergleich',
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
			id: `${W}.comparison`,
			val: true,
			common: {
				name: 'Vergleich obere Schwelle',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: true,
				states: { false: 'lower', true: 'obere' },
			},
		},
		{
			id: `${W}.exceeded`,
			val: false,
			common: commonAnzeige('Wetterschwelle überschritten', 'Sperrt Automatik'),
		},
	];
	for (const typ of C.WETTERDATEN_TYPEN) {
		states.push({
			id: `${K}.${weatherSourcePathSegment(typ)}`,
			val: '',
			common: { name: `Source path ${typ}`, type: 'string', role: 'text', read: true, write: true, def: '' },
		});
	}
	return states;
}

function buildVentilStates(P, nr) {
	const base = P.ventilBase(nr);
	return [
		{
			id: `${base}.config.enabled`,
			val: false,
			common: {
				name: `Ventil ${nr} freigeben`,
				type: 'boolean',
				role: 'indicator',
				read: true,
				write: false,
				def: false,
			},
		},
		{
			id: `${base}.config.wateringDuration`,
			val: C.KONFIG_DAUER_DEFAULT,
			common: {
				name: `Ventil ${nr} Dauer`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: C.KONFIG_DAUER_DEFAULT,
				min: 1,
				max: 120,
				unit: 'min',
			},
		},
		{
			id: `${base}.config.repetitions`,
			val: C.KONFIG_WIEDERHOLUNGEN_DEFAULT,
			common: {
				name: `Ventil ${nr} Wiederholungen`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: C.KONFIG_WIEDERHOLUNGEN_DEFAULT,
				min: 1,
				max: 99,
			},
		},
		{
			id: `${base}.config.humiditySensor`,
			val: '',
			common: {
				name: `Ventil ${nr} Feuchtigkeitssensor`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
			},
		},
		{
			id: `${base}.config.temperatureSensor`,
			val: '',
			common: {
				name: `Ventil ${nr} Temperatursensor`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
			},
		},
		{
			id: `${base}.config.waterSensor`,
			val: '',
			common: { name: `Ventil ${nr} Pegel`, type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${base}.config.waterType`,
			val: 'analog',
			common: {
				name: `Ventil ${nr} Sicherheit Art`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: 'analog',
				states: { tank: 'Digital', analog: 'Schalter' },
			},
		},
		{
			id: `${base}.config.waterState`,
			val: 'ein',
			common: {
				name: `Ventil ${nr} Sicherheit Zustand`,
				desc: 'ein = Ein sperrt, aus = Aus sperrt',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: 'ein',
				states: { ein: 'Ein sperrt', aus: 'Aus sperrt' },
			},
		},
		{
			id: `${base}.config.flushMode`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Spülbetrieb`, 'Ventil taktet mit Ein-/Aus-Dauer', false),
		},
		{
			id: `${base}.config.controlPump`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Pumpe steuern`, 'Pumpenausgang folgt dem Pegel', false),
		},
		{
			id: `${base}.config.pumpOutput`,
			val: '',
			common: {
				name: `Ventil ${nr} Pumpenausgang`,
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
			},
		},
		{
			id: `${base}.config.valve${nr}Output`,
			val: '',
			common: { name: `Ventil ${nr} Ausgang`, type: 'string', role: 'text', read: true, write: true, def: '' },
		},
		{
			id: `${base}.config.maintenance`,
			val: false,
			common: {
				name: `Ventil ${nr} Reparatur`,
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
			},
		},
		{
			id: `${base}.config.underMaintenance`,
			val: false,
			common: {
				name: `Ventil ${nr} Wartung`,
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
			id: `${base}.control.valve${nr}OffOn`,
			val: false,
			common: commonSchalter(`Ventil${nr} Aus/An`, 'Manueller Start/Stopp'),
		},
		{
			id: `${base}.control.Pause`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Pause`, 'Bewässerung anhalten', false, {
				false: 'Läuft',
				true: 'Pause',
			}),
		},
		{
			id: `${base}.control.state`,
			val: C.ZUSTAND.BEREIT,
			common: {
				name: `Ventil ${nr} Zustand`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: C.ZUSTAND.BEREIT,
				min: 0,
				max: 2,
				states: { 0: 'Pause', 1: 'Bereit', 2: 'Bewässerung' },
			},
		},
		{ id: `${base}.control.active`, val: false, common: commonAnzeige(`Ventil ${nr} Aktiv`, 'Bewässerung läuft') },
		{
			id: `${base}.control.thresholdLock`,
			val: false,
			common: commonSperre(`Ventil ${nr} SchwelleSPERRE`, 'Schwelle überschritten'),
		},
		{
			id: `${base}.control.remainingTime`,
			val: 0,
			common: {
				name: `Ventil ${nr} Restzeit`,
				type: 'number',
				role: 'value.interval',
				read: true,
				write: false,
				def: 0,
				unit: 's',
			},
		},
		{
			id: `${base}.control.remainingTimeDisplay`,
			val: '0',
			common: {
				name: `Ventil ${nr} Restzeit Anzeige`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '0',
			},
		},
		{
			id: `${base}.display.Symbol`,
			val: SYMBOL.BEREIT,
			common: {
				name: `Ventil ${nr} Symbol`,
				desc: 'Nur für vis. 0 Bereit, 1 Bewässerung, 2 Pause, 3 Wartung, 4 Reparatur, 5 Schwelle gesperrt, 6 Winterpause. Ändert keine Steuerung.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: SYMBOL.BEREIT,
				min: 0,
				max: 6,
				states: SYMBOL_STATES,
			},
		},
		{
			id: `${base}.display.targetSeconds`,
			val: C.KONFIG_DAUER_DEFAULT * 60,
			common: {
				name: `Ventil ${nr} Sollzeit`,
				desc: 'Nur für vis. Eingestellte Bewässerungsdauer in Sekunden. Folgt config.wateringDuration, sobald sie geändert wird.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: C.KONFIG_DAUER_DEFAULT * 60,
				min: 60,
				max: 7200,
				unit: 's',
			},
		},
		{
			id: `${base}.display.sections`,
			val: Math.max(1, Math.round((C.KONFIG_DAUER_DEFAULT * 60) / 5)),
			common: {
				name: `Ventil ${nr} Sektionen`,
				desc: 'Nur für vis. Anzahl der 5-Sekunden-Abschnitte. Folgt der eingestellten Bewässerungsdauer.',
				type: 'number',
				role: 'value',
				read: true,
				write: false,
				def: Math.max(1, Math.round((C.KONFIG_DAUER_DEFAULT * 60) / 5)),
				min: 1,
				max: 240,
			},
		},
		{
			id: `${base}.control.currentRepetitions`,
			val: 0,
			common: {
				name: `Ventil ${nr} Wiederholung aktuell`,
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
				name: `Ventil ${nr} Feuchtigkeit`,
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
				name: `Ventil ${nr} Temperatur`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '– °C',
			},
		},
		{
			id: `${base}.measurements.waterDisplay`,
			val: '–',
			common: {
				name: `Ventil ${nr} Wasserstand`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '–',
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
			id: `${base}.threshold.humidityActive`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Schwelle Feuchtigkeit`, 'Feuchte-Schwelle'),
		},
		{
			id: `${base}.threshold.humidityLower`,
			val: 0,
			common: {
				name: `Ventil ${nr} untere Schwelle Feuchtigkeit`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: `${base}.threshold.humidityValue`,
			val: 40,
			common: {
				name: `Ventil ${nr} obere Schwelle Feuchtigkeit`,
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
			id: `${base}.threshold.humidityComparison`,
			val: true,
			common: {
				name: `Ventil ${nr} Feuchte Vergleich`,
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
			id: `${base}.threshold.temperatureActive`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Schwelle Temperatur`, 'Temperatur-Schwelle'),
		},
		{
			id: `${base}.threshold.temperatureLower`,
			val: 0,
			common: {
				name: `Ventil ${nr} untere Schwelle Temperatur`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 100,
				unit: '°C',
			},
		},
		{
			id: `${base}.threshold.temperatureValue`,
			val: 25,
			common: {
				name: `Ventil ${nr} obere Schwelle Temperatur`,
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
			id: `${base}.threshold.temperatureComparison`,
			val: true,
			common: {
				name: `Ventil ${nr} Temperatur Vergleich`,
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
			id: `${base}.threshold.waterActive`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Schwellen nutzen`, 'Digital oder Analog', false, {
				false: 'aus',
				true: 'Schwellen nutzen',
			}),
		},
		{
			id: `${base}.threshold.waterLower`,
			val: 20,
			common: {
				name: `Ventil ${nr} untere Schwelle Wasser`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 20,
				unit: '%',
			},
		},
		{
			id: `${base}.threshold.waterUpper`,
			val: 90,
			common: {
				name: `Ventil ${nr} obere Schwelle Wasser`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 90,
				unit: '%',
			},
		},
		{
			id: `${base}.threshold.waterComparison`,
			val: true,
			common: {
				name: `Ventil ${nr} Wasser Vergleich`,
				desc: 'false = untere Schwelle, true = obere Schwelle. Invertieren schaltet auf die untere Schwelle.',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: true,
				states: { false: 'untere Schwelle', true: 'obere Schwelle' },
			},
		},
		{
			id: `${base}.threshold.waterTime`,
			val: 0,
			common: {
				name: `Ventil ${nr} Sicherheit Zeit`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				unit: 's',
			},
		},
		{
			id: `${base}.threshold.invertWaterTime`,
			val: false,
			common: commonSchalter(`Ventil ${nr} Zeit invertieren`, 'Vertauscht die Sicherheits-Zeitrichtung', false),
		},
		{
			id: `${base}.threshold.waterDelay`,
			val: 3,
			common: {
				name: `Ventil ${nr} Spül Ein-Dauer`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 3,
				min: 0,
				unit: 's',
			},
		},
		{
			id: `${base}.threshold.waterDelayOff`,
			val: 3,
			common: {
				name: `Ventil ${nr} Spül Aus-Dauer`,
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 3,
				min: 0,
				unit: 's',
			},
		},
		{
			id: `${base}.threshold.waterPosition`,
			val: 'aus',
			common: {
				name: `Ventil ${nr} Wasser Schwelle`,
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: 'aus',
			},
		},
		{
			id: `${base}.threshold.comparison`,
			val: true,
			common: {
				name: `Ventil ${nr} Schwelle Vergleich`,
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: true,
				states: { false: 'lower', true: 'obere' },
			},
		},
		{
			id: `${base}.threshold.exceeded`,
			val: false,
			common: commonAnzeige(`Ventil ${nr} Schwelle überschritten`, 'Berechnet'),
		},
	];
}

function buildTestStates(P) {
	return [
		{
			id: P.TANK_ISTWERT_SENSOR_DEFAULT,
			val: 0,
			common: {
				name: 'Tank Istwert (Test)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 100,
				unit: '%',
			},
		},
		{
			id: P.TANK_DP_UNTEN_TEST,
			val: 20,
			common: {
				name: 'Tank unten (Test)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 20,
				unit: '%',
			},
		},
		{
			id: P.TANK_DP_OBEN_TEST,
			val: 90,
			common: {
				name: 'Tank oben (Test)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 90,
				unit: '%',
			},
		},
		{ id: P.TANK_DP_PUMPE, val: false, common: commonSchalter('Brunnenpumpe (Test)', 'Test-Aktor') },
		{ id: P.GARTENPUMPE_AUSGANG_DEFAULT, val: false, common: commonSchalter('Gartenpumpe (Test)', 'Test-Aktor') },
		{
			id: P.FEUCHT_SENSOR_DEFAULT,
			val: 50,
			common: {
				name: 'Feuchtigkeit (Test)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 50,
				unit: '%',
			},
		},
		{
			id: P.TEMP_SENSOR_DEFAULT,
			val: 20,
			common: {
				name: 'Temperatur (Test)',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 20,
				unit: '°C',
			},
		},
	];
}

/**
 * Build VentilBundle
 *
 * @param P
 * @param nr
 */
function buildVentilBundle(P, nr) {
	const list = buildVentilStates(P, nr);
	list.push({
		id: P.ventilZielDefault(nr),
		val: false,
		common: commonSchalter(`Ventil${nr} (Test)`, 'Test-Aktor Ventil'),
	});
	list.push({
		id: `${P.SCHLEIFE_BASE}.valve${nr}`,
		val: false,
		common: commonSchalter(`Ventil${nr} in Schleife`, `Ventil ${nr} in Schleife`, false),
	});
	return list;
}

function buildSchaltzeitTagStates(base) {
	return C.ZS_TAG_SUFFIX.map(suffix => ({
		id: `${base}.${suffix}`,
		val: C.ZS_TAG_DEFAULTS[suffix],
		common: {
			name: C.ZS_TAG_NAMES[suffix] || suffix,
			type: 'boolean',
			role: 'switch',
			read: true,
			write: true,
			def: C.ZS_TAG_DEFAULTS[suffix],
		},
	}));
}

/**
 * Build SchaltzeitSlotStates
 *
 * @param P
 * @param nr
 */
function buildSchaltzeitSlotStates(P, nr) {
	const base = `${P.STEUERUNG_BASE}.timer.schedule${nr}`;
	const defaultZeit = '';
	const defaultAstroTyp = nr === 2 ? 'sunset' : 'sunrise';
	return [
		{
			id: `${base}.time`,
			val: defaultZeit,
			common: { name: 'Zeit (HH:MM)', type: 'string', role: 'text', read: true, write: true, def: defaultZeit },
		},
		{ id: `${base}.active`, val: nr <= 2, common: commonSchalter('active', `Schaltzeit ${nr} ein/aus`) },
		{
			id: `${base}.Astro`,
			val: false,
			common: {
				name: 'Astro',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
				states: { false: 'Fest', true: 'Astro' },
			},
		},
		{
			id: `${base}.astroType`,
			val: defaultAstroTyp,
			common: {
				name: 'Astro-Typ',
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: defaultAstroTyp,
				states: C.ASTRO_TYP_STATES,
			},
		},
		{
			id: `${base}.AstroOffset`,
			val: 0,
			common: {
				name: 'Astro-Verschiebung',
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
			id: `${base}.weekendHoliday`,
			val: false,
			common: commonSchalter('Wochenende/Feiertag', 'Sa, So und Feiertage'),
		},
		{
			id: `${base}.display`,
			val: '–',
			common: { name: 'Berechnet', type: 'string', role: 'text', read: true, write: false, def: '–' },
		},
		...buildSchaltzeitTagStates(base),
	];
}

/**
 * Build SchaltzeitBundle
 *
 * @param P
 * @param nr
 */
function buildSchaltzeitBundle(P, nr) {
	return buildSchaltzeitSlotStates(P, nr);
}

/**
 * Get StateDefinitions
 *
 * @param namespace
 * @param ventilAnzahl
 */
function getStateDefinitions(namespace, ventilAnzahl) {
	const P = C.buildPaths(namespace);
	const anzahl = Math.min(
		Math.max(parseInt(ventilAnzahl, 10) || C.VENTIL_ANZAHL, C.VENTIL_ANZAHL_MIN),
		C.VENTIL_ANZAHL_MAX,
	);
	const list = [];
	list.push(...buildSteuerungStates(P));
	list.push(...buildSchleifeStates(P, anzahl));
	list.push(...buildTankStates(P));
	list.push(...buildGartenStates(P));
	list.push(...buildNachrichtenStates(P));
	list.push(...buildWetterStates(P));
	list.push(...buildTestStates(P));
	for (let nr = 1; nr <= anzahl; nr++) {
		list.push(...buildVentilBundle(P, nr));
	}
	return list;
}

module.exports = { getStateDefinitions, buildVentilBundle, buildSchaltzeitBundle, buildSchaltzeitSlotStates };
