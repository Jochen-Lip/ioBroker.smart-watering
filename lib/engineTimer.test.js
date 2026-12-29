'use strict';

const { expect } = require('chai');
const C = require('./constants');
const { buildDp } = require('./dpMap');
const { buildStateGroups } = require('./stateGroups');
const { getStateDefinitions } = require('./stateDefinitions');
const { buildVentile } = require('./ventilRegistry');
const runEngine = require('./engineCore');

function createTimerFixture(options = {}) {
	const namespace = 'smart-watering.0';
	const ventilAnzahl = options.ventilAnzahl || 0;
	const eigeneStates = getStateDefinitions(namespace, ventilAnzahl);
	const paths = C.buildPaths(namespace);
	const states = {};
	const set = (id, val) => {
		states[id] = { val, ack: true, from: 'test' };
	};
	const globals = {
		...paths,
		...buildStateGroups([], paths),
		DP: buildDp(paths, ventilAnzahl),
		VENTILE: ventilAnzahl > 0 ? buildVentile(paths, eigeneStates, ventilAnzahl) : [],
		VENTIL_ANZAHL: ventilAnzahl,
		WETTERDATEN_TYPEN: C.WETTERDATEN_TYPEN,
		EIGENE_STATES: eigeneStates,
		LEGACY_DP_BASE: C.LEGACY_DP_BASE,
		ALT_DP_BASE: C.ALT_DP_BASE,
		VERALTETES_DP_BASIS: C.VERALTETES_DP_BASIS,
		V1: `${paths.DP_BASE}.valve1`,
		funktionstest: true,
		existsState: id => !!states[id],
		getState: id => states[id] || null,
		setState: (id, val, ack = true) => {
			states[id] = { val, ack, from: 'test' };
		},
		createState: () => {},
		getObject: () => null,
		existsObject: () => false,
		getObjects: () => ({}),
		deleteState: () => {},
		deleteChannel: () => {},
		on: () => ({}),
		unsubscribe: () => {},
		schedule: () => ({}),
		sendTo: () => {},
		getAstroDate: () => new Date(),
		getInstancesOfAdapter: () => [],
		log: () => {},
	};
	if (options.mitDefaults) {
		for (const definition of eigeneStates) {
			set(definition.id, definition.val);
		}
	}
	const api = runEngine(globals);
	return { test: api.test, states, set };
}

function setSchedule1(set, values = {}) {
	const base = 'smart-watering.0.control.timer.schedule1';
	const schedule = {
		time: '13:55',
		active: true,
		Astro: false,
		astroType: 'sunrise',
		AstroOffset: 0,
		weekendHoliday: false,
		sunday: true,
		monday: true,
		tuesday: true,
		wednesday: true,
		thursday: true,
		friday: true,
		saturday: true,
		...values,
	};
	for (const [feld, wert] of Object.entries(schedule)) {
		set(`${base}.${feld}`, wert);
	}
}

