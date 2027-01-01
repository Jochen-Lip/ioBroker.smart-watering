'use strict';

const C = require('./constants');
const { LEGACY_TEST_DP_BASE } = C;
const { getEigeneStates, getCatalogSource, LEGACY_DP_BASE, ALT_DP_BASE } = require('./stateCatalog');
const { getStateDefinitions, buildVentilBundle, buildSchaltzeitBundle } = require('./stateDefinitions');
const {
	FELDER: PUMP_FELDER,
	relId: pumpRelId,
	statusRel: pumpStatusRel,
	symbolRel: pumpSymbolRel,
} = require('./pumpSzenarien');
const { FELDER: TANK_FELDER, konfigRel: tankKonfigRel, anzeigeRel: tankAnzeigeRel } = require('./tankVerwaltung');
const { loeseTankBild } = require('./tankBild');
const { PUMPE_SYMBOL, PUMPE_SYMBOL_STATES } = require('./ventilSymbol');
const { resolveVentilNumbersForAdapter, collectSchaltzeitNrsFromConfigTimeEvents } = require('./configSync');
const { buildAktuellesVentilStates } = require('./resolveVentilCount');
const { localizeCommon } = require('./objectI18n');
const { hasProtectedCustomConfiguration } = require('./idMigration');

/** ACL: Admin-Gruppe + JavaScript-Skripte dürfen lesen/schreiben (Schalter, Taster, Logik) */
const ROOT_ACL = {
	object: 1636,
	state: 1636,
	owner: 'system.user.admin',
	ownerGroup: 'system.group.administrator',
};

/** Haupt-Kanäle unter smart-watering.0 (valve-Kanäle dynamisch je nach Installation) */
const BASE_TOP_CHANNELS = [
	['control', 'control'],
	['loopControl', 'Schleifensteuerung'],
	['waterTankControl', 'Wassertank'],
	['gardenPumpControl', 'gardenPump'],
	['notifications', 'notifications'],
	['maintenance', 'maintenance'],
	['Test', 'Test (Hardware-Simulation)'],
	['pumps', 'pumps'],
];

/**
 * @param {string} relId
 * @param {Set<number>} ventilNumbers
 */
function shouldSkipVentilState(relId, ventilNumbers) {
	let m = String(relId || '').match(/^valve(\d+)(?:\.|$)/);
	if (m) {
		return !ventilNumbers.has(parseInt(m[1], 10));
	}
	m = String(relId || '').match(/^loopControl\.valve(\d+)$/);
	if (m) {
		return !ventilNumbers.has(parseInt(m[1], 10));
	}
	m = String(relId || '').match(/^Test\.valve(\d+)$/);
	if (m) {
		return false;
	}
	return false;
}

/**
 * @param {string} relId
 * @param {Set<number>} schaltzeitNumbers
 */
function shouldSkipSchaltzeitState(relId, schaltzeitNumbers) {
	let m = String(relId || '').match(/^control\.timer\.schedule(\d+)\./);
	if (m) {
		return !schaltzeitNumbers.has(parseInt(m[1], 10));
	}
	m = String(relId || '').match(/^control\.timer\.schedule(\d+)(?:$|[A-Z])/);
	if (m) {
		return !schaltzeitNumbers.has(parseInt(m[1], 10));
	}
	return false;
}

/**
 * @param {string} fullId
 * @param {string} adapterNs
 */
function toRelativeStateId(fullId, adapterNs) {
	const id = String(fullId || '').trim();
	const prefixes = [
		`${LEGACY_DP_BASE}.`,
		`${ALT_DP_BASE}.`,
		`${LEGACY_TEST_DP_BASE}.`,
		`${adapterNs}.`,
		'smart-watering.0.',
	];
	for (let i = 0; i < prefixes.length; i++) {
		if (id.startsWith(prefixes[i])) {
			return id.slice(prefixes[i].length);
		}
	}
	return id;
}

/**
 * @param {object} common
 * @param relativeId
 */
