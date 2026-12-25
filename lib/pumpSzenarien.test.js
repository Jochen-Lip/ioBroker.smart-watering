'use strict';

const { expect } = require('chai');
const { bewertePumpe } = require('./pumpSzenarien');

function config(patch = {}) {
	return {
		active: true,
		output: 'alias.0.garden.pump1',
		tankActive: false,
		switchActive: false,
		flowActive: false,
		timerActive: false,
		switchOnDelayActive: false,
		switchOffDelayActive: false,
		safetyOnDelay: 3,
		safetyOffDelay: 3,
		pauseLoopForTank: true,
		inverted: false,
		repair: false,
		maintenance: false,
		nightQuietActive: false,
		...patch,
	};
}

function evaluate(cfg, lauf, at, patch = {}) {
	return bewertePumpe(cfg, {
		ventilGesteuertAn: false,
		schleifeLaeuft: true,
		jetzt: new Date(at),
		lauf,
		...patch,
	});
}

describe('pump safety and timing parameters', () => {
	it('starts and stops with a manual valve without optional parameters', () => {
		const lauf = {};
		expect(evaluate(config(), lauf, 0, { ventilGesteuertAn: true }).an).to.equal(true);
		expect(evaluate(config(), lauf, 1000, { ventilGesteuertAn: false }).an).to.equal(false);
	});

	it('applies on and off delays from the very first manual control pass', () => {
		const cfg = config({
			timerActive: true,
			switchOnDelayActive: true,
			switchOnDelaySeconds: 2,
			switchOffDelayActive: true,
			switchOffDelaySeconds: 1,
		});
		const lauf = {};
		expect(evaluate(cfg, lauf, 1000, { ventilGesteuertAn: true }).an).to.equal(false);
		expect(evaluate(cfg, lauf, 2999, { ventilGesteuertAn: true }).an).to.equal(false);
		expect(evaluate(cfg, lauf, 3000, { ventilGesteuertAn: true }).an).to.equal(true);
		expect(evaluate(cfg, lauf, 4000, { ventilGesteuertAn: false }).an).to.equal(true);
		expect(evaluate(cfg, lauf, 5000, { ventilGesteuertAn: false }).an).to.equal(false);
	});

	it('lets the dry-run contact block a manual valve and never starts from the contact alone', () => {
		const cfg = config({
			switchActive: true,
			safetyOnDelay: 0,
			safetyOffDelay: 0,
		});
		const lauf = {};
		expect(
			evaluate(cfg, lauf, 0, {
				ventilGesteuertAn: true,
				schalterBekannt: true,
				schalterAn: false,
			}).an,
		).to.equal(false);
		expect(
			evaluate(cfg, lauf, 1, {
				ventilGesteuertAn: true,
				schalterBekannt: true,
				schalterAn: true,
			}).an,
		).to.equal(true);
		expect(
			evaluate(cfg, lauf, 2, {
				ventilGesteuertAn: false,
				schalterBekannt: true,
				schalterAn: true,
			}).an,
		).to.equal(false);
	});

	it('honours separate dry-run enable and disable delays', () => {
		const cfg = config({
			switchActive: true,
			safetyOnDelay: 2,
			safetyOffDelay: 1,
		});
		const lauf = {};
		const input = { ventilGesteuertAn: true, schalterBekannt: true, schalterAn: true };
		expect(evaluate(cfg, lauf, 1000, input).an).to.equal(false);
		expect(evaluate(cfg, lauf, 3000, input).an).to.equal(true);
		expect(evaluate(cfg, lauf, 4000, { ...input, schalterAn: false }).an).to.equal(true);
		expect(evaluate(cfg, lauf, 5000, { ...input, schalterAn: false }).an).to.equal(false);
	});

	it('applies the flow safety stop to a valve-controlled manual run', () => {
		const cfg = config({ flowActive: true, minimumFlow: 1 });
		const lauf = {};
		const input = { ventilGesteuertAn: true, flussBekannt: true, flussWert: 0 };
		expect(evaluate(cfg, lauf, 1000, input).an).to.equal(true);
		expect(evaluate(cfg, lauf, 15999, input).an).to.equal(true);
		expect(evaluate(cfg, lauf, 16000, input).an).to.equal(false);
		expect(evaluate(cfg, lauf, 17000, { ...input, flussWert: 5 }).an).to.equal(false);
	});

	it('preserves inversion, repair, night rest and maintenance priority', () => {
		expect(evaluate(config({ inverted: true }), {}, 0, { ventilGesteuertAn: true }).hardware).to.equal(false);
		expect(evaluate(config({ inverted: true }), {}, 0, { ventilGesteuertAn: false }).hardware).to.equal(true);
		expect(evaluate(config({ repair: true }), {}, 0, { ventilGesteuertAn: true }).an).to.equal(false);
		expect(evaluate(config({ maintenance: true }), {}, 0).an).to.equal(true);
		expect(
			evaluate(config({ nightQuietActive: true, nightQuietFrom: '22:00', nightQuietUntil: '06:00' }), {}, new Date(2026, 0, 1, 23, 0).getTime(), {
				ventilGesteuertAn: true,
			}).an,
		).to.equal(false);
	});
});
