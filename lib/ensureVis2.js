'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { migrateId, LEGACY_ID_SEGMENTS } = require('./idMigration');

const VIS_INSTANZ = 'vis-2.0';
const PROJEKT = 'smart-watering';
const VIS_VERSION = 34;
/** Editor dieser Installation: Web-Adapter der gleichen ioBroker-Instanz, Projekt und Seite der Ansicht. */
const EDITOR_LINK = '%web_protocol%://%ip%:%web_port%/vis-2/edit.html?smart-watering#Bewässerung_fertig';
const ADMIN = path.join(__dirname, '..', 'admin');

const BILD_ENDUNGEN = ['.png', '.gif', '.jpg', '.jpeg', '.svg', '.webp'];

function bilderImPaket() {
	return fs.readdirSync(path.join(ADMIN, 'vis-bilder')).filter(name => {
		const klein = name.toLowerCase();
		return BILD_ENDUNGEN.some(endung => klein.endsWith(endung));
	});
}

function dateiLesen(adapter, rel) {
	return new Promise((resolve, reject) => {
		adapter.readFile(VIS_INSTANZ, rel, (err, data) => {
			if (err) {
				reject(err);
			} else {
				resolve(data);
			}
		});
	});
}

function dateiSchreiben(adapter, rel, inhalt) {
	return new Promise((resolve, reject) => {
		adapter.writeFile(VIS_INSTANZ, rel, inhalt, err => {
			if (err) {
				reject(err);
			} else {
				resolve();
			}
		});
	});
}

function visProjekt(namespace = 'smart-watering.0') {
	const roh = fs
		.readFileSync(path.join(ADMIN, 'vis-vorlage.json'), 'utf8')
		.replace(/smart-watering\.\d+\./g, `${namespace}.`);
	const projekt = JSON.parse(roh);
	const seite = 'Bewässerung_fertig';
	projekt.___settings = Object.assign({}, projekt.___settings, {
		scripts: '',
		folders: [],
		openedViews: [seite],
		'smart-wateringVis': String(VIS_VERSION),
	});
	const ansicht = projekt[seite];
	if (ansicht && ansicht.widgets) {
		Object.keys(ansicht.widgets).forEach(id => {
			const widget = ansicht.widgets[id];
			widget.data = widget.data || {};
			widget.data.locked = false;
			widget.data.g_fixed = false;
		});
		ansicht.settings = ansicht.settings || {};
		ansicht.settings.useAsDefault = true;
	}
	return projekt;
}

function ordnerLesen(adapter, rel) {
	return new Promise(resolve => {
		adapter.readDir(VIS_INSTANZ, rel, (err, dateien) => {
			if (err || !dateien) {
				resolve([]);
			} else {
				resolve(dateien);
			}
		});
	});
}

/**
 * Kopiert jede Bilddatei aus dem Paket nach vis-2.0/smart-watering/vis-bilder. Fehlende oder abweichende Dateien werden auch nachgezogen, wenn der Zähler schon „vollständig“ sagt.
 *
 * @param adapter
 */
async function bilderSicherstellen(adapter) {
	const bilder = bilderImPaket();
	const vorhanden = await ordnerLesen(adapter, `${PROJEKT}/vis-bilder`);
	const groesse = new Map();
	vorhanden.forEach(eintrag => {
		const istOrdner = typeof eintrag.isDir === 'function' ? eintrag.isDir() : !!eintrag.isDir;
		if (!eintrag || !eintrag.file || istOrdner) {
			return;
		}
		const size = eintrag.stats && eintrag.stats.size;
		groesse.set(eintrag.file, Number(size));
	});
	let kopiert = 0;
	for (let i = 0; i < bilder.length; i += 1) {
		const name = bilder[i];
		const inhalt = fs.readFileSync(path.join(ADMIN, 'vis-bilder', name));
		if (groesse.get(name) === inhalt.length) {
			continue;
		}
		await dateiSchreiben(adapter, `${PROJEKT}/vis-bilder/${name}`, inhalt);
		kopiert += 1;
	}
	if (kopiert > 0) {
		adapter.log.info(`Vis-Images copied: ${kopiert} from ${bilder.length} after ${PROJEKT}/vis-bilder`);
	}
	return { gesamt: bilder.length, kopiert };
}

