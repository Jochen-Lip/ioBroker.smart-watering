'use strict';

const ACRONYMS = new Set(['id', 'ip', 'vis', 'sql', 'sec', 'min', 'astro']);
const REQUIRED_LANGUAGES = Object.freeze(['en', 'de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn']);

const GERMAN_TEXT =
	/[äöüÄÖÜß]|\b(?:Ventil|Schaltzeit|Schleife|Dauer|Wiederholungen|Reparatur|Wartung|Bewässerung|Bewässerungsdauer|Schwelle|Spülbetrieb|Pumpe|Füllstand|Datenpunkt|Feiertag|Nachtruhe|Winterpause|Sommer|Winter|Letzte|Aktuelles|Anzahl|Bereit|Keine|Steuerung|Anzeige|Ausgang|Datenpfad|Oben|Unten|Aus|An|Ein)\b/i;

// common.states is not multilingual in ioBroker. Translate only its display
// labels; the keys are public values used by the engine and must stay stable.
const STATE_LABELS = Object.freeze({
	frei: 'available',
	'gesperrt – kein Ventil': 'locked – no valve',
	Aus: 'Off',
	An: 'On',
	Ein: 'On',
	aus: 'off',
	ein: 'on',
	Läuft: 'Running',
	läuft: 'running',
	pause: 'Pause',
	Bereit: 'Ready',
	Bewässerung: 'Watering',
	Fehler: 'Error',
	'Nächste: Feste Zeit': 'Next: fixed time',
	'Nächste: Astro-Zeit': 'Next: astro time',
	'Sonnenaufgang Ende': 'Sunrise end',
	'Sonnenuntergang Beginn': 'Sunset start',
	Morgendämmerung: 'Dawn',
	Abenddämmerung: 'Dusk',
	'Goldene Stunde (Abend)': 'Golden hour (evening)',
	'Goldene Stunde (Morgen)': 'Golden hour (morning)',
	Sonnenhöchststand: 'Solar noon',
	Nachtbeginn: 'Night start',
	Nachtende: 'Night end',
	'Reparatur/AUS': 'Repair/OFF',
	'Automatik EIN': 'Automatic ON',
	Winterpause: 'Winter pause',
	Nachtruhe: 'Night quiet',
	'Schwelle gesperrt': 'Threshold locked',
	'Ein sperrt': 'On locks',
	'Aus sperrt': 'Off locks',
	'Schwellen nutzen': 'Use thresholds',
	'Pause Ein': 'Pause on',
	'Pause Aus': 'Pause off',
	'untere Schwelle': 'Lower threshold',
	'obere Schwelle': 'Upper threshold',
	untere: 'Lower',
	obere: 'Upper',
});

const DEFAULT_TEXT_BY_ID = Object.freeze({
	'control.status': 'Time control off',
	'control.weatherData.measurements.location': 'No data',
	'loopControl.status': 'Ready',
	'notifications.displays.status': 'Ready',
});

function humanizeSegment(segment) {
	const spaced = String(segment || '')
		.replace(/_/g, ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/([A-Za-z])(\d+)/g, '$1 $2')
		.replace(/(\d+)([A-Za-z])/g, '$1 $2')
		.trim();
	return spaced
		.split(/\s+/)
		.filter(Boolean)
		.map(part => {
			const lower = part.toLowerCase();
			if (ACRONYMS.has(lower)) {
				return lower === 'id' || lower === 'ip' || lower === 'vis' || lower === 'sql'
					? lower.toUpperCase()
					: lower;
			}
			return part.charAt(0).toUpperCase() + part.slice(1);
		})
		.join(' ');
}

function englishNameFromId(relativeId) {
	const allParts = String(relativeId || '')
		.replace(/^smart-watering\.\d+\./, '')
		.split('.')
		.filter(Boolean);
	const parts =
		allParts.length > 1
			? allParts.filter(
					part => !['config', 'control', 'display', 'displays', 'measurements', 'threshold'].includes(part),
				)
			: allParts;
	const relevant =
		parts.length > 1 && /^(valve|pump|schedule)\d+$/.test(parts[0])
			? [parts[0], parts[parts.length - 1]]
			: [parts[parts.length - 1] || 'State'];
	const label = relevant.map(humanizeSegment).filter(Boolean).join(' ');
	return label || 'State';
}

/**
 * Fill every language required by the ioBroker object checker. Text that has
 * not been translated yet intentionally falls back to English.
 *
 * @param value
 * @param englishFallback
 * @param germanFallback
 */
function localizeText(value, englishFallback, germanFallback) {
	if (typeof value !== 'string' && (!value || typeof value !== 'object' || Array.isArray(value))) {
		return value;
	}
	const result = typeof value === 'string' ? { de: value } : { ...value };
	if (!result.en || GERMAN_TEXT.test(result.en)) {
		result.en = englishFallback;
	}
	if (!result.de && germanFallback) {
		result.de = germanFallback;
	}
	for (const language of REQUIRED_LANGUAGES) {
		if (!result[language] || (language !== 'de' && GERMAN_TEXT.test(result[language]))) {
			result[language] = result.en || englishFallback;
		}
	}
	return result;
}

/**
 * Return common.name/common.desc with German text and English fallbacks for
 * every language supported by ioBroker.
 *
 * @param common
 * @param relativeId
 */
function localizeCommon(common, relativeId) {
	const result = { ...(common || {}) };
	const canonicalId = String(relativeId || '').replace(/^smart-watering\.\d+\./, '');
	const englishName = canonicalId === 'info.ventilAnzahl' ? 'Configured valve count' : englishNameFromId(canonicalId);
	const kind = result.write ? 'Configuration' : 'Status information';
	result.name = localizeText(result.name, englishName, englishName);
	result.desc = localizeText(result.desc, `${kind}: ${englishName}`, `${englishName} description`);
	if (result.states && typeof result.states === 'object' && !Array.isArray(result.states)) {
		result.states = Object.fromEntries(
			Object.entries(result.states).map(([key, label]) => [key, STATE_LABELS[label] || label]),
		);
	}
	if (Object.prototype.hasOwnProperty.call(DEFAULT_TEXT_BY_ID, canonicalId) && typeof result.def === 'string') {
		result.def = DEFAULT_TEXT_BY_ID[canonicalId];
	}
	return result;
}

module.exports = { englishNameFromId, localizeCommon, humanizeSegment, REQUIRED_LANGUAGES };
