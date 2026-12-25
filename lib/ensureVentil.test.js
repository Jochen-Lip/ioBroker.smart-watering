'use strict';

const { expect } = require('chai');
const C = require('./constants');
const { buildVentilBundle } = require('./stateDefinitions');
const { resolveVentilRows } = require('./configSync');
const { resolveVentilCount, ventilMaxAusText, buildAktuellesVentilStates } = require('./resolveVentilCount');

const { deleteVentilByNr } = require('./ensureAdapterStates');
const { buildVentile } = require('./ventilRegistry');
const { buildVentilTableFromDp, discoverVentilNumbers, resolveInstallVentilNumbers } = require('./configSync');

describe('ensureVentil / buildVentilBundle', () => {
	it('buildVentilBundle liefert Konfig, Steuerung, Messwerte, Schwelle, Test und Schleife', () => {
		const P = C.buildPaths('smart-watering.0');
		const states = buildVentilBundle(P, 5);
		const ids = states.map(s => s.id);

		expect(ids).to.include('smart-watering.0.valve5.config.wateringDuration');
		expect(ids).to.include('smart-watering.0.valve5.control.valve5OffOn');
		expect(ids).to.include('smart-watering.0.valve5.display.Symbol');
		expect(ids).to.include('smart-watering.0.valve5.measurements.humidityDisplay');
		expect(ids).to.include('smart-watering.0.valve5.threshold.humidityActive');
		expect(ids).to.include('smart-watering.0.Test.valve5');
		expect(ids).to.include('smart-watering.0.loopControl.valve5');
		expect(states.length).to.equal(52);
	});

	it('maps every valve 1–32 to its own output and complete threshold fields', () => {
		const ventile = buildVentile(C.buildPaths('smart-watering.0'), [], 32);
		expect(ventile).to.have.length(32);
		for (let nr = 1; nr <= 32; nr += 1) {
			const valve = ventile[nr - 1];
			expect(valve.nr).to.equal(nr);
			expect(valve.dp.ausgang).to.equal(`smart-watering.0.valve${nr}.config.valve${nr}Output`);
			expect(valve.dp.ausAn).to.equal(`smart-watering.0.valve${nr}.control.valve${nr}OffOn`);
			expect(valve.dp.shwWasserZeit).to.equal(`smart-watering.0.valve${nr}.threshold.waterTime`);
			expect(valve.dp.shwWasserZeitInvertieren).to.equal(
				`smart-watering.0.valve${nr}.threshold.invertWaterTime`,
			);
		}
		expect(new Set(ventile.map(v => v.dp.ausgang)).size).to.equal(32);
	});

	it('resolveVentilCount nutzt events.length und existingMax', () => {
		expect(resolveVentilCount({ events: [{}, {}, {}, {}, {}] }, 3)).to.equal(5);
		expect(resolveVentilCount({ events: [{}] }, 0)).to.equal(1);
		expect(resolveVentilCount({ events: [{}] }, 4)).to.equal(4);
		expect(ventilMaxAusText('valve1 valve4 und valve12')).to.equal(12);
		expect(ventilMaxAusText('')).to.equal(0);
		expect(resolveVentilCount({ events: [{}, {}, {}, {}, {}, {}] }, 0)).to.equal(6);
		expect(resolveVentilCount({ events: [{}], ventile: [{}, {}, {}, {}] }, 0)).to.equal(1);
		expect(resolveVentilCount({}, 7)).to.equal(7);
		expect(resolveVentilCount({}, 0)).to.equal(C.VENTIL_ANZAHL_DEFAULT);
	});

	it('buildAktuellesVentilStates skaliert mit Anzahl', () => {
		expect(buildAktuellesVentilStates(5)).to.deep.equal({
			0: '–',
			1: 'Valve 1',
			2: 'Valve 2',
			3: 'Valve 3',
			4: 'Valve 4',
			5: 'Valve 5',
		});
	});

	it('resolveVentilRows begrenzt nicht mehr auf 4 Zeilen', () => {
		const rows = resolveVentilRows({
			events: [{ enabled: false }, {}, {}, {}, {}],
			ventile: [],
		});
		expect(rows.length).to.equal(5);
	});

	it('deleteVentilByNr entfernt Ventil-Kanal, Unterkanäle und zugehörige States', async () => {
		const deleted = [];
		const objects = {
			'valve3.config.wateringDuration': { type: 'state' },
			'valve3.config.valve3Output': { type: 'state' },
			'valve3.config': { type: 'channel' },
			'valve3.control': { type: 'channel' },
			'valve3.measurements': { type: 'channel' },
			'valve3.threshold': { type: 'channel' },
			valve3: { type: 'channel' },
			'loopControl.valve3': { type: 'state' },
			'Test.valve3': { type: 'state' },
		};
		const deleteMockId = (id, opts) => {
			deleted.push(id);
			delete objects[id];
			if (opts && opts.children) {
				Object.keys(objects)
					.slice()
					.forEach(key => {
						if (key === id || key.startsWith(`${id}.`)) {
							deleted.push(key);
							delete objects[key];
						}
					});
			}
		};
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info: () => {}, warn: () => {}, debug: () => {} },
			getObjectAsync: async id => objects[id] || null,
			delObjectAsync: async (id, opts) => {
				deleteMockId(id, opts);
			},
			delObject: (id, opts, cb) => {
				deleteMockId(id, opts);
				if (typeof cb === 'function') {
					cb();
				}
			},
			getObjectListAsync: async () => Object.keys(objects),
		};

		const stats = await deleteVentilByNr(adapter, 3);

		expect(stats.deleted).to.be.greaterThan(0);
		expect(deleted).to.include('loopControl.valve3');
		expect(deleted).not.to.include('Test.valve3');
		expect(deleted).to.include('valve3');
		expect(objects['valve3']).to.equal(undefined);
		expect(objects['valve3.config.wateringDuration']).to.equal(undefined);
	});

	it('buildVentilTableFromDp erzeugt Zeilen Ventil1–4 aus vorhandenen Kanälen', async () => {
		const objects = {
			valve1: { type: 'channel' },
			valve2: { type: 'channel' },
			valve3: { type: 'channel' },
			valve4: { type: 'channel' },
			'valve2.config.valve2Output': { type: 'state' },
			'loopControl.valve2': { type: 'state' },
		};
		const states = {
			'valve2.config.valve2Output': { val: 'smart-watering.0.valve2' },
			'loopControl.valve2': { val: true },
		};
		const adapter = {
			namespace: 'smart-watering.0',
			getObjectAsync: async id => objects[id] || null,
			getStateAsync: async id => states[id] || { val: null },
			log: { debug: () => {} },
		};

		const numbers = await discoverVentilNumbers(adapter);
		expect(numbers).to.deep.equal([1, 2, 3, 4]);

		const rest = {
			'valve12.config.maintenance': { type: 'state' },
			'valve12.config.parallel': { type: 'state' },
		};
		const restAdapter = {
			namespace: 'smart-watering.0',
			getObjectAsync: async id => rest[id] || null,
			log: { debug: () => {} },
		};
		expect(await discoverVentilNumbers(restAdapter)).to.deep.equal([12]);

		const built = await buildVentilTableFromDp(adapter);
		expect(built.events.length).to.equal(4);
		expect(built.events[0].sprinkleName).to.equal('Valve 1');
		expect(built.events[0].name).to.equal('');
		expect(built.events[1].sprinkleName).to.equal('Valve 2');
		expect(built.events[1].name).to.equal('smart-watering.0.valve2');
		expect(built.events[1].enabled).to.equal(true);
	});

	it('buildVentilTableFromDp: Erstinstallation ohne Ventil-DPs → eine Zeile Ventil1', async () => {
		const adapter = {
			namespace: 'smart-watering.0',
			getObjectAsync: async () => null,
			getStateAsync: async () => ({ val: null }),
			log: { debug: () => {} },
		};

		expect(await resolveInstallVentilNumbers(adapter)).to.deep.equal([1]);

		const built = await buildVentilTableFromDp(adapter);
		expect(built.events.length).to.equal(1);
		expect(built.events[0].sprinkleName).to.equal('Valve 1');
		expect(built.events[0].name).to.equal('');
	});
});
