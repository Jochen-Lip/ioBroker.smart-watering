'use strict';

const { expect } = require('chai');
const { syncKanalAnzeigenamen, zeilenAnzeigeName } = require('./ensureAdapterStates');

describe('Object namen aus Tab 1 und Tab 3', () => {
	it('leerer Name fällt auf den Kanal-Standard zurück', () => {
		expect(zeilenAnzeigeName({ sprinkleName: '  Test1  ' }, 'Ventil 1')).to.equal('Test1');
		expect(zeilenAnzeigeName({ sprinkleName: '   ' }, 'Ventil 1')).to.equal('Ventil 1');
		expect(zeilenAnzeigeName(null, 'pump1')).to.equal('pump1');
	});

	it('setzt den Kanalnamen aus Ventilauswahl und Pumpensteuerung', async () => {
		const objects = {
			valve1: { type: 'channel', common: { name: 'Ventil 1' }, native: {} },
			'valve1.config.wateringDuration': { type: 'state', common: { name: 'Ventil 1 Dauer' }, native: {} },
			'loopControl.valve1': { type: 'state', common: { name: 'Ventil1 in Schleife' }, native: {} },
			valve2: { type: 'channel', common: { name: 'Ventil 2' }, native: {} },
			'pumps.pump1': { type: 'channel', common: { name: 'pump1' }, native: {} },
			'pumps.pump1.displays.status': { type: 'state', common: { name: 'Pumpe 1 Status' }, native: {} },
			'pumps.pump2': { type: 'channel', common: { name: 'pump2' }, native: {} },
		};
		const logs = [];
		const adapter = {
			namespace: 'smart-watering.0',
			config: {
				events: [{ sprinkleName: 'Test1' }, { sprinkleName: 'valve2' }],
				pumpEvents: [{ sprinkleName: 'gardenPump' }, { sprinkleName: '' }],
			},
			getObjectAsync: async id => objects[id] || null,
			getObjectListAsync: async () => ({
				rows: Object.keys(objects).map(id => ({ id: `smart-watering.0.${id}` })),
			}),
			extendObjectAsync: async (id, patch) => {
				objects[id].common.name = patch.common.name;
				if (patch.native) {
					objects[id].native = Object.assign({}, objects[id].native, patch.native);
				}
			},
			log: { info: msg => logs.push(msg) },
		};

		const erste = await syncKanalAnzeigenamen(adapter);
		expect(erste.geaendert).to.equal(6);
		expect(objects.valve1.common.name.de).to.equal('Test1');
		expect(objects.valve1.common.name.en).to.equal('Valve 1');
		expect(objects['valve1.config.wateringDuration'].common.name.de).to.equal('Test1 Dauer');
		expect(objects['valve1.config.wateringDuration'].common.name.en).to.equal('Valve 1 Watering Duration');
		expect(objects['loopControl.valve1'].common.name.de).to.equal('Test1 in Schleife');
		expect(objects['loopControl.valve1'].common.name.en).to.equal('Valve 1');
		expect(objects.valve2.common.name.de).to.equal('valve2');
		expect(objects['pumps.pump1'].common.name.de).to.equal('gardenPump');
		expect(objects['pumps.pump1.displays.status'].common.name.de).to.equal('gardenPump Status');
		expect(objects['pumps.pump2'].common.name.de).to.equal('pump2');

		const zweite = await syncKanalAnzeigenamen(adapter);
		expect(zweite.geaendert).to.equal(0);
		expect(logs).to.deep.equal([
			'Object name valve1: Test1',
			'Object name valve2: valve2',
			'Object name pumps.pump1: gardenPump',
		]);
	});
});
