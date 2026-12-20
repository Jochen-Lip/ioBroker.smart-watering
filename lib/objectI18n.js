'use strict';

const ACRONYMS = new Set(['id', 'ip', 'vis', 'sql', 'sec', 'min', 'astro']);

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
 * Return common.name/common.desc with English and German translations.
 *
 * @param common
 * @param relativeId
 */
function localizeCommon(common, relativeId) {
	const result = { ...(common || {}) };
	const englishName = englishNameFromId(relativeId);
	if (typeof result.name === 'string') {
		result.name = { en: englishName, de: result.name };
	} else if (result.name && typeof result.name === 'object' && !result.name.en) {
		result.name = { ...result.name, en: englishName };
	}
	if (typeof result.desc === 'string') {
		const kind = result.write ? 'Configuration' : 'Status information';
		result.desc = { en: `${kind}: ${englishName}`, de: result.desc };
	} else if (result.desc && typeof result.desc === 'object' && !result.desc.en) {
		result.desc = { ...result.desc, en: `${englishName} description` };
	}
	return result;
}

module.exports = { englishNameFromId, localizeCommon, humanizeSegment };