describe('Zeitschaltuhr mit kanonischen deutschen Datenpunkten', () => {
	it('findet aktive Schaltzeiten und liest Festzeit und Wochentage', () => {
		const { test, set } = createTimerFixture();
		setSchedule1(set);

		expect(test.schaltzeitNummern()).to.deep.equal([1]);
		expect(test.hatAktiveSchaltzeit()).to.equal(true);
		expect(test.hatAktivenBewaesserungstag()).to.equal(true);
		expect(test.leseSchaltzeitFest(1)).to.deep.equal({ h: 13, min: 55 });
		expect(test.istSchaltzeitWochentagAktiv(1, 0)).to.equal(true);
		expect(test.istSchaltzeitWochentagAktiv(1, 1)).to.equal(true);
	});

	it('berechnet den nächsten Start aus SchaltzeitN.time und SchaltzeitN.Tag*', () => {
		const { test, set } = createTimerFixture();
		setSchedule1(set, { sunday: false, monday: false, tuesday: true });
		const dienstag = new Date(2026, 11, 22, 12, 0, 0);
		const naechste = test.berechneNaechsteGeplanteSchaltzeit(dienstag.getTime());

		expect(naechste).to.not.equal(null);
		expect(naechste.nr).to.equal(1);
		expect(naechste.zeit.getTime()).to.equal(new Date(2026, 11, 22, 13, 55, 0).getTime());
	});

	it('erkennt die deutschen loopControl.valveN-Datenpunkte', () => {
		const { test } = createTimerFixture();

		expect(test.schleifenVentilNrAusId('smart-watering.0.loopControl.valve1')).to.equal(1);
		expect(test.schleifenVentilNrAusId('smart-watering.0.loopControl.valve32')).to.equal(32);
		expect(test.schleifenVentilNrAusId('smart-watering.0.loopControl.valve2')).to.equal(2);
		expect(test.schleifenVentilNrAusId('smart-watering.0.loopControl.status')).to.equal(0);
	});

	it('startet und stoppt über Schleife denselben Ventil-Lauf wie Aus/An', async () => {
		const { test, states, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		const id = 'smart-watering.0.loopControl.valve1';
		const ausAn = 'smart-watering.0.valve1.control.valve1OffOn';
		try {
			set('smart-watering.0.valve1.config.valve1Output', 'smart-watering.0.Test.valve1');
			set('smart-watering.0.Test.valve1', false);
			states[id] = { val: true, ack: false, from: 'test-vis' };

			test.behandleSchleifenVentilWechsel({ id, state: states[id], oldState: { val: false, ack: true } });

			expect(test.getVal(id, false)).to.equal(true);
			expect(test.getVal(ausAn, false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve1', false)).to.equal(true);

			states[id] = { val: false, ack: false, from: 'test-vis' };
			test.behandleSchleifenVentilWechsel({ id, state: states[id], oldState: { val: true, ack: true } });

			expect(test.getVal(id, true)).to.equal(false);
			expect(test.getVal(ausAn, true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve1.control.active', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.Test.valve1', true)).to.equal(false);
		} finally {
			await test.stopEngine();
		}
	});

	it('zieht interne Aus/An-Änderungen am Schleifen-Schalter unmittelbar nach', () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		const v = test.ventile[0];
		const id = 'smart-watering.0.valve1.control.valve1OffOn';
		set(id, true);
		set('smart-watering.0.loopControl.valve1', false);
		set('smart-watering.0.valve1.config.enabled', false);

		test.behandleVentilAusAnWechsel(v, { id, state: { val: true, ack: true, from: 'test' } });
		expect(test.getVal('smart-watering.0.loopControl.valve1', false)).to.equal(true);
		expect(test.getVal('smart-watering.0.valve1.config.enabled', false)).to.equal(true);

		set(id, false);
		test.behandleVentilAusAnWechsel(v, { id, state: { val: false, ack: true, from: 'test' } });
		expect(test.getVal('smart-watering.0.loopControl.valve1', true)).to.equal(false);
		expect(test.getVal('smart-watering.0.valve1.config.enabled', true)).to.equal(false);
	});

	it('setzt eine veraltete Schleifenanzeige nach dem Fail-Safe-Start ebenfalls auf aus', () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		set('smart-watering.0.valve1.control.valve1OffOn', false);
		set('smart-watering.0.loopControl.valve1', true);
		set('smart-watering.0.valve1.config.enabled', true);

		test.syncAlleVentilAktiviertParallel();

		expect(test.getVal('smart-watering.0.loopControl.valve1', true)).to.equal(false);
		expect(test.getVal('smart-watering.0.valve1.config.enabled', true)).to.equal(false);
	});

	it('ignoriert Schleifen-Schaltereingaben bei eingeschalteter Automatik', () => {
		const { test, states, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		const id = 'smart-watering.0.loopControl.valve1';
		set('smart-watering.0.loopControl.active', true);
		set(id, true);
		set('smart-watering.0.valve1.config.enabled', false);
		set('smart-watering.0.valve1.control.valve1OffOn', true);
		states[id] = { val: false, ack: false, from: 'test-vis' };

		test.behandleSchleifenVentilWechsel({
			id,
			state: states[id],
			oldState: { val: true, ack: true },
		});

		expect(test.getVal(id, false)).to.equal(true);
		expect(test.getVal('smart-watering.0.valve1.config.enabled', true)).to.equal(false);
		expect(test.getVal('smart-watering.0.valve1.control.valve1OffOn', false)).to.equal(true);
	});

	it('startet alle ungesperrten Ventile auch bei historischem SchleifeN=false', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 2, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 2; nr += 1) {
				set(`smart-watering.0.loopControl.valve${nr}`, false);
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
			}
			set('smart-watering.0.control.scheduleEnabled', true);
			set('smart-watering.0.loopControl.active', true);

			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.testLauf().queue.map(v => v.nr)).to.deep.equal([1, 2]);
			expect(test.testLauf().aktiv).to.equal(true);
		} finally {
			await test.stopEngine();
		}
	});

	it('überspringt ein über den linken Wartungshaken gesperrtes Ventil', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 2, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 2; nr += 1) {
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
			}
			set('smart-watering.0.control.scheduleEnabled', true);
			set('smart-watering.0.loopControl.active', true);
			set('smart-watering.0.valve1.config.maintenance', true);

			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.getVal('smart-watering.0.loopControl.currentValve', 0)).to.equal(2);
		} finally {
			await test.stopEngine();
		}
	});

	it('startet den konfigurierten Parallelpartner trotz historischem Konfig.enabled=false', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 3, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 3; nr += 1) {
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
				set(`smart-watering.0.valve${nr}.config.enabled`, false);
			}
			set('smart-watering.0.control.scheduleEnabled', true);
			set('smart-watering.0.loopControl.active', true);
			set('smart-watering.0.valve1.config.parallel', true);
			set('smart-watering.0.valve1.config.parallelValves', '3');

			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve3.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve3', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve3.control.valve3OffOn', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.loopControl.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.loopControl.valve2', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.loopControl.valve3', false)).to.equal(true);
			expect(test.testLauf().parallelGruppeId).to.equal('G1');
		} finally {
			await test.stopEngine();
		}
	});

	it('verwendet beim Manuellstart den vorhandenen englischen Ausgang als Fallback', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		try {
			set('smart-watering.0.valve1.config.valve1Output', '');
			set('smart-watering.0.valve1.config.valve1Output', 'smart-watering.0.Test.valve1');
			set('smart-watering.0.Test.valve1', false);
			set('smart-watering.0.control.scheduleEnabled', false);
			set('smart-watering.0.loopControl.active', false);
			set('smart-watering.0.loopControl.valve1', true);

			expect(test.startSchleife('manualStart')).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.valve1OffOn', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve1', false)).to.equal(true);
		} finally {
			await test.stopEngine();
		}
	});

	it('hält auch wartende manuelle Ventile in beiden Schalteranzeigen synchron', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 3, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 3; nr += 1) {
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
				set(`smart-watering.0.loopControl.valve${nr}`, true);
			}

			expect(test.startSchleife('manualStart', 1)).to.equal(true);
			for (let nr = 1; nr <= 3; nr += 1) {
				expect(test.getVal(`smart-watering.0.valve${nr}.control.valve${nr}OffOn`, false)).to.equal(true);
				expect(test.getVal(`smart-watering.0.loopControl.valve${nr}`, false), `Schleife Ventil ${nr}`).to.equal(true);
			}
		} finally {
			await test.stopEngine();
		}
	});

	it('startet 1 und 3 parallel mit englischen Ausgängen und lässt 2 aus', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 3, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 3; nr += 1) {
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, '');
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
			}
			set('smart-watering.0.control.scheduleEnabled', true);
			set('smart-watering.0.loopControl.active', true);
			set('smart-watering.0.loopControl.valve2', true);
			set('smart-watering.0.valve1.config.parallel', true);
			set('smart-watering.0.valve1.config.parallelValves', '3');
			set('smart-watering.0.pumps.pump1.config.active', true);
			set('smart-watering.0.pumps.pump1.config.output', '0_userdata.0.Test_Werte_Sprinkler.p1');
			set('smart-watering.0.pumps.pump1.config.valvegesteuert', true);
			set('smart-watering.0.pumps.pump1.config.valves', '1,3');
			set('smart-watering.0.pumps.pump1.displays.status', 'Bereit');
			set('0_userdata.0.Test_Werte_Sprinkler.p1', false);

			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve3', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.Test.valve2', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve2.control.valve2OffOn', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.loopControl.valve1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.loopControl.valve3', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.loopControl.valve2', true)).to.equal(false);

			test.steuereKonfiguriertePumpen();
			expect(test.getVal('0_userdata.0.Test_Werte_Sprinkler.p1', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.pumps.pump1.displays.status', '')).to.equal('Ventilausgang');

			set('smart-watering.0.Test.valve1', false);
			set('smart-watering.0.Test.valve3', false);
			test.steuereKonfiguriertePumpen();
			expect(test.getVal('0_userdata.0.Test_Werte_Sprinkler.p1', true)).to.equal(false);
		} finally {
			await test.stopEngine();
		}
	});

	it('sperrt einen Parallelpartner weiterhin über den linken Wartungshaken', async () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 3, mitDefaults: true });
		try {
			for (let nr = 1; nr <= 3; nr += 1) {
				set(`smart-watering.0.valve${nr}.config.valve${nr}Output`, `smart-watering.0.Test.valve${nr}`);
				set(`smart-watering.0.Test.valve${nr}`, false);
				set(`smart-watering.0.valve${nr}.config.enabled`, false);
			}
			set('smart-watering.0.control.scheduleEnabled', true);
			set('smart-watering.0.loopControl.active', true);
			set('smart-watering.0.valve1.config.parallel', true);
			set('smart-watering.0.valve1.config.parallelValves', '3');
			set('smart-watering.0.valve3.config.maintenance', true);

			expect(test.startSchleife('timer')).to.equal(true);
			expect(test.getVal('smart-watering.0.valve1.control.active', false)).to.equal(true);
			expect(test.getVal('smart-watering.0.valve3.control.active', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.Test.valve3', true)).to.equal(false);
			expect(test.getVal('smart-watering.0.valve3.control.valve3OffOn', true)).to.equal(false);
		} finally {
			await test.stopEngine();
		}
	});

	it('ignoriert veraltete englische control.timer-Datenpunkte nicht stillschweigend', () => {
		const { test, states } = createTimerFixture();
		states['smart-watering.0.control.timer.schedule1.time'] = { val: '13:55', ack: true };
		states['smart-watering.0.control.timer.schedule1.active'] = { val: true, ack: true };

		expect(test.schaltzeitNummern()).to.deep.equal([1]);
		expect(test.hatAktivenBewaesserungstag()).to.equal(true);
		expect(test.schaltzeitFeldId(1, 'time')).to.equal(
			'smart-watering.0.control.timer.schedule1.time',
		);
		expect(test.schaltzeitTagDpId(1, 1)).to.equal(
			'smart-watering.0.control.timer.schedule1.monday',
		);
	});
});

