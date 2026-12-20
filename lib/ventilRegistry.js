'use strict';

const C = require('./constants');

function erzeugeVentilDP(P, nr) {
	const base = P.ventilBase(nr);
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
		symbol: `${base}.display.Symbol`,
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
		shwTempVergleich: `${base}.threshold.temperatureComparison`,
		shwTempUnten: `${base}.threshold.temperatureLower`,
		shwTempWert: `${base}.threshold.temperatureValue`,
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
		wasserPause: false,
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

function buildVentile(P, eigeneStates, ventilAnzahl) {
	const count = Math.min(
		Math.max(parseInt(ventilAnzahl, 10) || C.VENTIL_ANZAHL_DEFAULT, C.VENTIL_ANZAHL_MIN),
		C.VENTIL_ANZAHL_MAX,
	);
	const ventile = [];
	for (let nr = 1; nr <= count; nr++) {
		const base = P.ventilBase(nr);
		const states = eigeneStates.filter(s => s.id.startsWith(`${base}.`));
		ventile.push({
			nr,
			name: `Ventil ${nr}`,
			base,
			manuellAlt: nr === 1 ? `${base}.control.manualOn` : null,
			zielDefault: P.ventilZielDefault(nr),
			states,
			dp: erzeugeVentilDP(P, nr),
			lauf: erzeugeVentilLaufzustand(),
		});
	}
	return ventile;
}

module.exports = { buildVentile, erzeugeVentilDP };
