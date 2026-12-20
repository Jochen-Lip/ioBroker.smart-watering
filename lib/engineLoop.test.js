'use strict';

const { expect } = require('chai');
const { buildGlobals } = require('./engine');
const runEngine = require('./engineCore');
const { uebernehmeVorgabeAufVentil } = require('./ensureAdapterStates');
const { FELDER } = require('./pumpSzenarien');

function createLoopFixture(count, options = {}) {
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
	set('smart-watering.0.control.preset.allActive', false);
	set('smart-watering.0.control.preset.wateringDuration', 0);
	set('smart-watering.0.control.preset.repetitions', 0);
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
		set(`${base}.config.parallelValves`, '');
		set(`${base}.config.flushMode`, false);
		set(`${base}.control.Pause`, false);
		set(`${base}.control.active`, false);
		set(`${base}.control.state`, 1);
		set(`${base}.control.valve${nr}OffOn`, false);
		set(`${base}.threshold.humidityActive`, false);
		set(`${base}.threshold.temperatureActive`, false);
		set(`${base}.measurements.humidityDisplay`, '– %');
		set(`${base}.measurements.externalTemperatureDisplay`, '– °C');
		set(`${base}.threshold.waterActive`, false);
		set(`${base}.threshold.humidityLower`, 0);
		set(`${base}.threshold.humidityValue`, 40);
		set(`${base}.threshold.humidityComparison`, true);
		set(`${base}.threshold.temperatureLower`, 0);
		set(`${base}.threshold.temperatureValue`, 25);
		set(`${base}.threshold.temperatureComparison`, true);
		set(`${base}.threshold.waterLower`, 20);
		set(`${base}.threshold.waterUpper`, 90);
		set(`${base}.threshold.waterComparison`, true);
		set(`${base}.threshold.waterTime`, 0);
		set(`${base}.threshold.invertWaterTime`, false);
		set(`${base}.threshold.waterDelay`, 1);
		set(`${base}.threshold.waterDelayOff`, 1);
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
			pumpEvents: options.pump ? [{ enabled: true, name: 'alias.0.garden.pump1' }] : [],
			tankEvents: [],
		},
	};
	if (options.pump) {
		for (const feld of FELDER) set(`smart-watering.0.pumps.pump1.config.${feld.key}`, feld.def);
		set('smart-watering.0.pumps.pump1.config.active', true);
		set('smart-watering.0.pumps.pump1.config.Ausgang', 'alias.0.garden.pump1');
		set('alias.0.garden.pump1', false);
		for (const [key, val] of Object.entries(options.pumpConfig || {})) {
			set(`smart-watering.0.pumps.pump1.config.${key}`, val);
		}
	}
	const globals = buildGlobals(adapter, shim, count, {});
	globals.funktionstest = true;
	return { globals, states };
}

