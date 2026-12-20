'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');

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
});
