'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { enthaeltLegacyBindings, ensureVis2Project, migriereVisProjektText, schreibeVisKartennamen, visProjekt, VIS_VERSION } = require('./ensureVis2');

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

		delete files['smart-watering/vis-views.json'];
		const fresh = await ensureVis2Project(adapter);
		expect(fresh).to.deep.equal({ geschrieben: true, grund: 'neu' });
		expect(files['smart-watering/vis-views.json']).to.include('Bewässerung_fertig');
		expect(files['smart-watering/ansicht.html']).to.be.a('string').and.not.empty;
	});
});


describe('VIS-2 winter pause and night quiet display', () => {
	function stopScript() {
		return encodedScripts().scripts.find(source => source.includes('bw-stopps-root'));
	}

	function displayedLines(states, now = '2026-12-25T12:00:00') {
		class Element {
			constructor(tag) {
				this.tag = tag;
				this.children = [];
				this.style = {};
				this.attributes = {};
				this.textContent = '';
			}
			get firstChild() { return this.children[0] || null; }
			setAttribute(key, value) { this.attributes[key] = value; }
			getAttribute(key) { return this.attributes[key] || null; }
			appendChild(child) { this.children.push(child); return child; }
			removeChild(child) { this.children.splice(this.children.indexOf(child), 1); }
		}
		const elements = { 'bw-stopps-root': new Element('div') };
		const RealDate = Date;
		class FixedDate extends RealDate {
			constructor(...args) { super(...(args.length ? args : [now])); }
		}
		const context = {
			document: {
				getElementById: id => elements[id] || null,
				createElement: tag => new Element(tag),
			},
			vis: {
				states: Object.fromEntries(Object.entries(states).map(([id, value]) => [`${id}.val`, value])),
				onChangeCallbacks: [],
				subscribe: () => {},
			},
			window: {},
			Date: FixedDate,
			setInterval: () => 1,
			clearInterval: () => {},
		};
		vm.runInNewContext(stopScript(), context);
		return elements['bw-stopps-root'].children.map(row => row.children[1].textContent);
	}

	it('shows green only while winter pause is inactive', () => {
		expect(displayedLines({ 'smart-watering.0.control.pause.active': false })).to.deep.equal(['Keine Winterpause']);
		expect(displayedLines({
			'smart-watering.0.control.pause.active': true,
			'smart-watering.0.control.pause.to': '28.02.2027',
		})).to.deep.equal(['Winterpause bis 28.02.2027 – keine Bewässerung']);
	});

	it('shows night quiet alone and together with winter pause without contradictions', () => {
		expect(displayedLines({
			'smart-watering.0.control.pause.active': false,
			'smart-watering.0.gardenPumpControl.displays.nightQuietCurrentlyActive': true,
		})).to.deep.equal(['Keine Winterpause', 'Nachtruhe – keine Bewässerung']);
		expect(displayedLines({
			'smart-watering.0.control.pause.active': true,
			'smart-watering.0.control.pause.to': '28.02.2027',
			'smart-watering.0.pumps.pump1.config.nightQuietActive': true,
			'smart-watering.0.pumps.pump1.config.nightQuietFrom': '22:00',
			'smart-watering.0.pumps.pump1.config.nightQuietUntil': '06:00',
		}, '2026-12-25T23:00:00')).to.deep.equal([
			'Winterpause bis 28.02.2027 – keine Bewässerung',
			'Nachtruhe bis 06:00 – keine Bewässerung',
		]);
	});

	it('uses global night quiet settings even if the calculated display state is stale', () => {
		expect(displayedLines({
			'smart-watering.0.gardenPumpControl.displays.nightQuietCurrentlyActive': false,
			'smart-watering.0.gardenPumpControl.config.nightQuietActive': true,
			'smart-watering.0.gardenPumpControl.config.nightQuietFrom': '22:00 Uhr',
			'smart-watering.0.gardenPumpControl.config.nightQuietUntil': '07:00 Uhr',
		}, '2026-12-25T23:00:00')).to.deep.equal(['Keine Winterpause', 'Nachtruhe bis 07:00 – keine Bewässerung']);
		expect(displayedLines({
			'smart-watering.0.gardenPumpControl.config.nightQuietActive': true,
			'smart-watering.0.gardenPumpControl.config.nightQuietFrom': '22:00 Uhr',
			'smart-watering.0.gardenPumpControl.config.nightQuietUntil': '07:00 Uhr',
		}, '2026-12-25T13:00:00')).to.deep.equal(['Keine Winterpause']);
	});

	it('migrates an installed contradictory display without changing custom layout', () => {
		const broken = stopScript().replace('if (!an(PAUSE)) box.appendChild(zeile("Keine Winterpause", "#27f91a"));', 'box.appendChild(zeile("Keine Winterpause", "#27f91a"));');
		const html = '<div id="bw-stopps-root"></div><script>eval(decodeURIComponent(escape(atob("' + Buffer.from(broken).toString('base64') + '"))))</script>';
		const project = JSON.stringify({ Bewässerung_fertig: { widgets: { custom: {
			style: { left: '17px', top: '29px', width: '991px', 'border-radius': '23px' },
			data: { html, eigeneEinstellung: 'unverändert' },
		} } } });
		const migrated = migriereVisProjektText(project);
		expect(migrated.geaendert).to.equal(true);
		const widget = JSON.parse(migrated.text).Bewässerung_fertig.widgets.custom;
		expect(widget.style.left).to.equal('17px');
		expect(widget.style['border-radius']).to.equal('23px');
		expect(widget.data.eigeneEinstellung).to.equal('unverändert');
		const encoded = widget.data.html.split('atob("')[1].split('"')[0];
		expect(Buffer.from(encoded, 'base64').toString('utf8')).to.equal(stopScript());
		expect(migriereVisProjektText(migrated.text).geaendert).to.equal(false);
	});
});

