'use strict';

const { expect } = require('chai');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'admin', 'layout-src', '14-zeilen-steuerung.js'), 'utf8');

function baseContext() {
    return {
        BW_ADAPTER_NS: 'smart-watering.0',
        parentDoc: () => ({}),
        getAdminSocketAsync: (doc, cb) => cb(null, {}),
        setStateViaAdmin: () => {},
        getStateViaAdmin: () => {},
        syncActiveKnobPosition: () => {},
        syncPressableVisual: () => {},
        ZEIT_MASTER_TEXT_ON: '#1b7f4e',
        Date,
        setTimeout,
        clearTimeout,
    };
}

function loadCore(context) {
    const start = source.indexOf('    var NACHRICHTEN_LEGACY_STATE_IDS');
    const end = source.indexOf('    function styleNachrichtenSwitch', start);
    vm.runInNewContext(source.slice(start, end), context);
}

function loadRefresh(context) {
    const start = source.indexOf('    function refreshNachrichtenEinstellungen');
    const end = source.indexOf('    function findConfigControl', start);
    vm.runInNewContext(source.slice(start, end), context);
}

describe('Admin Nachrichten / kanonische Datenpunkte und aktuelle Werte', () => {
    it('bildet deutsche Alt-IDs einschließlich nummerierter Ventile auf englische IDs ab', () => {
        const context = baseContext();
        loadCore(context);
        expect(context.nachrichtenStateId('WhatsApp_TestSenden')).to.equal('smart-watering.0.notifications.config.whatsAppSendTest');
        expect(context.nachrichtenStateId('Email_Aktiv')).to.equal('smart-watering.0.notifications.config.emailActive');
        expect(context.nachrichtenStateId('Anzeige_Ventil4')).to.equal('smart-watering.0.notifications.config.showValve4');
        expect(context.nachrichtenStateId('Anzeige_Ventile')).to.equal('smart-watering.0.notifications.config.showValves');
        expect(context.nachrichtenStateId('BeiManuell')).to.equal('smart-watering.0.notifications.config.onManual');
        expect(context.nachrichtenStateId('BeiZeitgesteuert')).to.equal('smart-watering.0.notifications.config.onScheduled');
        expect(context.nachrichtenStateId('WartenSekunden')).to.equal('smart-watering.0.notifications.config.waitSeconds');
    });

    it('löst den Testversand über den überwachten englischen Datenpunkt aus', () => {
        const context = baseContext();
        const writes = [];
        context.setStateViaAdmin = (socket, id, val, cb) => { writes.push({ id, val }); cb(null); };
        loadCore(context);
        context.writeNachrichtenState('WhatsApp_TestSenden', true);
        expect(writes).to.deep.equal([{ id: 'smart-watering.0.notifications.config.whatsAppSendTest', val: true }]);
    });

    it('übernimmt den tatsächlich gespeicherten Schalterzustand in die Anzeige', () => {
        const context = baseContext();
        context.getStateViaAdmin = (socket, id, cb) => {
            expect(id).to.equal('smart-watering.0.notifications.config.whatsAppActive');
            cb(null, { val: false });
        };
        loadCore(context);
        loadRefresh(context);
        const input = {
            type: 'checkbox', checked: true, isConnected: true,
            getAttribute: key => key === 'data-bw-nachrichten-state' ? 'WhatsApp_Aktiv' : null,
            closest: () => null,
        };
        const panel = { ownerDocument: { activeElement: null }, querySelectorAll: () => [input] };
        context.refreshNachrichtenEinstellungen(panel);
        expect(input.checked).to.equal(false);
    });

    it('färbt den Testbutton beim Klick kurz grün und setzt ihn zurück', () => {
        const context = baseContext();
        let reset;
        context.setTimeout = cb => { reset = cb; return 1; };
        context.clearTimeout = () => {};
        loadCore(context);
        const attributes = {};
        const styles = {};
        const button = {
            setAttribute: (key, val) => { attributes[key] = val; },
            removeAttribute: key => { delete attributes[key]; },
            style: {
                setProperty: (key, val) => { styles[key] = val; },
                removeProperty: key => { delete styles[key]; },
            },
        };
        context.flashNachrichtenTestButton(button);
        expect(attributes['data-bw-test-clicked']).to.equal('1');
        expect(styles.background).to.equal('#2e7d32');
        reset();
        expect(attributes['data-bw-test-clicked']).to.equal(undefined);
        expect(styles.background).to.equal(undefined);
    });
});
