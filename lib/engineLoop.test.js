'use strict';

const { expect } = require('chai');
const { buildGlobals } = require('./engine');
const runEngine = require('./engineCore');
const { uebernehmeVorgabeAufVentil } = require('./ensureAdapterStates');
const { FELDER } = require('./pumpSzenarien');
const { FELDER: TANK_FELDER } = require('./tankVerwaltung');

function createLoopFixture(count, options = {}) {
	const states = {};
	const objects = {};
	const handlers = [];
	const sent = [];
	const set = (id, val, ack = true) => {
		states[id] = { val, ack, from: 'test' };
	};
	set('smart-watering.0.loopControl.active', options.automatic === true);
	set('smart-watering.0.control.scheduleEnabled', false);
	set('smart-watering.0.control.pause.active', false);
	set('smart-watering.0.control.pause.from', '');
	set('smart-watering.0.control.pause.to', '');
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
		set(`${base}.config.parallel`, false);
		set(`${base}.config.parallelValves`, '');
		set(`${base}.config.flushMode`, false);
		set(`${base}.control.pause`, false);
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
		deleteState: id => {
			delete states[id];
		},
		deleteChannel: () => {},
		on: (query, callback) => {
			handlers.push({ query, callback });
			return {};
		},
		unsubscribe: () => {},
		schedule: () => ({}),
		sendTo: (instance, command, payload) => {
			sent.push({ instance, command, payload });
		},
		getAstroDate: () => new Date(),
		getInstancesOfAdapter: () => [],
		instance: 'javascript.0',
		log: () => {},
	};
	const adapter = {
		namespace: 'smart-watering.0',
		config: {
			events: Array.from({ length: count }, (_, index) => ({ name: `alias.0.garden.valve${index + 1}` })),
			pumpEvents: options.pump
				? Array.from({ length: options.pumpCount || 1 }, (_, index) => ({ enabled: true, name: `alias.0.garden.pump${index + 1}` }))
				: [],
			tankEvents: options.tank
				? [{
					enabled: true,
					sprinkleName: 'Tank1',
					name: options.tankSensorId === undefined ? 'alias.0.garden.tankLevel' : options.tankSensorId,
				}]
				: [],
		},
	};
	if (options.tank) {
		for (const feld of TANK_FELDER) set(`smart-watering.0.waterTankControl.Tank1.config.${feld.key}`, feld.def);
		set('smart-watering.0.waterTankControl.Tank1.displays.level', 0);
		set('smart-watering.0.waterTankControl.Tank1.displays.imageEmpty', '');
		set('smart-watering.0.waterTankControl.Tank1.displays.imageFull', '');
		set('smart-watering.0.waterTankControl.Tank1.displays.imageClip', 0);
		set('alias.0.garden.tankLevel', 50);
		set('smart-watering.0.waterTankControl.Tank1.config.active', true);
		set('smart-watering.0.waterTankControl.Tank1.config.displayObjectId', 'alias.0.garden.tankLevel');
		set('smart-watering.0.waterTankControl.Tank1.config.controlPump', true);
		set('smart-watering.0.waterTankControl.Tank1.config.pumps', '1');
		set('smart-watering.0.waterTankControl.Tank1.config.waterLower', 60);
		set('smart-watering.0.waterTankControl.Tank1.config.waterUpper', 90);
		for (const [key, val] of Object.entries(options.tankConfig || {})) {
			set(`smart-watering.0.waterTankControl.Tank1.config.${key}`, val);
		}
		for (const [key, val] of Object.entries(options.legacyTankConfig || {})) {
			set(`smart-watering.0.waterTankControl.Tank1.config.${key}`, val);
		}
	}
	if (options.pump) {
		for (let nr = 1; nr <= (options.pumpCount || 1); nr += 1) {
			for (const feld of FELDER) set(`smart-watering.0.pumps.pump${nr}.config.${feld.key}`, feld.def);
			set(`smart-watering.0.pumps.pump${nr}.config.active`, true);
			set(`smart-watering.0.pumps.pump${nr}.config.output`, `alias.0.garden.pump${nr}`);
			set(`alias.0.garden.pump${nr}`, false);
		}
		for (const [key, val] of Object.entries(options.pumpConfig || {})) {
			set(`smart-watering.0.pumps.pump1.config.${key}`, val);
		}
	}
	const globals = buildGlobals(adapter, shim, count, {});
	globals.funktionstest = true;
	return { globals, states, handlers, sent };
}

