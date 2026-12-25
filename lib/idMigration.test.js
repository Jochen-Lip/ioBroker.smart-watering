'use strict';

const { expect } = require('chai');
const { migrateId, migrateAdapterObjectIds } = require('./idMigration');
const { localizeCommon } = require('./objectI18n');
const { deleteVentilByNr, syncStateCommon } = require('./ensureAdapterStates');

describe('canonical object ID migration', () => {
	it('translates complete legacy paths', () => {
		expect(migrateId('Steuerung.Zeitschaltuhr.FeiertagKalender')).to.equal('control.timer.holidayCalendar');
		expect(migrateId('Steuerung.Zeitschaltuhr.Schaltzeit1')).to.equal('control.timer.schedule1.time');
		expect(migrateId('Steuerung.Zeitschaltuhr.Schaltzeit1Aktiv')).to.equal('control.timer.schedule1.active');
		expect(migrateId('Steuerung.Zeitschaltuhr.Schaltzeit3.TagSo')).to.equal('control.timer.schedule3.sunday');
		expect(migrateId('Steuerung.Zeitschaltuhr.Schaltzeit1.WeFeiertag')).to.equal('control.timer.schedule1.weekendHoliday');
		expect(migrateId('Ventil2.Konfig.Ventil2Ausgang')).to.equal('valve2.config.valve2Output');
		expect(migrateId('Ventil2.Steuerung.Ventil2_AusAn')).to.equal('valve2.control.valve2OffOn');
		expect(migrateId('WassertankSteuerung.Anzeigen.TankIstwert_Anzeige')).to.equal(
			'waterTankControl.displays.tankActualValueDisplay',
		);
		expect(migrateId('waterTankControl.Tank1.config.PumpeSteuern')).to.equal(
			'waterTankControl.Tank1.config.controlPump',
		);
		expect(migrateId('waterTankControl.Tank1.config.PumpeAusgang')).to.equal(
			'waterTankControl.Tank1.config.pumpOutput',
		);
	});

	it('preserves custom configuration and state values before removing legacy objects', async () => {
		const objects = {
			'smart-watering.0.Ventil1': { _id: 'smart-watering.0.Ventil1', type: 'channel', common: { name: 'Ventil 1' } },
			'smart-watering.0.Ventil1.Konfig.Bewaesserungsdauer': {
				_id: 'smart-watering.0.Ventil1.Konfig.Bewaesserungsdauer',
				type: 'state',
				common: { name: 'Dauer', custom: { 'history.0': { enabled: true } } },
			},
		};
		const states = {
			'Ventil1.Konfig.Bewaesserungsdauer': { val: 17, ack: true },
		};
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info: () => {}, warn: () => {}, error: () => {} },
			getForeignObjectsAsync: async () => objects,
			getObjectAsync: async id => Object.values(objects).find(obj => obj._id === `smart-watering.0.${id}`) || null,
			getStateAsync: async id => states[id] || null,
			setObjectAsync: async (id, obj) => {
				objects[`smart-watering.0.${id}`] = { ...obj, _id: `smart-watering.0.${id}` };
			},
			extendObjectAsync: async (id, patch) => {
				const key = `smart-watering.0.${id}`;
				objects[key].common = { ...objects[key].common, ...patch.common };
			},
			setStateAsync: async (id, val, ack) => {
				states[id] = typeof val === 'object' && val !== null && Object.prototype.hasOwnProperty.call(val, 'val')
					? { ...val }
					: { val, ack };
			},
			delObjectAsync: async id => {
				delete objects[`smart-watering.0.${id}`];
			},
		};

		const result = await migrateAdapterObjectIds(adapter);
		expect(result.migrated).to.equal(2);
		const moved = objects['smart-watering.0.valve1.config.wateringDuration'];
		expect(moved).to.exist;
		expect(moved.common.custom['history.0'].enabled).to.equal(true);
		expect(states['valve1.config.wateringDuration']).to.deep.equal({ val: 17, ack: true });
		expect(objects['smart-watering.0.Ventil1.Konfig.Bewaesserungsdauer']).to.equal(undefined);
	});

	it('preserves a flat legacy schedule without replacing its existing channel', async () => {
		const objects = {
			'smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1': {
				_id: 'smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1', type: 'state', common: { def: '00:00' },
			},
			'smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1Aktiv': {
				_id: 'smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1Aktiv', type: 'state', common: { def: false },
			},
			'smart-watering.0.control.timer.schedule1': {
				_id: 'smart-watering.0.control.timer.schedule1', type: 'channel', common: { name: 'Schedule 1' },
			},
		};
		const states = {
			'Steuerung.Zeitschaltuhr.Schaltzeit1': { val: '18:02', ack: true },
			'Steuerung.Zeitschaltuhr.Schaltzeit1Aktiv': { val: true, ack: true },
		};
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info() {}, warn() {}, error() {} },
			getForeignObjectsAsync: async () => objects,
			getObjectAsync: async id => objects[`smart-watering.0.${id}`] || null,
			getStateAsync: async id => states[id] || null,
			setObjectAsync: async (id, obj) => {
				objects[`smart-watering.0.${id}`] = { ...obj, _id: `smart-watering.0.${id}` };
			},
			setStateAsync: async (id, value) => { states[id] = { ...value }; },
			delObjectAsync: async id => { delete objects[`smart-watering.0.${id}`]; },
		};
		await migrateAdapterObjectIds(adapter);
		expect(objects['smart-watering.0.control.timer.schedule1'].type).to.equal('channel');
		expect(objects['smart-watering.0.control.timer.schedule1.time'].type).to.equal('state');
		expect(states['control.timer.schedule1.time']).to.deep.equal({ val: '18:02', ack: true });
		expect(states['control.timer.schedule1.active']).to.deep.equal({ val: true, ack: true });
		expect(objects['smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1']).to.equal(undefined);
		expect(objects['smart-watering.0.Steuerung.Zeitschaltuhr.Schaltzeit1Aktiv']).to.equal(undefined);
	});

	it('keeps the saved tank selection when an old admin page recreates a newer legacy state', async () => {
		const objects = {
			'smart-watering.0.waterTankControl.Tank1.config.Pumpen': {
				_id: 'smart-watering.0.waterTankControl.Tank1.config.Pumpen', type: 'state', common: { def: '' },
			},
			'smart-watering.0.waterTankControl.Tank1.config.pumps': {
				_id: 'smart-watering.0.waterTankControl.Tank1.config.pumps', type: 'state', common: { def: '' },
			},
		};
		const states = {
			'waterTankControl.Tank1.config.Pumpen': { val: '1', ack: false, ts: 200 },
			'waterTankControl.Tank1.config.pumps': { val: '1,2', ack: false, ts: 100 },
		};
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info() {}, warn() {}, error() {} },
			getForeignObjectsAsync: async () => objects,
			getObjectAsync: async id => objects[`smart-watering.0.${id}`] || null,
			getStateAsync: async id => states[id] || null,
			extendObjectAsync: async () => {},
			setStateAsync: async (id, value) => { states[id] = { ...value }; },
			delObjectAsync: async id => { delete objects[`smart-watering.0.${id}`]; },
		};
		await migrateAdapterObjectIds(adapter);
		expect(states['waterTankControl.Tank1.config.pumps'].val).to.equal('1,2');
		expect(objects['smart-watering.0.waterTankControl.Tank1.config.Pumpen']).to.equal(undefined);
	});

	it('corrects legacy state types without discarding protected custom configuration', async () => {
		const object = {
			type: 'state',
			common: {
				name: { en: 'Humidity Comparison', de: 'Feuchtigkeit Vergleich' },
				type: 'string',
				role: 'text',
				read: true,
				write: true,
				def: '',
				custom: { 'history.0': { enabled: true } },
			},
		};
		const state = { val: 'oben', ack: true };
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info: () => {} },
			getObjectAsync: async () => object,
			getStateAsync: async () => state,
			extendObjectAsync: async (id, patch) => {
				object.common = { ...object.common, ...patch.common };
			},
			setStateAsync: async (id, val, ack) => {
				state.val = val;
				state.ack = ack;
			},
		};
		const definition = {
			val: true,
			common: {
				name: 'Feuchtigkeit Vergleich',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: true,
			},
		};
		expect(await syncStateCommon(adapter, 'control.weatherData.threshold.humidityComparison', definition)).to.equal(
			true,
		);
		expect(state.val).to.equal(true);
		expect(object.common.type).to.equal('boolean');
		expect(object.common.custom['history.0'].enabled).to.equal(true);
		expect(await syncStateCommon(adapter, 'control.weatherData.threshold.humidityComparison', definition)).to.equal(
			false,
		);
	});

	it('does not delete a valve subtree containing common.custom', async () => {
		const objects = {
			'smart-watering.0.valve2': { type: 'channel', common: { name: 'Valve 2' } },
			'smart-watering.0.valve2.config.wateringDuration': {
				type: 'state',
				common: { name: 'Duration', custom: { 'sql.0': { enabled: true } } },
			},
		};
		let deleteCalls = 0;
		const warnings = [];
		const adapter = {
			namespace: 'smart-watering.0',
			log: { info: () => {}, debug: () => {}, warn: message => warnings.push(message) },
			getForeignObjectsAsync: async () => objects,
			getObjectAsync: async id => objects[`smart-watering.0.${id}`] || null,
			delObjectAsync: async () => {
				deleteCalls++;
			},
		};
		await deleteVentilByNr(adapter, 2);
		expect(deleteCalls).to.equal(0);
		expect(warnings.some(message => message.includes('common.custom'))).to.equal(true);
	});
});

describe('object metadata translations', () => {
	it('adds English names and descriptions while retaining German text', () => {
		const common = localizeCommon(
			{ name: 'Bewässerungsdauer', desc: 'Dauer in Minuten', write: true },
			'valve1.config.wateringDuration',
		);
		expect(common.name.en).to.equal('Valve 1 Watering Duration');
		expect(common.name.de).to.equal('Bewässerungsdauer');
		expect(common.desc.en).to.contain('Configuration');
		expect(common.desc.de).to.equal('Dauer in Minuten');
	});
});