function sanitizeCommon(common, relativeId) {
	let c;
	try {
		c = JSON.parse(JSON.stringify(localizeCommon(common, relativeId) || {}));
	} catch {
		c = {};
	}
	if (!c.name) {
		c.name = { en: 'State', de: 'Datenpunkt' };
	}
	if (!c.type) {
		if (typeof c.def === 'boolean') {
			c.type = 'boolean';
		} else if (typeof c.def === 'number') {
			c.type = 'number';
		} else {
			c.type = 'string';
		}
	}
	if (!c.role) {
		c.role = c.type === 'boolean' ? 'switch' : c.type === 'number' ? 'value' : 'text';
	}
	if (c.read === undefined) {
		c.read = true;
	}
	if (c.write === undefined) {
		c.write = false;
	}
	return c;
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relativeId
 */
async function ensureParentChannels(adapter, relativeId) {
	const parts = String(relativeId || '').split('.');
	if (parts.length < 2) {
		return;
	}

	let current = parts[0];
	for (let i = 1; i < parts.length - 1; i++) {
		current = `${current}.${parts[i]}`;
		try {
			const existing = await adapter.getObjectAsync(current);
			if (existing) {
				continue;
			}
			await adapter.setObjectNotExistsAsync(current, {
				type: 'channel',
				common: localizeCommon({ name: parts[i] }, current),
				native: {},
			});
		} catch (e) {
			adapter.log.warn(`Channel ${adapter.namespace}.${current}: ${e.message || e}`);
		}
	}
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number[]} ventilNumbers
 */
async function ensureTopChannels(adapter, ventilNumbers) {
	const hardwareSimulation = adapter.config?.hardwareSimulation !== false;
	for (let i = 0; i < BASE_TOP_CHANNELS.length; i += 1) {
		const [id, name] = BASE_TOP_CHANNELS[i];
		if (id === 'Test' && !hardwareSimulation) {
			continue;
		}
		try {
			await adapter.setObjectNotExistsAsync(id, {
				type: 'channel',
				common: localizeCommon({ name }, id),
				native: {},
			});
		} catch (e) {
			adapter.log.warn(`Top-level channel ${id}: ${e.message || e}`);
		}
	}
	for (let vi = 0; vi < ventilNumbers.length; vi += 1) {
		const nr = ventilNumbers[vi];
		const channelId = `valve${nr}`;
		try {
			await adapter.setObjectNotExistsAsync(channelId, {
				type: 'channel',
				common: localizeCommon({ name: `Valve ${nr}` }, channelId),
				native: {},
			});
		} catch (e) {
			adapter.log.warn(`Top-level channel ${channelId}: ${e.message || e}`);
		}
	}
}

/**
 * @param {object} existingCommon
 * @param {object} desiredCommon
 * @param relId
 */
function nameKommtAusTab(relId) {
	return (
		/^valve\d+(?:\.|$)/.test(relId) ||
		/^pumps\.pump\d+(?:\.|$)/.test(relId) ||
		/^loopControl\.valve\d+$/.test(relId) ||
		/^Test\.valve\d+$/.test(relId)
	);
}

function stateCommonNeedsSync(existingCommon, desiredCommon, relId) {
	const cur = existingCommon || {};
	const want = desiredCommon || {};
	if (cur.type !== want.type) {
		return true;
	}
	if (cur.role !== want.role) {
		return true;
	}
	if (cur.write !== want.write) {
		return true;
	}
	if (cur.read !== want.read) {
		return true;
	}
	if (want.name && JSON.stringify(cur.name) !== JSON.stringify(want.name) && !nameKommtAusTab(relId)) {
		return true;
	}
	if (want.states && JSON.stringify(cur.states || {}) !== JSON.stringify(want.states)) {
		return true;
	}
	if (want.max !== undefined && cur.max !== want.max) {
		return true;
	}
	if (want.min !== undefined && cur.min !== want.min) {
		return true;
	}
	if (want.unit !== undefined && cur.unit !== want.unit) {
		return true;
	}
	if (want.def !== undefined && JSON.stringify(cur.def) !== JSON.stringify(want.def)) {
		return true;
	}
	return false;
}

/**
 * Bestehende States mit Katalog abgleichen (z. B. string → boolean/switch).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relId
 * @param {object} s
 */
async function syncStateCommon(adapter, relId, s) {
	const desired = sanitizeCommon(s.common, relId);
	const existing = await adapter.getObjectAsync(relId);
	if (!existing || existing.type !== 'state') {
		return false;
	}
	const commonNeedsSync = stateCommonNeedsSync(existing.common, desired, relId);
	if (commonNeedsSync) {
		const common = Object.assign({}, desired);
		if (existing.common?.custom || desired.custom) {
			common.custom = { ...(existing.common?.custom || {}), ...(desired.custom || {}) };
		}
		if (nameKommtAusTab(relId)) {
			delete common.name;
		}
		await adapter.extendObjectAsync(relId, { common });
	}

	const st = await adapter.getStateAsync(relId);
	const typ = String(desired.type || '').toLowerCase();
	let value = st?.val;
	let valueNeedsSync = value === null || value === undefined;
	if (valueNeedsSync) {
		value = s.val;
	} else if (typ === 'boolean' && typeof value !== 'boolean') {
		const normalized = String(value).trim().toLowerCase();
		if (['false', '0', 'off', 'aus', 'nein', 'unten', 'closed', ''].includes(normalized)) {
			value = false;
		} else if (['true', '1', 'on', 'ein', 'ja', 'oben', 'open', 'an'].includes(normalized)) {
			value = true;
		} else {
			value = !!s.val;
		}
		valueNeedsSync = true;
	} else if (typ === 'number' && typeof value !== 'number') {
		const parsed = Number(value);
		value = String(value).trim() !== '' && Number.isFinite(parsed) ? parsed : s.val;
		valueNeedsSync = true;
	} else if (typ === 'string' && typeof value !== 'string') {
		value = String(value);
		valueNeedsSync = true;
	}
	if (valueNeedsSync) {
		await adapter.setStateAsync(relId, value, true);
	}

	if (commonNeedsSync) {
		adapter.log.info(`Metadata corrected: ${adapter.namespace}.${relId} → ${desired.type}/${desired.role}`);
	}
	return commonNeedsSync;
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relId
 */
async function ensureRootAcl(adapter, relId) {
	try {
		await adapter.extendObjectAsync(relId, { acl: ROOT_ACL });
	} catch (e) {
		adapter.log.debug(`ACL ${adapter.namespace}.${relId}: ${e.message || e}`);
	}
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relId
 * @param {object} s
 * @param {unknown} val
 */
async function createAdapterState(adapter, relId, s, val) {
	await ensureParentChannels(adapter, relId);

	const common = sanitizeCommon(s.common, relId);
	await adapter.setObjectNotExistsAsync(relId, {
		type: 'state',
		common,
		native: {},
	});

	const obj = await adapter.getObjectAsync(relId);
	if (!obj || obj.type !== 'state') {
		throw new Error('Object does not exist after setObjectNotExistsAsync');
	}

	await ensureRootAcl(adapter, relId);

	const cur = await adapter.getStateAsync(relId);
	if (!cur || cur.val === null || cur.val === undefined) {
		await adapter.setStateAsync(relId, val, true);
	}
}

const STOCK_HOLIDAY_SOURCE = 'feiertage.0.heute.boolean';

async function clearStockHolidaySource(adapter) {
	const relId = 'control.timer.holidayCalendar';
	const state = await adapter.getStateAsync(relId);
	if (!state || String(state.val || '').trim() !== STOCK_HOLIDAY_SOURCE) {
		return;
	}
	await adapter.setStateAsync(relId, '', true);
	adapter.log.info('Holiday calendar is empty. A holiday applies only when you configure a source state.');
}

/**
 * Repair metadata of existing objects, including channels and legacy objects
 * that are no longer part of the canonical state catalog. Values and custom
 * configuration are deliberately left untouched.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function syncExistingObjectMetadata(adapter) {
	if (typeof adapter.getObjectListAsync !== 'function') {
		return 0;
	}
	const list = await adapter.getObjectListAsync({
		startkey: adapter.namespace,
		endkey: `${adapter.namespace}\u9999`,
	});
	const rows = Array.isArray(list) ? list : (list && list.rows) || [];
	let corrected = 0;
	for (const row of rows) {
		const obj = row && row.value ? row.value : row && row.doc ? row.doc : row;
		const fullId = String((row && row.id) || obj?._id || '');
		if (!fullId.startsWith(`${adapter.namespace}.`) || !obj?.common) {
			continue;
		}
		const relId = fullId.slice(adapter.namespace.length + 1);
		const localized = localizeCommon(obj.common, relId, Boolean(obj.native?.anzeigeName));
		if (
			localized.role === 'value.level' ||
			(/^waterTankControl\.Tank\d+\.displays\.level$/.test(relId) && localized.role === 'level')
		) {
			localized.role = 'value';
		} else if (localized.role === 'value' && localized.write === true) {
			localized.role = localized.type === 'number' ? 'level' : localized.type === 'boolean' ? 'switch' : 'text';
		}
		const common = {};
		for (const field of ['name', 'desc', 'role', 'states', 'def']) {
			if (JSON.stringify(obj.common[field]) !== JSON.stringify(localized[field])) {
				common[field] = localized[field];
			}
		}
		if (Object.keys(common).length) {
			await adapter.extendObjectAsync(relId, { common });
			corrected += 1;
		}
	}
	if (corrected) {
		adapter.log.info(`Object metadata corrected: ${corrected} existing objects`);
	}
	return corrected;
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function ensureAdapterStates(adapter) {
	const ns = adapter.namespace;
	const hardwareSimulation = adapter.config?.hardwareSimulation !== false;
	const ventilNumbers = await resolveVentilNumbersForAdapter(adapter);
	const ventilNumberSet = new Set(ventilNumbers);
	const schaltzeitKeep = collectSchaltzeitNrsFromConfigTimeEvents(adapter);

	await ensureTopChannels(adapter, ventilNumbers);
	const pumpRows = Array.isArray(adapter.config && adapter.config.pumpEvents) ? adapter.config.pumpEvents : [];
	for (let pi = 0; pi < pumpRows.length; pi += 1) {
		try {
			await ensurePumpeByNr(adapter, pi + 1);
		} catch (e) {
			adapter.log.warn(`Pump${pi + 1}: ${e.message || e}`);
		}
	}
	const tankRows = Array.isArray(adapter.config && adapter.config.tankEvents) ? adapter.config.tankEvents : [];
	for (let ti = 0; ti < tankRows.length; ti += 1) {
		try {
			await ensureTankByNr(adapter, ti + 1);
		} catch (e) {
			adapter.log.warn(`Tank${ti + 1}: ${e.message || e}`);
		}
	}

	let states;
	try {
		states = getEigeneStates(ns);
		const testPrefix = `${ns}.Test.`;
		const known = new Set(states.map(s => toRelativeStateId(s.id, ns)));
		for (const extra of getStateDefinitions(ns)) {
			if (!extra?.id || !String(extra.id).startsWith(testPrefix)) {
				continue;
			}
			const relId = toRelativeStateId(extra.id, ns);
			if (!relId || known.has(relId)) {
				continue;
			}
			states.push(extra);
			known.add(relId);
		}
		const P = C.buildPaths(ns);
		for (let tnr = 1; tnr <= C.TEST_VENTIL_ANZAHL; tnr += 1) {
			const testRel = `Test.valve${tnr}`;
			if (known.has(testRel)) {
				continue;
			}
			const bundle = buildVentilBundle(P, tnr);
			for (let bi = 0; bi < bundle.length; bi += 1) {
				const relId = toRelativeStateId(bundle[bi].id, ns);
				if (relId === testRel) {
					states.push(bundle[bi]);
					known.add(testRel);
					break;
				}
			}
		}
		for (const extra of getStateDefinitions(ns)) {
			if (!extra?.id) {
				continue;
			}
			const relId = toRelativeStateId(extra.id, ns);
			if (!relId || known.has(relId)) {
				continue;
			}
			states.push(extra);
			known.add(relId);
		}
		// The legacy script catalog contains generic string placeholders for
		// several states. Canonical definitions must win for duplicate IDs.
		const canonicalById = new Map();
		for (const definition of getStateDefinitions(ns)) {
			const relId = toRelativeStateId(definition?.id, ns);
			if (relId) {
				canonicalById.set(relId, definition);
			}
		}
		states = states.map(state => canonicalById.get(toRelativeStateId(state?.id, ns)) || state);
		adapter.log.info(`State catalog (${getCatalogSource(ns)} + stateDefinitions): ${states.length} definitions`);
		const ventilObergrenze = ventilNumbers.reduce((m, n) => Math.max(m, n), 0) || C.VENTIL_ANZAHL;
		for (let si = 0; si < states.length; si += 1) {
			const sid = String((states[si] && states[si].id) || '');
			if (!sid.endsWith('loopControl.currentValve')) {
				continue;
			}
			states[si].common = Object.assign({}, states[si].common, {
				min: 0,
				max: ventilObergrenze,
				states: buildAktuellesVentilStates(ventilObergrenze),
			});
		}
	} catch (e) {
		adapter.log.error(`State catalog ERROR: ${e.message || e}`);
		await adapter.setStateAsync('info.setupError', String(e.message || e), true);
		throw e;
	}

	let created = 0;
	let skipped = 0;
	let synced = 0;
	let failed = 0;
	let ignored = 0;

	adapter.log.info(`smart-watering: creating states under ${ns} …`);

	for (let i = 0; i < states.length; i++) {
		const s = states[i];
		if (!s?.id) {
			ignored++;
			continue;
		}

		const relId = toRelativeStateId(s.id, ns);
		if (!relId || relId.includes('..')) {
			ignored++;
			if (ignored <= 3) {
				adapter.log.warn(`Invalid state ID skipped: ${s.id} → ${relId}`);
			}
			continue;
		}

		if (
			(!hardwareSimulation && (relId === 'Test' || relId.startsWith('Test.'))) ||
			shouldSkipVentilState(relId, ventilNumberSet)
		) {
			ignored++;
			continue;
		}

		if (shouldSkipSchaltzeitState(relId, schaltzeitKeep)) {
			ignored++;
			continue;
		}

		try {
			const existing = await adapter.getObjectAsync(relId);
			if (existing && existing.type === 'state') {
				skipped++;
				if (await syncStateCommon(adapter, relId, s)) {
					synced++;
				}
				await ensureRootAcl(adapter, relId);
				continue;
			}

			let val = s.val;
			for (const legacyPrefix of [LEGACY_DP_BASE, ALT_DP_BASE]) {
				const legacyId = `${legacyPrefix}.${relId}`;
				try {
					const legacyState = await adapter.getForeignStateAsync(legacyId);
					if (legacyState && legacyState.val !== null && legacyState.val !== undefined) {
						val = legacyState.val;
						break;
					}
				} catch {
					// kein Legacy-Wert
				}
			}

			await createAdapterState(adapter, relId, s, val);
			created++;

			if (created === 1) {
				adapter.log.info(`First DP created: ${ns}.${relId}`);
			} else if (created % 50 === 0) {
				adapter.log.info(`… ${created} states under ${ns} created`);
			}
		} catch (e) {
			failed++;
			if (failed <= 10) {
				adapter.log.error(`${ns}.${relId}: ${e.message || e}`);
			}
		}
	}

	if (failed > 10) {
		adapter.log.error(`… and ${failed - 10} additional errors during creation`);
	}

	const probeId = 'control.status';
	const probeOk = !!(await adapter.getObjectAsync(probeId));
	if (!probeOk && created === 0) {
		adapter.log.error(
			`Check failed: ${ns}.${probeId} does not exist – ` +
				`created=${created}, skipped=${skipped}, failed=${failed}, ignored=${ignored}`,
		);
	}

	adapter.log.info(
		`smart-watering ${ns}: ${created} new, ${skipped} present${synced ? `, ${synced} metadata records corrected` : ''}${
			failed ? `, ${failed} errors` : ''
		}${ignored ? `, ${ignored} ignored` : ''} / ${states.length} definitions`,
	);

	try {
		await migrateGlobalZeitschaltuhrTags(adapter, [...schaltzeitKeep]);
	} catch (eMigrate) {
		adapter.log.warn(`migrateGlobalTimerDays: ${eMigrate.message || eMigrate}`);
	}

	try {
		await clearStockHolidaySource(adapter);
	} catch (eHoliday) {
		adapter.log.warn(`Holiday calendar: ${eHoliday.message || eHoliday}`);
	}

	try {
		await ensureVorgabeStates(adapter);
	} catch (eVorgabe) {
		adapter.log.warn(`Preset states: ${eVorgabe.message || eVorgabe}`);
	}

	await adapter.setStateAsync('info.statesTotal', states.length, true);
	await adapter.setStateAsync('info.statesCreated', created, true);
	await adapter.setStateAsync('info.dataNamespace', ns, true);
	await adapter.setStateAsync(
		'info.setupError',
		created > 0 || skipped > 0 ? '' : `No states created (errors: ${failed}, ignored: ${ignored})`,
		true,
	);

	try {
		await syncExistingObjectMetadata(adapter);
	} catch (eMetadata) {
		adapter.log.warn(`Object metadata: ${eMetadata.message || eMetadata}`);
	}

	try {
		await syncKanalAnzeigenamen(adapter);
	} catch (eNamen) {
		adapter.log.warn(`Object names: ${eNamen.message || eNamen}`);
	}

	return { created, skipped, failed, ignored, total: states.length, probeOk };
}

/**
 * Anzeigename aus der Tab-Spalte Name. Leer fällt auf den Kanal-Standard zurück.
 *
 * @param {object|null|undefined} zeile
 * @param {string} fallback
 */
function zeilenAnzeigeName(zeile, fallback) {
	const name = zeile && zeile.sprinkleName != null ? String(zeile.sprinkleName).trim() : '';
	return name || fallback;
}

/**
 * @param {unknown} commonName
 */
function objektNameText(commonName) {
	if (commonName && typeof commonName === 'object') {
		return String(commonName.de || commonName.en || '').trim();
	}
	return String(commonName || '').trim();
}

/**
 * Ersetzt einen bisherigen Anzeigenamen am Anfang. Die Objekt-ID bleibt gleich.
 *
 * @param {unknown} commonName
 * @param {string} alt
 * @param {string} neu
 */
function namensVorsatz(commonName, alt, neu) {
	const name = objektNameText(commonName);
	if (!alt || !neu || alt === neu || !name) {
		return null;
	}
	if (name === alt) {
		return neu;
	}
	if (name.startsWith(`${alt} `) || name.startsWith(`${alt}:`)) {
		return neu + name.slice(alt.length);
	}
	return null;
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} prefix
 */
async function relIdsUnter(adapter, prefix) {
	const ids = [prefix];
	if (typeof adapter.getObjectListAsync !== 'function') {
		return ids;
	}
	const start = `${adapter.namespace}.${prefix}`;
	try {
		const list = await adapter.getObjectListAsync({ startkey: start, endkey: `${start}\u9999` });
		const zeilen = Array.isArray(list) ? list : (list && list.rows) || [];
		zeilen.forEach(eintrag => {
			const id =
				typeof eintrag === 'string'
					? eintrag
					: String((eintrag && (eintrag.id || (eintrag.value && eintrag.value._id))) || '');
			const rel = id.startsWith(`${adapter.namespace}.`) ? id.slice(adapter.namespace.length + 1) : id;
			if (rel === prefix || rel.startsWith(`${prefix}.`)) {
				ids.push(rel);
			}
		});
	} catch (e) {
		adapter.log.debug(`Object names ${prefix}: ${e.message || e}`);
	}
	return ids;
}

/**
 * Kanal und darunterliegende Datenpunkte auf den Tab-Namen umstellen.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relId
 * @param {string} neu
 * @param {string[]} standardAlts
 * @param {string[]} extraIds
 */
async function syncEinenKanalnamen(adapter, relId, neu, standardAlts, extraIds) {
	const kanal = await adapter.getObjectAsync(relId);
	if (!kanal || !neu) {
		return 0;
	}
	const gemerkt = kanal.native && kanal.native.anzeigeName;
	const vorher = objektNameText(gemerkt || (kanal.common && kanal.common.name));
	const alts = [...new Set([...(standardAlts || []), vorher].filter(alt => alt && alt !== neu))];
	alts.sort((a, b) => b.length - a.length);
	const ids = await relIdsUnter(adapter, relId);
	(extraIds || []).forEach(id => ids.push(id));
	let geaendert = 0;
	const gesehen = new Set();
	for (let i = 0; i < ids.length; i += 1) {
		const id = ids[i];
		if (!id || gesehen.has(id)) {
			continue;
		}
		gesehen.add(id);
		const obj = id === relId ? kanal : await adapter.getObjectAsync(id);
		if (!obj || !obj.common) {
			continue;
		}
		const aktuell = objektNameText(obj.common.name);
		let ziel = null;
		if (id === relId) {
			ziel = neu;
		} else {
			for (let a = 0; a < alts.length; a += 1) {
				ziel = namensVorsatz(aktuell, alts[a], neu);
				if (ziel) {
					break;
				}
			}
		}
		const nameNeu = id === relId ? aktuell !== neu : !!(ziel && ziel !== aktuell);
		const merkerNeu = id === relId && gemerkt !== neu;
		if (!nameNeu && !merkerNeu) {
			continue;
		}
		const displayName = id === relId ? neu : ziel;
		const patch = {
			common: { name: localizeCommon({ ...obj.common, name: displayName }, id, id === relId).name },
		};
		if (id === relId) {
			patch.native = { anzeigeName: neu };
		}
		await adapter.extendObjectAsync(id, patch);
		if (nameNeu) {
			geaendert += 1;
		}
	}
	if (geaendert) {
		adapter.log.info(`Object name ${relId}: ${neu}`);
	}
	return geaendert;
}

/**
 * Kanalnamen in Objekte: VentilN aus Tab Ventilauswahl, pumps.pumpN aus Tab Pumpensteuerung.
 * Die Objekt-ID bleibt unverändert.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 */
async function syncKanalAnzeigenamen(adapter) {
	const events = Array.isArray(adapter.config && adapter.config.events) ? adapter.config.events : [];
	const pumps = Array.isArray(adapter.config && adapter.config.pumpEvents) ? adapter.config.pumpEvents : [];
	let geaendert = 0;
	for (let i = 0; i < events.length; i += 1) {
		const nr = i + 1;
		geaendert += await syncEinenKanalnamen(
			adapter,
			`valve${nr}`,
			zeilenAnzeigeName(events[i], `Ventil ${nr}`),
			[`Ventil ${nr}`, `Ventil${nr}`, `Valve ${nr}`, `valve${nr}`],
			[`loopControl.valve${nr}`, `Test.valve${nr}`],
		);
	}
	const visNamen = {};
	for (let i = 0; i < pumps.length; i += 1) {
		const nr = i + 1;
		const name = zeilenAnzeigeName(pumps[i], `pump${nr}`);
		visNamen[`pump${nr}`] = name;
		geaendert += await syncEinenKanalnamen(
			adapter,
			`pumps.pump${nr}`,
			name,
			[`Pumpe ${nr}`, `Pumpe${nr}`, `Pump ${nr}`, `pump${nr}`],
			[],
		);
	}
	for (let i = 0; i < events.length; i += 1) {
		const nr = i + 1;
		visNamen[`valve${nr}`] = zeilenAnzeigeName(events[i], `Ventil ${nr}`);
	}
	try {
		const { schreibeVisKartennamen } = require('./ensureVis2');
		await schreibeVisKartennamen(adapter, visNamen);
	} catch (eVis) {
		adapter.log.warn(`VIS names: ${eVis.message || eVis}`);
	}
	return { geaendert };
}

/**
 * Migriert globale control.timer.monday…TagSo nach Schaltzeit{N}.Tag* und entfernt die alten DPs.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number[]} schaltzeitNrs
 */
async function migrateGlobalZeitschaltuhrTags(adapter, schaltzeitNrs) {
	const nrs = [...new Set((schaltzeitNrs || []).filter(n => Number.isFinite(n) && n >= 1))];
	if (!nrs.length) {
		nrs.push(1);
	}

	const globalVals = {};
	let hadGlobal = false;
	for (let si = 0; si < C.ZS_TAG_SUFFIX.length; si += 1) {
		const suffix = C.ZS_TAG_SUFFIX[si];
		const rel = C.zeitschaltuhrGlobalTagRel(suffix);
		try {
			const obj = await adapter.getObjectAsync(rel);
			if (obj && obj.type === 'state') {
				hadGlobal = true;
				const st = await adapter.getStateAsync(rel);
				if (st && st.val !== undefined && st.val !== null) {
					globalVals[suffix] = st.val;
				}
			}
		} catch {
			// kein globaler Tag-DP
		}
	}

	for (let ni = 0; ni < nrs.length; ni += 1) {
		const nr = nrs[ni];
		await ensureSchaltzeitByNr(adapter, nr);
		if (!hadGlobal) {
			continue;
		}
		for (let si = 0; si < C.ZS_TAG_SUFFIX.length; si += 1) {
			const suffix = C.ZS_TAG_SUFFIX[si];
			if (globalVals[suffix] === undefined) {
				continue;
			}
			const tagRel = C.schaltzeitTagRel(nr, suffix);
			const v =
				globalVals[suffix] === true ||
				globalVals[suffix] === 1 ||
				globalVals[suffix] === '1' ||
				globalVals[suffix] === 'true' ||
				globalVals[suffix] === 'TRUE';
			try {
				await adapter.setStateAsync(tagRel, v, true);
			} catch (e) {
				adapter.log.warn(`migrate ${tagRel}: ${e.message || e}`);
			}
		}
	}

	if (!hadGlobal) {
		return { migrated: false };
	}

	for (let si = 0; si < C.ZS_TAG_SUFFIX.length; si += 1) {
		const rel = C.zeitschaltuhrGlobalTagRel(C.ZS_TAG_SUFFIX[si]);
		try {
			const obj = await adapter.getObjectAsync(rel);
			if (obj) {
				await deleteObjectRel(adapter, rel);
			}
		} catch (e) {
			adapter.log.warn(`remove global ${rel}: ${e.message || e}`);
		}
	}

	adapter.log.info(`Global TagMo…TagSo → scheduleN.day* migrated (${nrs.join(', ')})`);
	return { migrated: true, slots: nrs };
}

/**
 * Legt Kanal Ventil{nr} inkl. Konfig, Steuerung, Messwerte, Schwelle und Schleifen-Toggle an.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function ensureVentilByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Ventil-Nr: ${nr}`);
	}

	const ns = adapter.namespace;
	const channelId = `valve${n}`;

	try {
		await adapter.setObjectNotExistsAsync(channelId, {
			type: 'channel',
			common: { name: `Ventil ${n}` },
			native: {},
		});
	} catch (e) {
		adapter.log.warn(`Top-level channel ${channelId}: ${e.message || e}`);
	}

	const P = C.buildPaths(ns);
	const states = buildVentilBundle(P, n);
	let created = 0;
	let skipped = 0;
	let failed = 0;

	for (let i = 0; i < states.length; i++) {
		const s = states[i];
		if (!s?.id) {
			continue;
		}

		const relId = toRelativeStateId(s.id, ns);
		if (!relId || relId.includes('..')) {
			continue;
		}

		try {
			const existing = await adapter.getObjectAsync(relId);
			if (existing && existing.type === 'state') {
				skipped++;
				await syncStateCommon(adapter, relId, s);
				await ensureRootAcl(adapter, relId);
				continue;
			}

			await createAdapterState(adapter, relId, s, s.val);
			created++;
		} catch (e) {
			failed++;
			adapter.log.error(`${ns}.${relId}: ${e.message || e}`);
		}
	}

	adapter.log.info(`Valve${n} under ${ns}: ${created} new, ${skipped} present${failed ? `, ${failed} errors` : ''}`);

	const aktiviertRel = `valve${n}.config.enabled`;
	// Kein automatischer Ausgang: leere Tab1-Objekt-ID bleibt leer → VIS „keine Sperre“.
	try {
		const akt = await adapter.getStateAsync(aktiviertRel);
		if (!akt || akt.val === null || akt.val === undefined || akt.val === '') {
			await adapter.setStateAsync(aktiviertRel, false, true);
		}
	} catch (e) {
		adapter.log.warn(`Valve${n} Enabled ${aktiviertRel}: ${e.message || e}`);
	}

	try {
		await uebernehmeVorgabeAufVentil(adapter, n);
	} catch (eVorgabe) {
		adapter.log.warn(`Valve${n} preset: ${eVorgabe.message || eVorgabe}`);
	}

	return { created, skipped, failed, nr: n };
}

async function ensureVorgabeStates(adapter) {
	const defs = [
		{
			id: 'control.preset.allActive',
			val: false,
			common: {
				name: 'Alle Ventile',
				desc: 'Dauer und Wiederholungen gelten für alle Ventile und für später angelegte Ventile.',
				type: 'boolean',
				role: 'switch',
				read: true,
				write: true,
				def: false,
			},
		},
		{
			id: 'control.preset.wateringDuration',
			val: 0,
			common: {
				name: 'Vorgabe Bewässerungsdauer',
				desc: '0 = keine gemeinsame Vorgabe. Ab 1 Minuten gilt der Wert für alle Ventile und für später angelegte Ventile.',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 120,
				unit: 'min',
			},
		},
		{
			id: 'control.preset.repetitions',
			val: 0,
			common: {
				name: 'Vorgabe Wiederholungen',
				desc: '0 = keine gemeinsame Vorgabe. Ab 1 gilt der Wert für alle Ventile und für später angelegte Ventile.',
				type: 'number',
				role: 'level',
				read: true,
				write: true,
				def: 0,
				min: 0,
				max: 99,
			},
		},
	];
	for (let i = 0; i < defs.length; i += 1) {
		await createAdapterState(adapter, defs[i].id, defs[i], defs[i].val);
	}
}

async function uebernehmeVorgabeAufVentil(adapter, nr) {
	const alleAktiv = await adapter.getStateAsync('control.preset.allActive');
	if (!(alleAktiv && (alleAktiv.val === true || alleAktiv.val === 'true'))) {
		return;
	}
	const paare = [
		['control.preset.wateringDuration', `valve${nr}.config.wateringDuration`, 1, 120],
		['control.preset.repetitions', `valve${nr}.config.repetitions`, 1, 99],
	];
	for (let i = 0; i < paare.length; i += 1) {
		const quelle = paare[i][0];
		const ziel = paare[i][1];
		const min = paare[i][2];
		const max = paare[i][3];
		const st = await adapter.getStateAsync(quelle);
		const wert = parseInt(st && st.val, 10);
		if (!Number.isFinite(wert) || wert < min) {
			continue;
		}
		await adapter.setStateAsync(ziel, Math.min(max, wert), true);
	}
}

/**
 * Kanal control.timer.schedule{nr} für Objektbaum-Gruppierung.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} nr
 */
async function ensureSchaltzeitChannel(adapter, nr) {
	const n = parseInt(nr, 10);
	const channelRel = C.schaltzeitChannelRel(n);
	await adapter.setObjectNotExistsAsync(channelRel, {
		type: 'channel',
		common: { name: `Schaltzeit ${n}` },
		native: {},
	});
}

/**
 * Entfernt verwaiste flache Schaltzeit-DPs nach Migration.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number} nr
 */
async function cleanupLegacySchaltzeitFlat(adapter, nr) {
	const n = parseInt(nr, 10);
	for (let fi = 0; fi < C.SCHALTZEIT_STATE_FIELDS.length; fi += 1) {
		const field = C.SCHALTZEIT_STATE_FIELDS[fi];
		const oldRel = C.schaltzeitLegacyFlatRel(n, field);
		try {
			const obj = await adapter.getObjectAsync(oldRel);
			if (obj && obj.type === 'state') {
				await deleteObjectRel(adapter, oldRel);
			}
		} catch (e) {
			adapter.log.debug(`cleanupLegacy Schedule${n} ${oldRel}: ${e.message || e}`);
		}
	}
}

/**
 * Migriert …SchaltzeitN / scheduleNAktiv → …scheduleN.time / .active …
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function migrateSchaltzeitFlatToGrouped(adapter, nr) {
	const n = parseInt(nr, 10);
	const legacyZeit = C.schaltzeitLegacyFlatRel(n, 'time');
	const groupedZeit = C.schaltzeitFieldRel(n, 'time');
	const legacyObj = await adapter.getObjectAsync(legacyZeit);
	if (!legacyObj || legacyObj.type !== 'state') {
		return { migrated: false };
	}
	const groupedObj = await adapter.getObjectAsync(groupedZeit);
	if (groupedObj && groupedObj.type === 'state') {
		await cleanupLegacySchaltzeitFlat(adapter, n);
		return { migrated: false, cleaned: true };
	}

	const P = C.buildPaths(adapter.namespace);
	const defs = buildSchaltzeitBundle(P, n);
	const defByRel = {};
	for (let di = 0; di < defs.length; di += 1) {
		const rel = toRelativeStateId(defs[di].id, adapter.namespace);
		if (rel) {
			defByRel[rel] = defs[di];
		}
	}

	await ensureSchaltzeitChannel(adapter, n);

	for (let fi = 0; fi < C.SCHALTZEIT_STATE_FIELDS.length; fi += 1) {
		const field = C.SCHALTZEIT_STATE_FIELDS[fi];
		const oldRel = C.schaltzeitLegacyFlatRel(n, field);
		const newRel = C.schaltzeitFieldRel(n, field);
		const oldStateObj = await adapter.getObjectAsync(oldRel);
		if (!oldStateObj || oldStateObj.type !== 'state') {
			continue;
		}
		const def = defByRel[newRel];
		if (!def) {
			continue;
		}
		const st = await adapter.getStateAsync(oldRel);
		let val = def.val;
		if (st && st.val !== null && st.val !== undefined && st.val !== '') {
			val = st.val;
		}
		await createAdapterState(adapter, newRel, def, val);
		try {
			await deleteObjectRel(adapter, oldRel);
		} catch (e) {
			adapter.log.warn(`migrate Schedule${n} ${oldRel}: ${e.message || e}`);
		}
	}

	adapter.log.info(`Schedule${n}: flat states under channel ${C.schaltzeitChannelRel(n)} grouped`);
	return { migrated: true, nr: n };
}

/**
 * Legt control.timer.schedule{nr} inkl. Aktiv/Astro-Felder an.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function ensureSchaltzeitByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Schaltzeit-Nr: ${nr}`);
	}

	await migrateSchaltzeitFlatToGrouped(adapter, n);
	await ensureSchaltzeitChannel(adapter, n);

	const ns = adapter.namespace;
	const P = C.buildPaths(ns);
	const states = buildSchaltzeitBundle(P, n);
	let created = 0;
	let skipped = 0;
	let failed = 0;

	for (let i = 0; i < states.length; i += 1) {
		const s = states[i];
		if (!s?.id) {
			continue;
		}

		const relId = toRelativeStateId(s.id, ns);
		if (!relId || relId.includes('..')) {
			continue;
		}

		try {
			await ensureParentChannels(adapter, relId);
			const existing = await adapter.getObjectAsync(relId);
			if (existing && existing.type === 'state') {
				skipped++;
				await syncStateCommon(adapter, relId, s);
				await ensureRootAcl(adapter, relId);
				continue;
			}

			await createAdapterState(adapter, relId, s, s.val);
			created++;
		} catch (e) {
			failed++;
			adapter.log.error(`${ns}.${relId}: ${e.message || e}`);
		}
	}

	adapter.log.info(
		`Schedule${n} under ${ns}: ${created} new, ${skipped} present${failed ? `, ${failed} errors` : ''}`,
	);

	const zeitRel = C.schaltzeitFieldRel(n, 'time');
	const aktivRel = C.schaltzeitFieldRel(n, 'active');
	try {
		const curZeit = await adapter.getStateAsync(zeitRel);
		const curVal = curZeit && curZeit.val != null ? String(curZeit.val).trim() : '';
		if (!curVal) {
			const defZeit = '';
			if (defZeit) {
				await adapter.setStateAsync(zeitRel, defZeit, true);
			}
		}
	} catch (e) {
		adapter.log.warn(`Schedule${n} ${zeitRel}: ${e.message || e}`);
	}
	try {
		const akt = await adapter.getStateAsync(aktivRel);
		if (!akt || akt.val === null || akt.val === undefined || akt.val === '') {
			await adapter.setStateAsync(aktivRel, false, true);
		}
	} catch (e) {
		adapter.log.warn(`Schedule${n} ${aktivRel}: ${e.message || e}`);
	}

	return { created, skipped, failed, nr: n };
}

/**
 * @param {string} ns
 * @param {number} nr
 * @returns {string[]}
 */
function collectSchaltzeitDeleteRelIds(ns, nr) {
	const n = parseInt(nr, 10);
	const ids = [C.schaltzeitChannelRel(n)];

	for (let fi = 0; fi < C.SCHALTZEIT_STATE_FIELDS.length; fi += 1) {
		const field = C.SCHALTZEIT_STATE_FIELDS[fi];
		ids.push(C.schaltzeitFieldRel(n, field));
		if (C.SCHALTZEIT_LEGACY_SUFFIX[field] !== undefined) {
			ids.push(C.schaltzeitLegacyFlatRel(n, field));
		}
	}

	return [...new Set(ids)].sort((a, b) => b.split('.').length - a.split('.').length);
}

/**
 * Entfernt alle Datenpunkte zu Schaltzeit{nr} inkl. TagMo…TagSo.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function deleteSchaltzeitByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Schaltzeit-Nr: ${nr}`);
	}

	const ns = adapter.namespace;
	const channelRel = C.schaltzeitChannelRel(n);
	let relIds = collectSchaltzeitDeleteRelIds(ns, n);

	if (typeof adapter.getObjectListAsync === 'function') {
		try {
			const list = await adapter.getObjectListAsync();
			const pat = new RegExp(`^Steuerung\\.timer\\.schedule${n}(?:\\.|$|[A-Z])`);
			for (let li = 0; li < list.length; li += 1) {
				const id = list[li];
				if (pat.test(id)) {
					relIds.push(id);
				}
			}
		} catch (e) {
			adapter.log.debug(`deleteschedule getObjectListAsync: ${e.message || e}`);
		}
	}

	relIds = [...new Set(relIds)].sort((a, b) => b.split('.').length - a.split('.').length);

	let deleted = 0;
	let skipped = 0;
	let failed = 0;

	for (let i = 0; i < relIds.length; i += 1) {
		const relId = relIds[i];
		try {
			const existing = await adapter.getObjectAsync(relId);
			if (!existing) {
				skipped += 1;
				continue;
			}
			await deleteObjectRel(adapter, relId);
			deleted += 1;
		} catch (e) {
			failed += 1;
			adapter.log.warn(`deleteschedule ${relId}: ${e.message || e}`);
		}
	}

	try {
		const channelLeft = await adapter.getObjectAsync(channelRel);
		if (channelLeft) {
			await deleteObjectRel(adapter, channelRel);
			deleted += 1;
		}
	} catch (e) {
		failed += 1;
		adapter.log.warn(`deleteschedule ${channelRel} (verification): ${e.message || e}`);
	}

	adapter.log.info(
		`Schedule${n} under ${ns} removed: ${deleted} deleted, ${skipped} not present${
			failed ? `, ${failed} errors` : ''
		}`,
	);

	if (deleted === 0 && failed > 0) {
		throw new Error(`schedule${n}: kein Objekt gelöscht (${failed} Fehler)`);
	}

	return { deleted, skipped, failed, nr: n };
}

const VENTIL_SUB_CHANNELS = ['config', 'control', 'measurements', 'threshold', 'display'];

/**
 * @param {string} ns
 * @param {number} nr
 * @returns {string[]}
 */
function collectVentilDeleteRelIds(ns, nr) {
	const n = parseInt(nr, 10);
	const P = C.buildPaths(ns);
	const states = buildVentilBundle(P, n);
	const ids = [];

	for (let i = 0; i < states.length; i += 1) {
		const rel = toRelativeStateId(states[i].id, ns);
		if (rel && !rel.includes('..') && !rel.startsWith('Test.valve')) {
			ids.push(rel);
		}
	}

	const top = `valve${n}`;
	for (let si = 0; si < VENTIL_SUB_CHANNELS.length; si += 1) {
		ids.push(`${top}.${VENTIL_SUB_CHANNELS[si]}`);
	}
	ids.push(top);

	return [...new Set(ids)].sort((a, b) => b.split('.').length - a.split('.').length);
}

/**
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} relId
 */
async function deleteObjectRel(adapter, relId) {
	const opts = { children: true };
	const protectedIds = [];
	if (typeof adapter.getForeignObjectsAsync === 'function') {
		const objects = await adapter.getForeignObjectsAsync(`${adapter.namespace}.${relId}*`);
		for (const [id, obj] of Object.entries(objects || {})) {
			const relative = id.slice(adapter.namespace.length + 1);
			if ((relative === relId || relative.startsWith(`${relId}.`)) && hasProtectedCustomConfiguration(obj)) {
				protectedIds.push(id);
			}
		}
	} else {
		const existing = await adapter.getObjectAsync(relId);
		if (hasProtectedCustomConfiguration(existing)) {
			protectedIds.push(`${adapter.namespace}.${relId}`);
		}
	}
	if (protectedIds.length) {
		adapter.log.warn(
			`Deletion of ${adapter.namespace}.${relId} skipped: common.custom is configured (${protectedIds.join(', ')})`,
		);
		return false;
	}

	if (typeof adapter.delObjectAsync === 'function') {
		await adapter.delObjectAsync(relId, opts);
		return true;
	}
	if (typeof adapter.delObject === 'function') {
		await new Promise((resolve, reject) => {
			adapter.delObject(relId, opts, err => (err ? reject(err) : resolve()));
		});
		return true;
	}
	throw new Error('delObject is not available');
}

/**
 * Entfernt alle Datenpunkte und Kanäle zu Ventil{nr} (inkl. Schleife + Test).
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function deleteVentilByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Ventil-Nr: ${nr}`);
	}

	const ns = adapter.namespace;
	let relIds = collectVentilDeleteRelIds(ns, n);

	if (typeof adapter.getObjectListAsync === 'function') {
		try {
			const list = await adapter.getObjectListAsync();
			const ventilPrefix = `valve${n}.`;
			const ventilTop = `valve${n}`;
			for (let li = 0; li < list.length; li += 1) {
				const id = list[li];
				if (id === ventilTop || id.startsWith(ventilPrefix)) {
					relIds.push(id);
				}
			}
		} catch (e) {
			adapter.log.debug(`deletevalve getObjectListAsync: ${e.message || e}`);
		}
	}

	relIds = [...new Set(relIds)].sort((a, b) => b.split('.').length - a.split('.').length);

	let deleted = 0;
	let skipped = 0;
	let failed = 0;

	for (let i = 0; i < relIds.length; i += 1) {
		const relId = relIds[i];
		try {
			const existing = await adapter.getObjectAsync(relId);
			if (!existing) {
				skipped++;
				continue;
			}
			await deleteObjectRel(adapter, relId);
			deleted++;
		} catch (e) {
			failed++;
			adapter.log.warn(`deletevalve ${relId}: ${e.message || e}`);
		}
	}

	const stillTop = await adapter.getObjectAsync(`valve${n}`);
	if (stillTop) {
		try {
			await deleteObjectRel(adapter, `valve${n}`);
			deleted++;
		} catch (e) {
			failed++;
			throw new Error(`valve${n} unter ${ns} konnte nicht entfernt werden: ${e.message || e}`);
		}
	}

	adapter.log.info(
		`Valve${n} under ${ns} removed: ${deleted} deleted, ${skipped} not present${
			failed ? `, ${failed} errors` : ''
		}`,
	);

	if (deleted === 0 && failed > 0) {
		throw new Error(`valve${n}: kein Objekt gelöscht (${failed} Fehler)`);
	}

	return { deleted, skipped, failed, nr: n };
}

function pumpCommon(feld) {
	const common = {
		name: feld.name,
		type: feld.type,
		role: feld.type === 'boolean' ? 'switch' : feld.type === 'number' ? 'level' : 'text',
		read: true,
		write: true,
		def: feld.def,
	};
	if (feld.type === 'number') {
		common.min = 0;
		common.max = 100000;
	}
	return common;
}

/**
 * Legt die Szenario-Datenpunkte einer Pumpe an.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function ensurePumpeByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Pumpen-Nr: ${nr}`);
	}
	let created = 0;
	let skipped = 0;
	const states = PUMP_FELDER.map(feld => ({
		id: pumpRelId(n, feld.key),
		val: feld.def,
		common: pumpCommon(feld),
	}));
	states.push({
		id: pumpStatusRel(n),
		val: 'nicht aktiv',
		common: {
			name: `Pumpe ${n} Status`,
			type: 'string',
			role: 'text',
			read: true,
			write: false,
			def: 'nicht aktiv',
		},
	});
	states.push({
		id: pumpSymbolRel(n),
		val: PUMPE_SYMBOL.AUS,
		common: {
			name: `Pumpe ${n} Symbol`,
			desc: 'Nur für vis. 0 Aus, 1 Ein, 2 Nachtruhe, 3 Wartung, 4 Reparatur. Ändert keine Steuerung.',
			type: 'number',
			role: 'value',
			read: true,
			write: false,
			def: PUMPE_SYMBOL.AUS,
			min: 0,
			max: 4,
			states: PUMPE_SYMBOL_STATES,
		},
	});
	for (let i = 0; i < states.length; i += 1) {
		const s = states[i];
		const existing = await adapter.getObjectAsync(s.id);
		if (existing && existing.type === 'state') {
			skipped += 1;
			await syncStateCommon(adapter, s.id, s);
			continue;
		}
		await createAdapterState(adapter, s.id, s, s.val);
		created += 1;
	}
	adapter.log.info(`Pump${n}: ${created} new, ${skipped} present`);
	return { created, skipped, nr: n };
}

/**
 * Entfernt den Kanal pumps.pump{nr} und die zugehörigen Vis-Widgets.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 * @param n
 */
async function pumpenRelIds(adapter, n) {
	const prefix = `pumps.pump${n}`;
	const ids = new Set([prefix, `${prefix}.config`, `${prefix}.displays`]);
	PUMP_FELDER.forEach(feld => ids.add(pumpRelId(n, feld.key)));
	ids.add(pumpStatusRel(n));
	ids.add(pumpSymbolRel(n));
	if (typeof adapter.getObjectListAsync === 'function') {
		try {
			const list = await adapter.getObjectListAsync({
				startkey: `${adapter.namespace}.${prefix}`,
				endkey: `${adapter.namespace}.${prefix}\u9999`,
			});
			const zeilen = Array.isArray(list) ? list : (list && list.rows) || [];
			zeilen.forEach(eintrag => {
				const id = typeof eintrag === 'string' ? eintrag : String((eintrag && eintrag.id) || '');
				const rel = id.startsWith(`${adapter.namespace}.`) ? id.slice(adapter.namespace.length + 1) : id;
				if (rel === prefix || rel.startsWith(`${prefix}.`)) {
					ids.add(rel);
				}
			});
		} catch (e) {
			adapter.log.debug(`Pump${n} list: ${e.message || e}`);
		}
	}
	return [...ids].sort((a, b) => b.split('.').length - a.split('.').length);
}

/**
 * Delete a pump channel and its unprotected child objects.
 *
 * @param adapter
 * @param nr
 */
async function deletePumpeByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Pumpen-Nr: ${nr}`);
	}
	const ids = await pumpenRelIds(adapter, n);
	let deleted = 0;
	for (let i = 0; i < ids.length; i += 1) {
		const rel = ids[i];
		try {
			const existing = await adapter.getObjectAsync(rel);
			if (!existing) {
				continue;
			}
			await deleteObjectRel(adapter, rel);
			deleted += 1;
		} catch (e) {
			adapter.log.warn(`Pump${n} ${rel}: ${e.message || e}`);
		}
	}
	let vis = 0;
	try {
		const { entfernePumpeAusVis } = require('./ensureVis2');
		const ergebnis = await entfernePumpeAusVis(adapter, n);
		vis = ergebnis && ergebnis.entfernt ? ergebnis.entfernt : 0;
	} catch (e) {
		adapter.log.warn(`VIS cleanup for pump ${n}: ${e.message || e}`);
	}
	adapter.log.info(`Pump${n} removed: ${deleted} object(s), Vis-Widgets ${vis}`);
	return { deleted, vis, nr: n };
}

/**
 * Ausgangslage der Vis-Auswahl: aus, auch nach Neustart.
 *
 * @param adapter
 * @param relId
 */
async function setzeDarstellungAusgang(adapter, relId) {
	const existing = await adapter.getObjectAsync(relId);
	if (existing && existing.type === 'state' && (!existing.common || existing.common.def !== false)) {
		await adapter.extendObjectAsync(relId, { common: { def: false } });
	}
	const st = await adapter.getStateAsync(relId);
	if (!st || st.val !== false) {
		await adapter.setStateAsync(relId, false, true);
	}
}

function tankFeldCommon(feld) {
	const common = {
		name: feld.name,
		type: feld.type,
		role: feld.type === 'boolean' ? 'switch' : feld.type === 'number' ? 'level' : 'text',
		read: true,
		write: true,
		def: feld.def,
	};
	if (feld.type === 'number') {
		common.min = 0;
		common.max = 100000;
	}
	return common;
}

/**
 * Legt die Datenpunkte eines Tanks an.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {number|string} nr
 */
async function ensureTankByNr(adapter, nr) {
	const n = parseInt(nr, 10);
	if (!Number.isFinite(n) || n < 1) {
		throw new Error(`Ungültige Tank-Nr: ${nr}`);
	}
	let created = 0;
	let skipped = 0;
	const states = TANK_FELDER.map(feld => ({
		id: tankKonfigRel(n, feld.key),
		val: feld.def,
		common: tankFeldCommon(feld),
	}));
	const standardBild = loeseTankBild('', 0);
	states.push({
		id: tankAnzeigeRel(n),
		val: 0,
		common: {
			name: `Tank ${n} Füllstand`,
			desc: 'Gespiegelter Füllstand. Die Vis liest ihn zusammen mit dem Bild dieses Tanks.',
			type: 'number',
			role: 'value',
			read: true,
			write: false,
			def: 0,
			unit: '%',
			min: 0,
			max: 100,
		},
	});
	states.push({
		id: tankAnzeigeRel(n, 'imageEmpty'),
		val: standardBild.leer,
		common: {
			name: `Tank ${n} Bild leer`,
			desc: 'Aufgelöster Bildpfad für die untere Ebene in der Vis.',
			type: 'string',
			role: 'text.url',
			read: true,
			write: false,
			def: standardBild.leer,
		},
	});
	states.push({
		id: tankAnzeigeRel(n, 'imageFull'),
		val: standardBild.voll,
		common: {
			name: `Tank ${n} Bild voll`,
			desc: 'Aufgelöster Bildpfad für die Füllebene in der Vis.',
			type: 'string',
			role: 'text.url',
			read: true,
			write: false,
			def: standardBild.voll,
		},
	});
	states.push({
		id: tankAnzeigeRel(n, 'imageClip'),
		val: standardBild.schnitt,
		common: {
			name: `Tank ${n} Bildschnitt`,
			desc: 'Oberer Anschnitt der Füllebene in Prozent. 100 blendet sie aus.',
			type: 'number',
			role: 'value',
			read: true,
			write: false,
			def: standardBild.schnitt,
			unit: '%',
			min: 0,
			max: 100,
		},
	});
	for (let i = 0; i < states.length; i += 1) {
		const s = states[i];
		const existing = await adapter.getObjectAsync(s.id);
		if (existing && existing.type === 'state') {
			skipped += 1;
			await syncStateCommon(adapter, s.id, s);
			if (String(s.id).endsWith('.config.displayActive')) {
				await setzeDarstellungAusgang(adapter, s.id);
			}
			continue;
		}
		await createAdapterState(adapter, s.id, s, s.val);
		created += 1;
	}
	adapter.log.info(`Tank${n}: ${created} new, ${skipped} present`);
	return { created, skipped, nr: n };
}

module.exports = {
	ensureAdapterStates,
	ensureVentilByNr,
	uebernehmeVorgabeAufVentil,
	ensurePumpeByNr,
	deletePumpeByNr,
	ensureTankByNr,
	deleteVentilByNr,
	ensureSchaltzeitByNr,
	deleteSchaltzeitByNr,
	collectVentilDeleteRelIds,
	collectSchaltzeitDeleteRelIds,
	toRelativeStateId,
	syncStateCommon,
	syncExistingObjectMetadata,
	syncKanalAnzeigenamen,
	zeilenAnzeigeName,
};
