'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const { enthaeltLegacyBindings, ensureVis2Project, migriereVisProjektText, visProjekt, VIS_VERSION } = require('./ensureVis2');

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
			expect(source).not.to.include('"config.Ventil" + n + "Ausgang"');
			expect(source).not.to.include('mess + "Temperatur"');
			expect(source).not.to.include('aktivId.indexOf("Feuchtigkeit")');
		}
	});

	it('uses canonical quick-view states and all weather comparison states', () => {
		const { scripts } = encodedScripts();
		const all = scripts.join('\n');
		for (const id of [
			'smart-watering.0.loopControl.active',
			'smart-watering.0.control.pause.active',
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
			'smart-watering.0.SchleifenSteuerung.Schleife',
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
						w1: { style: { left: '777px', width: '333px' }, data: { oid: 'smart-watering.0.Ventil1.Konfig.Bewaesserungsdauer', html: '<div style=\"color:#123456\">Mein Layout</div>' } },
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
		expect(result.grund).to.equal('migriert');
		expect(files['smart-watering/vis-views.json']).to.include('smart-watering.0.valve1.config.wateringDuration');
		expect(files['smart-watering/vis-views.json']).to.include('"left":"777px"');
		expect(files['smart-watering/vis-views.json']).to.include('Mein Layout');
		expect(files['smart-watering/vis-views.json']).to.include('#123456');
		expect(enthaeltLegacyBindings(files['smart-watering/vis-views.json'])).to.equal(false);
		expect(JSON.parse(files['smart-watering/vis-meta.json']).version).to.equal(VIS_VERSION);
	});
});


describe('VIS-2 quick-view repair without layout replacement', () => {
	it('repairs an already translated winter switch and preserves every custom layout property', () => {
		const quick = encodedScripts().scripts.find(source => source.includes('bw-schnell-root'));
		const broken = quick.replace(
			'schalter("Winterpause", "smart-watering.0.control.pause.active", true)',
			[
				'schalter("Winterpause", "smart-watering.0.control.pause.active",',
				'    "smart-watering.0.control.pause.from",',
				'    "smart-watering.0.control.pause.to",',
				'    "smart-watering.0.control.status", true)',
			].join(String.fromCharCode(10)),
		);
		const html = '<div id="bw-schnell-root"></div><script>eval(decodeURIComponent(escape(atob("' + Buffer.from(broken).toString('base64') + '")));</script>';
		const project = JSON.stringify({ Bewässerung_Schnell: { widgets: { custom: {
			style: { left: '17px', top: '29px', width: '991px', 'border-radius': '23px' },
			data: { html, eigeneEinstellung: 'unverändert' },
		} } } });
		const migrated = migriereVisProjektText(project);
		expect(migrated.geaendert).to.equal(true);
		expect(migrated.text).to.include('"left":"17px"');
		expect(migrated.text).to.include('"border-radius":"23px"');
		expect(migrated.text).to.include('eigeneEinstellung');
		const savedHtml = JSON.parse(migrated.text).Bewässerung_Schnell.widgets.custom.data.html;
		const encoded = savedHtml.split('atob("')[1].split('"')[0];
		const script = Buffer.from(encoded, 'base64').toString('utf8');
		expect(script).to.include('schalter("Winterpause", "smart-watering.0.control.pause.active", true)');
		expect(script).not.to.include('control.pause.status');
	});
});


