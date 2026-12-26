'use strict';

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, 'admin/layout-src', name), 'utf8');

describe('Admin Zeiteinstellung / ursprüngliche Ansicht', () => {
    it('erkennt deutsche und englische Tabellenüberschriften weiterhin', () => {
        const tables = source('04-tabellen-socket.js');
        const fields = source('10-ventilpanel-schaltzeit.js');
        expect(tables).to.include("text.indexOf('Zeit') >= 0");
        expect(tables).to.include("text.indexOf('Nächste Zeitschalt') >= 0");
        expect(fields).to.include("['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']");
        expect(fields).to.include("['Aktiv', 'Active']");
        expect(fields).not.to.include("['time', 'Time', 'Nächste Zeitschalt']");
    });

    it('übernimmt vorhandene deutsche Wochentag-JSON-Werte ohne Zurücksetzen', () => {
        const fields = source('10-ventilpanel-schaltzeit.js');
        const start = fields.indexOf('    function allWochentagTagKeys()');
        const end = fields.indexOf('    function wochentagTagStatesFromPicker', start);
        const context = {
            BW_ZS_TAG_SUFFIX: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
            BW_ZS_TAG_DEFAULTS: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false },
            BW_WOCHENTAG_FT_KEY: 'weekendHoliday',
        };
        vm.runInNewContext(fields.slice(start, end), context);
        const result = context.wochentagTagStatesFromTimeEventRow({ wochentag: JSON.stringify({ TagMo: false, TagSa: true, WeFeiertag: true }) });
        expect(result.monday).to.equal(false);
        expect(result.saturday).to.equal(true);
        expect(result.sunday).to.equal(false);
        expect(result.weekendHoliday).to.equal(true);
    });

    it('verwendet technische IDs weiterhin auf Englisch', () => {
        const fields = source('10-ventilpanel-schaltzeit.js');
        expect(fields).to.include("BW_ADAPTER_NS + '.valve'");
        expect(fields).to.include("'.control.timer.schedule'");
        expect(source('07-zeiteinstellung.js')).to.include("'.control.pause.active'");
        expect(fields).not.to.include("BW_ADAPTER_NS + '.Ventil'");
    });
});

describe('Admin notification style translations', () => {
    it('provides every ioBroker language for all translated options', () => {
        const config = JSON.parse(fs.readFileSync(path.join(root, 'admin/jsonConfig.json'), 'utf8'));
        const languages = ['de', 'en', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn'];
        const field = config.items.tabMessages.items.nachrichtenStil;
        for (const option of field.options.slice(1)) {
            for (const language of languages) {
                expect(option.label, `${option.value}.${language}`).to.have.property(language).that.is.a('string').and.not.empty;
            }
        }
    });
});