describe('Nachrichteninhalte und Versandfilter', () => {
	it('berücksichtigt die englischen Einzelventil-IDs in der eigenen Auswahl', () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 2, mitDefaults: true });
		set('smart-watering.0.notifications.config.style', 'auswahl');
		set('smart-watering.0.notifications.config.showValves', false);
		for (let nr = 1; nr <= 4; nr += 1) {
			set(`smart-watering.0.notifications.config.showValve${nr}`, nr === 1);
		}
		set('smart-watering.0.valve1.config.maintenance', true);

		const text = test.baueBewaesserungNachricht('manualStart', null, 'Start');

		expect(text).to.contain('Ventil 1: gesperrt (Reparatur)');
		expect(text).to.not.contain('Ventil 2:');
	});

	it('wendet die gespeicherten Filter für manuelle und zeitgesteuerte Starts an', () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		set('smart-watering.0.notifications.config.onManual', false);
		set('smart-watering.0.notifications.config.onScheduled', true);
		expect(test.sollNachrichtBeiStart('manualStart')).to.equal(false);
		expect(test.sollNachrichtBeiStart('timer')).to.equal(true);
		set('smart-watering.0.notifications.config.onManual', true);
		set('smart-watering.0.notifications.config.onScheduled', false);
		expect(test.sollNachrichtBeiStart('manualStart')).to.equal(true);
		expect(test.sollNachrichtBeiStart('timer')).to.equal(false);
	});

	it('erzeugt für jeden Punkt der eigenen Auswahl den vorgesehenen Inhalt', () => {
		const keys = [
			'showNext', 'showCurrent', 'showStart', 'showStop', 'showTime', 'showTank', 'showValves',
			'showValve1', 'showValve2', 'showValve3', 'showValve4', 'showDuration', 'showRepetitions',
			'showTankDisplay', 'showPump', 'showPause', 'showValve', 'showAstro', 'showSchedule',
			'showMaintenance', 'showCustomActive',
		];
		const expected = {
			showNext: 'Nächster Start:', showCurrent: 'Gerade angesteuert:', showStart: 'Start:',
			showStop: 'Stopp:', showTime: 'Zeit:', showTank: 'Wassertank:', showValves: 'Ventil 1:',
			showValve1: 'Ventil 1:', showValve2: 'Ventil 2:', showValve3: 'Ventil 3:', showValve4: 'Ventil 4:',
			showDuration: 'Eingestellte Dauer:', showRepetitions: 'Schleife Wiederholungen:',
			showTankDisplay: 'Tankanzeige:', showPump: 'Pumpenstatus:',
			showPause: 'Zeitraum ohne Bewässerung:', showValve: 'Ventil-Einstellungen:', showAstro: 'Astro:',
			showSchedule: 'Schaltzeiten:', showMaintenance: 'Wartung:', showCustomActive: 'Eigene Anzeige:\n- Testhinweis',
		};
		for (const key of keys) {
			const { test, set } = createTimerFixture({ ventilAnzahl: 4, mitDefaults: true });
			set('smart-watering.0.notifications.config.style', 'auswahl');
			for (const other of keys) set(`smart-watering.0.notifications.config.${other}`, false);
			set(`smart-watering.0.notifications.config.${key}`, true);
			set('smart-watering.0.notifications.config.showCustom', 'Testhinweis');
			const text = test.baueBewaesserungNachricht('timer', 'Schleife', key === 'showStop' ? 'Ende' : 'Start');
			expect(text, key).to.contain(expected[key]);
		}
	});

	it('unterscheidet Kurz, Normal und Ausführlich beim Nachrichtenumfang', () => {
		const { test, set } = createTimerFixture({ ventilAnzahl: 1, mitDefaults: true });
		set('smart-watering.0.notifications.config.style', 'kurz');
		const kurz = test.baueBewaesserungNachricht('timer', 'Schleife', 'Start');
		expect(kurz).to.contain('Nächster Start:');
		expect(kurz).to.not.contain('Auslösung:');
		set('smart-watering.0.notifications.config.style', 'normal');
		expect(test.baueBewaesserungNachricht('timer', 'Schleife', 'Start')).to.contain('Auslösung:');
		set('smart-watering.0.notifications.config.style', 'ausfuehrlich');
		expect(test.baueBewaesserungNachricht('timer', 'Schleife', 'Start')).to.contain('Ausführlich:');
	});
});
