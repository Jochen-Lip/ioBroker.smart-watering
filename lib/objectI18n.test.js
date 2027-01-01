'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const { localizeCommon, REQUIRED_LANGUAGES } = require('./objectI18n');

describe('Review object metadata and admin language', () => {
	it('translates all structural channel names without raw ID labels', () => {
		const channels = {
			control: ['Control', 'Steuerung'],
			loopControl: ['Loop control', 'Schleifensteuerung'],
			waterTankControl: ['Water tank control', 'Wassertanksteuerung'],
			gardenPumpControl: ['Garden pump control', 'Gartenpumpensteuerung'],
			notifications: ['Notifications', 'Nachrichten'],
			maintenance: ['Maintenance', 'Wartung'],
			pumps: ['Pumps', 'Pumpen'],
			'control.pause': ['Winter pause', 'Winterpause'],
			'control.preset': ['Presets', 'Vorgaben'],
			'control.season': ['Season', 'Saison'],
			'control.timer': ['Timer', 'Zeitschaltuhr'],
			'control.timer.schedule1': ['Schedule 1', 'Schaltzeit 1'],
			'control.weatherData': ['Weather data', 'Wetterdaten'],
			'control.weatherData.config': ['Configuration', 'Konfiguration'],
			'control.weatherData.measurements': ['Measurements', 'Messwerte'],
			'control.weatherData.threshold': ['Thresholds', 'Schwellen'],
			'control.weatherData.displays': ['Displays', 'Anzeigen'],
			'gardenPumpControl.config': ['Configuration', 'Konfiguration'],
			'gardenPumpControl.displays': ['Displays', 'Anzeigen'],
			'notifications.config': ['Configuration', 'Konfiguration'],
			'notifications.displays': ['Displays', 'Anzeigen'],
			'valve1.config': ['Configuration', 'Konfiguration'],
			'valve1.control': ['Control', 'Steuerung'],
			'valve1.display': ['Display', 'Anzeige'],
			'valve1.measurements': ['Measurements', 'Messwerte'],
			'valve1.threshold': ['Thresholds', 'Schwellen'],
			'waterTankControl.config': ['Configuration', 'Konfiguration'],
			'waterTankControl.displays': ['Displays', 'Anzeigen'],
			'pumps.pump1.config': ['Configuration', 'Konfiguration'],
			'pumps.pump1.displays': ['Displays', 'Anzeigen'],
			valve1: ['Valve 1', 'Ventil 1'],
			'pumps.pump1': ['Pump 1', 'Pumpe 1'],
		};
		for (const [id, [en, de]] of Object.entries(channels)) {
			const common = localizeCommon({ name: id.split('.').pop() }, id);
			expect(common.name.en, id).to.equal(en);
			expect(common.name.de, id).to.equal(de);
			for (const language of REQUIRED_LANGUAGES) expect(common.name[language], `${id}.${language}`).to.be.a('string').and.not.empty;
		}
	});

	it('uses an English pump status default in source definitions', () => {
		const common = localizeCommon({ name: 'Status', type: 'string', def: 'Inactive' }, 'gardenPumpControl.displays.status');
		expect(common.def).to.equal('Inactive');
		for (const file of ['stateDefinitions.js', 'smart-watering.js']) {
			const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
			expect(source, file).not.to.include("val: 'Inaktiv'");
			expect(source, file).not.to.include("def: 'Inaktiv'");
		}
	});

	it('does not create German plain-string object names in admin sources', () => {
		for (const file of ['08-ventilauswahl.js', '12-vis-tank-pumpe.js']) {
			const source = fs.readFileSync(path.join(__dirname, '..', 'admin', 'layout-src', file), 'utf8');
			expect(source, file).not.to.match(/name:\s*['"](?:Ventil|Pumpe\s|Tank\s+(?:aktiv|Füllstand|Bild|Pegelanzeige|Wasserstand))/);
		}
	});

	it('ships English-first astro settings with German localization and English fallback', () => {
		const source = fs.readFileSync(path.join(__dirname, '..', 'admin', 'tab2-astro-settings.html'), 'utf8');
		expect(source).to.include('<html lang="en">');
		expect(source).to.include("? 'de' : 'en'");
		expect(source).to.include("title: 'Astro settings'");
		expect(source).to.include("title: 'Astro-Einstellung'");
		expect(source).to.include("sunrise: 'Sunrise'");
	});

	it('uses the required documentation directory', () => {
		const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
		const ioPackage = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'io-package.json'), 'utf8'));
		expect(pkg.files).to.include('doc/');
		expect(pkg.files).not.to.include('docs/');
		expect(ioPackage.common.docs.en).to.equal('doc/en/README.md');
		expect(fs.existsSync(path.join(__dirname, '..', 'doc', 'en', 'README.md'))).to.equal(true);
	});
});
