'use strict';

const { expect } = require('chai');
const { buildGlobals } = require('./engine');
const runEngine = require('./engineCore');

function createLoopFixture(count) {
	const states = {};
	const objects = {};
	const set = (id, val, ack = true) => {
		states[id] = { val, ack, from: 'test' };
	};
	set('smart-watering.0.loopControl.active', false);
	set('smart-watering.0.control.scheduleEnabled', false);
	set('smart-watering.0.control.Pause.active', false);
	set('smart-watering.0.control.Pause.from', '');
	set('smart-watering.0.control.Pause.to', '');
	set('smart-watering.0.gardenPumpControl.config.nightQuietActive', false);
	set('smart-watering.0.control.weatherData.threshold.exceeded', false);
	set('smart-watering.0.loopControl.pauseBetweenSec', 0);
	set('smart-watering.0.loopControl.totalTimeMaxMin', 0);
	for (let nr = 1; nr <= count; nr += 1) {
		const base = `smart-watering.0.valve${nr}`;
		set(`${base}.config.valve${nr}Output`, `alias.0.garden.valve${nr}`);
		set(`alias.0.garden.valve${nr}`, false);
		set(`${base}.config.enabled`, true);
		set(`smart-watering.0.loopControl.valve${nr}`, true);
		set(`${base}.config.wateringDuration`, 1);
		set(`${base}.config.repetitions`, 1);
		set(`${base}.control.currentRepetitions`, 0);
		set(`${base}.config.maintenance`, false);
		set(`${base}.config.underMaintenance`, false);
		set(`${base}.config.Parallel`, false);
		set(`${base}.control.Pause`, false);
		set(`${base}.control.active`, false);
		set(`${base}.control.state`, 1);
		set(`${base}.control.valve${nr}OffOn`, false);
		set(`${base}.threshold.humidityActive`, false);
		set(`${base}.threshold.temperatureActive`, false);
		set(`${base}.threshold.waterActive`, false);
		set(`${base}.control.thresholdLock`, false);
	}
	const shim = {
		getState: id => states[id] || null,
		existsState: id => !!states[id],
		setState: (id, val, ack) => {
			set(id, val, ack);
			return Promise.resolve();
		},
		setStateAsync: async (id, val, ack) => set(id, val, ack),
		getObject: id => objects[id] || null,
		existsObject: id => !!objects[id],
		getObjects: () => objects,
		createState: (id, val, common, callback) => {
			set(id, val);
			objects[id] = { _id: id, type: 'state', common };
			if (callback) callback();
		},
		deleteState: () => {},
		deleteChannel: () => {},
		on: () => ({}),
		unsubscribe: () => {},
		schedule: () => ({}),
		sendTo: () => {},
		getAstroDate: () => new Date(),
		getInstancesOfAdapter: () => [],
		instance: 'javascript.0',
		log: () => {},
	};
	const adapter = {
		namespace: 'smart-watering.0',
		config: {
			events: Array.from({ length: count }, (_, index) => ({ name: `alias.0.garden.valve${index + 1}` })),
			pumpEvents: [],
			tankEvents: [],
		},
	};
	const globals = buildGlobals(adapter, shim, count, {});
	globals.funktionstest = true;
	return { globals, states };
}

async function withEngine(count, callback) {
	const fixture = createLoopFixture(count);
	const api = runEngine(fixture.globals);
	try {
		return await callback(api.test, fixture.states);
	} finally {
		await Promise.resolve(api.stopEngine());
	}
}

function activeValves(test, count) {
	const active = [];
	for (let nr = 1; nr <= count; nr += 1) {
		if (test.getVal(`smart-watering.0.valve${nr}.control.active`, false)) active.push(nr);
	}
	return active;
}

describe('loop control with up to 32 valves', () => {
	it('starts exactly each requested valve and only its own hardware output', async () => {
		for (let nr = 1; nr <= 32; nr += 1) {
			await withEngine(32, test => {
				expect(test.startSchleife('manualStart', nr)).to.equal(true);
				expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(nr);
				expect(activeValves(test, 32)).to.deep.equal([nr]);
				for (let other = 1; other <= 32; other += 1) {
					expect(test.getVal(`alias.0.garden.valve${other}`, false)).to.equal(other === nr);
				}
			});
		}
	});

	it('never falls back to valve 3 when requested valve 2 is blocked', async () => {
		await withEngine(4, (test, states) => {
			states['smart-watering.0.valve2.control.thresholdLock'].val = true;
			expect(test.startSchleife('manualStart', 2)).to.equal(false);
			expect(activeValves(test, 4)).to.deep.equal([]);
			expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(0);
			expect(test.getVal('alias.0.garden.valve3', false)).to.equal(false);
		});
	});

	it('uses only selected valves for a global manual start', async () => {
		await withEngine(4, (test, states) => {
			for (const nr of [1, 3, 4]) states[`smart-watering.0.loopControl.valve${nr}`].val = false;
			expect(test.startSchleife('manualStart')).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([2]);
			expect(activeValves(test, 4)).to.deep.equal([2]);
		});
	});

	it('runs the selected automatic sequence 2, 4, 32 without gaps', async () => {
		await withEngine(32, async (test, states) => {
			for (let nr = 1; nr <= 32; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = [2, 4, 32].includes(nr);
			}
			states['smart-watering.0.loopControl.active'].val = true;
			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([2, 4, 32]);
			for (const nr of [2, 4, 32]) {
				expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(nr);
				expect(activeValves(test, 32)).to.deep.equal([nr]);
				test.ventilZyklusBeendet(test.ventile[nr - 1], 'Countdown beendet');
				await new Promise(resolve => setTimeout(resolve, 5));
			}
		});
	});
});
