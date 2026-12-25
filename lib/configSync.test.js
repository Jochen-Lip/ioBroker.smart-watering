'use strict';

const { expect } = require('chai');
const C = require('./constants');
const { syncTimeEventsToAdapter, resolveVentilRowsForSync } = require('./configSync');

const ensureAdapterStatesPath = require.resolve('./ensureAdapterStates');

function createAdapter(row, writes) {
	return {
		namespace: 'smart-watering.0',
		config: { timeEvents: [row] },
		log: { info: () => {}, warn: () => {}, debug: () => {} },
		getStateAsync: async id => ({
			val: id === C.schaltzeitFieldRel(1, 'time') ? '--:--' : null,
		}),
		setStateAsync: async (id, value, ack) => {
			writes.push({ id, value, ack });
		},
	};
}

describe('configSync / timeEvents', () => {
	let originalEnsureModule;

	beforeEach(() => {
		originalEnsureModule = require.cache[ensureAdapterStatesPath];
		require.cache[ensureAdapterStatesPath] = {
			id: ensureAdapterStatesPath,
			filename: ensureAdapterStatesPath,
			loaded: true,
			exports: { ensureSchaltzeitByNr: async () => {} },
		};
	});

	afterEach(() => {
		if (originalEnsureModule) {
			require.cache[ensureAdapterStatesPath] = originalEnsureModule;
		} else {
			delete require.cache[ensureAdapterStatesPath];
		}
	});

	it('überträgt englische Wochentage aus dem JSON-Feld wochentag', async () => {
		const writes = [];
		const wochentag = {
			monday: true,
			tuesday: true,
			wednesday: true,
			thursday: true,
			friday: true,
			saturday: true,
			sunday: true,
			weekendHoliday: false,
		};
		const adapter = createAdapter(
			{ enabled: true, zeit: '13:10', wochentag: JSON.stringify(wochentag) },
			writes,
		);

		await syncTimeEventsToAdapter(adapter);

		const byId = Object.fromEntries(writes.map(write => [write.id, write.value]));
		expect(byId[C.schaltzeitFieldRel(1, 'active')]).to.equal(true);
		expect(byId[C.schaltzeitFieldRel(1, 'time')]).to.equal('13:10');
		for (const tagKey of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) {
			expect(byId[C.schaltzeitFieldRel(1, tagKey)], tagKey).to.equal(true);
		}
		expect(byId[C.schaltzeitFieldRel(1, 'weekendHoliday')]).to.equal(false);
	});

	it('unterstützt deutsche JSON-Schlüssel und bevorzugt direkte Tabellenfelder', async () => {
		const writes = [];
		const adapter = createAdapter(
			{
				enabled: true,
				zeit: '06:45',
				wochentag: JSON.stringify({ monday: false, tuesday: true, weekendHoliday: true }),
				monday: true,
			},
			writes,
		);

		await syncTimeEventsToAdapter(adapter);

		const byId = Object.fromEntries(writes.map(write => [write.id, write.value]));
		expect(byId[C.schaltzeitFieldRel(1, 'monday')]).to.equal(true);
		expect(byId[C.schaltzeitFieldRel(1, 'tuesday')]).to.equal(true);
		expect(byId[C.schaltzeitFieldRel(1, 'weekendHoliday')]).to.equal(true);
		expect(byId[C.schaltzeitFieldRel(1, 'saturday')]).to.equal(undefined);
	});
});

describe('configSync / Ventilauswahl', () => {
	function selectionAdapter(current) {
		return {
			getStateAsync: async id => (id === 'loopControl.valve1' ? { val: current } : null),
		};
	}

	it('behält die VIS-Auswahl beim Start trotz veraltetem native.enabled=false', async () => {
		const config = { events: [{ enabled: false }], ventile: [{ inSchleife: false }] };
		const rows = await resolveVentilRowsForSync(selectionAdapter(true), config);

		expect(rows[0].inSchleife).to.equal(true);
		expect(config.events[0].enabled).to.equal(true);
		expect(config.ventile[0].inSchleife).to.equal(true);
	});

	it('behält die VIS-Auswahl beim Speichern einer unveränderten Ventiltabelle', async () => {
		const previous = { events: [{ enabled: false }] };
		const config = { events: [{ enabled: false }] };
		const rows = await resolveVentilRowsForSync(selectionAdapter(true), config, previous);

		expect(rows[0].inSchleife).to.equal(true);
	});

	it('übernimmt eine bewusst geänderte Admin-Auswahl', async () => {
		const previous = { events: [{ enabled: false }] };
		const config = { events: [{ enabled: true }] };
		const rows = await resolveVentilRowsForSync(selectionAdapter(false), config, previous);

		expect(rows[0].inSchleife).to.equal(true);
	});
});
