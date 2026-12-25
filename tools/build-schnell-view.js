'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'schnell-source.js'), 'utf8');
const templateFile = path.join(root, 'admin', 'vis-vorlage.json');
const template = fs.readFileSync(templateFile, 'utf8');
let replaced = 0;
const updated = template.replace(/atob\(\\?"([A-Za-z0-9+/=]+)\\?"\)/g, (whole, encoded) => {
	const decoded = Buffer.from(encoded, 'base64').toString('utf8');
	if (!decoded.includes('bw-schnell-root')) {
		return whole;
	}
	replaced += 1;
	return whole.replace(encoded, Buffer.from(source, 'utf8').toString('base64'));
});
if (replaced !== 1) {
	throw new Error(`Expected exactly one quick-view script, found ${replaced}`);
}
fs.writeFileSync(templateFile, updated);
fs.copyFileSync(path.join(root, 'schnell-source.js'), path.join(root, 'schnell-live.js'));
console.log('Quick-view source, live copy and embedded VIS script are synchronized.');