describe('VIS-2 threshold button and red loop switch label', () => {
	it('repairs the broken threshold script and labels only the red loop switch without replacing layout', () => {
		const { scripts } = encodedScripts();
		const broken = scripts.find(source => source.includes('bw-schwellen-kurz'))
			.replace('function wetterVomVentil() { return true; }', 'function wetterVomVentil() { return true; });');
		const html = '<div id="bw-schwellen-kurz"></div><script>eval(decodeURIComponent(escape(atob("' + Buffer.from(broken).toString('base64') + '"))))</script>';
		const full = scripts.find(source => source.includes('bw-schwellen-fenster'));
		const brokenFull = full.replace(/function wetterVomVentil\(\)[\s\S]*?(?=  function karte\(e\))/, 'function wetterVomVentil() { return true; }\n    input.onblur = schreiben;\n    return row;\n  }\n  ');
		const fullHtml = '<div id="bw-schwellen-fenster"></div><script>eval(decodeURIComponent(escape(atob("' + Buffer.from(brokenFull).toString('base64') + '"))))</script>';
		const widgets = {
			custom: { tpl: 'tplHtml', style: { left: '17px', width: '991px' }, data: { html } },
			customFull: { tpl: 'tplHtml', style: { left: '72px', width: '1100px' }, data: { html: fullHtml } },
		};
		widgets.loop = {
			tpl: 'tplBulbOnOffCtrl', style: { left: '34px' },
			data: { oid: 'smart-watering.0.loopControl.active' },
		};
		widgets.redLabel = {
			tpl: 'tplHtml', style: { left: '148px', width: '540px' },
			data: { html: '<div style="color:#ef1f2b">Ein/Aus: Bewässerung stoppen</div>', 'visibility-oid': 'smart-watering.0.loopControl.active' },
		};
		widgets.bwLoopDescription = {
			tpl: 'tplHtml', style: { left: '155px' },
			data: { html: '<div id="bw-loop-description" style="color:#ffffff">Schleife</div>' },
		};
		widgets.valve = {
			tpl: 'tplBulbOnOffCtrl', style: { left: '41px' },
			data: { oid: 'smart-watering.0.valve1.control.valve1OffOn' },
		};
		const migrated = migriereVisProjektText(JSON.stringify({ Bewässerung_fertig: { widgets } }));
		expect(migrated.geaendert).to.equal(true);
		const saved = JSON.parse(migrated.text).Bewässerung_fertig.widgets;
		expect(saved.custom.style.left).to.equal('17px');
		expect(saved.custom.style.width).to.equal('991px');
		const repairedHtml = saved.custom.data.html;
		const encoded = repairedHtml.split('atob("')[1].split('"')[0];
		const repaired = Buffer.from(encoded, 'base64').toString('utf8');
		expect(() => new Function(repaired)).not.to.throw();
		expect(repaired).to.include('function wetterAdd(');
		expect(repaired).to.include('vis.changeView("Bewässerung_Schwellen")');
		const fullEncoded = saved.customFull.data.html.split('atob("')[1].split('"')[0];
		const repairedFull = Buffer.from(fullEncoded, 'base64').toString('utf8');
		expect(() => new Function(repairedFull)).not.to.throw();
		expect(repairedFull).to.include('function schalter(id)');
		expect(repairedFull).to.include('for (var n = 1; n <= 32; n++)');
		expect(repairedFull).to.include('function wetterAdd(');
		expect(saved.customFull.style.left).to.equal('72px');
		expect(saved.loop.data).not.to.have.property('description');
		expect(saved.loop.style.left).to.equal('34px');
		expect(saved).not.to.have.property('bwLoopDescription');
		expect(saved.redLabel.data.html).to.include('Schleife: Bewässerung stoppen');
		expect(saved.redLabel.data.html).to.include('color:#ef1f2b');
		expect(saved.redLabel.data['visibility-oid']).to.equal('smart-watering.0.loopControl.active');
		expect(saved.redLabel.data['visibility-cond']).to.equal('==');
		expect(saved.redLabel.data['visibility-val']).to.equal(0);
		expect(saved.redLabel.style.left).to.equal('148px');
		expect(saved.valve.data).not.to.have.property('description');
		expect(saved.valve.style.left).to.equal('41px');
		expect(migriereVisProjektText(migrated.text).geaendert).to.equal(false);
	});
});

describe('VIS-2 quick-view German labels and canonical IDs', () => {
	it('repairs an installed quick view without replacing custom layout', () => {
		const quick = encodedScripts().scripts.find(source => source.includes('bw-schnell-root'));
		const broken = quick
			.replace('["Wiederholungen", "repetitions", 1, 99]', '["repetitions", "repetitions", 1, 99]')
			.replace('zahlFenster("Wiederholungen", "repetitions", 1, 99)', 'zahlFenster("repetitions", "repetitions", 1, 99)')
			.replace('feldLabel("Ventil")', 'feldLabel("valve")')
			.replace('["Invertieren", pb + "inverted"]', '["inverted", pb + "inverted"]')
			.replace('/pump(\\d+)\\.config\\.(nightQuietActive|inverted)$/', '/Pumpe(\\d+)\\.config\\.(nightQuietActive|inverted)$/');
		const html = '<div id="bw-schnell-root"></div><script>eval(decodeURIComponent(escape(atob("' + Buffer.from(broken).toString('base64') + '")));</script>';
		const project = JSON.stringify({ Bewässerung_Schnell: { widgets: { custom: {
			style: { left: '19px', top: '31px', width: '887px', 'border-radius': '21px' },
			data: { html, eigeneEinstellung: 'unverändert' },
		} } } });
		const migrated = migriereVisProjektText(project);
		expect(migrated.geaendert).to.equal(true);
		expect(migrated.text).to.include('"left":"19px"');
		expect(migrated.text).to.include('"border-radius":"21px"');
		expect(migrated.text).to.include('eigeneEinstellung');
		const savedHtml = JSON.parse(migrated.text).Bewässerung_Schnell.widgets.custom.data.html;
		const encoded = savedHtml.split('atob("')[1].split('"')[0];
		const script = Buffer.from(encoded, 'base64').toString('utf8');
		expect(script).to.include('zahlFenster("Wiederholungen", "repetitions", 1, 99)');
		expect(script).to.include('feldLabel("Ventil")');
		expect(script).to.include('["Invertieren", pb + "inverted"]');
		expect(script).to.include('/pump(\\d+)\\.config\\.(nightQuietActive|inverted)$/');
	});
});
