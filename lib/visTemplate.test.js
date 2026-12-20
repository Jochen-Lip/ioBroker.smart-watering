'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const { enthaeltLegacyBindings, ensureVis2Project, visProjekt, VIS_VERSION } = require('./ensureVis2');

function encodedScripts() {
	const file = path.join(__dirname, '..', 'admin', 'vis-vorlage.json');
	const template = JSON.parse(fs.readFileSync(file, 'utf8'));
	const scripts = [];
	function walk(value) {
		if (Array.isArray(value)) {
			value.forEach(walk);
			return;
		}
		if (!value || typeof value !== 'object') return;
		for (const entry of Object.values(value)) {
			if (typeof entry === 'string') {
				for (const match of entry.matchAll(/atob\("([A-Za-z0-9+/=]+)"\)/g)) {
					scripts.push(Buffer.from(match[1], 'base64').toString('utf8'));
				}
			} else {
				walk(entry);
			}
		}
	}
	walk(template);
	return { template, scripts };
}

describe('VIS-2 canonical object bindings', () => {
	it('contains nine syntactically valid scripts without legacy object paths', () => {
		const { scripts } = encodedScripts();
		expect(scripts).to.have.length(9);
		for (const source of scripts) {
			expect(() => new Function(source)).not.to.throw();
			expect(source).not.to.match(/smart-watering\.0\.(?:Ventil|Steuerung|Pumpen|SchleifenSteuerung|GartenpumpeSteuerung)/);
			expect(source).not.to.match(/"(?:Konfig|Schwelle|Anzeigen|Messwerte)\./);
			expect(source).not.to.include('.config.WetterSchwelle');
			expect(source).not.to.include('"config.valve" + n + "Ausgang"');
			expect(source).not.to.include('mess + "Temperatur"');
			expect(source).not.to.include('aktivId.indexOf("Feuchtigkeit")');
		}
	});

	it('uses canonical quick-view states and all weather comparison states', () => {
		const { scripts } = encodedScripts();
		const all = scripts.join('\n');
		for (const id of [
			'smart-watering.0.loopControl.active',
			'smart-watering.0.control.Pause.active',
			'smart-watering.0.control.timer.schedule',
			'control.weatherData.threshold.humidityComparison',
			'control.weatherData.threshold.temperatureComparison',
			'control.weatherData.threshold.rainTodayComparison',
			'control.weatherData.threshold.rainTomorrowComparison',
			'smart-watering.0.gardenPumpControl.displays.nightQuietCurrentlyActive',
		]) {
			expect(all).to.include(id);
		}
		expect(all).to.include('smart-watering.0.valve');
		expect(all).to.include('smart-watering.0.pumps.pump');
	});

	it('forces an update of existing version-28 projects with legacy bindings', () => {
		const file = path.join(__dirname, '..', 'admin', 'vis-vorlage.json');
		const current = fs.readFileSync(file, 'utf8');
		const legacy = current.replace(
			/smart-watering\.0\.loopControl\.active/g,
			'smart-watering.0.SchleifenSteuerung.Aktiv',
		);
		expect(VIS_VERSION).to.be.greaterThan(28);
		expect(enthaeltLegacyBindings(legacy)).to.equal(true);
		expect(enthaeltLegacyBindings(current)).to.equal(false);
		expect(visProjekt().___settings['smart-wateringVis']).to.equal(String(VIS_VERSION));
	});

	it('updates an installed old VIS project during adapter startup', async () => {
		const files = {
			'smart-watering/vis-meta.json': JSON.stringify({ version: 28, projekt: 'smart-watering' }),
			'smart-watering/vis-views.json': JSON.stringify({
				Bewässerung_fertig: {
					widgets: {
						w1: { data: { oid: 'smart-watering.0.Ventil1.Konfig.Bewaesserungsdauer' } },
					},
				},
			}),
		};
		const imageDir = path.join(__dirname, '..', 'admin', 'vis-bilder');
		const adapter = {
			log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
			getForeignObjectAsync: async () => ({}),
			extendForeignObjectAsync: async () => {},
			readDir: (instance, rel, callback) =>
				callback(
					null,
					fs.readdirSync(imageDir).map(file => ({
						file,
						isDir: false,
						stats: { size: fs.statSync(path.join(imageDir, file)).size },
					})),
				),
			readFile: (instance, rel, callback) => callback(null, files[rel] || ''),
			writeFile: (instance, rel, content, callback) => {
				files[rel] = Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
				callback(null);
			},
		};

		const result = await ensureVis2Project(adapter);
		expect(result.grund).to.equal('aktualisiert');
		expect(files['smart-watering/vis-views.json']).to.include('smart-watering.0.valve1.config.wateringDuration');
		expect(enthaeltLegacyBindings(files['smart-watering/vis-views.json'])).to.equal(false);
		expect(JSON.parse(files['smart-watering/vis-meta.json']).version).to.equal(VIS_VERSION);
	});
});
