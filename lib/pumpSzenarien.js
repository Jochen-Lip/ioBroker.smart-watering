'use strict';

/** Zusatzfunktionen je pump (Tab pumpssteuerung, Inline-Panel). */
const FELDER = [
	{ key: 'active', type: 'boolean', def: false, name: 'Pumpe aktiv' },
	{ key: 'Ausgang', type: 'string', def: '', name: 'Pumpenausgang' },
	{ key: 'Art', type: 'string', def: 'tank', name: 'Pumpenart' },
	{ key: 'TankAktiv', type: 'boolean', def: false, name: 'Tankbefüllung' },
	{ key: 'TankSensor', type: 'string', def: '', name: 'Tank-Sensor' },
	{ key: 'TankSchwelle', type: 'number', def: 30, name: 'Tank-Schwelle' },
	{ key: 'TankVergleich', type: 'string', def: 'oben', name: 'Tank-Vergleich' },
	{ key: 'TankSchwelleUnten', type: 'number', def: 20, name: 'Untere Schwelle' },
	{ key: 'TankSchwelleOben', type: 'number', def: 90, name: 'Obere Schwelle' },
	{ key: 'SchalterAktiv', type: 'boolean', def: false, name: 'Analoger Ein/Aus-Schalter' },
	{ key: 'SchalterSensor', type: 'string', def: '', name: 'Ein/Aus-Schalter' },
	{ key: 'FlussAktiv', type: 'boolean', def: false, name: 'Durchflussmesser' },
	{ key: 'FlussSensor', type: 'string', def: '', name: 'Durchflussmesser' },
	{ key: 'FlussMindest', type: 'number', def: 1, name: 'Mindestfluss' },
	{ key: 'TimerAktiv', type: 'boolean', def: false, name: 'Timer nutzen' },
	{ key: 'TimerMinuten', type: 'number', def: 10, name: 'Timer Minuten' },
	{ key: 'TimerSekunden', type: 'number', def: 0, name: 'Timer Sekunden' },
	{ key: 'EinschaltAktiv', type: 'boolean', def: false, name: 'Einschaltverzögerung' },
	{ key: 'EinschaltMinuten', type: 'number', def: 10, name: 'Einschaltverzögerung Minuten' },
	{ key: 'EinschaltSekunden', type: 'number', def: 0, name: 'Einschaltverzögerung Sekunden' },
	{ key: 'AusschaltAktiv', type: 'boolean', def: false, name: 'Ausschaltverzögerung' },
	{ key: 'AusschaltMinuten', type: 'number', def: 10, name: 'Ausschaltverzögerung Minuten' },
	{ key: 'AusschaltSekunden', type: 'number', def: 0, name: 'Ausschaltverzögerung Sekunden' },
	{ key: 'ErholSekunden', type: 'number', def: 30, name: 'Erholpause Sekunden' },
	{ key: 'TankPauseSchleife', type: 'boolean', def: true, name: 'Schleife bei Tankbefüllung pausieren' },
	{ key: 'nightQuietActive', type: 'boolean', def: false, name: 'Nachtruhe' },
	{ key: 'nightQuietFrom', type: 'string', def: '22:00', name: 'Nachtruhe von' },
	{ key: 'nightQuietUntil', type: 'string', def: '06:00', name: 'Nachtruhe bis' },
	{ key: 'Invertieren', type: 'boolean', def: false, name: 'Ein/Aus invertieren' },
	{ key: 'Reparatur', type: 'boolean', def: false, name: 'Reparatur' },
	{ key: 'maintenance', type: 'boolean', def: false, name: 'maintenance' },
	{ key: 'Parallel', type: 'boolean', def: false, name: 'Parallelbetrieb' },
	{ key: 'ParallelPumpen', type: 'string', def: '', name: 'Parallel-Pumpen' },
	{ key: 'Ventilgesteuert', type: 'boolean', def: false, name: 'Ventilgesteuert' },
	{ key: 'valves', type: 'string', def: '', name: 'Ventile für die Pumpe' },
	{ key: 'Sicherheit', type: 'boolean', def: false, name: 'Sicherheit' },
	{ key: 'SicherheitSensor', type: 'string', def: '', name: 'Trockenlauf-Kontakt' },
	{ key: 'SicherheitVerzoegerung', type: 'number', def: 3, name: 'Ein-Dauer Sekunden' },
	{ key: 'SicherheitVerzoegerungAus', type: 'number', def: 3, name: 'Aus-Dauer Sekunden' },
	{ key: 'BeiWartung', type: 'boolean', def: false, name: 'Bei Wartung einschalten' },
	{ key: 'BeiSchleife', type: 'boolean', def: false, name: 'Bei Schleife einschalten' },
	{ key: 'Druckschalter', type: 'boolean', def: false, name: 'Integrierter Druckschalter' },
];