describe('VIS-2 valve names from the configuration', () => {
	it('updates legacy and canonical card markers while preserving custom layout', async () => {
		const widgets = {
			custom1: { style: { left: '17px', width: '210px' }, data: { html: '<div data-bw-name="Ventil1">Ventil1</div>' } },
			custom2: { style: { left: '240px', width: '210px' }, data: { html: '<div data-bw-name="valve2">valve2</div>' } },
		};
		let saved = '';
		const adapter = {
			log: { info: () => {} },
			readFile: (instance, rel, callback) => callback(null, JSON.stringify({ Bewässerung_fertig: { widgets } })),
			writeFile: (instance, rel, content, callback) => { saved = String(content); callback(null); },
		};
		const result = await schreibeVisKartennamen(adapter, { valve1: 'Rasen1', valve2: 'Haus2' });
		expect(result.geaendert).to.equal(2);
		const stored = JSON.parse(saved).Bewässerung_fertig.widgets;
		expect(stored.custom1.data.html).to.include('data-bw-name="valve1"');
		expect(stored.custom1.data.html).to.include('>Rasen1</div>');
		expect(stored.custom2.data.html).to.include('>Haus2</div>');
		expect(stored.custom1.style.left).to.equal('17px');
		expect(stored.custom2.style.left).to.equal('240px');
	});

	it('normalizes the legacy markers from the installed project during migration', () => {
		const project = JSON.stringify({ Bewässerung_fertig: { widgets: { custom: {
			style: { left: '19px' }, data: { html: '<div data-bw-name="Ventil3">valve3</div>' },
		} } } });
		const migrated = migriereVisProjektText(project);
		expect(migrated.geaendert).to.equal(true);
		expect(migrated.text).to.include('data-bw-name=\\"valve3\\"');
		expect(JSON.parse(migrated.text).Bewässerung_fertig.widgets.custom.style.left).to.equal('19px');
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


describe('VIS-2 instance-independent object bindings', () => {
	it('creates a fresh project for smart-watering.1', () => {
		const project = visProjekt('smart-watering.1');
		const text = JSON.stringify(project);
		expect(text).to.include('smart-watering.1.valve1.config.wateringDuration');
		expect(text).not.to.match(/smart-watering\.0\./);
	});

	it('migrates all existing bindings to smart-watering.1 and preserves layout', () => {
		const project = JSON.stringify({ Bewässerung_fertig: { widgets: { custom: {
			style: { left: '23px', width: '456px' },
			data: { oid: 'smart-watering.0.valve1.config.wateringDuration', html: '<div>Custom</div>' },
		} } } });
		const migrated = migriereVisProjektText(project, 'smart-watering.1');
		expect(migrated.geaendert).to.equal(true);
		const widget = JSON.parse(migrated.text).Bewässerung_fertig.widgets.custom;
		expect(widget.data.oid).to.equal('smart-watering.1.valve1.config.wateringDuration');
		expect(widget.data.html).to.equal('<div>Custom</div>');
		expect(widget.style).to.deep.equal({ left: '23px', width: '456px' });
		expect(migrated.text).not.to.match(/smart-watering\.0\./);
	});
});
