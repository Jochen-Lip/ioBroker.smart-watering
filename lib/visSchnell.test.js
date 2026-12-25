'use strict';

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function schnellSkript() {
	const file = path.join(__dirname, '..', 'admin', 'vis-vorlage.json');
	const vis = JSON.parse(fs.readFileSync(file, 'utf8'));
	const html = vis.Bewässerung_Schnell.widgets.w000328.data.html;
	const match = html.match(/atob\("([A-Za-z0-9+/=]+)"\)/);
	expect(match, 'eingebettetes Schnell-Skript').to.not.equal(null);
	return Buffer.from(match[1], 'base64').toString('utf8');
}

describe('VIS Schnell ändern / Schleifenanzeige', () => {
	it('ist gültiges JavaScript und sperrt Schleifen-Schreibzugriffe bei Automatik', () => {
		const code = schnellSkript();
		expect(() => new vm.Script(code)).to.not.throw();
		expect(code).to.include('function schalter(text, id, gross, nurAnzeige)');
		expect(code).to.include('if (/\\.loopControl\\.valve\\d+$/.test(id) && an(NS + ".loopControl.active")) return;');
		expect(code).to.include(
			'schalter("Schleife", "smart-watering.0.loopControl.valve" + n, false, an(NS + ".loopControl.active"))',
		);
		expect(code).to.include('if (nurAnzeige) {');
		expect(code).to.include('} else {\n      wrap.onclick = function () { schalte(id, !on); };');
	});
});


describe('VIS Schnell ändern / Winterpause', () => {
	it('schaltet Winterpause per Klick und lässt die automatische Schleife nur anzeigen', () => {
		const writes = [];
		const subscriptions = [];
		function element(tag) {
			const el = {
				tagName: tag,
				style: {},
				children: [],
				childNodes: [],
				attributes: {},
				appendChild(child) { this.children.push(child); this.childNodes = this.children; return child; },
				removeChild(child) { this.children.splice(this.children.indexOf(child), 1); this.childNodes = this.children; },
				setAttribute(name, value) { this.attributes[name] = String(value); },
				getAttribute(name) { return this.attributes[name] ?? null; },
				querySelector() { return null; },
				addEventListener() {},
			};
			Object.defineProperty(el, 'firstChild', { get() { return this.children[0] || null; } });
			return el;
		}
		const root = element('div');
		const values = {
			'smart-watering.0.loopControl.active': true,
			'smart-watering.0.control.pause.active': false,
			'smart-watering.0.gardenPumpControl.config.nightQuietActive': false,
			'smart-watering.0.loopControl.valve1': true,
			'smart-watering.0.valve1.threshold.humidityActive': false,
			'smart-watering.0.valve1.config.wateringDuration': 1,
			'smart-watering.0.valve1.config.repetitions': 1,
		};
		const states = { bind() {}, unbind() {}, attr(key) { return this[key]; } };
		for (const [id, value] of Object.entries(values)) states[id + '.val'] = value;
		const vis = {
			states,
			onChangeCallbacks: [],
			setValue(id, value) { writes.push([id, value]); },
			subscribe(ids) { subscriptions.push(...ids); },
		};
		const document = {
			activeElement: null,
			getElementById(id) { return id === 'bw-schnell-root' ? root : null; },
			createElement: element,
			addEventListener() {},
		};
		vm.runInNewContext(schnellSkript(), {
			window: { vis }, vis, document,
			setTimeout() {}, setInterval() { return 1; }, clearInterval() {},
		});
		function findSwitch(node, label) {
			if (node.children && node.children.some(child => child.textContent === label)) return node;
			for (const child of node.children || []) {
				const found = findSwitch(child, label);
				if (found) return found;
			}
			return null;
		}
		const winter = findSwitch(root, 'Winterpause');
		const loop = findSwitch(root, 'Schleife');
		expect(winter).to.not.equal(null);
		expect(winter.onclick).to.be.a('function');
		winter.onclick();
		expect(writes).to.deep.equal([['smart-watering.0.control.pause.active', true]]);
		expect(loop.getAttribute('role')).to.equal('img');
		expect(loop.onclick).to.equal(undefined);
		for (const id of ['control.pause.from', 'control.pause.to', 'control.status']) {
			expect(subscriptions).to.include('smart-watering.0.' + id);
		}
	});
});


