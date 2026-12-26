'use strict';

const { expect } = require('chai');
const { getStateDefinitions } = require('./stateDefinitions');

describe('weather measurement object definitions', () => {
	it('uses numeric types without invalid null defaults', () => {
		const states = getStateDefinitions('smart-watering.0', 1);
		for (const name of ['temperature', 'humidity', 'rainToday', 'rainTomorrow']) {
			const state = states.find(item => item.id === `smart-watering.0.control.weatherData.measurements.${name}`);
			expect(state, name).to.exist;
			expect(state.common.type, name).to.equal('number');
			expect(state.common, name).not.to.have.property('def');
			expect(state.val, name).to.equal(null);
		}
	});
});
