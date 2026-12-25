'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'admin', 'layout-src', '12-vis-tank-pumpe.js'), 'utf8');

function contextMitTankIds() {
	const start = source.indexOf('    var TANK_FELD_KEYS = [');
	const end = source.indexOf('    var TANK_OBJ_FELDER = [', start);
	expect(start).to.be.greaterThan(-1);
	expect(end).to.be.greaterThan(start);
	const context = { BW_ADAPTER_NS: 'smart-watering.0' };
	vm.runInNewContext(source.slice(start, end), context);
	return context;
}

describe('Admin Tankpanel / Pumpenauswahl', () => {
	it('liest die freie Pumpenauswahl aus dem kanonischen Datenpunkt pumps', () => {
		const context = contextMitTankIds();
		const requested = [];
		context.getStateViaAdmin = (socket, id, callback) => {
			requested.push(id);
			const values = {
				'smart-watering.0.waterTankControl.Tank1.config.controlPump': true,
				'smart-watering.0.waterTankControl.Tank1.config.pumps': '2',
			};
			callback(null, Object.prototype.hasOwnProperty.call(values, id) ? { val: values[id] } : null);
		};
		let values;
		context.liesTankWerte(null, 1, (err, result) => {
			expect(err).to.equal(null);
			values = result;
		});
		expect(values.PumpeSteuern).to.equal(true);
		expect(values.Pumpen).to.equal('2');
		expect(requested).to.include('smart-watering.0.waterTankControl.Tank1.config.pumps');
		expect(requested).to.not.include('smart-watering.0.waterTankControl.Tank1.config.Pumpen');
	});

	it('setzt bei gespeicherter Auswahl 2 ausschliesslich den Haken bei Pumpe 2', () => {
		const host = {
			isConnected: true,
			innerHTML: '',
			labels: [],
			appendChild(label) { this.labels.push(label); },
		};
		const hidden = { value: '2' };
		const panel = {
			_bwTankPumpenListe: [
				{ nr: 1, name: 'Pumpe1', ausgang: 'test.p1', invertieren: false },
				{ nr: 2, name: 'Pumpe2', ausgang: 'test.p2', invertieren: false },
			],
			querySelector(selector) {
				if (selector === '[data-bw-tank-pumpen-list="1"]') return host;
				if (selector === '[data-bw-tank="Pumpen"]') return hidden;
				return null;
			},
			ownerDocument: {
				createElement() {
					return {
						children: [],
						setAttribute(key, value) { this[key] = value; },
						appendChild(child) { this.children.push(child); },
					};
				},
			},
		};
		const context = {
			parseParallelAuswahl: value => String(value || '').split(',').filter(Boolean).map(Number),
			ladeTankPumpenListe: (panel, done) => done(panel._bwTankPumpenListe),
			aktualisiereTankAktuell() {},
		};
		const start = source.indexOf('    function zeichneTankPumpenWahl(panel)');
		const end = source.indexOf('    function merkeTankPumpenWahl(panel)', start);
		vm.runInNewContext(source.slice(start, end), context);
		context.zeichneTankPumpenWahl(panel);
		expect(host.labels).to.have.length(2);
		expect(host.labels[0].children[0].checked).to.equal(false);
		expect(host.labels[1].children[0].checked).to.equal(true);
	});

	it('schreibt die Panel-Werte in englische Tank-Datenpunkte', () => {
		const context = contextMitTankIds();
		const writes = [];
		context.ensureTankObjectsViaAdmin = (socket, nr, callback) => callback(null);
		context.setStateViaAdmin = (socket, id, value, callback) => {
			writes.push([id, value]);
			callback(null);
		};
		const start = source.indexOf('    function schreibeTankWerte(socket, nr, werte, done)');
		const end = source.indexOf('    function tankPanelHtml', start);
		vm.runInNewContext(source.slice(start, end), context);
		let finished = false;
		context.schreibeTankWerte(null, 1, { PumpeSteuern: true, Pumpen: '1,2' }, () => { finished = true; });
		expect(finished).to.equal(true);
		expect(JSON.parse(JSON.stringify(writes))).to.deep.equal([
			['smart-watering.0.waterTankControl.Tank1.config.controlPump', true],
			['smart-watering.0.waterTankControl.Tank1.config.pumps', '1,2'],
		]);
	});
});