function relId(nr, key) {
	return `pumps.pump${nr}.config.${key}`;
}

function fullId(ns, nr, key) {
	return `${ns}.${relId(nr, key)}`;
}

function statusRel(nr) {
	return `pumps.pump${nr}.displays.Status`;
}

function symbolRel(nr) {
	return `pumps.pump${nr}.displays.Symbol`;
}

function statusFull(ns, nr) {
	return `${ns}.${statusRel(nr)}`;
}

function zeitMinuten(raw) {
	const m = String(raw || '')
		.trim()
		.match(/^(\d{1,2}):(\d{2})/);
	if (!m) {
		return null;
	}
	const h = parseInt(m[1], 10);
	const min = parseInt(m[2], 10);
	if (h > 23 || min > 59) {
		return null;
	}
	return h * 60 + min;
}

function imZeitfenster(date, von, bis) {
	const a = zeitMinuten(von);
	const b = zeitMinuten(bis);
	if (a == null || b == null || a === b) {
		return false;
	}
	const now = date.getHours() * 60 + date.getMinutes();
	if (a < b) {
		return now >= a && now < b;
	}
	return now >= a || now < b;
}

function timerDauerMs() {
	return 0;
}

function schaltDauerMs(minuten, sekunden) {
	const min = Number(minuten);
	const sek = Number(sekunden);
	const m = Number.isFinite(min) && min > 0 ? Math.floor(min) : 0;
	const s = Number.isFinite(sek) && sek > 0 ? Math.min(59, Math.floor(sek)) : 0;
	return (m * 60 + s) * 1000;
}

function verzoegerungMs(c, richtung) {
	if (!c || c.TimerAktiv !== true) {
		return 0;
	}
	if (richtung === 'ein') {
		if (c.EinschaltAktiv !== true) {
			return 0;
		}
		return schaltDauerMs(c.EinschaltMinuten, c.EinschaltSekunden);
	}
	if (c.AusschaltAktiv !== true) {
		return 0;
	}
	return schaltDauerMs(c.AusschaltMinuten, c.AusschaltSekunden);
}

function verzoegerungSetzen(lauf, an) {
	if (!lauf) {
		return;
	}
	lauf.einschaltSeit = 0;
	lauf.ausschaltSeit = 0;
	lauf.verzoegertAn = !!an;
}

/**
 * Der Ventilausgang verzögert den Pumpenausgang.
 * Einschaltverzögerung hält den Pumpenstart zurück, Ausschaltverzögerung das Ende.
 *
 * @param c
 * @param state
 * @param ventilAusgangAn
 * @param jetztMs
 */
