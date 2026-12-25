'use strict';

/* smart-watering – ioBroker Adapter (Datenpunkte unter smart-watering.0) */

const fs = require('node:fs');
const path = require('node:path');
const utils = require('@iobroker/adapter-core');
const {
	syncConfigToAdapter,
	readVentilConfigFromDp,
	syncVentilTableFromDp,
	syncTimeTableFromDp,
	restoreRuntimeConfigFromExistingStates,
	pruneOrphanVentilDpsFromConfig,
	pruneOrphanPumpeDpsFromConfig,
	pruneOrphanSchaltzeitDpsFromConfig,
	ensureVentilsFromConfigEvents,
	purgeLegacyFactorySchaltzeitZeit,
	ensureSchaltzeitenFromConfigTimeEvents,
	afterTimeRowDelete,
} = require('./lib/configSync');
const { enableScriptObject, findJavascriptInstance } = require('./lib/ensureJavascript');
const {
	ensureAdapterStates,
	ensureVentilByNr,
	ensurePumpeByNr,
	deletePumpeByNr,
	ensureTankByNr,
	deleteVentilByNr,
	ensureSchaltzeitByNr,
	deleteSchaltzeitByNr,
	syncKanalAnzeigenamen,
} = require('./lib/ensureAdapterStates');
const { startEngine, stopEngine } = require('./lib/engine');
const { sendToWithTimeout } = require('./lib/sendToTimeout');
const { preferBuiltinEngineStartup } = require('./lib/startupEnv');
const { publishAdapterCatalog, watchAdapterCatalog } = require('./lib/adapterCatalog');
const { ensureVis2Project } = require('./lib/ensureVis2');
const { ensureWidgets } = require('./lib/ensureWidgets');
const { migrateAdapterObjectIds } = require('./lib/idMigration');
const { localizeCommon } = require('./lib/objectI18n');

const SCRIPT_FILE = 'smart-watering.js';
const JS_RELOAD_TIMEOUT_MS = 8000;

let adapter;