describe('VIS Schnell ändern / deutsche Texte und kanonische IDs', () => {
	function starteSchnellAnsicht(values) {
		const writes = [];
		function element(tag) {
			const el = {
				tagName: tag,
				style: {},
				children: [],
				childNodes: [],
				attributes: {},
				listeners: {},
				appendChild(child) { this.children.push(child); this.childNodes = this.children; return child; },
				removeChild(child) { this.children.splice(this.children.indexOf(child), 1); this.childNodes = this.children; },
				setAttribute(name, value) { this.attributes[name] = String(value); },
				getAttribute(name) { return this.attributes[name] ?? null; },
				querySelector(selector) {
					const match = selector.match(/^input\[aria-label="([^"]+)"\]$/);
					if (!match) return null;
					function find(node) {
						if (node.tagName === 'input' && node.getAttribute('aria-label') === match[1]) return node;
						for (const child of node.children || []) {
							const found = find(child);
							if (found) return found;
						}
						return null;
					}
					return find(this);
				},
				addEventListener(type, callback) { this.listeners[type] = callback; },
			};
			Object.defineProperty(el, 'firstChild', { get() { return this.children[0] || null; } });
			return el;
		}
		const root = element('div');
		const states = { bind() {}, unbind() {}, attr(key) { return this[key]; } };
		for (const [id, value] of Object.entries(values)) states[id + '.val'] = value;
		const vis = {
			states,
			onChangeCallbacks: [],
			setValue(id, value) { writes.push([id, value]); },
			subscribe() {},
		};
		const document = {
			activeElement: null,
			getElementById(id) { return id === 'bw-schnell-root' ? root : null; },
			createElement: element,
			addEventListener() {},
		};
		vm.runInNewContext(schnellSkript(), {
			window: { vis }, vis, document,
			setTimeout() {}, setInterval() { return 1; }, clearInterval() {},
		});
		return { root, writes };
	}

	function findeText(node, text) {
		if (node.textContent === text) return true;
		return (node.children || []).some(child => findeText(child, text));
	}

	function findeSchalter(node, label) {
		if (node.children && node.children.some(child => child.textContent === label)) return node;
		for (const child of node.children || []) {
			const found = findeSchalter(child, label);
			if (found) return found;
		}
		return null;
	}

	it('übernimmt Alle-Werte über die englischen Vorgabepunkte und zeigt deutsche Labels', () => {
		const values = {
			'smart-watering.0.loopControl.active': false,
			'smart-watering.0.control.pause.active': false,
			'smart-watering.0.gardenPumpControl.config.nightQuietActive': false,
			'smart-watering.0.control.preset.allActive': true,
			'smart-watering.0.control.preset.wateringDuration': 1,
			'smart-watering.0.control.preset.repetitions': 3,
			'smart-watering.0.pumps.pump1.config.nightQuietActive': false,
			'smart-watering.0.pumps.pump1.config.inverted': false,
		};
		for (const nr of [1, 2]) {
			values[`smart-watering.0.valve${nr}.threshold.humidityActive`] = false;
			values[`smart-watering.0.valve${nr}.threshold.temperatureActive`] = false;
			values[`smart-watering.0.valve${nr}.threshold.waterActive`] = false;
			values[`smart-watering.0.valve${nr}.config.wateringDuration`] = 9;
			values[`smart-watering.0.valve${nr}.config.repetitions`] = 8;
		}
		const { root, writes } = starteSchnellAnsicht(values);
		for (const label of ['Wiederholungen', 'Invertieren']) {
			expect(findeText(root, label), label).to.equal(true);
		}
		expect(schnellSkript()).to.include('feldLabel("Ventil")');
		expect(findeText(root, 'repetitions')).to.equal(false);
		expect(findeText(root, 'inverted')).to.equal(false);

		const dauer = root.querySelector('input[aria-label="Ventilzeit min"]');
		const wiederholungen = root.querySelector('input[aria-label="Wiederholungen"]');
		expect(dauer.value).to.equal('1');
		expect(wiederholungen.value).to.equal('3');
		dauer.value = '7';
		dauer.listeners.change();
		wiederholungen.value = '4';
		wiederholungen.listeners.change();
		expect(writes.slice(0, 2)).to.deep.equal([
			['smart-watering.0.control.preset.wateringDuration', 7],
			['smart-watering.0.control.preset.repetitions', 4],
		]);
		findeSchalter(root, 'Invertieren').onclick();
		findeSchalter(root, 'Feuchte').onclick();
		expect(writes.slice(2)).to.deep.equal([
			['smart-watering.0.pumps.pump1.config.inverted', true],
			['smart-watering.0.valve1.threshold.humidityActive', true],
		]);
	});
});