function wendeSchaltverzoegerung(c, state, ventilAusgangAn, jetztMs) {
	const einMs = verzoegerungMs(c, 'ein');
	const ausMs = verzoegerungMs(c, 'aus');
	const ist = state.verzoegertAn === true;
	const wollen = !!ventilAusgangAn;
	if (einMs <= 0 && ausMs <= 0) {
		verzoegerungSetzen(state, wollen);
		return { an: wollen, hinweis: '' };
	}
	if (wollen) {
		state.ausschaltSeit = 0;
		if (ist || einMs <= 0) {
			state.einschaltSeit = 0;
			state.verzoegertAn = true;
			return { an: true, hinweis: '' };
		}
		if (!state.einschaltSeit) {
			state.einschaltSeit = jetztMs;
		}
		if (jetztMs - state.einschaltSeit >= einMs) {
			state.einschaltSeit = 0;
			state.verzoegertAn = true;
			return { an: true, hinweis: '' };
		}
		state.verzoegertAn = false;
		return { an: false, hinweis: 'Einschaltverzögerung' };
	}
	state.einschaltSeit = 0;
	if (!ist || ausMs <= 0) {
		verzoegerungSetzen(state, false);
		return { an: false, hinweis: '' };
	}
	if (!state.ausschaltSeit) {
		state.ausschaltSeit = jetztMs;
	}
	if (jetztMs - state.ausschaltSeit >= ausMs) {
		verzoegerungSetzen(state, false);
		return { an: false, hinweis: '' };
	}
	state.verzoegertAn = true;
	return { an: true, hinweis: 'Ausschaltverzögerung' };
}

/**
 * Der Trockenlaufkontakt ist eine Freigabe, kein zusätzlicher Einschaltbefehl.
 * Ein fehlender oder ausgeschalteter Kontakt sperrt jeden Pumpenbedarf.
 * Die beiden Zeiten verzögern die Freigabe beziehungsweise die Sperrung.
 *
 * @param c
 * @param x
 * @param state
 * @param jetztMs
 */
function wendeTrockenlauf(c, x, state, jetztMs) {
	if (!c || c.SchalterAktiv !== true) {
		state.sicherheitFrei = true;
		state.sicherheitEinSeit = 0;
		state.sicherheitAusSeit = 0;
		return { frei: true, hinweis: '' };
	}
	const kontaktEin = !!(x && x.schalterBekannt === true && x.schalterAn === true);
	const einMs = Math.max(0, Number(c.SicherheitVerzoegerung) || 0) * 1000;
	const ausMs = Math.max(0, Number(c.SicherheitVerzoegerungAus) || 0) * 1000;
	if (kontaktEin) {
		state.sicherheitAusSeit = 0;
		if (state.sicherheitFrei === true || einMs <= 0) {
			state.sicherheitEinSeit = 0;
			state.sicherheitFrei = true;
			return { frei: true, hinweis: '' };
		}
		if (!state.sicherheitEinSeit) {
			state.sicherheitEinSeit = jetztMs;
		}
		if (jetztMs - state.sicherheitEinSeit >= einMs) {
			state.sicherheitEinSeit = 0;
			state.sicherheitFrei = true;
			return { frei: true, hinweis: '' };
		}
		return { frei: false, hinweis: 'Trockenlauf-Freigabe verzögert' };
	}
	state.sicherheitEinSeit = 0;
	if (state.sicherheitFrei !== true || ausMs <= 0) {
		state.sicherheitAusSeit = 0;
		state.sicherheitFrei = false;
		return { frei: false, hinweis: 'Trockenlauf-Kontakt sperrt' };
	}
	if (!state.sicherheitAusSeit) {
		state.sicherheitAusSeit = jetztMs;
	}
	if (jetztMs - state.sicherheitAusSeit >= ausMs) {
		state.sicherheitAusSeit = 0;
		state.sicherheitFrei = false;
		return { frei: false, hinweis: 'Trockenlauf-Kontakt sperrt' };
	}
	return { frei: true, hinweis: 'Trockenlauf-Abschaltung verzögert' };
}

function schalterAktiv(c, x) {
	return !!(c && c.SchalterAktiv === true && x && x.schalterBekannt === true);
}

const FLUSS_KARRENZ_MS = 15000;

function flussZuKlein(c, x) {
	if (!c || c.FlussAktiv !== true || !x || x.flussBekannt !== true) {
		return false;
	}
	const wert = Number(x.flussWert);
	if (!Number.isFinite(wert)) {
		return false;
	}
	const grenze = Number(c.FlussMindest);
	if (!Number.isFinite(grenze) || grenze <= 0) {
		return wert <= 0;
	}
	return wert < grenze;
}

