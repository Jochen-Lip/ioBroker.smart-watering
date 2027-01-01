'use strict';

const { expect } = require('chai');
const { getEigeneStates } = require('./stateCatalog');
const { buildPaths } = require('./constants');
const { buildDp } = require('./dpMap');
const { migrateId } = require('./idMigration');

// Object IDs stay English; German remains allowed in names and descriptions.
const GERMAN_ID_PART = /(?:^|[._-])(?:Ventil|Schaltzeit|Wartung|Reparatur|Schleife|Nachrichten|Anzeige|Aktiv|Dauer|Wiederholungen|Ausgang|Bewaesserung|Zeit|Schwelle|Aktuell|Naechster|Uhrzeit|Manuell|Wasser|Feuchtigkeit|Quellpfad|Standort|Niederschlag|Sommer|Winter|Zustand|Steuerung|Konfig|Messwerte|unten|oben)(?:\d|$|[._-])/;

describe('canonical English ioBroker object IDs', () => {
	it('contains no legacy German IDs in the complete state catalog and DP map', () => {
		const paths = buildPaths('smart-watering.0');
		const ids = [...getEigeneStates('smart-watering.0').map(state => state.id), ...Object.values(buildDp(paths, 4))];
		const invalid = [...new Set(ids)].filter(id => migrateId(id) !== id || GERMAN_ID_PART.test(id));
		expect(invalid).to.deep.equal([]);
	});

	it('uses English source-path IDs for all weather data types', () => {
		const ids = getEigeneStates('smart-watering.0').map(state => state.id);
		for (const suffix of ['Location', 'RainToday', 'RainTomorrow', 'Temperature', 'Humidity']) {
			expect(ids).to.include(`smart-watering.0.control.weatherData.config.sourcePath${suffix}`);
		}
	});

	it('builds the state catalog for the requested adapter instance', () => {
		const ids = getEigeneStates('smart-watering.1').map(state => state.id);
		expect(ids.length).to.be.greaterThan(0);
		expect(ids.every(id => id.startsWith('smart-watering.1.'))).to.equal(true);
		expect(ids).to.include('smart-watering.1.control.weatherData.measurements.temperature');
	});
});
