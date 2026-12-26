'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WIDGET_NAME = 'smart-watering';
const WIDGET_FILE = `${WIDGET_NAME}.html`;
const VIS_TARGETS = [
	{ adapter: 'vis', htmlPath: `widgets/${WIDGET_FILE}`, configPath: 'js/config.js', aggregatePath: 'widgets.html' },
	{ adapter: 'vis-2', htmlPath: `widgets/${WIDGET_FILE}`, configPath: 'js/config.js', aggregatePath: 'widgets.html' },
	{
		adapter: 'vis-2.0',
		htmlPath: `widgets/${WIDGET_FILE}`,
		configPath: 'js/config.js',
		aggregatePath: 'widgets.html',
	},
];

function widgetHtmlPfad() {
	return path.join(__dirname, '..', 'widgets', WIDGET_FILE);
}

function dateiLesen(adapter, namespace, rel) {
	return new Promise(resolve => {
		adapter.readFile(namespace, rel, (err, data) => {
			if (err || data == null) {
				resolve(null);
				return;
			}
			resolve(Buffer.isBuffer(data) ? data.toString('utf8') : String(data));
		});
	});
}

function dateiSchreiben(adapter, namespace, rel, inhalt) {
	return new Promise((resolve, reject) => {
		adapter.writeFile(namespace, rel, inhalt, err => {
			if (err) {
				reject(err);
			} else {
				resolve();
			}
		});
	});
}

function adapterVorhanden(adapter, name) {
	return adapter
		.getForeignObjectAsync(`system.adapter.${name}`)
		.then(obj => !!obj)
		.catch(() => false);
}

/**
 * Liest ein JSON-Array ab Position von '[' inkl. Klammern (Strings beachten).
 *
 * @param {string} text
 * @param {number} openIdx Index der öffnenden '['
 * @returns {{end: number, inner: string}|null}
 */
function jsonArraySpan(text, openIdx) {
	if (openIdx < 0 || text[openIdx] !== '[') {
		return null;
	}
	let depth = 0;
	let inStr = false;
	let esc = false;
	for (let i = openIdx; i < text.length; i++) {
		const ch = text[i];
		if (inStr) {
			if (esc) {
				esc = false;
			} else if (ch === '\\') {
				esc = true;
			} else if (ch === '"') {
				inStr = false;
			}
			continue;
		}
		if (ch === '"') {
			inStr = true;
			continue;
		}
		if (ch === '[') {
			depth += 1;
		} else if (ch === ']') {
			depth -= 1;
			if (depth === 0) {
				return { end: i, inner: text.slice(openIdx + 1, i) };
			}
		}
	}
	return null;
}

/**
 * Prüft, ob name als Top-Level-Eintrag im Array-Inhalt vorkommt (nicht in depends).
 *
 * @param {string} inner
 * @param {string} name
 */
function arrayHatTopLevelNamen(inner, name) {
	let depth = 0;
	let inStr = false;
	let esc = false;
	let buf = '';
	const treffer = new RegExp(`^\\s*"${name}"\\s*$`);
	const flush = () => {
		const ok = treffer.test(buf);
		buf = '';
		return ok;
	};
	for (let i = 0; i < inner.length; i++) {
		const ch = inner[i];
		if (inStr) {
			buf += ch;
			if (esc) {
				esc = false;
			} else if (ch === '\\') {
				esc = true;
			} else if (ch === '"') {
				inStr = false;
			}
			continue;
		}
		if (ch === '"') {
			inStr = true;
			buf += ch;
			continue;
		}
		if (ch === '[' || ch === '{') {
			depth += 1;
			buf += ch;
			continue;
		}
		if (ch === ']' || ch === '}') {
			depth -= 1;
			buf += ch;
			continue;
		}
		if (depth === 0 && ch === ',') {
			if (flush()) {
				return true;
			}
			continue;
		}
		buf += ch;
	}
	return flush();
}

/**
 * Entfernt fälschlich in depends[] geratenes smart-watering und hängt es top-level an.
 *
 * @param {string} roh
 * @returns {{text: string, geaendert: boolean}}
 */