async function withEngine(count, callback, options = {}) {
	const fixture = createLoopFixture(count, options);
	const api = runEngine(fixture.globals);
	try {
		return await callback(api.test, fixture.states, fixture.handlers, fixture.sent);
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

	it('runs every automatic valve in ascending order without gaps', async () => {
		await withEngine(32, async (test, states) => {
			for (let nr = 1; nr <= 32; nr += 1) {
				states[`smart-watering.0.loopControl.valve${nr}`].val = [2, 4, 32].includes(nr);
			}
			states['smart-watering.0.loopControl.active'].val = true;
			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal(Array.from({ length: 32 }, (_, i) => i + 1));
			for (const nr of Array.from({ length: 32 }, (_, i) => i + 1)) {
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

	it('queues valve 1 after manually started valves 2, 3 and 4 instead of switching it back off', async () => {
		await withEngine(4, (test, states) => {
			for (let nr = 1; nr <= 4; nr++) states[`smart-watering.0.loopControl.valve${nr}`].val = nr === 2;
			expect(test.startSchleife('manualStart', 2)).to.equal(true);
			for (const nr of [3, 4, 1]) {
				test.behandleVentilAusAnWechsel(test.ventile[nr - 1], {
					id: `smart-watering.0.valve${nr}.control.valve${nr}OffOn`,
					state: { val: true, ack: false },
				});
				expect(test.getVal(`smart-watering.0.valve${nr}.control.valve${nr}OffOn`, false)).to.equal(true);
			}
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([2, 3, 4, 1]);
			expect(activeValves(test, 4)).to.deep.equal([2]);
		});
	});

	it('sets the circular gauge scale to the actual duration at every valve start', async () => {
		await withEngine(1, (test, states) => {
			states['smart-watering.0.valve1.display.targetSeconds'] = { val: 120, ack: true };
			states['smart-watering.0.valve1.display.sections'] = { val: 24, ack: true };
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.display.targetSeconds', 0)).to.equal(60);
			expect(test.getVal('smart-watering.0.valve1.display.sections', 0)).to.equal(12);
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
			states['smart-watering.0.valve2.control.pause'].val = true;
			states['smart-watering.0.valve2.control.state'].val = 3;
			states['smart-watering.0.valve2.control.currentRepetitions'].val = 0;
			test.testLauf().ignoriert.add(2);
			test.behandleVentilAusAnWechsel(valve2, {
				id: 'smart-watering.0.valve2.control.valve2OffOn',
				state: { val: true, ack: false },
				oldState: { val: false, ack: true },
			});
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1, 2]);
			expect(test.getVal('smart-watering.0.valve2.control.pause', true)).to.equal(false);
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
				states[`smart-watering.0.loopControl.valve${nr}`].val = true;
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
				states['smart-watering.0.valve2.config.parallel'].val = true;
				states['smart-watering.0.valve2.config.parallelValves'].val = '3,4';
				states['smart-watering.0.valve1.config.maintenance'].val = automatic;
				for (let nr = 1; nr <= 4; nr += 1) {
					states[`smart-watering.0.loopControl.valve${nr}`].val = automatic ? nr >= 2 : nr === 2;
				}
				states['smart-watering.0.loopControl.active'].val = automatic;
				expect(test.startSchleife(automatic ? 'timer' : 'manualStart', automatic ? 0 : 2)).to.equal(true);
				expect(test.schleifeUeberspringGrund(test.ventile[1], { ohneParallelFuehrung: true })).to.equal('');
				expect(activeValves(test, 4)).to.deep.equal([2, 3, 4]);
				expect(test.getVal('alias.0.garden.valve1', false)).to.equal(false);
			});
		}
	});

	it('keeps repair blocks and the separate maintenance output test intact for parallel partners', async () => {
		await withEngine(4, (test, states) => {
			states['smart-watering.0.valve2.config.parallel'].val = true;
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
			{ pump: true, pumpConfig: { valveControlled: true, valves: '2' } },
		);
	});
});


describe('release readiness: safety blocks and parallel pumps', () => {
	it('preserves loopControl.active and the timer master switch across engine startup', async () => {
		await withEngine(2, (test, states) => {
			test.migriereSchleifeAktivLabels();
			expect(states['smart-watering.0.loopControl.active'].val).to.equal(true);
			states['smart-watering.0.control.scheduleEnabled'].val = true;
			expect(test.startSchleife('timer')).to.equal(true);
			expect(activeValves(test, 2)).to.deep.equal([1]);
		}, { automatic: true });
	});
	it('blocks manual and automatic starts during night quiet and winter pause', async () => {
		for (const automatic of [false, true]) {
			for (const block of ['night', 'winter']) {
				await withEngine(2, (test, states) => {
					const force = (id, val) => { states[id] = { ...(states[id] || {}), val, ack: true }; };
					force('smart-watering.0.loopControl.valve1', true);
					force('smart-watering.0.loopControl.active', automatic);
					if (block === 'night') {
						force('smart-watering.0.gardenPumpControl.config.nightQuietActive', true);
						force('smart-watering.0.gardenPumpControl.config.nightQuietFrom', '00:00');
						force('smart-watering.0.gardenPumpControl.config.nightQuietUntil', '23:59');
					} else {
						force('smart-watering.0.control.pause.active', true);
						force('smart-watering.0.control.pause.from', '01.01');
						force('smart-watering.0.control.pause.to', '31.12');
					}
					expect(test.startSchleife(automatic ? 'timer' : 'manualStart')).to.equal(false);
					expect(activeValves(test, 2)).to.deep.equal([]);
					expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
				});
			}
		}
	});

	it('starts and stops parallel pumps with manual and automatic valves', async () => {
		for (const automatic of [false, true]) {
			await withEngine(2, (test, states) => {
				states['smart-watering.0.loopControl.valve1'].val = true;
				states['smart-watering.0.loopControl.active'].val = automatic;
				expect(test.startSchleife(automatic ? 'timer' : 'manualStart')).to.equal(true);
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
				expect(test.getVal('alias.0.garden.pump2', false)).to.equal(true);
				test.ventilZyklusBeendet(test.ventile[0], 'release test');
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.pump1', true)).to.equal(false);
				expect(test.getVal('alias.0.garden.pump2', true)).to.equal(false);
			}, { pump: true, pumpCount: 2, pumpConfig: { parallel: true, parallelPumps: '2' } });
		}
	});

	it('does not start a global manual loop without a selection', async () => {
		await withEngine(2, (test, states) => {
			states['smart-watering.0.loopControl.valve1'].val = false;
			states['smart-watering.0.loopControl.valve2'].val = false;
			expect(test.startSchleife('manualStart')).to.equal(false);
			expect(activeValves(test, 2)).to.deep.equal([]);
		});
	});
});


describe('pump assignment from the admin panel', () => {
	it('switches the pump with each of its assigned valves 1, 2, 3 and 4', async () => {
		for (const nr of [1, 2, 3, 4]) {
			await withEngine(4, test => {
				expect(test.startSchleife('manualStart', nr)).to.equal(true);
				test.steuereKonfiguriertePumpen();
				expect(test.getVal(`alias.0.garden.valve${nr}`, false)).to.equal(true);
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
				test.ventilBeenden(test.ventile[nr - 1], 'Testende');
				test.steuereKonfiguriertePumpen();
				expect(test.getVal('alias.0.garden.pump1', false)).to.equal(false);
			}, { pump: true, pumpConfig: { valveControlled: true, valves: '1,2,3,4' } });
		}
	});
});


describe('main-page pump display without a separate garden pump output', () => {
	it('follows the real configured pump 1 output during a manual valve run', async () => {
		await withEngine(1, test => {
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			test.steuereKonfiguriertePumpen();
			expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.gardenPumpControl.displays.gardenPump', null)).to.equal(true);
			test.ventilBeenden(test.ventile[0], 'Testende');
			test.steuereKonfiguriertePumpen();
			expect(test.getVal('alias.0.garden.pump1', false)).to.equal(false);
			expect(test.getVal('smart-watering.0.gardenPumpControl.displays.gardenPump', null)).to.equal(false);
		}, { pump: true });
	});

	it('does not override a separately configured garden pump display', async () => {
		await withEngine(1, (test, states) => {
			states['smart-watering.0.gardenPumpControl.config.gardenPumpOutput'] = { val: 'alias.0.garden.separatePump', ack: true };
			states['alias.0.garden.separatePump'] = { val: false, ack: true };
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			test.steuereKonfiguriertePumpen();
			expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.gardenPumpControl.displays.gardenPump', null)).to.not.equal(true);
		}, { pump: true });
	});
});


describe('Tank pump selection with an old admin page still open', () => {
	it('copies the changed legacy selection and switches only the newly selected pump', async () => {
		await withEngine(1, async (test, states, handlers) => {
			test.startTankVerwaltung();
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(test.getVal('alias.0.garden.pump2', true)).to.equal(false);
			const subscription = handlers.find(entry => entry.query && String(entry.query.id || '').includes('Tank*.config.*'));
			expect(subscription).to.be.an('object');
			const legacyId = 'smart-watering.0.waterTankControl.Tank1.config.Pumpen';
			states[legacyId] = { val: '2', ack: false };
			subscription.callback({ id: legacyId, state: states[legacyId] });
			await new Promise(resolve => setTimeout(resolve, 5));
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.pumps', '')).to.equal('2');
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.waterLower', 0)).to.equal(60);
			expect(test.getVal('alias.0.garden.pump1', true)).to.equal(false);
			expect(test.getVal('alias.0.garden.pump2', false)).to.equal(true);
		}, { pump: true, pumpCount: 2, tank: true, legacyTankConfig: { Pumpen: '1' } });
	});

	it('runs both freely selected pumps and later switches only the removed pump off', async () => {
		await withEngine(1, (test, states, handlers) => {
			for (const nr of [1, 2]) {
				states[`smart-watering.0.pumps.pump${nr}.displays.status`] = { val: 'Bereit', ack: true };
				states[`smart-watering.0.pumps.pump${nr}.displays.Symbol`] = { val: 0, ack: true };
			}
			test.startTankVerwaltung();
			test.steuereKonfiguriertePumpen();
			expect(test.getVal('alias.0.garden.pump1', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.pump2', false)).to.equal(true);
			for (const nr of [1, 2]) {
				expect(test.getVal(`smart-watering.0.pumps.pump${nr}.displays.status`, '')).to.equal('Ein, Tankbefüllung');
				expect(test.getVal(`smart-watering.0.pumps.pump${nr}.displays.Symbol`, 0)).to.equal(1);
			}
			const subscription = handlers.find(entry => entry.query && String(entry.query.id || '').includes('Tank*.config.*'));
			const legacyId = 'smart-watering.0.waterTankControl.Tank1.config.Pumpen';
			states[legacyId].val = '2';
			subscription.callback({ id: legacyId, state: states[legacyId] });
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.pumps', '')).to.equal('2');
			expect(test.getVal('alias.0.garden.pump1', true)).to.equal(false);
			expect(test.getVal('alias.0.garden.pump2', false)).to.equal(true);
		}, { pump: true, pumpCount: 2, tank: true, tankConfig: { pumps: '1,2' }, legacyTankConfig: { Pumpen: '1,2' } });
	});

	it('applies the tank level sensor selected in the instance settings on restart', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.tankLevel'] = { val: 95, ack: true };
			test.startTankVerwaltung();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.displayObjectId', '')).to.equal('alias.0.garden.tankLevel');
			test.aktualisiereTanks();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(95);
		}, { tank: true, tankConfig: { displayObjectId: 'alias.0.garden.previousTestSensor' } });
	});

	it('shows 5 or 100 percent without a sensor and follows the filling pump without losing the remaining time', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.pump1'] = { val: false, ack: true };
			test.startTankVerwaltung();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.displayObjectId', '')).to.equal('');
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(5);

			const schalterId = 'smart-watering.0.valve1.control.valve1OffOn';
			states[schalterId] = { val: true, ack: false, from: 'test' };
			test.behandleVentilAusAnWechsel(test.ventile[0], {
				id: schalterId,
				state: states[schalterId],
				oldState: { val: false, ack: true },
			});
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			test.ventile[0].lauf.laufEndeMs = Date.now() + 42000;
			test.ventile[0].lauf.gesamtEndeMs = Date.now() + 42000;
			states['smart-watering.0.valve1.control.remainingTime'] = { val: 42, ack: true };
			states['smart-watering.0.valve1.control.remainingTimeDisplay'] = { val: '42', ack: true };

			states['alias.0.garden.pump1'].val = true;
			test.aktualisiereTanks();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(100);
			expect(test.getVal('smart-watering.0.valve1.control.pause', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);

			states['alias.0.garden.pump1'].val = false;
			test.aktualisiereTanks();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(5);
			expect(test.getVal('smart-watering.0.valve1.control.pause', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.be.within(35, 42);
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
		}, { tank: true, tankSensorId: '', tankConfig: { displayObjectId: '', waterType: 'analog' }, pump: true });
	});

	it('pauses a running valve during tank filling and resumes its exact displayed remaining time', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.tankLevel'].val = 95;
			test.startTankVerwaltung();
			const schalterId = 'smart-watering.0.valve1.control.valve1OffOn';
			states[schalterId] = { val: true, ack: false, from: 'test' };
			test.behandleVentilAusAnWechsel(test.ventile[0], {
				id: schalterId,
				state: states[schalterId],
				oldState: { val: false, ack: true },
			});
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			test.ventile[0].lauf.laufEndeMs = Date.now() + 42000;
			test.ventile[0].lauf.gesamtEndeMs = Date.now() + 42000;
			states['smart-watering.0.valve1.control.remainingTime'] = { val: 42, ack: true };
			states['smart-watering.0.valve1.control.remainingTimeDisplay'] = { val: '0', ack: true };
			states['alias.0.garden.tankLevel'].val = 50;
			test.aktualisiereTanks();
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.pause', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTimeDisplay', '')).to.equal('42');
			expect(test.ventile[0].lauf.pauseGespeichert).to.equal(true);
			expect(test.ventile[0].lauf.zyklusRestBeiPause).to.be.within(41000, 42000);

			// Der Brunnenpumpenpfad läuft im Live-Betrieb zusätzlich zur neuen
			// Tankverwaltung und darf deren Pause nicht vorzeitig aufheben.
			test.aktualisiereBrunnenpumpePause();
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);

			states['alias.0.garden.tankLevel'].val = 95;
			test.aktualisiereTanks();
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.pause', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTimeDisplay', '')).to.equal('42');
			expect(test.ventile[0].lauf.pauseGespeichert).to.equal(false);
			expect(test.ventile[0].lauf.laufEndeMs - Date.now()).to.be.within(40000, 43000);
		}, { tank: true, pump: true, pumpCount: 2, tankConfig: { pumps: '2' } });
	});

	it('resumes an automatic timer run with the saved remaining time after tank filling', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.tankLevel'].val = 95;
			test.startTankVerwaltung();
			expect(test.startSchleife('timer', 1)).to.equal(true);
			test.ventile[0].lauf.laufEndeMs = Date.now() + 42000;
			test.ventile[0].lauf.gesamtEndeMs = Date.now() + 42000;
			states['smart-watering.0.valve1.control.remainingTime'] = { val: 42, ack: true };
			states['alias.0.garden.tankLevel'].val = 50;
			test.aktualisiereTanks();
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			expect(test.ventile[0].lauf.zyklusRestBeiPause).to.be.within(41000, 42000);
			test.aktualisiereBrunnenpumpePause();
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			states['alias.0.garden.tankLevel'].val = 95;
			test.aktualisiereTanks();
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.ventile[0].lauf.laufEndeMs - Date.now()).to.be.within(40000, 43000);
		}, { automatic: true, tank: true, pump: true, pumpCount: 2, tankConfig: { pumps: '2' } });
	});

	it('does not simulate a level without a sensor when the source is not Schalter', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.pump1'] = { val: true, ack: true };
			test.startTankVerwaltung();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(0);
			expect(test.getVal('smart-watering.0.valve1.control.pause', false)).to.equal(false);
		}, { tank: true, tankSensorId: '', tankConfig: { displayObjectId: '', waterType: 'tank' }, pump: true });
	});

	it('resumes an automatic timer run with its remaining time when a sensorless filling pump stops', async () => {
		await withEngine(1, (test, states) => {
			states['alias.0.garden.pump1'] = { val: false, ack: true };
			test.startTankVerwaltung();
			expect(test.startSchleife('timer', 1)).to.equal(true);
			test.ventile[0].lauf.laufEndeMs = Date.now() + 42000;
			test.ventile[0].lauf.gesamtEndeMs = Date.now() + 42000;
			states['smart-watering.0.valve1.control.remainingTime'] = { val: 42, ack: true };
			states['alias.0.garden.pump1'].val = true;
			test.aktualisiereTanks();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(100);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			states['alias.0.garden.pump1'].val = false;
			test.aktualisiereTanks();
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.displays.level', 0)).to.equal(5);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
			expect(test.ventile[0].lauf.laufEndeMs - Date.now()).to.be.within(40000, 43000);
		}, { automatic: true, tank: true, tankSensorId: '', tankConfig: { displayObjectId: '', waterType: 'analog' }, pump: true });
	});

	it('pauses every valve of a parallel group and resumes each remaining time', async () => {
		await withEngine(2, (test, states) => {
			states['alias.0.garden.tankLevel'].val = 95;
			states['smart-watering.0.valve1.config.parallel'].val = true;
			states['smart-watering.0.valve1.config.parallelValves'].val = '2';
			test.startTankVerwaltung();
			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			expect(activeValves(test, 2)).to.deep.equal([1, 2]);
			test.ventile[0].lauf.laufEndeMs = Date.now() + 42000;
			test.ventile[0].lauf.gesamtEndeMs = Date.now() + 42000;
			test.ventile[1].lauf.laufEndeMs = Date.now() + 37000;
			test.ventile[1].lauf.gesamtEndeMs = Date.now() + 37000;
			states['smart-watering.0.valve1.control.remainingTime'] = { val: 42, ack: true };
			states['smart-watering.0.valve2.control.remainingTime'] = { val: 37, ack: true };
			states['smart-watering.0.valve1.control.remainingTimeDisplay'] = { val: '0', ack: true };
			states['smart-watering.0.valve2.control.remainingTimeDisplay'] = { val: '0', ack: true };
			states['alias.0.garden.tankLevel'].val = 50;
			test.aktualisiereTanks();
			expect(activeValves(test, 2)).to.deep.equal([1, 2]);
			expect(test.getVal('alias.0.garden.valve1', true)).to.equal(false);
			expect(test.getVal('alias.0.garden.valve2', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('smart-watering.0.valve2.control.remainingTime', 0)).to.equal(37);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTimeDisplay', '')).to.equal('42');
			expect(test.getVal('smart-watering.0.valve2.control.remainingTimeDisplay', '')).to.equal('37');
			expect(test.ventile.map(v => v.lauf.pauseGespeichert)).to.deep.equal([true, true]);
			states['alias.0.garden.tankLevel'].val = 95;
			test.aktualisiereTanks();
			expect(test.getVal('alias.0.garden.valve1', false)).to.equal(true);
			expect(test.getVal('alias.0.garden.valve2', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTime', 0)).to.equal(42);
			expect(test.getVal('smart-watering.0.valve2.control.remainingTime', 0)).to.equal(37);
			expect(test.getVal('smart-watering.0.valve1.control.remainingTimeDisplay', '')).to.equal('42');
			expect(test.getVal('smart-watering.0.valve2.control.remainingTimeDisplay', '')).to.equal('37');
			expect(test.ventile[0].lauf.laufEndeMs - Date.now()).to.be.within(40000, 43000);
			expect(test.ventile[1].lauf.laufEndeMs - Date.now()).to.be.within(35000, 38000);
		}, { tank: true, pump: true, pumpCount: 2, tankConfig: { pumps: '2' } });
	});

	it('ignores a newly created empty legacy state instead of deleting the saved selection', async () => {
		await withEngine(1, (test, states, handlers) => {
			test.startTankVerwaltung();
			const subscription = handlers.find(entry => entry.query && String(entry.query.id || '').includes('Tank*.config.*'));
			const legacyId = 'smart-watering.0.waterTankControl.Tank1.config.Pumpen';
			states[legacyId] = { val: '', ack: false };
			subscription.callback({ id: legacyId, state: states[legacyId] });
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.pumps', '')).to.equal('2');
			expect(test.getVal('smart-watering.0.waterTankControl.Tank1.config.waterLower', 0)).to.equal(60);
			expect(test.getVal('alias.0.garden.pump2', false)).to.equal(true);
		}, { pump: true, pumpCount: 2, tank: true, tankConfig: { pumps: '2' } });
	});
});


describe('automatic watering notifications', () => {
	it('passes the selected message to the active channel on a timer start', async () => {
		await withEngine(1, (test, states, handlers, sent) => {
			states['smart-watering.0.loopControl.active'].val = true;
			states['smart-watering.0.notifications.config.whatsAppActive'] = { val: true };
			states['smart-watering.0.notifications.config.whatsAppInstance'] = { val: 'whatsapp-cmb.0' };
			states['smart-watering.0.notifications.config.onScheduled'] = { val: true };
			states['smart-watering.0.notifications.config.style'] = { val: 'auswahl' };
			states['smart-watering.0.notifications.config.showStart'] = { val: true };

			expect(test.startSchleife('timer')).to.equal(true);
			expect(sent).to.have.length(1);
			expect(sent[0].instance).to.equal('whatsapp-cmb.0');
			expect(sent[0].command).to.equal('send');
			expect(sent[0].payload.text).to.contain('Start:');
			expect(sent[0].payload.text).to.not.contain('Wassertank:');
		});
	});

	it('does not call the channel when scheduled notifications are disabled', async () => {
		await withEngine(1, (test, states, handlers, sent) => {
			states['smart-watering.0.loopControl.active'].val = true;
			states['smart-watering.0.notifications.config.whatsAppActive'] = { val: true };
			states['smart-watering.0.notifications.config.whatsAppInstance'] = { val: 'whatsapp-cmb.0' };
			states['smart-watering.0.notifications.config.onScheduled'] = { val: false };

			expect(test.startSchleife('timer')).to.equal(true);
			expect(sent).to.have.length(0);
		});
	});
});


describe('notification channel dispatch', () => {
	const channels = [
		{
			name: 'WhatsApp', active: 'whatsAppActive', instance: 'whatsAppInstance', target: 'whatsapp-cmb.0', command: 'send', textKey: 'text',
		},
		{
			name: 'Telegram', active: 'telegramActive', instance: 'telegramInstance', target: 'telegram.0', command: 'send', textKey: 'text',
			extra: { telegramChatId: '12345' },
		},
		{
			name: 'E-Mail', active: 'emailActive', instance: 'emailInstance', target: 'email.0', commandIsObject: true, textKey: 'text',
			extra: { emailAddress: 'garten@example.test' },
		},
		{
			name: 'Pushover', active: 'pushoverActive', instance: 'pushoverInstance', target: 'pushover.0', command: 'send', textKey: 'message',
		},
	];
	for (const channel of channels) {
		it(`passes a normal watering message to ${channel.name}`, async () => {
			await withEngine(1, (test, states, handlers, sent) => {
				states[`smart-watering.0.notifications.config.${channel.active}`] = { val: true };
				states[`smart-watering.0.notifications.config.${channel.instance}`] = { val: channel.target };
				for (const [key, value] of Object.entries(channel.extra || {})) {
					states[`smart-watering.0.notifications.config.${key}`] = { val: value };
				}
				test.versendeNachrichten('Kanalprüfung', false);
				expect(sent, channel.name).to.have.length(1);
				expect(sent[0].instance).to.equal(channel.target);
				if (channel.commandIsObject) {
					expect(sent[0].command).to.be.an('object');
				} else {
					expect(sent[0].command).to.equal(channel.command);
				}
				const message = channel.commandIsObject ? sent[0].command : sent[0].payload;
				expect(message[channel.textKey]).to.equal('Kanalprüfung');
			});
		});
	}

	it('suppresses normal messages in errors-only mode but sends a locked valve', async () => {
		await withEngine(1, (test, states, handlers, sent) => {
			states['smart-watering.0.loopControl.active'].val = true;
			states['smart-watering.0.notifications.config.whatsAppActive'] = { val: true };
			states['smart-watering.0.notifications.config.whatsAppInstance'] = { val: 'whatsapp-cmb.0' };
			states['smart-watering.0.notifications.config.errorsOnly'] = { val: true };
			expect(test.startSchleife('timer')).to.equal(true);
			expect(sent).to.have.length(0);
			states['smart-watering.0.valve1.config.maintenance'].val = true;
			test.versendeNachrichten('Mit Sperre', false);
			expect(sent).to.have.length(1);
		});
	});
});