async function withEngine(count, callback, options = {}) {
	const fixture = createLoopFixture(count, options);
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

describe('all-valve presets and thresholds', () => {
	it('distributes duration and repetitions to every existing valve through valve 32', async () => {
		await withEngine(32, (test, states) => {
			states['smart-watering.0.control.preset.allActive'].val = true;
			states['smart-watering.0.control.preset.wateringDuration'].val = 17;
			states['smart-watering.0.control.preset.repetitions'].val = 4;
			test.verteileVorgabe('wateringDuration', 1, 120);
			test.verteileVorgabe('repetitions', 1, 99);
			for (let nr = 1; nr <= 32; nr += 1) {
				expect(test.getVal(`smart-watering.0.valve${nr}.config.wateringDuration`, 0)).to.equal(17);
				expect(test.getVal(`smart-watering.0.valve${nr}.config.repetitions`, 0)).to.equal(4);
			}
			states['smart-watering.0.control.preset.allActive'].val = false;
			states['smart-watering.0.control.preset.wateringDuration'].val = 23;
			test.verteileVorgabe('wateringDuration', 1, 120);
			expect(test.getVal('smart-watering.0.valve2.config.wateringDuration', 0)).to.equal(17);
			expect(test.getVal('smart-watering.0.valve32.config.wateringDuration', 0)).to.equal(17);
		});
	});

	it('does not apply a stored preset to a new valve while Alle Ventile is off', async () => {
		const states = {
			'control.preset.allActive': { val: false },
			'control.preset.wateringDuration': { val: 18 },
			'control.preset.repetitions': { val: 5 },
			'valve32.config.wateringDuration': { val: 3 },
			'valve32.config.repetitions': { val: 2 },
		};
		const adapter = {
			getStateAsync: async id => states[id] || null,
			setStateAsync: async (id, val, ack) => {
				states[id] = { val, ack };
			},
		};
		await uebernehmeVorgabeAufVentil(adapter, 32);
		expect(states['valve32.config.wateringDuration'].val).to.equal(3);
		expect(states['valve32.config.repetitions'].val).to.equal(2);
		states['control.preset.allActive'].val = true;
		await uebernehmeVorgabeAufVentil(adapter, 32);
		expect(states['valve32.config.wateringDuration'].val).to.equal(18);
		expect(states['valve32.config.repetitions'].val).to.equal(5);
	});

	it('honours active, lower, upper and inverted humidity/temperature thresholds at valves 2 and 32', async () => {
		await withEngine(32, (test, states) => {
			for (const nr of [2, 32]) {
				for (const kind of ['humidity', 'temperature']) {
					const base = `smart-watering.0.valve${nr}`;
					const display = kind === 'humidity' ? 'humidityDisplay' : 'externalTemperatureDisplay';
					const upper = kind === 'humidity' ? 40 : 25;
					const unit = kind === 'humidity' ? '%' : '°C';
					states[`${base}.threshold.${kind}Active`].val = false;
					states[`${base}.measurements.${display}`].val = `99 ${unit}`;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
					expect(test.getVal(`${base}.control.thresholdLock`, null)).to.equal(false);

					states[`${base}.threshold.${kind}Active`].val = true;
					states[`${base}.threshold.${kind}Comparison`].val = true;
					states[`${base}.threshold.${kind === 'humidity' ? 'humidityValue' : 'temperatureValue'}`].val =
						upper;
					states[`${base}.measurements.${display}`].val = `${upper + 1} ${unit}`;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
					expect(test.getVal(`${base}.control.thresholdLock`, null)).to.equal(true);
					states[`${base}.measurements.${display}`].val = `${upper} ${unit}`;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
					expect(test.getVal(`${base}.control.thresholdLock`, null)).to.equal(false);

					states[`${base}.threshold.${kind}Comparison`].val = false;
					states[`${base}.threshold.${kind}Lower`].val = upper;
					states[`${base}.measurements.${display}`].val = `${upper - 1} ${unit}`;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
					expect(test.getVal(`${base}.control.thresholdLock`, null)).to.equal(false);
					states[`${base}.measurements.${display}`].val = `${upper} ${unit}`;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
					expect(test.getVal(`${base}.control.thresholdLock`, null)).to.equal(true);
					states[`${base}.threshold.${kind}Active`].val = false;
					test.aktualisiereSchwellePruefung(test.ventile[nr - 1]);
				}
			}
		});
	});

	it('uses water thresholds and applies safety time in the selected direction', async () => {
		await withEngine(2, (test, states) => {
			const v = test.ventile[1];
			const base = 'smart-watering.0.valve2';
			states[`${base}.config.waterType`] = { val: 'tank', ack: true };
			states[`${base}.config.waterSensor`] = { val: 'alias.0.garden.level2', ack: true };
			states['alias.0.garden.level2'] = { val: 10, ack: true };
			states[`${base}.threshold.waterActive`].val = true;
			test.aktualisiereWasserSchwelle(v);
			expect(v.lauf.wasserGesperrt).to.equal(true);
			states['alias.0.garden.level2'].val = 95;
			test.aktualisiereWasserSchwelle(v);
			expect(v.lauf.wasserGesperrt).to.equal(false);
			states[`${base}.threshold.waterComparison`].val = false;
			states['alias.0.garden.level2'].val = 10;
			test.aktualisiereWasserSchwelle(v);
			expect(v.lauf.wasserGesperrt).to.equal(true);

			states[`${base}.threshold.waterTime`].val = 7;
			expect(test.wasserVerzoegerungSek(v, true)).to.equal(7);
			expect(test.wasserVerzoegerungSek(v, false)).to.equal(0);
			states[`${base}.threshold.invertWaterTime`].val = true;
			expect(test.wasserVerzoegerungSek(v, true)).to.equal(0);
			expect(test.wasserVerzoegerungSek(v, false)).to.equal(7);
		});
	});
});

describe('required automatic and manual loop sequence', () => {
	it('continues a direct manual start with selected valves after the first switched valve', async () => {
		await withEngine(32, async (test, states) => {
			for (let nr = 1; nr <= 32; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = [2, 4, 32].includes(nr);
			}
			expect(test.startSchleife('manualStart', 4)).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([4, 32, 2]);
			expect(activeValves(test, 32)).to.deep.equal([4]);
			test.ventilZyklusBeendet(test.ventile[3], 'Countdown beendet');
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(32);
			test.ventilZyklusBeendet(test.ventile[31], 'Countdown beendet');
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(2);
		});
	});

	it('queues another manual valve without restarting or replacing the first active valve', async () => {
		await withEngine(4, (test, states) => {
			expect(test.startSchleife('manualStart', 2)).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([2, 3, 4, 1]);
			test.behandleVentilAusAnWechsel(test.ventile[2], {
				id: 'smart-watering.0.valve3.control.valve3OffOn',
				state: { val: true, ack: false },
				oldState: { val: false, ack: true },
			});
			expect(test.getVal(test.dp.schleifeAktuellesVentil, 0)).to.equal(2);
			expect(activeValves(test, 4)).to.deep.equal([2]);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([2, 3, 4, 1]);
		});
	});

	it('queues a previously unselected manual valve without rejecting it as disabled', async () => {
		await withEngine(4, async (test, states) => {
			for (let nr = 1; nr <= 4; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = nr === 1;
				states[`smart-watering.0.valve${nr}.config.enabled`].val = nr === 1;
			}
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1]);
			test.behandleVentilAusAnWechsel(test.ventile[1], {
				id: 'smart-watering.0.valve2.control.valve2OffOn',
				state: { val: true, ack: false },
				oldState: { val: false, ack: true },
			});
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1, 2]);
			expect(test.getVal('smart-watering.0.valve2.control.valve2OffOn', false)).to.equal(true);
			expect(activeValves(test, 4)).to.deep.equal([1]);
			test.ventilZyklusBeendet(test.ventile[0], 'Countdown beendet');
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(activeValves(test, 4)).to.deep.equal([2]);
			expect(test.getVal('smart-watering.0.valve2.control.valve2OffOn', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
		});
	});

	it('rearms a paused and completed valve 2 on a repeated manual ON command', async () => {
		await withEngine(4, async (test, states) => {
			for (let nr = 1; nr <= 4; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = nr === 1;
				states[`smart-watering.0.valve${nr}.config.enabled`].val = nr === 1;
			}
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			const valve2 = test.ventile[1];
			test.behandleVentilAusAnWechsel(valve2, {
				id: 'smart-watering.0.valve2.control.valve2OffOn',
				state: { val: true, ack: false },
				oldState: { val: false, ack: true },
			});
			states['smart-watering.0.valve2.control.Pause'].val = true;
			states['smart-watering.0.valve2.control.state'].val = 3;
			states['smart-watering.0.valve2.control.currentRepetitions'].val = 0;
			test.testLauf().ignoriert.add(2);
			test.behandleVentilAusAnWechsel(valve2, {
				id: 'smart-watering.0.valve2.control.valve2OffOn',
				state: { val: true, ack: false },
				oldState: { val: false, ack: true },
			});
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1, 2]);
			expect(test.getVal('smart-watering.0.valve2.control.Pause', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve2.control.currentRepetitions', 0)).to.be.greaterThan(0);
			expect(activeValves(test, 4)).to.deep.equal([1]);
			test.ventilZyklusBeendet(test.ventile[0], 'Countdown beendet');
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(activeValves(test, 4)).to.deep.equal([2]);
		});
	});

	it('keeps manually queued valves ON in VIS while only the current valve waters', async () => {
		await withEngine(4, (test, states) => {
			states['smart-watering.0.loopControl.valve2'].val = false;
			states['smart-watering.0.valve2.config.enabled'].val = false;
			for (const nr of [1, 3, 4]) {
				states[`smart-watering.0.valve${nr}.control.valve${nr}OffOn`].val = true;
				states[`alias.0.garden.valve${nr}`].val = true;
			}
			for (const nr of [1, 4]) {
				states[`smart-watering.0.valve${nr}.control.active`].val = true;
				states[`smart-watering.0.valve${nr}.display.Symbol`] = { val: 1, ack: true };
			}
			expect(test.startSchleife('manualStart', 3)).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([3, 4, 1]);
			expect(activeValves(test, 4)).to.deep.equal([3]);
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			expect(test.getVal('alias.0.garden.valve3', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve4', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.display.Symbol', null)).to.equal(0);
			expect(test.getVal('smart-watering.0.valve3.display.Symbol', null)).to.equal(1);
			expect(test.getVal('smart-watering.0.valve4.display.Symbol', null)).to.equal(0);
			expect(test.getVal('smart-watering.0.valve1.control.valve1OffOn', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve4.control.valve4OffOn', false)).to.equal(true);
		});
	});

	it('runs configured parallel partners only when they belong to the current loop queue', async () => {
		for (const automatic of [false, true]) {
			await withEngine(4, (test, states) => {
				states['smart-watering.0.valve2.config.Parallel'].val = true;
				states['smart-watering.0.valve2.config.parallelValves'].val = '3,4';
				for (let nr = 1; nr <= 4; nr += 1) {
					states[`smart-watering.0.loopControl.valve${nr}`].val = automatic ? nr >= 2 : nr === 2;
				}
				states['smart-watering.0.loopControl.active'].val = automatic;
				expect(test.startSchleife(automatic ? 'timer' : 'manualStart', automatic ? 0 : 2)).to.equal(true);
				expect(test.schleifeUeberspringGrund(test.ventile[1], { ohneParallelFuehrung: true })).to.equal('');
				expect(activeValves(test, 4)).to.deep.equal(automatic ? [2, 3, 4] : [2]);
				expect(test.getVal('alias.0.garden.valve1', false)).to.equal(false);
			});
		}
	});

	it('keeps repair blocks and the separate maintenance output test intact for parallel partners', async () => {
		await withEngine(4, (test, states) => {
			states['smart-watering.0.valve2.config.Parallel'].val = true;
			states['smart-watering.0.valve2.config.parallelValves'].val = '3,4';
			states['smart-watering.0.valve3.config.underMaintenance'].val = true;
			states['smart-watering.0.valve4.config.maintenance'].val = true;
			expect(test.startSchleife('manualStart', 2)).to.equal(true);
			expect(activeValves(test, 4)).to.deep.equal([2]);
			expect(test.getVal('alias.0.garden.valve3', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve4', false)).to.equal(false);
		});
	});

	it('allows valve 2 repair without an output while maintenance still requires one', async () => {
		await withEngine(2, (test, states) => {
			states['smart-watering.0.valve2.config.valve2Output'].val = '';
			states['smart-watering.0.valve2.config.maintenance'].val = true;
			test.behandleReparaturWechsel(test.ventile[1], {
				id: 'smart-watering.0.valve2.config.maintenance',
				state: { val: true, ack: false, from: 'user' },
				oldState: { val: false, ack: true },
			});
			test.sperreVentilOhneAusgang(2);
			expect(test.getVal('smart-watering.0.valve2.config.maintenance', false)).to.equal(true);
			states['smart-watering.0.valve2.config.underMaintenance'].val = true;
			test.sperreVentilOhneAusgang(2);
			expect(test.getVal('smart-watering.0.valve2.config.underMaintenance', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve2.config.maintenance', false)).to.equal(true);
		});
	});

	it('keeps a manual valve 2 repair command on and closes an existing output', async () => {
		await withEngine(2, (test, states) => {
			states['alias.0.garden.valve2'].val = true;
			states['smart-watering.0.valve2.config.maintenance'].val = true;
			test.behandleReparaturWechsel(test.ventile[1], {
				id: 'smart-watering.0.valve2.config.maintenance',
				state: { val: true, ack: false, from: 'user' },
				oldState: { val: false, ack: true },
			});
			expect(test.getVal('smart-watering.0.valve2.config.maintenance', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
		});
	});

	it('forces outputs off without a countdown and preserves only the maintenance exception', async () => {
		await withEngine(2, (test, states) => {
			states['alias.0.garden.valve2'].val = true;
			test.ablaufPruefe();
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
			states['smart-watering.0.valve2.config.underMaintenance'].val = true;
			states['alias.0.garden.valve2'].val = true;
			test.ablaufPruefe();
			expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
			states['smart-watering.0.valve2.config.underMaintenance'].val = false;
			test.ablaufPruefe();
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
		});
	});

	it('closes a manually queued hardware output until its countdown starts', async () => {
		await withEngine(4, (test, states) => {
			for (let nr = 1; nr <= 4; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = nr === 1;
				states[`smart-watering.0.valve${nr}.config.enabled`].val = nr === 1;
			}
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			states['alias.0.garden.valve2'].val = true;
			test.behandleAusgangNutzerWechsel({
				id: 'alias.0.garden.valve2',
				state: { val: true, ack: false, from: 'user' },
				oldState: { val: false, ack: true },
			});
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1, 2]);
			expect(activeValves(test, 4)).to.deep.equal([1]);
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
		});
	});

	it('cycles flush mode on and off and cannot reopen a paused valve', async () => {
		await withEngine(2, (test, states) => {
			states['smart-watering.0.valve2.config.flushMode'].val = true;
			expect(test.startSchleife('manualStart', 2)).to.equal(true);
			const v = test.ventile[1];
			expect(v.lauf.spuelTimer).not.to.equal(null);
			expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
			test.planeSpuelTakt(v);
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
			test.planeSpuelTakt(v);
			expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
			test.ventilPauseAktivieren(v);
			expect(v.lauf.spuelTimer).to.equal(null);
			test.planeSpuelTakt(v);
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
		});
	});
});


describe('configured pumps during manual valve runs', () => {
	it('switches the configured pump output on and off with a manual valve', async () => {
		await withEngine(
			2,
			async test => {
				expect(test.startSchleife('manualStart', 1)).to.equal(true);
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
				test.ventilBeenden(test.ventile[0], 'Testende');
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(false);
			},
			{ pump: true },
		);
	});

	it('follows only its assigned valve and never a waiting manual valve', async () => {
		await withEngine(
			2,
			async test => {
				expect(test.startSchleife('manualStart', 1)).to.equal(true);
				test.behandleVentilAusAnWechsel(test.ventile[1], true, false);
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
				expect(test.getVal('alias.0.garden.valve2', false)).to.equal(false);
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(false);
				test.ventilZyklusBeendet(test.ventile[0], 'Countdown beendet');
				await new Promise(resolve => setTimeout(resolve, 5));
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
			},
			{ pump: true, pumpConfig: { Ventilgesteuert: true, valves: '2' } },
		);
	});
});
