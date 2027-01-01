'use strict';

const fs = require('node:fs');
const path = require('node:path');

let cached;
let cachedNamespace;
let catalogSource = 'unknown';

function normalizeAdapterNamespace(adapterNamespace) {
	const namespace = String(adapterNamespace || '').trim();
	if (!/^smart-watering\.\d+$/.test(namespace)) {
		throw new Error(`Invalid smart-watering adapter namespace: ${namespace || '(empty)'}`);
	}
	return namespace;
}

function loadManifestStates(adapterNamespace) {
	const manifestPath = path.join(__dirname, 'statesManifest.json');
	if (!fs.existsSync(manifestPath)) {
		throw new Error(`statesManifest.json fehlt: ${manifestPath}`);
	}
	const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
	if (!Array.isArray(data.states) || !data.states.length) {
		throw new Error('statesManifest.json: states leer');
	}
	catalogSource = 'manifest';
	return data.states.map(s => ({
		id: String(s.id).startsWith(`${adapterNamespace}.`) ? s.id : `${adapterNamespace}.${s.id}`,
		val: s.val,
		common: s.common || {},
	}));
}

function getEigeneStatesFromJs(adapterNamespace) {
	const srcPath = path.join(__dirname, 'smart-watering.js');
	if (!fs.existsSync(srcPath)) {
		throw new Error(`smart-watering.js fehlt: ${srcPath}`);
	}

	const src = fs.readFileSync(srcPath, 'utf8');
	const start = src.indexOf('const DP_BASE');
	const end = src.indexOf('const DP = {');
	if (start < 0 || end < 0 || end <= start) {
		throw new Error('EIGENE_STATES in smart-watering.js nicht gefunden (DP_BASE / DP)');
	}

	let block = src.slice(start, end);
	block = block.replace(
		/const DP_BASE\s*=\s*(?:\/\*__DP_BASE__\*\/\s*)?['"][^'"]+['"];/,
		'const DP_BASE = ADAPTER_NAMESPACE;',
	);
	block = block.replace(/const INLINE_SUNCALC = \(\(\) => \{[\s\S]*?\}\)\(\);\n\n?/, '');

	const fn = new Function('ADAPTER_NAMESPACE', `'use strict';\n${block}\nreturn EIGENE_STATES;`);
	const result = fn(adapterNamespace);

	if (!Array.isArray(result) || !result.length) {
		throw new Error(`EIGENE_STATES ist leer (${result ? result.length : 'null'})`);
	}
	catalogSource = 'js';
	return result;
}

/**
 * Manifest nur Fallback – smart-watering.js liefert korrekte Typen (boolean button).
 *
 * @param {string} adapterNamespace Adapter namespace, for example smart-watering.1
 */
function getEigeneStates(adapterNamespace) {
	const namespace = normalizeAdapterNamespace(adapterNamespace);
	if (cached && cachedNamespace === namespace) {
		return cached;
	}

	const manifestPath = path.join(__dirname, 'statesManifest.json');

	try {
		cached = getEigeneStatesFromJs(namespace);
		cachedNamespace = namespace;
		return cached;
	} catch (jsErr) {
		if (fs.existsSync(manifestPath)) {
			try {
				cached = loadManifestStates(namespace);
				cachedNamespace = namespace;
				return cached;
			} catch (manifestErr) {
				throw new Error(
					`State-Katalog: JS (${jsErr.message || jsErr}), Manifest (${manifestErr.message || manifestErr})`,
				);
			}
		}
		throw new Error(`State-Katalog: JS (${jsErr.message || jsErr})`);
	}
}

function getCatalogSource(adapterNamespace) {
	getEigeneStates(adapterNamespace);
	return catalogSource;
}

module.exports = {
	getEigeneStates,
	getCatalogSource,
	LEGACY_DP_BASE: '0_userdata.0.Beregnungswerk',
	ALT_DP_BASE: '0_userdata.0.MeineBewaesserung',
};