function configMitWidgetSet(roh) {
	if (!roh || roh.indexOf('widgetSets') === -1) {
		return { text: roh || '', geaendert: false };
	}
	let text = roh;
	let geaendert = false;

	// Reparatur: smart-watering nur in depends / kaputte "[,"-Listen
	if (
		/depends"\s*:\s*\[\s*,?\s*"smart-watering"\s*\]/.test(text) ||
		/depends"\s*:\s*\[[^\]]*"smart-watering"/.test(text)
	) {
		text = text.replace(
			/("depends"\s*:\s*\[)([^\]]*?)("smart-watering"\s*,?\s*)([^\]]*?\])/g,
			(m, a, vor, _sw, nach) => {
				geaendert = true;
				let mid = `${vor}${nach.slice(0, -1)}`.replace(/,\s*,/g, ',').replace(/^\s*,/, '').replace(/,\s*$/, '');
				return `${a}${mid}]`;
			},
		);
		text = text.replace(/\[\s*,\s*"/g, '["');
	}

	function arrayKeyErgaenzen(key) {
		const keyRe = new RegExp(`"${key}"\\s*:\\s*\\[`);
		const m = keyRe.exec(text);
		if (!m) {
			return;
		}
		const openIdx = m.index + m[0].length - 1;
		const span = jsonArraySpan(text, openIdx);
		if (!span) {
			return;
		}
		if (arrayHatTopLevelNamen(span.inner, WIDGET_NAME)) {
			return;
		}
		const trimmed = span.inner.replace(/\s+$/, '');
		const sep = trimmed.trim() ? ',' : '';
		const insert = `${trimmed}${sep}\n        "${WIDGET_NAME}"`;
		text = `${text.slice(0, openIdx + 1)}${insert}${text.slice(span.end)}`;
		geaendert = true;
	}

	arrayKeyErgaenzen('widgetSets');
	arrayKeyErgaenzen('widgetsHtml');

	if (!/"widgetsHtml"\s*:/.test(text) && /window\.visConfig\s*=/.test(text)) {
		const m = /"widgetSets"\s*:\s*\[/.exec(text);
		if (m) {
			const openIdx = m.index + m[0].length - 1;
			const span = jsonArraySpan(text, openIdx);
			if (span) {
				const after = span.end + 1;
				text = `${text.slice(0, after)},\n    "widgetsHtml": ["${WIDGET_NAME}"]${text.slice(after)}`;
				geaendert = true;
			}
		}
	}

	return { text, geaendert: geaendert || text !== roh };
}

/**
 * Hängt das Widget-HTML in die Aggregat-Datei widgets.html ein.
 *
 * @param {string} aggregat
 * @param {string} widgetHtml
 */
function aggregatMitWidget(aggregat, widgetHtml) {
	const start = `<!-- --------------${WIDGET_FILE}--- START -->`;
	const end = `<!-- --------------${WIDGET_FILE}--- END -->`;
	const block = `${start}\n${widgetHtml}\n${end}`;
	if (!aggregat) {
		return { text: block, geaendert: true };
	}
	const re = new RegExp(
		`<!-- --------------${WIDGET_FILE.replace('.', '\\.')}--- START -->[\\s\\S]*?<!-- --------------${WIDGET_FILE.replace('.', '\\.')}--- END -->`,
		'm',
	);
	if (re.test(aggregat)) {
		const neu = aggregat.replace(re, () => block);
		return { text: neu, geaendert: neu !== aggregat };
	}
	const geaendert = true;
	const trimmed = aggregat.replace(/\s*$/, '');
	return { text: `${trimmed}\n${block}\n`, geaendert };
}

/**
 * Lädt tplUhrWetter in klassisch vis und vis-2 (File-Store + config.js + widgets.html).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function ensureWidgets(adapter) {
	const quellPfad = widgetHtmlPfad();
	if (!fs.existsSync(quellPfad)) {
		adapter.log.warn(`Widget file missing: ${quellPfad}`);
		return { geschrieben: false, grund: 'keine-datei' };
	}
	const widgetHtml = fs.readFileSync(quellPfad, 'utf8');
	if (widgetHtml.indexOf('tplUhrWetter') === -1) {
		adapter.log.warn('widgets/smart-watering.html does not contain tplUhrWetter');
		return { geschrieben: false, grund: 'kein-tpl' };
	}

	const ergebnis = { html: 0, config: 0, aggregat: 0, Ziele: [] };

	for (const ziel of VIS_TARGETS) {
		const nameOnly = ziel.adapter.replace(/\.0$/, '');
		// vis-2.0 ist die Instanz-Meta; vis-2 und vis sind Adapter-Namespaces
		const namespace = ziel.adapter;
		const da =
			namespace === 'vis-2.0'
				? await adapterVorhanden(adapter, 'vis-2.0')
				: await adapterVorhanden(adapter, nameOnly === 'vis-2' ? 'vis-2' : nameOnly);
		if (!da && namespace !== 'vis-2.0') {
			continue;
		}
		if (namespace === 'vis-2.0') {
			const vis2 = await adapterVorhanden(adapter, 'vis-2.0');
			if (!vis2) {
				continue;
			}
		}

		try {
			await dateiSchreiben(adapter, namespace, ziel.htmlPath, widgetHtml);
			// Zusätzlich Root-Kopie, die manche Installationen lesen
			if (namespace.startsWith('vis-2')) {
				await dateiSchreiben(adapter, namespace, WIDGET_FILE, widgetHtml).catch(() => null);
			}
			ergebnis.html += 1;
			ergebnis.Ziele.push(`${namespace}/${ziel.htmlPath}`);
		} catch (e) {
			adapter.log.warn(`Widget-Upload ${namespace}/${ziel.htmlPath}: ${e.message || e}`);
			continue;
		}

		try {
			const configRoh = await dateiLesen(adapter, namespace, ziel.configPath);
			if (configRoh) {
				const { text, geaendert } = configMitWidgetSet(configRoh);
				if (geaendert) {
					await dateiSchreiben(adapter, namespace, ziel.configPath, text);
					ergebnis.config += 1;
				}
			}
		} catch (e) {
			adapter.log.warn(`Widget-Config ${namespace}: ${e.message || e}`);
		}

		try {
			const aggRoh = (await dateiLesen(adapter, namespace, ziel.aggregatePath)) || '';
			const { text, geaendert } = aggregatMitWidget(aggRoh, widgetHtml);
			if (geaendert) {
				await dateiSchreiben(adapter, namespace, ziel.aggregatePath, text);
				ergebnis.aggregat += 1;
			}
		} catch (e) {
			adapter.log.warn(`Widget-Aggregat ${namespace}: ${e.message || e}`);
		}
	}

	if (ergebnis.html > 0) {
		adapter.log.info(
			`VIS-Widgets registriert (tplUhrWetter): html=${ergebnis.html}, config=${ergebnis.config}, aggregat=${ergebnis.aggregat}`,
		);
	}
	return { geschrieben: ergebnis.html > 0, ...ergebnis };
}

module.exports = {
	ensureWidgets,
	configMitWidgetSet,
	aggregatMitWidget,
	WIDGET_NAME,
};
