'use strict';

const ACRONYMS = new Set(['id', 'ip', 'vis', 'sql', 'sec', 'min', 'astro']);
const REQUIRED_LANGUAGES = Object.freeze(['en', 'de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn']);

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
	if (!result.en) {
		result.en = englishFallback;
	}
	if (!result.de && germanFallback) {
		result.de = germanFallback;
	}
	for (const language of REQUIRED_LANGUAGES) {
		if (!result[language]) {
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
	const englishName = englishNameFromId(relativeId);
	const kind = result.write ? 'Configuration' : 'Status information';
	result.name = localizeText(result.name, englishName, englishName);
	result.desc = localizeText(result.desc, `${kind}: ${englishName}`, `${englishName} description`);
	return result;
}

module.exports = { englishNameFromId, localizeCommon, humanizeSegment, REQUIRED_LANGUAGES };