function wendeFluss(c, x, state, bedarf, jetztMs) {
	if (!c || c.FlussAktiv !== true || !x || x.flussBekannt !== true) {
		return { wollen: !!bedarf, gestoppt: false };
	}
	if (state.flussStopp && !bedarf) {
		state.flussStopp = false;
		state.flussSeit = 0;
	}
	if (state.flussStopp && bedarf) {
		return { wollen: false, gestoppt: true };
	}
	if (!bedarf) {
		state.flussSeit = 0;
		return { wollen: false, gestoppt: false };
	}
	if (!state.flussSeit) {
		state.flussSeit = jetztMs;
	}
	if (flussZuKlein(c, x) && jetztMs - state.flussSeit >= FLUSS_KARRENZ_MS) {
		state.flussStopp = true;
		state.an = false;
		return { wollen: false, gestoppt: true };
	}
	return { wollen: !!bedarf, gestoppt: false };
}

function nachtruheSperrt(c, jetzt) {
	return c.nightQuietActive === true && imZeitfenster(jetzt, c.nightQuietFrom, c.nightQuietUntil);
}

function hardwareVon(c, an) {
	return c && c.Invertieren === true ? !an : !!an;
}

function tankVergleichOben(c) {
	const s = String(c && c.TankVergleich != null ? c.TankVergleich : 'oben')
		.trim()
		.toLowerCase();
	return !(s === 'unter' || s === 'unten' || s === 'lower' || s === '0' || s === 'false');
}

function pegelErholt(wert, unten, oben, hatUnten, hatOben, obenAktiv) {
	if (obenAktiv === false) {
		return hatUnten && wert >= unten;
	}
	if (obenAktiv === true) {
		return hatOben && wert >= oben;
	}
	if (hatOben && wert >= oben) {
		return true;
	}
	if (!hatOben && hatUnten && wert >= unten) {
		return true;
	}
	return false;
}
function leererTankLauf() {
	return {
		an: false,
		seit: 0,
		gestartet: false,
		timerStopp: false,
		erholBis: 0,
		flussStopp: false,
		flussSeit: 0,
		einschaltSeit: 0,
		ausschaltSeit: 0,
		verzoegertAn: false,
		sicherheitFrei: false,
		sicherheitEinSeit: 0,
		sicherheitAusSeit: 0,
		warAktiv: false,
	};
}

/**
 * Standard ist die obere Schwelle. Schwelle invertieren nutzt die untere.
 * Unter der gewählten Schwelle läuft die Pumpe, ab der Schwelle geht sie aus.
 *
 * @param {object} c
 * @param {object} x
 * @param {{an: boolean, seit: number, timerStopp: boolean}} lauf
 */
function bewerteTank(c, x, lauf) {
	const state = lauf || leererTankLauf();
	const jetzt = (x.jetzt || new Date()).getTime();
	const schwelleAn = c.TankAktiv === true && x.sensorBekannt === true;
	const schalter = schalterAktiv(c, x);
	const dauerMs = timerDauerMs(c);
	const timerAn = dauerMs > 0;
	const unten = Number(c.TankSchwelleUnten);
	const oben = Number(c.TankSchwelleOben);
	const wert = Number(x.sensorWert);
	const hatUnten = Number.isFinite(unten);
	const hatOben = Number.isFinite(oben);
	const obenAktiv = tankVergleichOben(c);
	const grenze = obenAktiv ? oben : unten;
	const hatGrenze = obenAktiv ? hatOben : hatUnten;

	if (
		state.timerStopp &&
		schwelleAn &&
		Number.isFinite(wert) &&
		pegelErholt(wert, unten, oben, hatUnten, hatOben, obenAktiv)
	) {
		state.timerStopp = false;
		state.seit = 0;
		state.gestartet = false;
		state.an = false;
	}
	if (state.timerStopp && schalter && x.schalterAn !== true && !schwelleAn) {
		state.timerStopp = false;
		state.seit = 0;
		state.gestartet = false;
	}

	let wollen = false;
	let grund = '';
	if (schwelleAn && Number.isFinite(wert) && hatGrenze) {
		if (wert >= grenze) {
			wollen = false;
			grund = obenAktiv ? 'obere Schwelle' : 'untere Schwelle';
			state.timerStopp = false;
			state.seit = 0;
			state.gestartet = false;
		} else if (!state.timerStopp) {
			wollen = true;
			grund = state.an ? 'füllt' : obenAktiv ? 'obere Schwelle' : 'untere Schwelle';
		}
		if (schalter && x.schalterAn === true && !state.timerStopp && wert < grenze) {
			wollen = true;
			if (!grund || grund === 'Schalter aus') {
				grund = 'Schalter ein';
			}
		}
	} else if (timerAn && !schwelleAn) {
		wollen = !state.timerStopp;
		grund = 'Timer';
	}

	if (wollen && !state.an) {
		state.seit = jetzt;
		state.gestartet = true;
	}
	if (wollen && timerAn && state.gestartet && jetzt - state.seit >= dauerMs) {
		wollen = false;
		state.timerStopp = true;
		state.an = false;
		grund = 'Timer abgelaufen';
		return { tank: false, grund, lauf: state };
	}
	state.an = wollen;
	if (!wollen && !state.timerStopp) {
		state.seit = 0;
		state.gestartet = false;
	}
	const tank = wollen && (schwelleAn || timerAn);
	const grundAus = grund || (state.timerStopp ? 'Timer abgelaufen' : '');
	return { tank, grund: tank ? grund : grundAus, lauf: state };
}