async function markerLesen(adapter) {
	try {
		const roh = await dateiLesen(adapter, `${PROJEKT}/vis-meta.json`);
		const text = Buffer.isBuffer(roh) ? roh.toString('utf8') : String(roh || '');
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/**
 * Die lokale Testansicht bleibt. Eine frühere Sperre „fremde Ansicht“ gilt nicht.
 *
 * @param marker
 */
function ansichtIstFest(marker) {
	if (!marker) {
		return false;
	}
	if (marker.fest === true) {
		return true;
	}
	return String(marker.hinweis || '').indexOf('Testansicht ist fest') !== -1;
}

function istEigenesMuster(text) {
	const hatSeite = text.indexOf('Bewässerung_fertig') !== -1;
	const hatNs =
		text.indexOf('smart-watering.0') !== -1 ||
		/smart-watering\.\d+/.test(text) ||
		text.indexOf('beregnungswerk.0') !== -1 ||
		text.indexOf('bw-sperren') !== -1;
	return hatSeite && hatNs;
}

/**
 * A version marker alone is not sufficient: releases 0.3.0–0.3.3 changed the
 * object IDs but kept VIS_VERSION=28, so existing projects were never updated.
 *
 * @param text
 */
function enthaeltLegacyBindings(text) {
	return /smart-watering\.\d+\.(?:Ventil\d|Steuerung(?:\.|\b)|Pumpen(?:\.|\b)|SchleifenSteuerung(?:\.|\b)|GartenpumpeSteuerung(?:\.|\b)|WassertankSteuerung(?:\.|\b))/.test(
		String(text || ''),
	);
}

/**
 * Legt die Vis-2-Ansicht mit vier Ventilen an und bindet sie an smart-watering.0.
 * Eine schon vorhandene fremde Ansicht gleichen Namens bleibt unangetastet.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function ensureEditorLink(adapter) {
	const id = `system.adapter.${adapter.namespace}`;
	const obj = await adapter.getForeignObjectAsync(id).catch(() => null);
	const aktuell = obj && obj.common && obj.common.localLinks && obj.common.localLinks._default;
	if (aktuell && aktuell.link === EDITOR_LINK) {
		return;
	}
	await adapter.extendForeignObjectAsync(id, {
		common: {
			localLinks: {
				_default: {
					link: EDITOR_LINK,
					name: {
						en: 'VIS-2 editor',
						de: 'Vis-2 Editor',
					},
				},
			},
		},
	});
	adapter.log.info('Instance-Button opens the Vis-2-Editor this installation');
}

function repariereWinterpauseSchalter(source) {
	return String(source || '').replace(
		/schalter\("Winterpause",\s*"smart-watering\.0\.control\.pause\.active",\s*"smart-watering\.0\.control\.pause\.from",\s*"smart-watering\.0\.control\.pause\.to",\s*"smart-watering\.0\.control\.status",\s*true\)/g,
		'schalter("Winterpause", "smart-watering.0.control.pause.active", true)',
	);
}

/**
 * Restore German quick-view labels after ID migration and repair its canonical state IDs.
 *
 * @param source
 */
function repariereSchnellAnsicht(source) {
	let decoded = String(source || '');
	if (decoded.indexOf('bw-schnell-root') === -1) {
		return decoded;
	}
	decoded = decoded
		.replaceAll(
			'/Pumpe(\\d+)\\.config\\.(NachtruheAktiv|Invertieren)$/',
			'/pump(\\d+)\\.config\\.(nightQuietActive|inverted)$/',
		)
		.replaceAll(
			'/Pumpe(\\d+)\\.config\\.(nightQuietActive|inverted)$/',
			'/pump(\\d+)\\.config\\.(nightQuietActive|inverted)$/',
		)
		.replaceAll(
			'/pump(\\d+)\\.config\\.(NachtruheAktiv|Invertieren)$/',
			'/pump(\\d+)\\.config\\.(nightQuietActive|inverted)$/',
		)
		.replaceAll('["repetitions", "repetitions", 1, 99]', '["Wiederholungen", "repetitions", 1, 99]')
		.replaceAll(
			'zahlFenster("repetitions", "repetitions", 1, 99)',
			'zahlFenster("Wiederholungen", "repetitions", 1, 99)',
		)
		.replaceAll('feldLabel("valve")', 'feldLabel("Ventil")')
		.replaceAll('["inverted", pb + "inverted"]', '["Invertieren", pb + "inverted"]');
	return decoded;
}

function kanonischesVisSkript(rootId) {
	const projekt = JSON.parse(fs.readFileSync(path.join(ADMIN, 'vis-vorlage.json'), 'utf8'));
	for (const ansicht of Object.values(projekt)) {
		if (!ansicht || typeof ansicht !== 'object' || !ansicht.widgets) {
			continue;
		}
		for (const widget of Object.values(ansicht.widgets)) {
			const html = widget?.data?.html || '';
			if (!html.includes(rootId)) {
				continue;
			}
			const match = html.match(/atob\("([A-Za-z0-9+/=]+)"\)/);
			if (match) {
				return Buffer.from(match[1], 'base64').toString('utf8');
			}
		}
	}
	throw new Error(`Canonical VIS script is missing: ${rootId}`);
}

function migriereVisSkript(source, namespace = 'smart-watering.0') {
	let decoded = String(source || '').replace(/data-bw-name="Ventil(\d+)"/g, 'data-bw-name="valve$1"');
	// Eine frühere Migration konnte bei mehrzeiligen Altversionen den Rumpf von
	// sammle() zusammen mit der Wetterfunktion entfernen. Das erzeugte Skript war
	// syntaktisch ungültig und ließ den Schwellen-Button vollständig verschwinden.
	for (const rootId of ['bw-schwellen-kurz', 'bw-schwellen-fenster', 'bw-stopps-root']) {
		if (decoded.includes(`var root = document.getElementById("${rootId}")`)) {
			return kanonischesVisSkript(rootId).replace(/smart-watering\.\d+\./g, `${namespace}.`);
		}
	}
	decoded = decoded.replace(
		/(?:smart-watering\.\d+\.)?(?:Steuerung|SchleifenSteuerung|WassertankSteuerung|GartenpumpeSteuerung|Nachrichten|Pumpen|Ventil\d+|Test|info)(?:\.[A-Za-z0-9_${}-]+)+/g,
		id => migrateId(id),
	);
	decoded = decoded
		.replaceAll('.Ventil\\d', '.valve\\d')
		.replaceAll('SchleifenSteuerung\\.', 'loopControl\\.')
		.replaceAll('Steuerung\\.', 'control\\.')
		.replaceAll('Pumpen\\.', 'pumps\\.')
		.replaceAll('smart-watering.0.Ventil', 'smart-watering.0.valve')
		.replaceAll('smart-watering.0.Pumpen.Pumpe', 'smart-watering.0.pumps.pump')
		.replaceAll('smart-watering.0.Steuerung', 'smart-watering.0.control')
		.replaceAll('smart-watering.0.SchleifenSteuerung', 'smart-watering.0.loopControl')
		.replaceAll('smart-watering.0.WassertankSteuerung', 'smart-watering.0.waterTankControl')
		.replaceAll('smart-watering.0.GartenpumpeSteuerung', 'smart-watering.0.gardenPumpControl')
		.replaceAll('smart-watering.0.Nachrichten', 'smart-watering.0.notifications');
	for (const [from, to] of Object.entries(LEGACY_ID_SEGMENTS).sort((a, b) => b[0].length - a[0].length)) {
		decoded = decoded
			.replaceAll(`.${from}`, `.${to}`)
			.replaceAll(`"${from}.`, `"${to}.`)
			.replaceAll(`'${from}.`, `'${to}.`)
			.replaceAll(`"${from}"`, `"${to}"`)
			.replaceAll(`'${from}'`, `'${to}'`);
	}
	decoded = decoded
		.replaceAll('"config.valve" + n + "output"', '"config.valve" + n + "Output"')
		.replaceAll("'config.valve' + n + 'output'", "'config.valve' + n + 'Output'")
		.replaceAll('aktivId.indexOf("Feuchtigkeit")', 'aktivId.indexOf("humidity")')
		.replaceAll('"Ausgang"', '"output"')
		.replaceAll('_AusAn', 'OffOn');
	decoded = decoded.replace(
		/function wetterVomVentil\(\) \{[\s\S]*?\n {4}\}/,
		'function wetterVomVentil() { return true; }',
	);
	decoded = repariereWinterpauseSchalter(decoded);
	decoded = repariereSchnellAnsicht(decoded);
	decoded = decoded.replace(
		'    "smart-watering.0.control.pause.active",\n    "smart-watering.0.control.preset.allActive"',
		'    "smart-watering.0.control.pause.active",\n    "smart-watering.0.control.pause.from",\n    "smart-watering.0.control.pause.to",\n    "smart-watering.0.control.status",\n    "smart-watering.0.control.preset.allActive"',
	);
	return decoded.replace(/smart-watering\.\d+\./g, `${namespace}.`);
}

/**
 * Only object bindings and the faulty quick-view switch change; all layout data stays untouched.
 *
 * @param marker
 */
function altVersionNichtAktuell(marker) {
	return !marker || (Number(marker.version) || 0) !== VIS_VERSION;
}

function migriereVisProjektText(source, namespace = 'smart-watering.0') {
	const original = String(source || '');
	let projekt;
	try {
		projekt = JSON.parse(original);
	} catch {
		return { text: original, geaendert: false };
	}
	const vorher = JSON.stringify(projekt);
	function walk(value) {
		if (typeof value === 'string') {
			const decoded = value.replace(/atob\("([A-Za-z0-9+/=]+)"\)/g, (whole, encoded) => {
				const script = migriereVisSkript(Buffer.from(encoded, 'base64').toString('utf8'), namespace);
				return whole.replace(encoded, Buffer.from(script, 'utf8').toString('base64'));
			});
			return migriereVisSkript(decoded, namespace);
		}
		if (Array.isArray(value)) {
			return value.map(walk);
		}
		if (value && typeof value === 'object') {
			for (const key of Object.keys(value)) {
				value[key] = walk(value[key]);
			}
			if (
				value.tpl === 'tplBulbOnOffCtrl' &&
				/smart-watering\.\d+\.loopControl\.active$/.test(value.data?.oid || '')
			) {
				delete value.data.description;
				delete value.data.hide_description;
			}
		}
		return value;
	}
	const migriert = walk(projekt);
	stelleSchleifenBeschriftungSicher(migriert, namespace);
	const text = JSON.stringify(migriert);
	return { text, geaendert: text !== vorher };
}

function stelleSchleifenBeschriftungSicher(projekt, namespace = 'smart-watering.0') {
	const widgets = projekt?.Bewässerung_fertig?.widgets;
	if (!widgets) {
		return;
	}
	for (const [id, widget] of Object.entries(widgets)) {
		if (id === 'bwLoopDescription' || widget?.data?.html?.includes('bw-loop-description')) {
			delete widgets[id];
			continue;
		}
		if (!widget?.data?.html?.includes('Bewässerung stoppen')) {
			continue;
		}
		widget.data.html = widget.data.html.replace(
			/(?:Ein\/Aus|Schleife):\s*Bewässerung stoppen/,
			'Schleife: Bewässerung stoppen',
		);
		widget.data['visibility-oid'] = `${namespace}.loopControl.active`;
		widget.data['visibility-cond'] = '==';
		widget.data['visibility-val'] = 0;
	}
}

async function ensureVis2Project(adapter) {
	await ensureEditorLink(adapter).catch(e => adapter.log.warn(`Vis-2-Editor-Link: ${e.message || e}`));

	const vis = await adapter.getForeignObjectAsync(`system.adapter.${VIS_INSTANZ}`).catch(() => null);
	if (!vis) {
		adapter.log.info('Vis-2 is not installed – the View remains in Tab Visualization');
		return { geschrieben: false, grund: 'kein-vis-2' };
	}

	const marker = await markerLesen(adapter);
	if (ansichtIstFest(marker)) {
		return { geschrieben: false, grund: 'fest' };
	}
	const bilder = await bilderSicherstellen(adapter);
	let ansichtText = '';
	try {
		const vorhanden = await dateiLesen(adapter, `${PROJEKT}/vis-views.json`);
		ansichtText = Buffer.isBuffer(vorhanden) ? vorhanden.toString('utf8') : String(vorhanden || '');
	} catch {
		ansichtText = '';
	}
	const projektDa = ansichtText.indexOf('"widgets"') !== -1;
	if (projektDa && !istEigenesMuster(ansichtText)) {
		adapter.log.info('VIS-2 view exists and is not replaced');
		return { geschrieben: false, grund: 'fremd' };
	}
	if (projektDa) {
		const migration = migriereVisProjektText(ansichtText, adapter.namespace);
		if (migration.geaendert) {
			const projekt = JSON.parse(migration.text);
			await dateiSchreiben(adapter, `${PROJEKT}/vis-views.json`, JSON.stringify(projekt));
		}
		if (
			migration.geaendert ||
			altVersionNichtAktuell(marker) ||
			Number(marker?.bilder || 0) !== bilder.gesamt ||
			bilder.kopiert > 0
		) {
			const bisher = marker || { projekt: PROJEKT, ventile: 4 };
			await dateiSchreiben(
				adapter,
				`${PROJEKT}/vis-meta.json`,
				JSON.stringify(
					Object.assign({}, bisher, {
						version: VIS_VERSION,
						bilder: bilder.gesamt,
					}),
				),
			);
		}
		adapter.log.info(
			migration.geaendert
				? 'VIS-2 bindings updated in place; layout and custom styling preserved'
				: 'VIS-2 view exists and is not replaced',
		);
		return { geschrieben: migration.geaendert, grund: migration.geaendert ? 'migriert' : 'vorhanden' };
	}

	const ansicht = fs.readFileSync(path.join(ADMIN, 'vis-ansicht.html'));
	await dateiSchreiben(adapter, `${PROJEKT}/ansicht.html`, ansicht);
	await dateiSchreiben(adapter, `${PROJEKT}/vis-views.json`, JSON.stringify(visProjekt(adapter.namespace)));
	if (!projektDa) {
		await dateiSchreiben(adapter, `${PROJEKT}/vis-user.css`, '');
	}
	await dateiSchreiben(
		adapter,
		`${PROJEKT}/vis-meta.json`,
		JSON.stringify({ version: VIS_VERSION, projekt: PROJEKT, ventile: 4, bilder: bilderImPaket().length }),
	);
	adapter.log.info(
		'VIS-2 template created: smart-watering project with watering, operation, valves, schedules, thresholds, weather and tank',
	);
	return { geschrieben: true, grund: 'neu' };
}

/**
 * Nimmt Widgets aus der Vis, die noch auf eine gelöschte Pumpe zeigen.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function entfernePumpeAusVis(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		return { entfernt: 0 };
	}
	const muster = new RegExp(`Pumpen\\.pump${n}(?!\\d)`);
	let text = '';
	try {
		const vorhanden = await dateiLesen(adapter, `${PROJEKT}/vis-views.json`);
		text = Buffer.isBuffer(vorhanden) ? vorhanden.toString('utf8') : String(vorhanden || '');
	} catch {
		return { entfernt: 0 };
	}
	let projekt;
	try {
		projekt = JSON.parse(text);
	} catch {
		return { entfernt: 0 };
	}
	let entfernt = 0;
	Object.keys(projekt).forEach(name => {
		const ansicht = projekt[name];
		if (!ansicht || !ansicht.widgets) {
			return;
		}
		Object.keys(ansicht.widgets).forEach(id => {
			if (!muster.test(JSON.stringify(ansicht.widgets[id]))) {
				return;
			}
			delete ansicht.widgets[id];
			entfernt += 1;
		});
	});
	if (entfernt > 0) {
		await dateiSchreiben(adapter, `${PROJEKT}/vis-views.json`, JSON.stringify(projekt));
		adapter.log.info(`Vis: ${entfernt} Widget(s) for pump ${n} removed`);
	}
	return { entfernt };
}

/**
 * Kleine Beschriftung zwischen den beiden weißen Punkten einer Karte.
 *
 * @param {string} schluessel
 * @param {string} name
 */
function kartenNameHtml(schluessel, name) {
	const sicher = String(name || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
	return `<div data-bw-name="${schluessel}" style="box-sizing:border-box;width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:11px;line-height:1;font-weight:600;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none;">${sicher}</div>`;
}

/**
 * Schreibt die Tab-Namen in die Vis-Karten, die data-bw-name tragen.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {Record<string, string>} namen
 */
async function schreibeVisKartennamen(adapter, namen) {
	if (!adapter || typeof adapter.readFile !== 'function' || !namen) {
		return { geaendert: 0 };
	}
	let text = '';
	try {
		const roh = await dateiLesen(adapter, `${PROJEKT}/vis-views.json`);
		text = Buffer.isBuffer(roh) ? roh.toString('utf8') : String(roh || '');
	} catch {
		return { geaendert: 0 };
	}
	let projekt;
	try {
		projekt = JSON.parse(text);
	} catch {
		return { geaendert: 0 };
	}
	let geaendert = 0;
	Object.keys(projekt).forEach(seite => {
		const widgets = projekt[seite] && projekt[seite].widgets;
		if (!widgets) {
			return;
		}
		Object.keys(widgets).forEach(id => {
			const data = widgets[id] && widgets[id].data;
			if (!data || typeof data.html !== 'string') {
				return;
			}
			const treffer = data.html.match(/data-bw-name="([^"]+)"/);
			const schluessel = treffer && treffer[1].replace(/^Ventil(\d+)$/, 'valve$1');
			if (!schluessel || !Object.prototype.hasOwnProperty.call(namen, schluessel)) {
				return;
			}
			const neu = kartenNameHtml(schluessel, namen[schluessel]);
			if (data.html === neu) {
				return;
			}
			data.html = neu;
			widgets[id].tpl = 'tplHtml';
			geaendert += 1;
		});
	});
	if (geaendert > 0) {
		await dateiSchreiben(adapter, `${PROJEKT}/vis-views.json`, JSON.stringify(projekt));
		adapter.log.info(`VIS names between the Punkten: ${geaendert}`);
	}
	return { geaendert };
}

module.exports = {
	ensureVis2Project,
	entfernePumpeAusVis,
	schreibeVisKartennamen,
	kartenNameHtml,
	visProjekt,
	migriereVisProjektText,
	enthaeltLegacyBindings,
	VIS_VERSION,
	PROJEKT,
};