async function onMessage(obj) {
	if (!obj || !obj.command) {
		return false;
	}

	if (obj.command === 'readVentilConfigFromDp') {
		try {
			const ventilNative = await readVentilConfigFromDp(adapter);
			adapter.log.debug('readVentilConfigFromDp: Ventilwerte aus Datenpunkten geladen');
			if (typeof obj.callback === 'function') {
				obj.callback({ native: ventilNative });
			}
		} catch (e) {
			adapter.log.error(`readVentilConfigFromDp: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'syncVentilTableFromDp') {
		try {
			adapter.log.info('syncVentilTableFromDp angefordert');
			const stats = await syncVentilTableFromDp(adapter);
			if (typeof obj.callback === 'function') {
				obj.callback({
					error: null,
					native: { events: stats.events, ventile: stats.ventile },
					stats,
				});
			}
		} catch (e) {
			adapter.log.error(`syncVentilTableFromDp: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'ensurePumpe') {
		const nr = obj.message && obj.message.nr;
		try {
			adapter.log.info(`ensurePumpe angefordert für pump${nr}`);
			const stats = await ensurePumpeByNr(adapter, nr);
			await syncKanalAnzeigenamen(adapter);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`ensurePumpe: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'deletePumpe') {
		const raw = obj.message;
		const nr = raw && typeof raw === 'object' ? raw.nr : raw;
		try {
			adapter.log.info(`deletePumpe angefordert für pump${nr}`);
			const stats = await deletePumpeByNr(adapter, nr);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`deletePumpe: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'ensureTank') {
		const nr = obj.message && obj.message.nr;
		try {
			adapter.log.info(`ensureTank angefordert für Tank${nr}`);
			const stats = await ensureTankByNr(adapter, nr);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`ensureTank: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'ensureVentil') {
		const nr = obj.message && obj.message.nr;
		try {
			adapter.log.info(`ensureVentil angefordert für valve${nr}`);
			const stats = await ensureVentilByNr(adapter, nr);
			await syncKanalAnzeigenamen(adapter);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`ensureVentil: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'deleteVentil') {
		const raw = obj.message;
		const nr = raw && typeof raw === 'object' ? raw.nr : raw;
		try {
			adapter.log.info(`deleteVentil angefordert für valve${nr}`);
			const stats = await deleteVentilByNr(adapter, nr);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`deleteVentil: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'ensureSchaltzeit') {
		const nr = obj.message && obj.message.nr;
		try {
			adapter.log.info(`ensureSchaltzeit angefordert für schedule${nr}`);
			const stats = await ensureSchaltzeitByNr(adapter, nr);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`ensureSchaltzeit: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'deleteSchaltzeit') {
		const raw = obj.message;
		const nr = raw && typeof raw === 'object' ? raw.nr : raw;
		try {
			adapter.log.info(`deleteSchaltzeit angefordert für schedule${nr}`);
			const stats = await deleteSchaltzeitByNr(adapter, nr);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`deleteSchaltzeit: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'afterTimeRowDelete') {
		const raw = obj.message && typeof obj.message === 'object' ? obj.message : {};
		const rowCount = raw.rowCount;
		try {
			adapter.log.info(`afterTimeRowDelete: ${rowCount} Tab-Zeile(n)`);
			const stats = await afterTimeRowDelete(adapter, rowCount);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`afterTimeRowDelete: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'syncTimeTableFromDp') {
		try {
			adapter.log.info('syncTimeTableFromDp angefordert');
			const stats = await syncTimeTableFromDp(adapter);
			if (typeof obj.callback === 'function') {
				obj.callback({
					error: null,
					native: { timeEvents: stats.timeEvents },
					stats,
				});
			}
		} catch (e) {
			adapter.log.error(`syncTimeTableFromDp: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	if (obj.command === 'ensureStates') {
		try {
			adapter.log.info('ensureStates angefordert (z. B. vom JavaScript-Skript)');
			const stats = await ensureAdapterStates(adapter);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: null, stats });
			}
		} catch (e) {
			adapter.log.error(`ensureStates: ${e.message || e}`);
			if (typeof obj.callback === 'function') {
				obj.callback({ error: e.message || String(e) });
			}
		}
		return true;
	}

	return false;
}

function startAdapter(options) {
	return (adapter = utils.adapter(
		Object.assign({}, options, {
			name: 'smart-watering',
			ready: main,
			message: onMessage,
			unload: callback => {
				Promise.resolve()
					.then(() => stopEngine())
					.catch(e => adapter.log.warn(`Beenden: ${e.message || e}`))
					.then(() => {
						try {
							adapter.log.info('smart-watering-Adapter beendet.');
						} catch {
							/* Log beim Beenden ist optional */
						}
						callback();
					});
			},
		}),
	));
}

function getJavascriptInstance() {
	const inst = String(adapter.config.javascriptInstance || 'javascript.0').trim();
	return inst || 'javascript.0';
}

function getJavascriptDataDir(instance) {
	const baseDir =
		typeof utils.getAbsoluteDefaultDataDir === 'function'
			? utils.getAbsoluteDefaultDataDir()
			: path.join(process.cwd(), 'iobroker-data');
	return path.join(baseDir, instance);
}

function readPackagedScript() {
	const src = path.join(__dirname, 'lib', SCRIPT_FILE);
	if (!fs.existsSync(src)) {
		throw new Error(`Paket-Skript fehlt: ${src}`);
	}
	const banner = `// smart-watering – bereitgestellt durch ioBroker.smart-watering@${adapter.version}\n`;
	let source = fs.readFileSync(src, 'utf8');
	const instanz = String(adapter.namespace || '').trim();
	if (!/^[A-Za-z0-9_-]+\.\d+$/.test(instanz)) {
		throw new Error(`Instanzname ungültig: ${instanz}`);
	}
	if (source.includes('/*__DP_BASE__*/')) {
		source = source.replace(/const DP_BASE = \/\*__DP_BASE__\*\/ '[^']*';/, `const DP_BASE = '${instanz}';`);
	} else {
		source = source.replace(/const DP_BASE = 'smart-watering\.\d+';/, `const DP_BASE = '${instanz}';`);
	}
	const ersetzt = source.match(/const DP_BASE = '([^']*)';/);
	if (source.includes('/*__DP_BASE__*/') || !ersetzt || ersetzt[1] !== instanz) {
		throw new Error('DP_BASE im Skript wurde nicht ersetzt');
	}
	if (!source.includes('bereitgestellt durch ioBroker.smart-watering@')) {
		source = banner + source;
	} else {
		source = source.replace(
			/^\/\/ (?:Beregnungswerk|smart-watering) – bereitgestellt durch ioBroker\.smart-watering@[^\n]*\n/,
			banner,
		);
	}
	return source;
}

async function reloadJavascriptInstance(instance) {
	const res = await sendToWithTimeout(adapter, instance, 'reload', null, JS_RELOAD_TIMEOUT_MS);
	if (res && res.error) {
		adapter.log.warn(`JavaScript reload (${instance}): ${res.error}`);
		return false;
	}
	adapter.log.info(`JavaScript-Adapter ${instance}: Skripte neu geladen`);
	return true;
}

async function runVentilConfigSync() {
	await pruneOrphanVentilDpsFromConfig(adapter).catch(e =>
		adapter.log.warn(`Ventil-DP-Bereinigung (Tab): ${e.message || e}`),
	);
	await pruneOrphanPumpeDpsFromConfig(adapter).catch(e =>
		adapter.log.warn(`Pumpen-DP-Bereinigung (Tab): ${e.message || e}`),
	);

	await pruneOrphanSchaltzeitDpsFromConfig(adapter).catch(e =>
		adapter.log.warn(`Schaltzeit-DP-Bereinigung (Tab): ${e.message || e}`),
	);

	await purgeLegacyFactorySchaltzeitZeit(adapter, { persist: true }).catch(e =>
		adapter.log.warn(`Legacy-Schaltzeit bereinigen: ${e.message || e}`),
	);

	await ensureVentilsFromConfigEvents(adapter).catch(e =>
		adapter.log.warn(`Ventil-DPs aus Tab-Zeilen: ${e.message || e}`),
	);

	await ensureSchaltzeitenFromConfigTimeEvents(adapter).catch(e =>
		adapter.log.warn(`Schaltzeit-DPs aus Tab-Zeilen: ${e.message || e}`),
	);

	await restoreRuntimeConfigFromExistingStates(adapter).catch(e =>
		adapter.log.warn(`Laufzeitkonfiguration aus Datenpunkten: ${e.message || e}`),
	);

	await syncConfigToAdapter(adapter, { persistNative: false }).catch(e =>
		adapter.log.warn(`Config-Sync: ${e.message || e}`),
	);
	await syncKanalAnzeigenamen(adapter).catch(e => adapter.log.warn(`Objektnamen: ${e.message || e}`));
}

async function checkStates() {
	await adapter.setObjectNotExistsAsync('info.setupError', {
		type: 'state',
		common: localizeCommon(
			{
				name: 'Setup-Fehler',
				type: 'string',
				role: 'text',
				read: true,
				write: false,
				def: '',
			},
			'info.setupError',
		),
		native: {},
	});
	await adapter.setObjectNotExistsAsync('info.startBlocked', {
		type: 'state',
		common: localizeCommon(
			{
				name: 'Start gesperrt',
				desc: 'true = kein Ventil in der Ventilauswahl → Bewässerungslogik startet nicht',
				type: 'boolean',
				role: 'indicator',
				read: true,
				write: false,
				def: false,
				states: { false: 'frei', true: 'gesperrt – kein Ventil' },
			},
			'info.startBlocked',
		),
		native: {},
	});
	await adapter.setStateAsync('info.scriptDeployed', false, true);
	await adapter.setStateAsync('info.scriptPath', '', true);
	await adapter.setStateAsync('info.scriptVersion', String(adapter.version || ''), true);
	await adapter.setStateAsync('info.dataNamespace', adapter.namespace, true);
	await adapter.setStateAsync('info.statesTotal', 0, true);
	await adapter.setStateAsync('info.statesCreated', 0, true);
	await adapter.setStateAsync('info.startBlocked', false, true);
}

async function deployScript(instance) {
	const destDir = getJavascriptDataDir(instance);
	const dest = path.join(destDir, SCRIPT_FILE);
	const source = readPackagedScript();

	if (!fs.existsSync(destDir)) {
		fs.mkdirSync(destDir, { recursive: true });
	}

	let write = !fs.existsSync(dest);
	if (!write && adapter.config.overwriteScript !== false) {
		write = fs.readFileSync(dest, 'utf8') !== source;
	}

	if (write) {
		fs.writeFileSync(dest, source, 'utf8');
		adapter.log.info(`Skript geschrieben: ${dest}`);
	} else {
		adapter.log.info(`Skript unverändert: ${dest}`);
	}

	const legacyFile = path.join(destDir, 'Beregnungswerk.js');
	if (legacyFile !== dest && fs.existsSync(legacyFile)) {
		const oldText = fs.readFileSync(legacyFile, 'utf8');
		if (oldText.includes('bereitgestellt durch ioBroker.smart-watering@')) {
			fs.unlinkSync(legacyFile);
			adapter.log.info(`Altes Skript entfernt: ${legacyFile}`);
		}
	}
	const legacyId = `${instance}.script.js.common.Beregnungswerk`;
	const legacyObj = await adapter.getObjectAsync(legacyId);
	if (legacyObj && legacyObj.common && legacyObj.common.enabled === true) {
		await adapter.extendObjectAsync(legacyId, { common: { enabled: false } });
		adapter.log.info(`Altes Skript deaktiviert: ${legacyId}`);
	}

	const reloaded = await reloadJavascriptInstance(instance);
	if (!reloaded) {
		return false;
	}

	await new Promise(r => adapter.setTimeout(r, 800));
	const scriptBereit = await enableScriptObject(adapter, instance, adapter.config.autoEnableScript !== false);
	if (!scriptBereit) {
		await adapter.setStateAsync('info.scriptDeployed', false, true);
		await adapter.setStateAsync('info.scriptPath', dest, true);
		return false;
	}

	await adapter.setStateAsync('info.scriptDeployed', true, true);
	await adapter.setStateAsync('info.scriptPath', dest, true);
	await adapter.setStateAsync('info.scriptVersion', String(adapter.version || ''), true);
	return true;
}

async function startBuiltinEngine() {
	await Promise.race([
		startEngine(adapter),
		new Promise((_, reject) => {
			adapter.setTimeout(() => reject(new Error('Engine-Start Timeout (20s)')), 20000);
		}),
	]);
	await adapter.setStateAsync('info.scriptDeployed', true, true);
	await adapter.setStateAsync('info.scriptPath', `${adapter.namespace} (Adapter-Engine)`, true);
	await adapter.setStateAsync('info.scriptVersion', String(adapter.version || ''), true);
}

function hatMindestensEinVentil(config) {
	const events = config && Array.isArray(config.events) ? config.events : [];
	return events.length >= 1;
}

async function startLogic(statesOk) {
	if (!statesOk) {
		adapter.log.error('Bewässerungslogik aus – zu wenige Datenpunkte');
		await adapter.setStateAsync('info.scriptDeployed', false, true);
		await adapter.setStateAsync('info.scriptPath', '', true);
		await adapter.setStateAsync('info.startBlocked', true, true).catch(() => {});
		return { logicMode: 'none', jsInstance: null };
	}

	if (!hatMindestensEinVentil(adapter.config)) {
		adapter.log.error('Kein Ventil in der Ventilauswahl – Start gesperrt');
		await adapter.setStateAsync('info.startBlocked', true, true);
		await adapter.setStateAsync('info.setupError', 'Kein Ventil – Start gesperrt', true);
		await adapter.setStateAsync('info.scriptDeployed', false, true);
		await adapter.setStateAsync('info.scriptPath', '', true);
		return { logicMode: 'none', jsInstance: null };
	}

	await adapter.setStateAsync('info.startBlocked', false, true);
	if ((await adapter.getStateAsync('info.setupError').catch(() => null))?.val === 'Kein Ventil – Start gesperrt') {
		await adapter.setStateAsync('info.setupError', '', true);
	}

	const devServer = preferBuiltinEngineStartup(adapter);
	if (devServer) {
		adapter.log.info('Engine-Modus beim Start – ohne JavaScript-Adapter');
		await startBuiltinEngine();
		return { logicMode: 'engine', jsInstance: null };
	}

	const instanceCfg = getJavascriptInstance();
	const jsInstance = await findJavascriptInstance(adapter, instanceCfg);
	if (jsInstance) {
		const scriptOk = await deployScript(jsInstance);
		if (scriptOk) {
			return { logicMode: 'javascript', jsInstance };
		}
		adapter.log.warn(`JavaScript-Skript auf ${jsInstance} nicht erreichbar – Fallback: eingebaute Engine`);
	} else {
		adapter.log.info('Keine JavaScript-Instanz vorhanden – eingebaute Engine, ohne Installation');
	}

	await startBuiltinEngine();
	return { logicMode: 'engine', jsInstance: jsInstance || null };
}

async function main() {
	adapter.log.info(`smart-watering-Adapter v${adapter.version} gestartet`);
	watchAdapterCatalog(adapter);
	await publishAdapterCatalog(adapter).catch(e => adapter.log.warn(`Adapterkarte: ${e.message || e}`));

	adapter.on('reloadConfig', config => {
		const previousConfig = adapter.config;
		adapter.config = config;
		purgeLegacyFactorySchaltzeitZeit(adapter, { persist: true })
			.then(() => pruneOrphanVentilDpsFromConfig(adapter))
			.then(() => pruneOrphanPumpeDpsFromConfig(adapter))
			.then(() => pruneOrphanSchaltzeitDpsFromConfig(adapter))
			.then(() => ensureVentilsFromConfigEvents(adapter))
			.then(() => ensureSchaltzeitenFromConfigTimeEvents(adapter))
			.then(() => syncConfigToAdapter(adapter, { previousConfig }))
			.then(() => syncKanalAnzeigenamen(adapter))
			.catch(e => adapter.log.warn(`Config-Sync nach Speichern: ${e.message || e}`));
	});

	try {
		adapter.log.info('Start Phase 1/6: alte Datenpunkt-IDs migrieren …');
		await migrateAdapterObjectIds(adapter);

		adapter.log.info('Start Phase 2/6: info-DPs …');
		await checkStates();

		adapter.log.info('Start Phase 3/6: Datenpunkt-Katalog …');
		const stats = await ensureAdapterStates(adapter);
		await adapter.setStateAsync('info.statesTotal', stats.total, true);
		await adapter.setStateAsync('info.statesCreated', stats.created, true);

		adapter.log.info('Start Phase 4/6: Ventil1 …');
		await ensureVentilByNr(adapter, 1).catch(e => adapter.log.warn(`Ventil1 sichern: ${e.message || e}`));

		adapter.log.info('Start Phase 5/6: Ventil-Tabelle ↔ DPs …');
		await runVentilConfigSync();

		if (stats.created === 0 && stats.skipped === 0) {
			adapter.log.error(
				`KEINE Datenpunkte unter ${adapter.namespace} – ` +
					'Log nach „State-Katalog FEHLER“ oder „smart-watering.0.“ suchen',
			);
		}

		const statesOk = stats.total > 0 && stats.created + stats.skipped >= Math.min(50, stats.total);

		adapter.log.info('Start Phase 6/6: Bewässerungslogik …');
		const { logicMode, jsInstance } = await startLogic(statesOk);

		await ensureVis2Project(adapter).catch(e => adapter.log.warn(`Vis-2: ${e.message || e}`));
		await ensureWidgets(adapter).catch(e => adapter.log.warn(`VIS-Widgets: ${e.message || e}`));

		adapter.log.info(
			`smart-watering bereit – ${stats.total} Definitionen, ` +
				`${stats.created + stats.skipped} unter ${adapter.namespace}${
					logicMode === 'javascript'
						? `, Skript auf ${jsInstance} aktiv`
						: logicMode === 'engine'
							? ', Engine aktiv'
							: ' (Logik ausstehend)'
				}`,
		);
	} catch (err) {
		adapter.log.error(`Start fehlgeschlagen: ${err.message || err}`);
		if (err.stack) {
			adapter.log.debug(err.stack);
		}
		await adapter.setStateAsync('info.scriptDeployed', false, true);
		await adapter.setStateAsync('info.setupError', String(err.message || err), true).catch(() => {});
	}
}

if (process.argv.includes('--install')) {
	const { enforceInstalledFromFile } = require('./lib/adapterCatalog');
	try {
		enforceInstalledFromFile(path.join(__dirname, 'io-package.json'));
	} catch (e) {
		console.error(`Adapterkarte: ${e.message || e}`);
	}
	process.exit(0);
}

if (require.main !== module) {
	module.exports = startAdapter;
} else {
	startAdapter();
}
