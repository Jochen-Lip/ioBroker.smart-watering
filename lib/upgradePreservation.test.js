'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const { migrateAdapterObjectIds } = require('./idMigration');
const { restoreRuntimeConfigFromExistingStates, syncConfigToAdapter } = require('./configSync');

function stateObject(id, def, custom) {
	return {
		_id: `smart-watering.0.${id}`,
		type: 'state',
		common: { name: id, type: typeof def, def, ...(custom ? { custom } : {}) },
		native: {},
	};
}

function channelObject(id) {
	return { _id: `smart-watering.0.${id}`, type: 'channel', common: { name: id }, native: {} };
}

function createUpgradeFixture() {
	const objects = {};
	const states = {};
	let foreignWrites = 0;
	const add = (id, val, def = val, custom) => {
		objects[`smart-watering.0.${id}`] = stateObject(id, def, custom);
		states[id] = { val, ack: false, ts: 1000, lc: 900, q: 0 };
	};

	for (let nr = 1; nr <= 4; nr += 1) {
		objects[`smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit${nr}`] = channelObject(
			`Steuerung.Zeitschaltuhr.Schaltzeit${nr}`,
		);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.Zeit`, ['06:00', '18:00', '04:00', '21:15'][nr - 1], '');
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.Aktiv`, nr !== 2, false);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.Astro`, nr === 3, false);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.AstroTyp`, 'sunset', 'sunrise');
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.AstroOffset`, nr * 5, 0);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.TagMo`, nr % 2 === 1, true);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.TagSa`, true, false);
		add(`Steuerung.Zeitschaltuhr.Schaltzeit${nr}.WeFeiertag`, nr === 4, false);
	}

	for (let nr = 1; nr <= 3; nr += 1) {
		objects[`smart-watering.0.Ventil${nr}`] = channelObject(`Ventil${nr}`);
		add(`Ventil${nr}.Konfig.Bewaesserungsdauer`, 10 + nr, 1, nr === 1 ? { 'history.0': { enabled: true } } : null);
		add(`Ventil${nr}.Konfig.Wiederholungen`, nr + 1, 2);
		add(`Ventil${nr}.Konfig.Ventil${nr}Ausgang`, `alias.0.garden.valve${nr}`, '');
		add(`SchleifenSteuerung.Ventil${nr}`, nr !== 3, false);
	}

	objects['smart-watering.0.Pumpen.Pumpe1'] = channelObject('Pumpen.Pumpe1');
	add('Pumpen.Pumpe1.Konfig.Aktiv', true, false);
	add('Pumpen.Pumpe1.Konfig.NachtruheAktiv', true, false);
	add('Pumpen.Pumpe1.Konfig.NachtruheVon', '20:30', '22:00');
	add('Pumpen.Pumpe1.Konfig.NachtruheBis', '05:45', '06:00');
	add('Pumpen.Pumpe1.Konfig.Parallel', true, false);
	add('Pumpen.Pumpe1.Konfig.ParallelPumpen', '2,3', '');
	add('GartenpumpeSteuerung.Konfig.NachtruheVon', '21:15', '22:00');

	// Simulates an interrupted earlier migration: canonical object exists with
	// its factory state while the legacy state still holds the user's value.
	objects['smart-watering.0.valve1.config.wateringDuration'] = stateObject('valve1.config.wateringDuration', 1);
	states['valve1.config.wateringDuration'] = { val: 1, ack: true, ts: 500 };

	const instanceId = 'system.adapter.smart-watering.0';
	objects[instanceId] = {
		_id: instanceId,
		type: 'instance',
		common: {},
		native: {
			events: [{ enabled: false, sprinkleName: 'Garten links', name: '' }],
			ventile: [{ inSchleife: true, dauer: 1, wiederholungen: 2, ausgang: '' }],
			timeEvents: [
				{ enabled: true, zeit: '', wochentag: '' },
				{ enabled: false, zeit: '', wochentag: '' },
			],
			saisonWinterVon: '2026-10-15',
			saisonWinterBis: '2027-03-20',
			gartenNachtruheVon: '22:00',
		},
	};

	const adapter = {
		namespace: 'smart-watering.0',
		name: 'smart-watering',
		instance: 0,
		config: JSON.parse(JSON.stringify(objects[instanceId].native)),
		log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
		getForeignObjectsAsync: async () => objects,
		getForeignObjectAsync: async id => objects[id] || null,
		getObjectAsync: async id =>
			id.startsWith('system.adapter.') ? null : objects[`smart-watering.0.${id}`] || null,
		getStateAsync: async id => states[id] || null,
		setObjectAsync: async (id, obj) => {
			objects[`smart-watering.0.${id}`] = { ...obj, _id: `smart-watering.0.${id}` };
		},
		extendObjectAsync: async (id, patch) => {
			if (id.startsWith('system.adapter.')) {
				throw new Error(`Local object API must not write ${id}`);
			}
			const key = `smart-watering.0.${id}`;
			objects[key] = {
				...objects[key],
				...patch,
				common: { ...(objects[key].common || {}), ...(patch.common || {}) },
				native: { ...(objects[key].native || {}), ...(patch.native || {}) },
			};
		},
		extendForeignObjectAsync: async (id, patch) => {
			foreignWrites += 1;
			objects[id] = {
				...objects[id],
				...patch,
				common: { ...(objects[id].common || {}), ...(patch.common || {}) },
				native: { ...(objects[id].native || {}), ...(patch.native || {}) },
			};
		},
		setStateAsync: async (id, value, ack) => {
			states[id] = typeof value === 'object' && value !== null && 'val' in value
				? { ...value }
				: { ...(states[id] || {}), val: value, ack, ts: 2000 };
		},
		delObjectAsync: async id => {
			delete objects[`smart-watering.0.${id}`];
			delete states[id];
		},
	};
	return { adapter, objects, states, foreignWrites: () => foreignWrites };
}

describe('complete upgrade preservation', () => {
	it('keeps populated legacy settings, custom logging and winter dates', async () => {
		const { adapter, objects, states, foreignWrites } = createUpgradeFixture();
		const before = JSON.parse(JSON.stringify(states));
		await migrateAdapterObjectIds(adapter);
		const restored = await restoreRuntimeConfigFromExistingStates(adapter);
		await syncConfigToAdapter(adapter, { persistNative: false });
		expect(foreignWrites()).to.equal(0);
		expect(restored).to.deep.equal({ valves: true, schedules: true, pumps: true });
		expect(adapter.config.timeEvents).to.have.length(4);
		expect(adapter.config.timeEvents.map(row => row.zeit)).to.deep.equal(['06:00', '18:00', '04:00', '21:15']);
		expect(adapter.config.timeEvents[2].astroEin).to.equal(true);
		expect(adapter.config.timeEvents[2].astroOffset).to.equal(15);
		expect(adapter.config.timeEvents[3].saturday).to.equal(true);
		expect(adapter.config.timeEvents[3].weekendHoliday).to.equal(true);
		expect(adapter.config.events).to.have.length(3);
		expect(adapter.config.events[0].sprinkleName).to.equal('Garten links');
		expect(adapter.config.ventile.map(row => row.dauer)).to.deep.equal([11, 12, 13]);
		expect(adapter.config.pumpEvents).to.have.length(1);
		expect(adapter.config.pumpEvents[0].nightQuietFrom).to.equal('20:30');
		expect(adapter.config.pumpEvents[0].ParallelPumpen).to.equal('2,3');
		expect(adapter.config.gartenNachtruheVon).to.equal('21:15');
		expect(objects['system.adapter.smart-watering.0'].native.timeEvents.map(row => row.zeit)).to.deep.equal(['', '']);
		expect(objects['system.adapter.smart-watering.0'].native.events[0].sprinkleName).to.equal('Garten links');
		expect(objects['system.adapter.smart-watering.0'].native.gartenNachtruheVon).to.equal('22:00');
		expect(adapter.config.saisonWinterVon).to.equal('2026-10-15');
		expect(adapter.config.saisonWinterBis).to.equal('2027-03-20');

		expect(states['valve1.config.wateringDuration']).to.deep.include({ val: 11, ack: false, q: 0 });
		expect(objects['smart-watering.0.valve1.config.wateringDuration'].common.custom['history.0'].enabled).to.equal(true);
		for (const [oldId, oldState] of Object.entries(before)) {
			if (!oldId.startsWith('Steuerung.Zeitschaltuhr.')) continue;
			const { migrateId } = require('./idMigration');
			expect(states[migrateId(oldId)].val).to.deep.equal(oldState.val);
		}
	});

	it('restores values when native and states have the same row count', async () => {
		const { adapter, objects } = createUpgradeFixture();
		await migrateAdapterObjectIds(adapter);
		adapter.config.timeEvents = Array.from({ length: 4 }, () => ({
			enabled: false,
			zeit: '',
			wochentag: '',
		}));
		adapter.config.events = Array.from({ length: 3 }, (_, index) => ({
			enabled: false,
			sprinkleName: `Ventil${index + 1}`,
			name: '',
		}));
		adapter.config.ventile = Array.from({ length: 3 }, () => ({
			inSchleife: false,
			dauer: 1,
			wiederholungen: 2,
			ausgang: '',
		}));

		await restoreRuntimeConfigFromExistingStates(adapter);
		await syncConfigToAdapter(adapter, { persistNative: false });

		expect(adapter.config.timeEvents.map(row => row.zeit)).to.deep.equal(['06:00', '18:00', '04:00', '21:15']);
		expect(adapter.config.ventile.map(row => row.dauer)).to.deep.equal([11, 12, 13]);
		expect(objects['system.adapter.smart-watering.0'].native.timeEvents).to.have.length(2);
	});

	it('never persists the instance object from the normal startup path', async () => {
		const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
		const startup = main.slice(main.indexOf('async function runVentilConfigSync()'), main.indexOf('async function checkStates()'));
		expect(startup).to.include('restoreRuntimeConfigFromExistingStates(adapter)');
		expect(startup).to.include('syncConfigToAdapter(adapter, { persistNative: false })');
		expect(startup).not.to.include('syncVentilTableFromDp(adapter)');
		expect(startup).not.to.include('persistSchaltzeitNativeConfig');
		expect(startup).not.to.include('extendForeignObjectAsync');
	});

	it('is non-destructive when the same upgrade runs a second time', async () => {
		const { adapter } = createUpgradeFixture();
		await migrateAdapterObjectIds(adapter);
		await restoreRuntimeConfigFromExistingStates(adapter);
		await syncConfigToAdapter(adapter, { persistNative: false });
		const snapshot = JSON.stringify(adapter.config);
		await migrateAdapterObjectIds(adapter);
		await restoreRuntimeConfigFromExistingStates(adapter);
		await syncConfigToAdapter(adapter, { persistNative: false });
		expect(JSON.stringify(adapter.config)).to.equal(snapshot);
	});
});