/**
 * @param {object} cfg
 * @param {{sensorBekannt?: boolean, sensorWert?: number, schleifeLaeuft?: boolean, ventilHardwareAn?: boolean, ventilWartung?: boolean, jetzt?: Date, lauf?: {an: boolean, seit: number, timerStopp: boolean}}} ctx
 * @param lauf
 */
function laufZurueck(lauf) {
	if (!lauf) {
		return;
	}
	lauf.an = false;
	lauf.seit = 0;
	lauf.gestartet = false;
	lauf.timerStopp = false;
	lauf.erholBis = 0;
	lauf.flussStopp = false;
	lauf.flussSeit = 0;
	lauf.sicherheitFrei = false;
	lauf.sicherheitEinSeit = 0;
	lauf.sicherheitAusSeit = 0;
	verzoegerungSetzen(lauf, false);
}

function bewertePumpe(cfg, ctx) {
	const c = cfg || {};
	const x = ctx || {};
	const ausgang = String(c.Ausgang || '').trim();
	// Nachtruhe aus der Zeiteinstellung gilt für jede Pumpe und liegt über dem eigenen Timer.
	if (x.anlagenNachtruhe === true && c.active === true && ausgang) {
		laufZurueck(x.lauf);
		return {
			an: false,
			hardware: hardwareVon(c, false),
			pause: false,
			status: 'Nachtruhe',
			laufReset: true,
		};
	}
	if (c.active !== true || !ausgang) {
		laufZurueck(x.lauf);
		if (x.lauf) {
			x.lauf.warAktiv = false;
		}
		return { an: false, hardware: false, pause: false, status: 'nicht aktiv', laufReset: true };
	}
	const state = x.lauf || leererTankLauf();
	state.warAktiv = true;
	const jetzt = x.jetzt || new Date();
	if (c.Reparatur === true) {
		verzoegerungSetzen(x.lauf, false);
		return { an: false, hardware: hardwareVon(c, false), pause: false, status: 'Reparatur' };
	}
	if (c.maintenance === true) {
		verzoegerungSetzen(x.lauf, true);
		return { an: true, hardware: hardwareVon(c, true), pause: false, status: 'maintenance' };
	}
	const gruende = [];
	const tankEntscheid = bewerteTank(c, x, state);
	let tank = tankEntscheid.tank;
	let timerHinweis = '';
	if (tank && tankEntscheid.grund) {
		gruende.push(tankEntscheid.grund);
	} else if (!tank && tankEntscheid.grund) {
		timerHinweis = tankEntscheid.grund;
	}
	const ventilAusgangAn = x.ventilGesteuertAn === true;
	if (ventilAusgangAn) {
		gruende.push('Ventilausgang');
	}
	let status = tank || ventilAusgangAn ? gruende.join(', ') : timerHinweis || 'Bereit';
	const verz = wendeSchaltverzoegerung(c, state, ventilAusgangAn, jetzt.getTime());
	if (verz.hinweis && verz.an !== ventilAusgangAn && !tank) {
		status = verz.hinweis;
	}
	let an = !!tank || verz.an;
	const fluss = wendeFluss(c, x, state, an, jetzt.getTime());
	if (fluss.gestoppt) {
		an = false;
		tank = false;
		status = 'kein Durchfluss';
		verzoegerungSetzen(state, false);
	}
	const sicherheit = wendeTrockenlauf(c, x, state, jetzt.getTime());
	if (!sicherheit.frei) {
		an = false;
		tank = false;
		status = sicherheit.hinweis || 'Trockenlauf-Kontakt sperrt';
		verzoegerungSetzen(state, false);
	}
	const nacht = nachtruheSperrt(c, jetzt);
	if (nacht) {
		an = false;
		tank = false;
		status = 'Nachtruhe';
		verzoegerungSetzen(state, false);
	}
	const pause = !!(tank && c.TankPauseSchleife === true && an);
	state.an = an;
	return { an, hardware: hardwareVon(c, an), pause, status };
}

