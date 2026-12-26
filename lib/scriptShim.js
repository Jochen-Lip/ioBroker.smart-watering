'use strict';

const scheduleLib = require('node-schedule');
const { localizeCommon } = require('./objectI18n');
const { hasProtectedCustomConfiguration } = require('./idMigration');

function patternToRegex(pattern) {
	const escaped = String(pattern)
		.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
		.replace(/\*/g, '.*');
	return new RegExp(`^${escaped}$`);
}

function normalizePatternIds(pattern) {
	const id = pattern.id;
	if (Array.isArray(id)) {
		return id.map(String);
	}
	return [String(id)];
}

async function createScriptShim(adapter) {
	const ownNs = adapter.namespace;
	const adapterFrom = `system.adapter.${adapter.name}.${adapter.instance}`;
	const stateCache = new Map();
	const objectCache = new Map();
	const offeneSchreibvorgaenge = new Set();
	const subscriptions = [];
	const subscribedPatterns = new Set();
	const adapterInstances = {};

	function abo(methode, muster, hinweis) {
		if (typeof methode !== 'function') {
			return;
		}
		let erg;
		try {
			erg = methode.call(adapter, muster);
		} catch (e) {
			adapter.log.warn(`${hinweis || 'Subscription'} ${muster}: ${e.message || e}`);
			return;
		}
		if (erg && typeof erg.catch === 'function') {
			erg.catch(e => adapter.log.warn(`${hinweis || 'Subscription'} ${muster}: ${e.message || e}`));
		}
	}

	function cacheState(id, state) {
		if (!id || !state) {
			return;
		}
		stateCache.set(id, { val: state.val, ack: state.ack, from: state.from, ts: state.ts });
	}

	function uebernehmeZustaende(own) {
		if (!own || typeof own !== 'object') {
			return;
		}
		for (const [id, st] of Object.entries(own)) {
			cacheState(id, st);
		}
	}

	async function hydrateStates() {
		const lesen = Promise.resolve()
			.then(() => adapter.getStatesAsync('*'))
			.then(own => ({ ok: true, own }))
			.catch(e => ({ ok: false, e }));
		let timer = null;
		let zeit = null;
		if (typeof adapter.setTimeout === 'function') {
			zeit = new Promise(resolve => {
				timer = adapter.setTimeout(() => resolve({ timeout: true }), 12000);
				if (timer == null) {
					resolve({ timeout: false });
				}
			});
		}
		try {
			const erg = zeit ? await Promise.race([lesen, zeit]) : await lesen;
			if (erg.ok) {
				uebernehmeZustaende(erg.own);
				return;
			}
			if (erg.timeout) {
				adapter.log.warn(
					'State cache: getStatesAsync takes longer than 12 seconds. Startup continues and the cache fills asynchronously.',
				);
				lesen
					.then(spaet => {
						if (spaet.ok) {
							uebernehmeZustaende(spaet.own);
						} else {
							adapter.log.warn(`State-Cache: ${spaet.e.message || spaet.e}`);
						}
					})
					.catch(e => adapter.log.warn(`State-Cache: ${e.message || e}`));
				return;
			}
			if (erg.e) {
				adapter.log.warn(`State-Cache: ${erg.e.message || erg.e}`);
				return;
			}
			const nachzug = await lesen;
			if (nachzug.ok) {
				uebernehmeZustaende(nachzug.own);
			} else {
				adapter.log.warn(`State-Cache: ${nachzug.e.message || nachzug.e}`);
			}
		} finally {
			if (timer != null && typeof adapter.clearTimeout === 'function') {
				adapter.clearTimeout(timer);
			}
		}
	}

	async function hydrateObjects(ids) {
		for (const id of ids || []) {
			if (!id || objectCache.has(id)) {
				continue;
			}
			try {
				const isOwn = id.startsWith(`${ownNs}.`) || id === ownNs;
				const obj = isOwn ? await adapter.getObjectAsync(id) : await adapter.getForeignObjectAsync(id);
				if (obj) {
					objectCache.set(id, obj);
				}
			} catch {
				/* optional */
			}
		}
	}

	async function loadAdapterInstances() {
		try {
			const objs = await adapter.getForeignObjectsAsync('system.adapter.*', 'instance');
			if (!objs) {
				return;
			}
			for (const [id] of Object.entries(objs)) {
				const m = id.match(/^system\.adapter\.([^.]+)\.(\d+)$/);
				if (!m) {
					continue;
				}
				const name = m[1];
				if (!adapterInstances[name]) {
					adapterInstances[name] = [];
				}
				adapterInstances[name].push(`${name}.${m[2]}`);
			}
		} catch (e) {
			adapter.log.warn(`Adapter instances: ${e.message || e}`);
		}
	}

	function existsState(id) {
		return stateCache.has(id);
	}

	function getState(id) {
		const c = stateCache.get(id);
		return c ? { val: c.val, ack: c.ack, from: c.from } : null;
	}

	function getVal(id, fallback) {
		const s = getState(id);
		return s?.val !== null && s?.val !== undefined ? s.val : fallback;
	}

	function holeFremdState(id) {
		const sid = String(id || '').trim();
		if (!sid) {
			return Promise.resolve(null);
		}
		const isOwn = sid.startsWith(`${ownNs}.`) || sid === ownNs;
		const objekt = objectCache.has(sid)
			? Promise.resolve(objectCache.get(sid))
			: (isOwn ? adapter.getObjectAsync(sid) : adapter.getForeignObjectAsync(sid))
					.then(obj => {
						if (obj) {
							objectCache.set(sid, obj);
						}
						return obj || null;
					})
					.catch(() => null);
		const zustand = stateCache.has(sid)
			? Promise.resolve(stateCache.get(sid))
			: (isOwn ? adapter.getStateAsync(sid) : adapter.getForeignStateAsync(sid))
					.then(st => {
						if (st) {
							cacheState(sid, st);
						}
						return st || null;
					})
					.catch(() => null);
		if (!isOwn) {
			abo(adapter.subscribeForeignStates, sid, 'Fremdzustand');
		}
		return Promise.all([objekt, zustand]).then(paar => paar[1]);
	}

	async function setStateAsync(id, val, ack) {
		const isOwn = id.startsWith(`${ownNs}.`) || id === ownNs;
		if (isOwn) {
			await adapter.setStateAsync(id, val, !!ack);
		} else {
			await adapter.setForeignStateAsync(id, val, !!ack);
		}
		cacheState(id, { val, ack: !!ack, from: adapterFrom });
	}

	function setState(id, val, ack) {
		const hatte = stateCache.has(id);
		const vorher = hatte ? { ...stateCache.get(id) } : null;
		cacheState(id, { val, ack: !!ack, from: adapterFrom, ts: Date.now() });
		const vorgang = setStateAsync(id, val, ack)
			.catch(e => {
				if (vorher) {
					cacheState(id, vorher);
				} else {
					stateCache.delete(id);
				}
				adapter.log.error(`setState ${id}: ${e.message || e}`);
				throw e;
			})
			.finally(() => {
				offeneSchreibvorgaenge.delete(vorgang);
			});
		offeneSchreibvorgaenge.add(vorgang);
		return vorgang;
	}

	async function flushWrites() {
		const offen = Array.from(offeneSchreibvorgaenge);
		if (!offen.length) {
			return;
		}
		const ergebnisse = await Promise.allSettled(offen);
		const fehler = ergebnisse.filter(eintrag => eintrag.status === 'rejected').length;
		if (fehler) {
			adapter.log.error(`Hardware write: ${fehler} command(s) not confirmed`);
		}
	}

	function setIntern(id, val) {
		setState(id, val, true);
	}

	function ensureSubscription(pattern) {
		for (const id of normalizePatternIds(pattern)) {
			if (!id.includes('*')) {
				if (!id.startsWith(`${ownNs}.`) && id !== ownNs) {
					abo(adapter.subscribeForeignStates, id, 'Fremdzustand');
				}
				continue;
			}
			if (subscribedPatterns.has(id)) {
				continue;
			}
			subscribedPatterns.add(id);
			if (id.startsWith(`${ownNs}.`) || id === '*') {
				abo(adapter.subscribeStates, id.startsWith(`${ownNs}.`) ? id.slice(ownNs.length + 1) : id, 'Abo');
			} else {
				abo(adapter.subscribeForeignStates, id, 'Fremdabo');
			}
		}
	}

	function matchesAny(id, patterns) {
		return patterns.some(p => patternToRegex(p).test(id));
	}

	function dispatchStateChange(id, state, oldState) {
		if (!state) {
			return;
		}
		for (const sub of subscriptions) {
			if (!matchesAny(id, sub.patterns)) {
				continue;
			}
			if (sub.change === 'ne' && oldState && oldState.val === state.val && state.ack) {
				continue;
			}
			try {
				sub.cb({
					id,
					state: { val: state.val, ack: state.ack, from: state.from },
					oldState: oldState ? { val: oldState.val, ack: oldState.ack } : null,
				});
			} catch (e) {
				adapter.log.error(`on-Handler ${id}: ${e}`);
			}
		}
	}

	const jobs = [];

	function onStateChange(id, state) {
		const old = stateCache.get(id);
		cacheState(id, state);
		dispatchStateChange(id, state, old);
	}

	adapter.on('stateChange', onStateChange);

	function on(pattern, cb) {
		const patterns = normalizePatternIds(pattern);
		ensureSubscription(pattern);
		const sub = { patterns, change: pattern.change || 'any', cb };
		subscriptions.push(sub);
		return sub;
	}

	function unsubscribe(sub) {
		if (!sub) {
			return;
		}
		const idx = subscriptions.indexOf(sub);
		if (idx >= 0) {
			subscriptions.splice(idx, 1);
		}
	}

	function schedule(cronExpr, fn) {
		const job = scheduleLib.scheduleJob(cronExpr, fn);
		if (job) {
			jobs.push(job);
		}
		return job;
	}

	function log(msg, level) {
		const text = String(msg).replace(/^\[(?:Beregnungswerk|smart-watering)\]\s*/, '');
		if (level === 'error') {
			adapter.log.error(text);
		} else if (level === 'warn') {
			adapter.log.warn(text);
		} else {
			adapter.log.info(text);
		}
	}

	function sendTo(instance, command, message, callback) {
		adapter.sendTo(instance, command, message, res => {
			if (typeof callback === 'function') {
				callback(res);
			}
		});
	}

	function getObject(id) {
		return objectCache.get(id) || null;
	}

	function existsObject(id) {
		return objectCache.has(id);
	}

	async function ensureParentObjects(id) {
		const parts = String(id || '')
			.split('.')
			.filter(Boolean);
		if (parts.length < 4) {
			return;
		}
		for (let i = 3; i < parts.length; i += 1) {
			const parentId = parts.slice(0, i).join('.');
			try {
				const existing = await adapter.getObjectAsync(parentId);
				if (existing) {
					continue;
				}
				const name = parts[i - 1];
				const localized = localizeCommon({ name }, parentId);
				await adapter.setObjectNotExistsAsync(parentId, {
					type: 'channel',
					common: localized,
					native: {},
				});
				objectCache.set(parentId, { type: 'channel', common: localized });
			} catch (e) {
				adapter.log.warn(`Intermediate object ${parentId}: ${e.message || e}`);
			}
		}
	}

	async function createStateInner(id, val, common) {
		await ensureParentObjects(id);
		const relativeId = id.startsWith(`${ownNs}.`) ? id.slice(ownNs.length + 1) : id;
		const localized = localizeCommon(common || {}, relativeId);
		await adapter.setObjectNotExistsAsync(id, { type: 'state', common: localized, native: {} });
		await adapter.setStateAsync(id, val, true);
		cacheState(id, { val, ack: true, from: adapterFrom });
		objectCache.set(id, { type: 'state', common: localized });
	}

	function createState(id, val, common) {
		createStateInner(id, val, common).catch(e => adapter.log.warn(`createState ${id}: ${e}`));
	}

	function createStateSafe(id, val, common) {
		if (existsState(id)) {
			return true;
		}
		createState(id, val, common);
		return existsState(id);
	}

	function createStateBw(id, val, common) {
		if (existsState(id)) {
			return true;
		}
		return createStateSafe(id, val, common);
	}

	function getInstancesOfAdapter(adapterName) {
		return adapterInstances[adapterName] ? [...adapterInstances[adapterName]] : [];
	}

	function getObjects() {
		return {};
	}

	async function getObjectForDeletion(id) {
		if (objectCache.has(id)) {
			return objectCache.get(id);
		}
		if (typeof adapter.getForeignObjectAsync === 'function') {
			return adapter.getForeignObjectAsync(id);
		}
		return adapter.getObjectAsync(id);
	}

	function deleteState(id) {
		void (async () => {
			const obj = await getObjectForDeletion(id);
			if (hasProtectedCustomConfiguration(obj)) {
				adapter.log.warn(`Deletion of ${id} skipped: common.custom is configured`);
				return;
			}
			const isOwn = id.startsWith(`${ownNs}.`) || id === ownNs;
			if (isOwn) {
				await adapter.delStateAsync(id);
			} else {
				await adapter.delForeignStateAsync(id);
			}
			stateCache.delete(id);
		})().catch(error => adapter.log.warn(`Could not delete state ${id}: ${error.message || error}`));
	}

	function deleteChannel(id) {
		void (async () => {
			const obj = await getObjectForDeletion(id);
			if (hasProtectedCustomConfiguration(obj)) {
				adapter.log.warn(`Deletion of ${id} skipped: common.custom is configured`);
				return;
			}
			await adapter.delObjectAsync(id);
			objectCache.delete(id);
		})().catch(error => adapter.log.warn(`Could not delete channel ${id}: ${error.message || error}`));
	}

	function extendObject() {}

	function getAstroDate() {
		return undefined;
	}

	await hydrateStates();
	await loadAdapterInstances();
	const astroObjektIds = ['system.config'];
	for (const instanz of adapterInstances.javascript || []) {
		astroObjektIds.push(`system.adapter.${instanz}`);
	}
	await hydrateObjects(astroObjektIds);
	abo(adapter.subscribeForeignObjects, 'system.config', 'Astro-Abo');
	function onObjectChange(id, obj) {
		if (!id || astroObjektIds.indexOf(id) < 0) {
			return;
		}
		if (obj) {
			objectCache.set(id, obj);
		} else {
			objectCache.delete(id);
		}
	}

	adapter.on('objectChange', onObjectChange);
	abo(adapter.subscribeStates, '*', 'subscribeStates');

	function stop() {
		while (jobs.length) {
			const job = jobs.pop();
			try {
				if (job && typeof job.cancel === 'function') {
					job.cancel();
				}
			} catch (e) {
				adapter.log.debug(`stop schedule: ${e.message || e}`);
			}
		}
		adapter.removeListener('stateChange', onStateChange);
		adapter.removeListener('objectChange', onObjectChange);
		abo(adapter.unsubscribeStates, '*', 'unsubscribeStates');
	}

	return {
		hydrateObjects,
		on,
		unsubscribe,
		schedule,
		log,
		getVal,
		getState,
		setState,
		flushWrites,
		setIntern,
		holeFremdState,
		existsState,
		getObject,
		existsObject,
		createState,
		createStateSafe,
		createStateBw,
		sendTo,
		getInstancesOfAdapter,
		getAstroDate,
		getObjects,
		deleteState,
		deleteChannel,
		extendObject,
		stop,
	};
}

module.exports = { createScriptShim };
