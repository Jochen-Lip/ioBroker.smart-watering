'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'admin', 'layout-src', '11-liveanzeige.js'), 'utf8');

function contextMitPumpenIds() {
	const start = source.indexOf('    var PUMP_FELD_IDS = {');
	const end = source.indexOf('    function pumpRowText', start);
	expect(start).to.be.greaterThan(-1);
	expect(end).to.be.greaterThan(start);
	const context = { BW_ADAPTER_NS: 'smart-watering.0' };
	vm.runInNewContext(source.slice(start, end), context);
	return context;
}

describe('Admin Pumpenpanel / kanonische Datenpunkte', () => {
	it('bildet sichtbare deutsche Felder vollständig auf englische IDs ab', () => {
		const context = contextMitPumpenIds();
		const expected = {
			Ventilgesteuert: 'valveControlled',
			Ventile: 'valves',
			NachtruheAktiv: 'nightQuietActive',
			NachtruheVon: 'nightQuietFrom',
			NachtruheBis: 'nightQuietUntil',
			Invertieren: 'inverted',
			Reparatur: 'repair',
			Wartung: 'maintenance',
			Parallel: 'parallel',
			ParallelPumpen: 'parallelPumps',
			TankPauseSchleife: 'pauseLoopForTank',
			Sicherheit: 'safety',
			Ausgang: 'output',
		};
		for (const [key, id] of Object.entries(expected)) {
			expect(context.pumpFeldId(1, key)).to.equal(`smart-watering.0.pumps.pump1.config.${id}`);
		}
		expect(context.pumpFeldId(1, 'valveControlled')).to.equal('smart-watering.0.pumps.pump1.config.valveControlled');
	});

	it('liest kanonische IDs und behält die deutschen Panel-Schlüssel für die Anzeige', () => {
		const context = contextMitPumpenIds();
		context.PUMP_SZENARIO_KEYS = ['Ventilgesteuert', 'Ventile', 'NachtruheAktiv', 'Invertieren'];
		const requested = [];
		const states = {
			'smart-watering.0.pumps.pump1.config.valveControlled': true,
			'smart-watering.0.pumps.pump1.config.valves': '1,2,3,4',
			'smart-watering.0.pumps.pump1.config.nightQuietActive': false,
			'smart-watering.0.pumps.pump1.config.inverted': false,
			'smart-watering.0.pumps.pump1.displays.status': 'Bereit',
		};
		context.getStateViaAdmin = (socket, id, callback) => {
			requested.push(id);
			callback(null, { val: states[id] });
		};
		const start = source.indexOf('    function stateInhalt');
		const end = source.indexOf('    function schreibePumpWerte', start);
		vm.runInNewContext(source.slice(start, end), context);
		let values;
		context.liesPumpWerte(null, 1, (err, result) => {
			expect(err).to.equal(null);
			values = result;
		});
		expect(values.Ventilgesteuert).to.equal(true);
		expect(values.Ventile).to.equal('1,2,3,4');
		expect(values.NachtruheAktiv).to.equal(false);
		expect(values.Invertieren).to.equal(false);
		expect(requested).to.not.include('smart-watering.0.pumps.pump1.config.Ventilgesteuert');
		expect(requested).to.not.include('smart-watering.0.pumps.pump1.config.Ventile');
	});

	it('speichert Panel-Werte ausschließlich in kanonische IDs', () => {
		const context = contextMitPumpenIds();
		const writes = [];
		context.setStateViaAdmin = (socket, id, value, callback) => {
			writes.push([id, value]);
			callback(null);
		};
		const start = source.indexOf('    function schreibePumpWerte');
		const end = source.indexOf('    function pumpZusatzHatInhalt', start);
		vm.runInNewContext(source.slice(start, end), context);
		let finished = false;
		context.schreibePumpWerte(null, 1, {
			Ventilgesteuert: true,
			Ventile: '1,2,3,4',
			NachtruheAktiv: false,
			Invertieren: false,
		}, () => { finished = true; });
		expect(finished).to.equal(true);
		expect(writes).to.deep.equal([
			['smart-watering.0.pumps.pump1.config.valveControlled', true],
			['smart-watering.0.pumps.pump1.config.valves', '1,2,3,4'],
			['smart-watering.0.pumps.pump1.config.nightQuietActive', false],
			['smart-watering.0.pumps.pump1.config.inverted', false],
		]);
	});
});