function pumpeIstBereit(eintrag) {
	const cfg = eintrag && eintrag.cfg ? eintrag.cfg : {};
	return cfg.active === true && String(cfg.Ausgang || '').trim() !== '';
}

function pumpeHatAusgang(eintrag) {
	const cfg = eintrag && eintrag.cfg ? eintrag.cfg : {};
	return String(cfg.Ausgang || '').trim() !== '';
}

/**
 * Gruppenschaltung: jede genannte Pumpe übernimmt Ein und Aus der Führung.
 * Ohne Invertieren ist der Ausgang gleich. Mit Invertieren an Führung oder
 * Parallelpumpe ist der Ausgang das Gegenteil.
 * Nachtruhe der Führung schaltet die Gruppe aus.
 *
 * @param {Array<{nr: number, cfg: object, entscheid: object, hardware: boolean, parallelGefuehrt: number|false, parallelAn: boolean, parallelNacht: boolean}>} pumpenPlan
 */
function weiseParallelZu(pumpenPlan) {
	const planNachNr = {};
	pumpenPlan.forEach(eintrag => {
		planNachNr[eintrag.nr] = eintrag;
	});
	pumpenPlan.forEach(eintrag => {
		if (!pumpeIstBereit(eintrag) || eintrag.cfg.Parallel !== true) {
			return;
		}
		const liste = String(eintrag.cfg.ParallelPumpen || '').split(/[^0-9]+/);
		if (!liste.some(teil => (parseInt(teil, 10) || 0) > 0)) {
			return;
		}
		const leaderInv = eintrag.cfg.Invertieren === true;
		const leaderHw = !!eintrag.hardware;
		const leaderNacht = eintrag.entscheid.status === 'Nachtruhe';
		liste.forEach(teil => {
			const zielNr = parseInt(teil, 10) || 0;
			if (zielNr < 1 || zielNr === eintrag.nr) {
				return;
			}
			const ziel = planNachNr[zielNr];
			if (!ziel || ziel.parallelGefuehrt || !pumpeHatAusgang(ziel)) {
				return;
			}
			if (ziel.cfg.Reparatur === true || ziel.cfg.maintenance === true) {
				return;
			}
			ziel.parallelGefuehrt = eintrag.nr;
			if (leaderNacht) {
				ziel.hardware = hardwareVon(ziel.cfg, false);
				ziel.parallelAn = false;
				ziel.parallelNacht = true;
				return;
			}
			const gegensinn = leaderInv || ziel.cfg.Invertieren === true;
			ziel.hardware = gegensinn ? !leaderHw : leaderHw;
			ziel.parallelAn = ziel.cfg.Invertieren === true ? !ziel.hardware : !!ziel.hardware;
			ziel.parallelNacht = false;
		});
	});
}

module.exports = {
	symbolRel,
	FELDER,
	relId,
	fullId,
	statusRel,
	statusFull,
	bewertePumpe,
	imZeitfenster,
	weiseParallelZu,
};
