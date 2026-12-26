'use strict';

const { sendToWithTimeout } = require('./sendToTimeout');

const SCRIPT_SUFFIX = 'script.js.common.smart-watering';
const ADMIN_SEND_TO_TIMEOUT_MS = 10000;

function waitMs(adapter, ms) {
	return new Promise(r => adapter.setTimeout(r, ms));
}

/**
 * Prüft, ob eine JavaScript-Instanz (z. B. javascript.0) im Objektbaum existiert.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} instance
 * @returns {Promise<boolean>}
 */
async function isJavascriptInstancePresent(adapter, instance) {
	const inst = String(instance || '').trim();
	if (!/^javascript\.\d+$/.test(inst)) {
		return false;
	}
	try {
		const obj = await adapter.getObjectAsync(`system.adapter.${inst}`);
		return !!(obj && obj.type === 'instance');
	} catch {
		return false;
	}
}

/**
 * @param adapter
 * @param instance
 * @deprecated Alias – prüft Instanz-Existenz, nicht Paket-Neuinstallation
 */
async function isJavascriptInstalled(adapter, instance) {
	return isJavascriptInstancePresent(adapter, instance);
}

async function tryStartJavascriptInstance(adapter, instance) {
	const res = await sendToWithTimeout(adapter, 'admin.0', 'startInstance', instance, ADMIN_SEND_TO_TIMEOUT_MS);
	if (res && res.error) {
		adapter.log.debug(`Start JavaScript instance (${instance}): ${res.error}`);
	} else {
		adapter.log.info(`JavaScript instance ${instance} started (admin.0)`);
	}
}

async function tryEnableJavascriptInstance(adapter, instance) {
	const res = await sendToWithTimeout(adapter, 'admin.0', 'enableInstance', instance, ADMIN_SEND_TO_TIMEOUT_MS);
	if (res && res.error) {
		adapter.log.debug(`Enable JavaScript instance (${instance}): ${res.error}`);
	}
}

async function tryInstallJavascript(adapter) {
	const res = await sendToWithTimeout(
		adapter,
		'admin.0',
		'installAdapter',
		{ name: 'javascript' },
		ADMIN_SEND_TO_TIMEOUT_MS,
	);
	if (res && res.error) {
		adapter.log.warn(`JavaScript adapter installation: ${res.error}`);
		return false;
	}
	adapter.log.info('JavaScript adapter installation requested (admin.0)');
	return true;
}

async function findJavascriptInstance(adapter, preferred) {
	const pref = String(preferred || 'javascript.0').trim() || 'javascript.0';
	if (await isJavascriptInstancePresent(adapter, pref)) {
		return pref;
	}

	try {
		const view = await adapter.getObjectViewAsync('system', 'instance', {
			startkey: 'system.adapter.javascript.',
			endkey: 'system.adapter.javascript.\uFFFF',
		});
		const rows = view && view.rows ? view.rows : [];
		for (let i = 0; i < rows.length; i++) {
			const id = rows[i]?.id || '';
			const inst = id.replace('system.adapter.', '');
			if (/^javascript\.\d+$/.test(inst)) {
				return inst;
			}
		}
	} catch (e) {
		adapter.log.debug(`JavaScript instance discovery: ${e.message || e}`);
	}

	return null;
}

/**
 * Stellt sicher, dass der JavaScript-Adapter installiert ist (optional automatisch).
 * Installiert nur, wenn noch keine Instanz (z. B. javascript.0) existiert.
 *
 * @param {import('@iobroker/adapter-core').Adapter} adapter
 * @param {string} instance z. B. javascript.0
 * @param {boolean} autoInstall
 * @returns {Promise<string|null>} gefundene Instanz oder null
 */
async function ensureJavascriptAdapter(adapter, instance, autoInstall) {
	const preferred = String(instance || 'javascript.0').trim() || 'javascript.0';
	let resolved = await findJavascriptInstance(adapter, preferred);

	if (resolved) {
		if (resolved !== preferred) {
			adapter.log.warn(
				`JavaScript instance "${preferred}" missing – using "${resolved}" ` +
					`(adapter setting „JavaScript instance“ adjust)`,
			);
		} else {
			adapter.log.info(`JavaScript instance ${resolved} exists – no installation required.`);
		}
		await tryEnableJavascriptInstance(adapter, resolved);
		await tryStartJavascriptInstance(adapter, resolved);
		return resolved;
	}

	if (autoInstall === false) {
		adapter.log.warn(`JavaScript instance "${preferred}" does not exist.`);
		throw new Error(
			`JavaScript-Instanz "${preferred}" fehlt. Bitte im ioBroker Admin unter „Adapter“ den JavaScript-Adapter installieren ` +
				`und Instanz starten – ohne ihn reagiert smart-watering.js nicht auf Schalter/Taster.`,
		);
	}

	adapter.log.info(`No JavaScript instance found – requesting automatic installation…`);

	await tryInstallJavascript(adapter);

	for (let i = 0; i < 6; i++) {
		await waitMs(adapter, 3000);
		resolved = await findJavascriptInstance(adapter, preferred);
		if (resolved) {
			adapter.log.info(`JavaScript instance "${resolved}" is now available.`);
			await tryEnableJavascriptInstance(adapter, resolved);
			await tryStartJavascriptInstance(adapter, resolved);
			await waitMs(adapter, 1500);
			return resolved;
		}
		adapter.log.info(`Waiting for JavaScript instance … (${(i + 1) * 3}s)`);
	}

	throw new Error(
		`JavaScript-Instanz "${preferred}" konnte nicht automatisch angelegt werden. Bitte manuell installieren und Adapter neu starten.`,
	);
}

async function enableScriptObject(adapter, instance, autoEnable) {
	const scriptId = `${instance}.${SCRIPT_SUFFIX}`;
	const obj = await adapter.getObjectAsync(scriptId);
	if (!obj) {
		adapter.log.warn(`Script object ${scriptId} does not exist yet – deployment not confirmed`);
		return false;
	}
	if (autoEnable === false) {
		return true;
	}
	if (obj.common && obj.common.enabled === true) {
		return true;
	}
	await adapter.extendObjectAsync(scriptId, { common: { enabled: true } });
	adapter.log.info(`Script enabled: ${scriptId}`);
	return true;
}

module.exports = {
	ensureJavascriptAdapter,
	enableScriptObject,
	isJavascriptInstalled,
	isJavascriptInstancePresent,
	findJavascriptInstance,
};
