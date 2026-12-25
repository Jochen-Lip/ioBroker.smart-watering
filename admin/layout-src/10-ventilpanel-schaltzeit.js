    function clearVentilPanelHosts(panelRoot, loading) {
        if (!panelRoot) {
            return;
        }
        BW_VENTIL_GROUP_KEYS.forEach(function (key) {
            var host = panelRoot.querySelector('[data-bw-vip-group="' + key + '"]');
            if (host) {
                host.innerHTML = '';
            }
        });
        if (loading) {
            var waterHost = panelRoot.querySelector('[data-bw-vip-group="water"]');
            if (waterHost) {
                waterHost.innerHTML = '<p class="bw-vip-help-text">Lade Datenpunkte…</p>';
            }
        }
    }

    function ventilDpId(nr, relPath) {
        return BW_ADAPTER_NS + '.valve' + nr + '.' + relPath;
    }

    function schleifeVentilDpId(slotNr) {
        return BW_ADAPTER_NS + '.loopControl.valve' + slotNr;
    }

    var BW_ZS_TAG_SUFFIX = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    var BW_ZS_TAG_DEFAULTS = { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false };
    var BW_ZS_TAG_NAMES = {
        monday: 'Montag', tuesday: 'Dienstag', wednesday: 'Mittwoch', thursday: 'Donnerstag',
        friday: 'Freitag', saturday: 'Samstag', sunday: 'Sonntag'
    };

    function defaultTimeEventWochentag(index) {
        var slot = schaltzeitSlotForRowIndex(index >= 0 ? index : 0);
        return schaltzeitTagStateId(slot, 'monday');
    }

    function schaltzeitSlotChannelId(slot) {
        return BW_ADAPTER_NS + '.control.timer.schedule' + slot;
    }

    function schaltzeitZeitStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.time';
    }

    function schaltzeitZeitWriteStateIds(slot, cell) {
        var ids = [];
        var grouped = schaltzeitZeitStateId(slot);
        var stored = cell && cell.getAttribute('data-bw-zeit-state-id');

        // Aktuelle Struktur ist ausschließlich:
        // control.timer.scheduleN.time
        if (grouped) {
            ids.push(grouped);
        }
        if (stored && stored === grouped && ids.indexOf(stored) < 0) {
            ids.push(stored);
        }
        return ids;
    }

    function schaltzeitAktivStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.active';
    }

    function schaltzeitAstroStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.Astro';
    }

    function schaltzeitAstroTypStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.astroType';
    }

    function schaltzeitAstroOffsetStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.AstroOffset';
    }

    function schaltzeitLegacyFlatId(slot, field) {
        var n = parseInt(slot, 10);
        var suffix = {
            time: '',
            active: 'active',
            Astro: 'Astro',
            astroType: 'astroType',
            AstroOffset: 'AstroOffset',
            weekendHoliday: 'weekendHoliday',
            display: 'display'
        }[field];
        if (suffix === undefined) {
            return '';
        }
        return BW_ADAPTER_NS + '.control.timer.schedule' + n + suffix;
    }

    function parseTagSuffixFromWochentagPath(path) {
        var m = String(path || '').match(/\.(TagMo|TagDi|TagMi|TagDo|TagFr|TagSa|TagSo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/);
        var aliases = { TagMo: 'monday', TagDi: 'tuesday', TagMi: 'wednesday', TagDo: 'thursday', TagFr: 'friday', TagSa: 'saturday', TagSo: 'sunday' };
        return m ? (aliases[m[1]] || m[1]) : '';
    }

    function isSchaltzeitTimeRowIndex(index) {
        return index >= 0;
    }

    function schaltzeitSlotForRowIndex(index) {
        return (index >= 0 ? index : 0) + 1;
    }

    function defaultSchaltzeitZeitForSlot(slot) {
        var n = parseInt(slot, 10);
        if (n === 1) {
            return TAB2_ZEIT_ROW1_DEFAULT;
        }
        if (n === 2) {
            return TAB2_ZEIT_ROW2_DEFAULT;
        }
        return '';
    }

    function defaultSchaltzeitZeitForRowIndex(index) {
        return defaultSchaltzeitZeitForSlot(schaltzeitSlotForRowIndex(index >= 0 ? index : 0));
    }

    function isLegacyFactorySchaltzeitZeitForIndex(index, zeit) {
        var slot = schaltzeitSlotForRowIndex(index >= 0 ? index : 0);
        var z = String(zeit == null ? '' : zeit).trim();
        if (slot === 1 && z === '06:00') {
            return true;
        }
        if (slot === 2 && z === '18:00') {
            return true;
        }
        return false;
    }

    function schaltzeitDpPathForRowIndex(index) {
        return schaltzeitZeitStateId(schaltzeitSlotForRowIndex(index));
    }

    function schaltzeitZeitDpExistsViaAdmin(socket, slot, done) {
        if (!socket || !done) {
            if (done) {
                done(false);
            }
            return;
        }
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            done(false);
            return;
        }
        Promise.all([
            objectExistsViaAdmin(socket, schaltzeitZeitStateId(n)),
            objectExistsViaAdmin(socket, schaltzeitLegacyFlatId(n, 'time'))
        ]).then(function (results) {
            done(!!(results[0] || results[1]));
        }).catch(function () {
            done(false);
        });
    }

    function getTimeRowIndex(row, table) {
        var rows = getVentilDataRows(table);
        var idx = rows.indexOf(row);
        return idx >= 0 ? idx : 0;
    }

    function nrLabelForTimeRow(index) {
        return String(schaltzeitSlotForRowIndex(index));
    }

    function isVentilLikeZeitValue(value) {
        return /^Ventil\d+$/i.test(String(value == null ? '' : value).trim());
    }

    function isAllowedTab2ZeitControlKey(e) {
        if (!e) {
            return false;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) {
            return true;
        }
        var k = e.key;
        return k === 'Backspace' || k === 'Delete' || k === 'Tab' || k === 'Escape' || k === 'Enter' ||
            k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' ||
            k === 'Home' || k === 'End';
    }

    function getTab2ZeitInputEl(input) {
        if (!input) {
            return null;
        }
        return input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
    }

    function isTab2ZeitInputFocused(input) {
        var el = getTab2ZeitInputEl(input);
        if (!el || !el.ownerDocument) {
            return false;
        }
        return el === el.ownerDocument.activeElement;
    }

    function isTab2ZeitCellEditing(cell) {
        if (!cell) {
            return false;
        }
        return isTab2ZeitInputFocused(cell.querySelector('input, .MuiInputBase-input'));
    }

    function getTab2ZeitInputFromEvent(e, table) {
        if (!e || !e.target || !table) {
            return null;
        }
        var row = e.target.closest('.MuiTableRow-root, tr');
        if (!row || !isDataRow(row)) {
            return null;
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell || !cell.contains(e.target)) {
            return null;
        }
        if (e.target.tagName === 'INPUT') {
            return e.target;
        }
        if (e.target.classList && e.target.classList.contains('MuiInputBase-input')) {
            return e.target;
        }
        return cell.querySelector('input, .MuiInputBase-input');
    }

    function formatTab2ZeitInput(raw) {
        var digits = String(raw == null ? '' : raw).replace(/\D/g, '').slice(0, 4);
        if (!digits.length) {
            return '';
        }
        var d = digits.split('');
        var h1 = d[0];
        var h1n = parseInt(h1, 10);

        // Stunden 3–9: nur eine Ziffer, danach Minuten
        if (h1n > 2) {
            if (d.length === 1) {
                return h1;
            }
            var m1a = d[1];
            if (parseInt(m1a, 10) > 5) {
                return h1;
            }
            if (d.length === 2) {
                return h1 + ':' + m1a;
            }
            return h1 + ':' + m1a + d[2];
        }

        // Stunden beginnen mit 0, 1 oder 2
        if (d.length === 1) {
            return h1;
        }
        var h2 = d[1];
        if (parseInt(h1 + h2, 10) > 23) {
            return h1;
        }
        if (d.length === 2) {
            return h1 + h2;
        }
        var m1b = d[2];
        if (parseInt(m1b, 10) > 5) {
            return h1 + h2;
        }
        if (d.length === 3) {
            return h1 + h2 + ':' + m1b;
        }
        return h1 + h2 + ':' + m1b + d[3];
    }

    function wouldAcceptTab2ZeitInput(currentVal, start, end, insertText) {
        var merged = String(currentVal || '').slice(0, start) + String(insertText || '') +
            String(currentVal || '').slice(end);
        var mergedDigits = merged.replace(/\D/g, '');
        if (mergedDigits.length > 4) {
            return false;
        }
        var formatted = formatTab2ZeitInput(merged);
        return formatted.replace(/\D/g, '').length === mergedDigits.length;
    }

    function isCompleteTab2ZeitValue(value) {
        var s = String(value == null ? '' : value).trim();
        var m = s.match(/^(\d{1,2}):(\d{2})$/);
        if (!m) {
            return false;
        }
        var h = parseInt(m[1], 10);
        var mi = parseInt(m[2], 10);
        return h >= 0 && h <= 23 && mi >= 0 && mi <= 59;
    }

    function isTab2ZeitEmptyValue(value) {
        if (value === true || value === false) {
            return true;
        }
        var s = String(value == null ? '' : value).trim();
        return !s || s === TAB2_ZEIT_HINT || s === TAB2_ZEIT_EMPTY_DP ||
            s === 'true' || s === 'false';
    }

    function tab2ZeitDpValueForEmpty() {
        return TAB2_ZEIT_EMPTY_DP;
    }

    function saveTab2ZeitDraft(cell, input, value) {
        if (!cell) {
            return;
        }
        var s = String(value == null ? '' : value).trim();
        var el = getTab2ZeitInputEl(input);
        if (!s) {
            cell.removeAttribute('data-bw-zeit-draft');
            if (el) {
                el._bwLastGoodZeit = '';
            }
            return;
        }
        cell.setAttribute('data-bw-zeit-draft', s);
        if (el) {
            el._bwLastGoodZeit = s;
        }
    }

    function readTab2ZeitDraft(cell, input) {
        if (cell) {
            var fromCell = cell.getAttribute('data-bw-zeit-draft');
            if (fromCell) {
                return fromCell;
            }
        }
        var el = getTab2ZeitInputEl(input);
        return el && el._bwLastGoodZeit ? String(el._bwLastGoodZeit) : '';
    }

    function tab2ZeitCellHasPendingLocalValue(cell, row, table) {
        if (!cell) {
            return false;
        }
        if (isTab2ZeitCellEditing(cell)) {
            return true;
        }
        var idx = getTimeRowIndex(row, table);
        var draft = readTab2ZeitDraft(cell, cell.querySelector('input, .MuiInputBase-input'));
        if (draft && !isTab2ZeitEmptyValue(draft)) {
            return true;
        }
        if (cell.getAttribute('data-bw-zeit-dp-synced') !== '1') {
            var local = readTab2ZeitCellValue(row, table);
            if (local && !isTab2ZeitEmptyValue(local)) {
                return true;
            }
        }
        return false;
    }

    function restoreTab2ZeitDraftIfNeeded(cell, input, row, table) {
        if (!cell || !input || isTab2ZeitInputFocused(input)) {
            return;
        }
        var draft = readTab2ZeitDraft(cell, input);
        if (!draft) {
            return;
        }
        var el = getTab2ZeitInputEl(input);
        if (!el) {
            return;
        }
        if (String(el.value || '').trim() === draft) {
            return;
        }
        var idx = getTimeRowIndex(row, table);
        var dpVal = cell.getAttribute('data-bw-zeit-dp-value') || '';
        var commitVal = resolveTab2ZeitCommitValue(draft, idx);
        if (commitVal && cell.getAttribute('data-bw-zeit-dp-synced') === '1' && dpVal === commitVal) {
            cell.removeAttribute('data-bw-zeit-draft');
            return;
        }
        setReactInputValue(input, draft);
    }

    function reapplyTab2ZeitDrafts(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell) {
                return;
            }
            var input = cell.querySelector('input, .MuiInputBase-input');
            restoreTab2ZeitDraftIfNeeded(cell, input, row, table);
        });
    }

    function flushTab2ZeitInputsFromTable(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell) {
                return;
            }
            var input = cell.querySelector('input, .MuiInputBase-input');
            if (!input) {
                return;
            }
            applyTab2ZeitAutoFormat(input);
            saveTab2ZeitDraft(cell, input, readTab2ZeitCellValue(row, table));
            markActiveUserChange(row);
        });
    }

    function resolveTab2ZeitCommitValue(raw, index) {
        var s = String(raw != null ? raw : '').trim();
        if (raw === true || raw === false || s === 'true' || s === 'false') {
            s = '';
        }
        if (isTab2ZeitEmptyValue(s || raw)) {
            return tab2ZeitDpValueForEmpty();
        }
        if (isVentilLikeZeitValue(s)) {
            s = defaultSchaltzeitZeitForRowIndex(index) || '';
            if (isTab2ZeitEmptyValue(s)) {
                return tab2ZeitDpValueForEmpty();
            }
        }
        if (isCompleteTab2ZeitValue(s)) {
            return normalizeTab2ZeitValue(s, index, false);
        }
        return null;
    }

    function tab2ZeitCaretPos(formatted, digitCount) {
        var n = Math.max(0, digitCount);
        if (n <= 2) {
            if (n === 2 && formatted.length >= 3 && formatted.charAt(2) === ':') {
                return 3;
            }
            return n;
        }
        return Math.min(3 + (n - 2), formatted.length);
    }

    function applyTab2ZeitAutoFormat(input) {
        if (!input || input._bwZeitFormatting) {
            return;
        }
        var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
        var raw = String(el.value || '');
        var formatted = formatTab2ZeitInput(raw);
        if (formatted === raw) {
            return;
        }
        var selStart = el.selectionStart == null ? raw.length : el.selectionStart;
        var digitsBefore = raw.slice(0, selStart).replace(/\D/g, '').length;
        input._bwZeitFormatting = true;
        try {
            var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
            if (desc && desc.set) {
                desc.set.call(el, formatted);
            } else {
                el.value = formatted;
            }
            var caret = tab2ZeitCaretPos(formatted, digitsBefore);
            try {
                el.setSelectionRange(caret, caret);
            } catch (eCaret) {}
            el.dispatchEvent(new Event('input', { bubbles: true }));
        } finally {
            input._bwZeitFormatting = false;
        }
    }

    function stripLegacySchaltzeitZeitForIndex(index, zeit) {
        if (isLegacyFactorySchaltzeitZeitForIndex(index, zeit)) {
            return '';
        }
        return zeit;
    }

    function normalizeTab2ZeitValue(zeit, index, fillDefault) {
        var useDefault = fillDefault !== false;
        if (typeof zeit === 'boolean') {
            zeit = '';
        }
        var s = String(zeit != null ? zeit : '').trim();
        if (isTab2ZeitEmptyValue(s)) {
            s = '';
        }
        if (isVentilLikeZeitValue(s)) {
            return stripLegacySchaltzeitZeitForIndex(index, defaultSchaltzeitZeitForRowIndex(index));
        }
        var hm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
        if (hm) {
            var h = Math.max(0, Math.min(23, parseInt(hm[1], 10) || 0));
            var mi = Math.max(0, Math.min(59, parseInt(hm[2], 10) || 0));
            s = (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
            return stripLegacySchaltzeitZeitForIndex(index, s);
        }
        if (!s) {
            if (useDefault) {
                var def = defaultSchaltzeitZeitForRowIndex(index);
                if (def) {
                    return stripLegacySchaltzeitZeitForIndex(index, def);
                }
            }
            return '';
        }
        if (s && !hm) {
            s = formatTab2ZeitInput(s);
        }
        return stripLegacySchaltzeitZeitForIndex(index, s);
    }

    function emptyTimeRowData(index) {
        var tags = defaultWochentagTagStates();
        var slot = schaltzeitSlotForRowIndex(index >= 0 ? index : 0);
        var astroTyp = defaultAstroTypForSlot(slot);
        var astroOffset = 0;
        var row = {
            enabled: false,
            zeit: normalizeTab2ZeitValue('', index >= 0 ? index : 0),
            wochentag: serializeWochentagTags(tags),
            astroEin: false,
            astroTyp: astroTyp,
            astroOffset: astroOffset,
            astro: serializeAstroField(astroTyp, astroOffset, slot)
        };
        allWochentagTagKeys().forEach(function (key) {
            row[key] = tags[key];
        });
        return row;
    }

    function timeEventRowToDomData(ev, index) {
        var tags = wochentagTagStatesFromTimeEventRow(ev);
        var slot = schaltzeitSlotForRowIndex(index >= 0 ? index : 0);
        var astro = astroValuesFromTimeEventRow(ev, slot);
        var row = {
            enabled: !!(ev && ev.enabled),
            zeit: normalizeTab2ZeitValue(ev && ev.zeit != null ? ev.zeit : '', index >= 0 ? index : 0),
            wochentag: serializeWochentagTags(tags),
            astroEin: !!(ev && ev.astroEin),
            astroTyp: astro.typ,
            astroOffset: astro.offset,
            astro: serializeAstroField(astro.typ, astro.offset, slot)
        };
        allWochentagTagKeys().forEach(function (key) {
            row[key] = tags[key];
        });
        return row;
    }

    var BW_WOCHENTAG_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
    var BW_WOCHENTAG_FT_KEY = 'weekendHoliday';
    var BW_WOCHENTAG_FT_LABEL = 'FT';

    function allWochentagTagKeys() {
        return BW_ZS_TAG_SUFFIX.concat([BW_WOCHENTAG_FT_KEY]);
    }

    function defaultWochentagTagStates() {
        var states = {};
        BW_ZS_TAG_SUFFIX.forEach(function (suffix) {
            states[suffix] = !!BW_ZS_TAG_DEFAULTS[suffix];
        });
        states[BW_WOCHENTAG_FT_KEY] = false;
        return states;
    }

    function serializeWochentagTags(states) {
        var payload = {};
        allWochentagTagKeys().forEach(function (key) {
            payload[key] = !!(states && states[key]);
        });
        return JSON.stringify(payload);
    }

    function wochentagTagStatesFromTimeEventRow(row) {
        var states = defaultWochentagTagStates();
        if (!row || typeof row !== 'object') {
            return states;
        }
        if (row.wochentag) {
            try {
                var parsed = JSON.parse(String(row.wochentag));
                if (parsed && typeof parsed === 'object') {
                    allWochentagTagKeys().forEach(function (key) {
                        var legacyKey = { monday: 'TagMo', tuesday: 'TagDi', wednesday: 'TagMi', thursday: 'TagDo', friday: 'TagFr', saturday: 'TagSa', sunday: 'TagSo', weekendHoliday: 'WeFeiertag' }[key];
                        if (parsed[key] !== undefined) {
                            states[key] = !!parsed[key];
                        } else if (legacyKey && parsed[legacyKey] !== undefined) {
                            states[key] = !!parsed[legacyKey];
                        }
                    });
                    return states;
                }
            } catch (eParse) {}
        }
        allWochentagTagKeys().forEach(function (key) {
            if (row[key] !== undefined) {
                states[key] = !!row[key];
            }
        });
        return states;
    }

    function wochentagTagStatesFromPicker(picker) {
        var states = defaultWochentagTagStates();
        if (!picker) {
            return states;
        }
        allWochentagTagKeys().forEach(function (key) {
            var btn = picker.querySelector('[data-bw-wochentag="' + key + '"]');
            if (btn) {
                states[key] = btn.getAttribute('data-bw-active') === '1';
            }
        });
        return states;
    }

    function applyWochentagTagsToTimeEventRow(row, tags) {
        if (!row || !tags) {
            return;
        }
        allWochentagTagKeys().forEach(function (key) {
            if (tags[key] !== undefined) {
                row[key] = !!tags[key];
            }
        });
        row.wochentag = serializeWochentagTags(wochentagTagStatesFromTimeEventRow(row));
    }

    function publishTab2WochentagReactField(doc, slot, tags) {
        var hostDoc = doc || parentDoc();
        if (!hostDoc || !tags) {
            return;
        }
        hostDoc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
            getVentilDataRows(table).forEach(function (row) {
                if (schaltzeitSlotForRowIndex(getTimeRowIndex(row, table)) !== slot) {
                    return;
                }
                if (row.getAttribute('data-bw-wochentag-sync') === '1') {
                    return;
                }
                markActiveUserChange(row);
                var cell = getWochentagCell(row, table);
                if (!cell) {
                    return;
                }
                var input = cell.querySelector('input, textarea, .MuiInputBase-input');
                if (!input) {
                    return;
                }
                row.setAttribute('data-bw-wochentag-sync', '1');
                setReactInputValue(input, serializeWochentagTags(tags));
                window.setTimeout(function () {
                    row.removeAttribute('data-bw-wochentag-sync');
                }, 0);
            });
        });
    }

    function schaltzeitTagStateId(slot, suffix) {
        return schaltzeitSlotChannelId(slot) + '.' + suffix;
    }

    function schaltzeitWeFeiertagStateId(slot) {
        return schaltzeitSlotChannelId(slot) + '.weekendHoliday';
    }

    function schaltzeitWochentagPickerStateId(slot, key) {
        if (key === BW_WOCHENTAG_FT_KEY) {
            return schaltzeitWeFeiertagStateId(slot);
        }
        return schaltzeitTagStateId(slot, key);
    }

    function getWochentagCell(row, table) {
        return getCellByHeader(row, table, ['Wochentag?', 'Wochentage/Feiertage', 'Weekday?', 'Weekdays/Holidays']);
    }

    function getAstroEinCell(row, table) {
        var byEin = getCellByHeader(row, table, ['Ein', 'On']);
        if (byEin) {
            return byEin;
        }
        if (!row || !table) {
            return null;
        }
        var headRow = table.querySelector('.MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr');
        if (!headRow) {
            return null;
        }
        var heads = headRow.querySelectorAll('.MuiTableCell-root, th, td');
        var aktivCols = [];
        var i;
        for (i = 0; i < heads.length; i += 1) {
            var label = (heads[i].textContent || '').replace(/\s+/g, ' ').trim();
            if ((label === 'Aktiv' || label === 'active') || label === 'Active') {
                aktivCols.push(i);
            }
        }
        if (aktivCols.length < 2) {
            return null;
        }
        var col = mapHeaderColToBodyCol(table, aktivCols[1]);
        var cells = row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td');
        return cells[col] || null;
    }

    function getAstroCell(row, table) {
        return getCellByHeader(row, table, ['Astrozeitschaltuhr', 'Astro time switch']);
    }

    var BW_ASTRO_TYP_OPTIONS = [
        { id: 'sunrise', label: 'Sonnenaufgang' },
        { id: 'sunriseEnd', label: 'Sonnenaufgang Ende' },
        { id: 'sunset', label: 'Sonnenuntergang' },
        { id: 'sunsetStart', label: 'Sonnenuntergang Beginn' },
        { id: 'dawn', label: 'Morgendämmerung' },
        { id: 'dusk', label: 'Abenddämmerung' },
        { id: 'goldenHour', label: 'Goldene Stunde (Abend)' },
        { id: 'goldenHourEnd', label: 'Goldene Stunde (Morgen)' },
        { id: 'solarNoon', label: 'Sonnenhöchststand' },
        { id: 'night', label: 'Nachtbeginn' },
        { id: 'nightEnd', label: 'Nachtende' }
    ];
    var BW_ASTRO_OFFSET_MIN = -180;
    var BW_ASTRO_OFFSET_MAX = 180;

    function defaultAstroTypForSlot(slot) {
        return parseInt(slot, 10) === 2 ? 'sunset' : 'sunrise';
    }

    function isKnownAstroTyp(val) {
        var s = String(val || '').trim();
        var i;
        for (i = 0; i < BW_ASTRO_TYP_OPTIONS.length; i += 1) {
            if (BW_ASTRO_TYP_OPTIONS[i].id === s) {
                return true;
            }
        }
        return false;
    }

    function normalizeAstroTypValue(val, slot) {
        var s = String(val == null ? '' : val).trim();
        return isKnownAstroTyp(s) ? s : defaultAstroTypForSlot(slot);
    }

    function normalizeAstroOffsetValue(val) {
        var n = parseInt(val, 10);
        if (!Number.isFinite(n)) {
            return 0;
        }
        if (n < BW_ASTRO_OFFSET_MIN) {
            return BW_ASTRO_OFFSET_MIN;
        }
        if (n > BW_ASTRO_OFFSET_MAX) {
            return BW_ASTRO_OFFSET_MAX;
        }
        return n;
    }

    function astroTypLabel(id) {
        var i;
        for (i = 0; i < BW_ASTRO_TYP_OPTIONS.length; i += 1) {
            if (BW_ASTRO_TYP_OPTIONS[i].id === id) {
                return BW_ASTRO_TYP_OPTIONS[i].label;
            }
        }
        return String(id || '');
    }

    function formatAstroOffsetDisplay(offset) {
        var n = normalizeAstroOffsetValue(offset);
        if (n > 0) {
            return '+' + n + ' min';
        }
        if (n < 0) {
            return '\u2212' + Math.abs(n) + ' min';
        }
        return '0 min';
    }

    function formatAstroSummary(typ, offset, slot) {
        return astroTypLabel(normalizeAstroTypValue(typ, slot)) + ' \u00b7 ' + formatAstroOffsetDisplay(offset);
    }

    function serializeAstroField(typ, offset, slot) {
        return JSON.stringify({
            typ: normalizeAstroTypValue(typ, slot),
            offset: normalizeAstroOffsetValue(offset)
        });
    }

    function astroValuesFromTimeEventRow(row, slot) {
        var typ = defaultAstroTypForSlot(slot);
        var offset = 0;
        if (row && typeof row === 'object') {
            if (row.astro) {
                try {
                    var parsed = JSON.parse(String(row.astro));
                    if (parsed && typeof parsed === 'object') {
                        typ = normalizeAstroTypValue(parsed.typ, slot);
                        offset = normalizeAstroOffsetValue(parsed.offset);
                        return { typ: typ, offset: offset };
                    }
                } catch (eParse) {}
            }
            if (row.astroTyp !== undefined && row.astroTyp !== null && row.astroTyp !== '') {
                typ = normalizeAstroTypValue(row.astroTyp, slot);
            }
            if (row.astroOffset !== undefined && row.astroOffset !== null) {
                offset = normalizeAstroOffsetValue(row.astroOffset);
            }
        }
        return { typ: typ, offset: offset };
    }

    function applyAstroValuesToTimeEventRow(row, typ, offset, slot) {
        if (!row) {
            return;
        }
        var typVal = normalizeAstroTypValue(typ, slot);
        var offVal = normalizeAstroOffsetValue(offset);
        row.astroTyp = typVal;
        row.astroOffset = offVal;
        row.astro = serializeAstroField(typVal, offVal, slot);
    }

    function publishTab2AstroReactField(doc, slot, typ, offset) {
        var hostDoc = doc || parentDoc();
        if (!hostDoc) {
            return;
        }
        hostDoc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
            getVentilDataRows(table).forEach(function (row) {
                if (schaltzeitSlotForRowIndex(getTimeRowIndex(row, table)) !== slot) {
                    return;
                }
                if (row.getAttribute('data-bw-astro-sync') === '1') {
                    return;
                }
                markActiveUserChange(row);
                var cell = getAstroCell(row, table);
                if (!cell) {
                    return;
                }
                var input = cell.querySelector('input, textarea, .MuiInputBase-input');
                if (!input) {
                    return;
                }
                row.setAttribute('data-bw-astro-sync', '1');
                setReactInputValue(input, serializeAstroField(typ, offset, slot));
                window.setTimeout(function () {
                    row.removeAttribute('data-bw-astro-sync');
                }, 0);
            });
        });
    }

    function isTab2AstroPanelBusy() {
        return !!bwAstroSettingsOpen;
    }

    function isTab2AstroEinActive(row, table) {
        var einCell = getAstroEinCell(row, table);
        return !!(einCell && readActiveChecked(einCell));
    }

    function hideTab2AstroNative(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-astro-cell', '1');
        cell.querySelectorAll(':scope > *').forEach(function (child) {
            if (child.getAttribute('data-bw-astro-panel') === '1' ||
                child.getAttribute('data-bw-astro-idle') === '1' ||
                child.querySelector('[data-bw-astro-panel="1"]')) {
                return;
            }
            child.style.setProperty('display', 'none', 'important');
            child.style.setProperty('visibility', 'hidden', 'important');
            child.style.setProperty('width', '0', 'important');
            child.style.setProperty('height', '0', 'important');
            child.style.setProperty('overflow', 'hidden', 'important');
            child.style.setProperty('pointer-events', 'none', 'important');
            child.style.setProperty('opacity', '0', 'important');
            child.style.setProperty('margin', '0', 'important');
            child.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('.MuiInputBase-root, input, textarea, .MuiInputAdornment-root, [data-bw-dots-wrap="1"], .MuiButton-root, .MuiIconButton-root').forEach(function (el) {
            if (el.closest('[data-bw-astro-panel="1"]')) {
                return;
            }
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('width', '0', 'important');
            el.style.setProperty('height', '0', 'important');
            el.style.setProperty('overflow', 'hidden', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
            el.style.setProperty('opacity', '0', 'important');
        });
    }

    function applyTab2AstroPanelValues(panel, slot, typ, offset) {
        if (!panel || isTab2AstroPanelBusy()) {
            return;
        }
        var typVal = normalizeAstroTypValue(typ, slot);
        var offVal = normalizeAstroOffsetValue(offset);
        panel.setAttribute('data-bw-astro-typ-val', typVal);
        panel.setAttribute('data-bw-astro-offset-val', String(offVal));
        var summary = panel.querySelector('[data-bw-astro-summary="1"]');
        if (summary) {
            prepareTab2AstroSummaryButton(summary);
            summary.textContent = formatAstroSummary(typVal, offVal, slot);
            fitTab2AstroSummaryFontSize(summary);
        }
        var astroRow = panel.closest('.MuiTableRow-root, tr');
        var astroTable = astroRow ? astroRow.closest('.MuiTable-root') : null;
        if (astroRow && astroTable) {
            syncTab2AstroZeitBadge(astroRow, astroTable);
        }
    }

    function pushTimeAstroSettingsState(row, table, typ, offset) {
        var idx = getTimeRowIndex(row, table);
        var slot = idx + 1;
        var doc = parentDoc() || (row ? row.ownerDocument : null);
        var typVal = normalizeAstroTypValue(typ, slot);
        var offVal = normalizeAstroOffsetValue(offset);
        markActiveUserChange(row);
        markTab2SchaltzeitNativeFromRow(row, table, { astroTyp: typVal, astroOffset: offVal });
        publishTab2AstroReactField(doc, slot, typVal, offVal);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, schaltzeitAstroTypStateId(slot), typVal, function () {});
            setStateViaAdmin(socket, schaltzeitAstroOffsetStateId(slot), offVal, function () {});
        });
    }

    function pushTimeAstroTypState(row, table, typ) {
        var idx = getTimeRowIndex(row, table);
        var cell = getAstroCell(row, table);
        var panel = cell ? cell.querySelector('[data-bw-astro-panel="1"]') : null;
        var offInit = panel ? panel.getAttribute('data-bw-astro-offset-val') : 0;
        pushTimeAstroSettingsState(row, table, typ, offInit);
    }

    function pushTimeAstroOffsetState(row, table, offset) {
        var idx = getTimeRowIndex(row, table);
        var slot = idx + 1;
        var cell = getAstroCell(row, table);
        var panel = cell ? cell.querySelector('[data-bw-astro-panel="1"]') : null;
        var typInit = panel ? panel.getAttribute('data-bw-astro-typ-val') : defaultAstroTypForSlot(slot);
        pushTimeAstroSettingsState(row, table, typInit, offset);
    }

    function wireTab2AstroPanelControls(panel, row, table, doc) {
        if (!panel || panel.getAttribute('data-bw-astro-wired') === '1') {
            return;
        }
        panel.setAttribute('data-bw-astro-wired', '1');
        var openSettings = function (e) {
            if (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
            openTab2AstroSettingsForRow(row, table);
        };
        var settingsBtn = panel.querySelector('[data-bw-astro-settings-btn="1"]');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', openSettings, true);
            wireActionPressAnimation(settingsBtn);
        }
    }

    function refreshTab2AstroPanel(cell, row, table, socket, force) {
        if (!cell || !row || !table || !socket) {
            return;
        }
        var panel = cell.querySelector('[data-bw-astro-panel="1"]');
        if (!panel) {
            return;
        }
        if (!isTab2AstroEinActive(row, table)) {
            syncTab2AstroPanelVisibility(row, table);
            return;
        }
        if (isTab2AstroPanelBusy()) {
            return;
        }
        if (panel.getAttribute('data-bw-astro-refreshing') === '1' && !force) {
            return;
        }
        panel.setAttribute('data-bw-astro-refreshing', '1');
        var slot = schaltzeitSlotForRowIndex(getTimeRowIndex(row, table));
        var pending = 2;
        var typVal = defaultAstroTypForSlot(slot);
        var offVal = 0;
        var hadError = false;
        function doneOne() {
            pending -= 1;
            if (pending > 0) {
                return;
            }
            applyTab2AstroPanelValues(panel, slot, typVal, offVal);
            panel.removeAttribute('data-bw-astro-refreshing');
            if (!hadError) {
                panel.setAttribute('data-bw-astro-dp-synced', '1');
                publishTab2AstroReactField(panel.ownerDocument || parentDoc(), slot, typVal, offVal);
            } else {
                panel.removeAttribute('data-bw-astro-dp-synced');
            }
        }
        getStateViaAdmin(socket, schaltzeitAstroTypStateId(slot), function (err, st) {
            if (err) {
                hadError = true;
            } else {
                typVal = normalizeAstroTypValue(st && st.val, slot);
            }
            doneOne();
        });
        getStateViaAdmin(socket, schaltzeitAstroOffsetStateId(slot), function (err, st) {
            if (err) {
                hadError = true;
            } else if (st && Object.prototype.hasOwnProperty.call(st, 'val')) {
                offVal = normalizeAstroOffsetValue(st.val);
            }
            doneOne();
        });
    }

    function refreshTab2AstroPanelForRow(row, table, doc, force) {
        var cell = getAstroCell(row, table);
        if (!cell) {
            return;
        }
        getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
            if (!err && socket) {
                refreshTab2AstroPanel(cell, row, table, socket, !!force);
            }
        });
    }

    function refreshAllTab2AstroPanels(doc, force) {
        if (!doc) {
            return;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            doc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
                getVentilDataRows(table).forEach(function (row) {
                    var cell = getAstroCell(row, table);
                    if (cell) {
                        refreshTab2AstroPanel(cell, row, table, socket, !!force);
                    }
                });
            });
        });
    }

    function invalidateTab2AstroDpSync(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('[data-bw-astro-panel="1"]').forEach(function (panel) {
            panel.removeAttribute('data-bw-astro-dp-synced');
            panel.removeAttribute('data-bw-astro-refreshing');
        });
    }

    var bwTab2AstroCoords = null;
    var bwTab2AstroCoordsPending = false;
    var BW_ASTRO_ZEIT_GREEN = '#81c784';

    function tab2SunTimes(date, lat, lon) {
        var PI = Math.PI;
        var rad = PI / 180;
        var dayMs = 86400000;
        var J1970 = 2440588;
        var J2000 = 2451545;
        var J0 = 0.0009;
        var e = rad * 23.4397;
        var angles = [
            [-0.833, 'sunrise', 'sunset'],
            [-0.833, 'sunriseEnd', 'sunsetStart'],
            [-6, 'dawn', 'dusk'],
            [-18, 'nightEnd', 'night'],
            [6, 'goldenHourEnd', 'goldenHour']
        ];
        function toDays(d) {
            return d.valueOf() / dayMs - 0.5 + J1970 - J2000;
        }
        function declination(l) {
            return Math.asin(Math.sin(0) * Math.cos(e) + Math.cos(0) * Math.sin(e) * Math.sin(l));
        }
        function solarMeanAnomaly(d) {
            return rad * (357.5291 + 0.98560028 * d);
        }
        function eclipticLongitude(M) {
            var C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
            return M + C + rad * 102.9372 + PI;
        }
        function solarTransitJ(ds, M, L) {
            return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
        }
        function hourAngle(h, phi, dec) {
            var x = (Math.sin(h) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
            if (x < -1 || x > 1) {
                return NaN;
            }
            return Math.acos(x);
        }
        function fromJulian(j) {
            return new Date((j + 0.5 - J1970) * dayMs);
        }
        var lw = rad * -lon;
        var phi = rad * lat;
        var d = toDays(date);
        var n = Math.round(d - J0 - lw / (2 * PI));
        var ds = J0 + lw / (2 * PI) + n;
        var M = solarMeanAnomaly(ds);
        var L = eclipticLongitude(M);
        var dec = declination(L);
        var Jnoon = solarTransitJ(ds, M, L);
        var result = { solarNoon: fromJulian(Jnoon) };
        angles.forEach(function (rowAng) {
            var w = hourAngle(rowAng[0] * rad, phi, dec);
            if (isNaN(w)) {
                return;
            }
            var a = J0 + (w + lw) / (2 * PI) + n;
            var Jset = solarTransitJ(a, M, L);
            var Jrise = Jnoon - (Jset - Jnoon);
            result[rowAng[1]] = fromJulian(Jrise);
            result[rowAng[2]] = fromJulian(Jset);
        });
        return result;
    }

    function tab2NextAstroDate(typ, offsetMin, lat, lon) {
        var now = new Date();
        var i;
        for (i = 0; i < 4; i += 1) {
            var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12, 0, 0, 0);
            var times = tab2SunTimes(day, lat, lon);
            var basis = times[typ];
            if (!basis || isNaN(basis.getTime())) {
                continue;
            }
            var start = new Date(basis.getTime() + offsetMin * 60000);
            if (start.getTime() > now.getTime()) {
                return start;
            }
        }
        return null;
    }

    function tab2FormatHm(when) {
        if (!when || isNaN(when.getTime())) {
            return '';
        }
        var h = when.getHours();
        var m = when.getMinutes();
        return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }

    function loadTab2AstroCoords(doc) {
        if (bwTab2AstroCoords || bwTab2AstroCoordsPending) {
            return;
        }
        bwTab2AstroCoordsPending = true;
        getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
            if (err || !socket) {
                bwTab2AstroCoordsPending = false;
                return;
            }
            getObjectViaAdmin(socket, 'system.adapter.javascript.0', function (eJs, jsObj) {
                getObjectViaAdmin(socket, 'system.config', function (eSys, sysObj) {
                    bwTab2AstroCoordsPending = false;
                    var js = jsObj && jsObj.native ? jsObj.native : null;
                    var sys = sysObj && sysObj.common ? sysObj.common : null;
                    function num(raw) {
                        if (raw === null || raw === undefined || raw === '') {
                            return NaN;
                        }
                        return parseFloat(String(raw).replace(',', '.'));
                    }
                    var lat = js ? num(js.latitude) : NaN;
                    var lon = js ? num(js.longitude) : NaN;
                    if (!isFinite(lat) || !isFinite(lon)) {
                        lat = sys ? num(sys.latitude) : NaN;
                        lon = sys ? num(sys.longitude) : NaN;
                    }
                    if (!isFinite(lat) || !isFinite(lon)) {
                        return;
                    }
                    bwTab2AstroCoords = { lat: lat, lon: lon };
                    var host = doc || parentDoc();
                    if (!host) {
                        return;
                    }
                    host.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
                        getVentilDataRows(table).forEach(function (row) {
                            syncTab2AstroZeitBadge(row, table);
                        });
                    });
                });
            });
        });
    }

    function styleTab2AstroZeitBadge(badge) {
        badge.style.setProperty('position', 'absolute', 'important');
        badge.style.setProperty('left', '0', 'important');
        badge.style.setProperty('right', '0', 'important');
        badge.style.setProperty('top', '0', 'important');
        badge.style.setProperty('bottom', '0', 'important');
        badge.style.setProperty('display', 'flex', 'important');
        badge.style.setProperty('flex-direction', 'column', 'important');
        badge.style.setProperty('justify-content', 'center', 'important');
        badge.style.setProperty('align-items', 'flex-start', 'important');
        badge.style.setProperty('padding', '0 ' + BW_TAB_COL_PAD_R + 'px 0 ' + BW_TAB_COL_PAD_L + 'px', 'important');
        badge.style.setProperty('box-sizing', 'border-box', 'important');
        badge.style.setProperty('pointer-events', 'none', 'important');
        badge.style.setProperty('z-index', '4', 'important');
        badge.style.setProperty('background', 'transparent', 'important');
        var label = badge.querySelector('[data-bw-astro-zeit-label="1"]');
        var hm = badge.querySelector('[data-bw-astro-zeit-hm="1"]');
        if (label) {
            label.style.setProperty('display', 'none', 'important');
            label.style.setProperty('font-size', '10px', 'important');
            label.style.setProperty('line-height', '1.1', 'important');
            label.style.setProperty('font-weight', '600', 'important');
            label.style.setProperty('color', BW_ASTRO_ZEIT_GREEN, 'important');
            label.style.setProperty('white-space', 'nowrap', 'important');
        }
        if (hm) {
            hm.style.setProperty('display', 'block', 'important');
            hm.style.setProperty('font-size', '16px', 'important');
            hm.style.setProperty('line-height', '1.15', 'important');
            hm.style.setProperty('font-weight', '700', 'important');
            hm.style.setProperty('color', BW_ASTRO_ZEIT_GREEN, 'important');
            hm.style.setProperty('font-variant-numeric', 'tabular-nums', 'important');
            hm.style.setProperty('white-space', 'nowrap', 'important');
        }
    }

    function setTab2ZeitPickerHidden(cell, hidden) {
        if (!cell) {
            return;
        }
        cell.querySelectorAll('.MuiFormControl-root, .MuiInputBase-root, input, textarea, [data-bw-zeit-clock-wrap="1"], [data-bw-zeit-clock-btn="1"], .MuiInputAdornment-root').forEach(function (el) {
            if (el.closest('[data-bw-astro-zeit="1"]')) {
                return;
            }
            if (hidden) {
                el.style.setProperty('visibility', 'hidden', 'important');
                el.style.setProperty('pointer-events', 'none', 'important');
            } else {
                el.style.removeProperty('visibility');
                el.style.removeProperty('pointer-events');
            }
        });
    }

    function syncTab2AstroZeitBadge(row, table) {
        if (!row || !table || !isTab2VentilTable(table)) {
            return;
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell) {
            return;
        }
        cell.style.setProperty('position', 'relative', 'important');
        var on = isTab2AstroEinActive(row, table);
        var badge = cell.querySelector('[data-bw-astro-zeit="1"]');
        if (!on) {
            if (badge) {
                badge.style.setProperty('display', 'none', 'important');
            }
            cell.removeAttribute('data-bw-astro-zeit-on');
            setTab2ZeitPickerHidden(cell, false);
            return;
        }
        if (!badge) {
            badge = cell.ownerDocument.createElement('div');
            badge.setAttribute('data-bw-astro-zeit', '1');
            badge.setAttribute('title', 'Nächste Zeitschalt');
            var hm = cell.ownerDocument.createElement('span');
            hm.setAttribute('data-bw-astro-zeit-hm', '1');
            hm.textContent = '\u2014';
            badge.appendChild(hm);
            cell.appendChild(badge);
        }
        styleTab2AstroZeitBadge(badge);
        badge.style.setProperty('display', 'flex', 'important');
        cell.setAttribute('data-bw-astro-zeit-on', '1');
        setTab2ZeitPickerHidden(cell, true);
        var hmEl = badge.querySelector('[data-bw-astro-zeit-hm="1"]');
        var astroCell = getAstroCell(row, table);
        var panel = astroCell ? astroCell.querySelector('[data-bw-astro-panel="1"]') : null;
        var slot = schaltzeitSlotForRowIndex(getTimeRowIndex(row, table));
        var typ = panel ? panel.getAttribute('data-bw-astro-typ-val') : defaultAstroTypForSlot(slot);
        var offset = panel ? panel.getAttribute('data-bw-astro-offset-val') : 0;
        typ = normalizeAstroTypValue(typ, slot);
        offset = normalizeAstroOffsetValue(offset);
        if (!bwTab2AstroCoords) {
            if (hmEl) {
                hmEl.textContent = '\u2026';
            }
            loadTab2AstroCoords(cell.ownerDocument || parentDoc());
            return;
        }
        var when = tab2NextAstroDate(typ, offset, bwTab2AstroCoords.lat, bwTab2AstroCoords.lon);
        var text = tab2FormatHm(when);
        if (hmEl) {
            hmEl.textContent = text || '\u2014';
        }
        badge.setAttribute('title', text ? ('Nächste Zeitschalt ' + text) : 'Nächste Zeitschalt');
    }

    function syncTab2AstroPanelVisibility(row, table) {
        var astroCell = getAstroCell(row, table);
        if (!astroCell) {
            return;
        }
        var panel = astroCell.querySelector('[data-bw-astro-panel="1"]');
        var idle = astroCell.querySelector('[data-bw-astro-idle="1"]');
        var on = isTab2AstroEinActive(row, table);
        if (panel) {
            panel.style.setProperty('display', on ? 'inline-flex' : 'none', 'important');
            panel.style.setProperty('visibility', on ? 'visible' : 'hidden', 'important');
            panel.style.setProperty('opacity', on ? '1' : '0', 'important');
            panel.style.setProperty('pointer-events', on ? 'auto' : 'none', 'important');
        }
        if (idle) {
            idle.style.setProperty('display', on ? 'none' : 'inline', 'important');
        }
        if (on && panel) {
            var summary = panel.querySelector('[data-bw-astro-summary="1"]');
            if (summary) {
                var doc = astroCell.ownerDocument;
                var win = doc && doc.defaultView;
                if (win && win.requestAnimationFrame) {
                    win.requestAnimationFrame(function () {
                        fitTab2AstroSummaryFontSize(summary);
                    });
                } else {
                    fitTab2AstroSummaryFontSize(summary);
                }
            }
        }
    }

    function ensureTab2AstroPanel(cell, row, table, doc) {
        if (!cell || !row || !table) {
            return;
        }
        var hostDoc = doc || cell.ownerDocument || parentDoc();
        var slot = schaltzeitSlotForRowIndex(getTimeRowIndex(row, table));
        var slotStr = String(slot);
        var panel = cell.querySelector('[data-bw-astro-panel="1"]');
        var created = false;
        if (panel && !panel.querySelector('[data-bw-astro-summary="1"]')) {
            while (panel.firstChild) {
                panel.removeChild(panel.firstChild);
            }
            panel.removeAttribute('data-bw-astro-wired');
        }
        if (!panel) {
            created = true;
            panel = cell.ownerDocument.createElement('div');
            panel.setAttribute('data-bw-astro-panel', '1');
            cell.appendChild(panel);
        }
        if (!panel.querySelector('[data-bw-astro-summary="1"]')) {
            created = true;
            var summaryBtn = cell.ownerDocument.createElement('button');
            summaryBtn.type = 'button';
            summaryBtn.setAttribute('data-bw-astro-summary', '1');
            summaryBtn.textContent = '\u2013';
            prepareTab2AstroSummaryButton(summaryBtn);
            var settingsBtn = cell.ownerDocument.createElement('button');
            settingsBtn.type = 'button';
            settingsBtn.setAttribute('data-bw-astro-settings-btn', '1');
            settingsBtn.setAttribute('aria-label', 'Astro-Einstellungen');
            panel.appendChild(summaryBtn);
            panel.appendChild(settingsBtn);
        } else {
            var existingSummary = panel.querySelector('[data-bw-astro-summary="1"]');
            if (existingSummary && existingSummary.tagName !== 'BUTTON') {
                var summaryBtn = cell.ownerDocument.createElement('button');
                summaryBtn.type = 'button';
                summaryBtn.setAttribute('data-bw-astro-summary', '1');
                summaryBtn.textContent = existingSummary.textContent || '\u2013';
                prepareTab2AstroSummaryButton(summaryBtn);
                existingSummary.parentNode.replaceChild(summaryBtn, existingSummary);
                panel.removeAttribute('data-bw-astro-wired');
            } else {
                prepareTab2AstroSummaryButton(existingSummary);
            }
        }
        var settingsBtnIcon = panel.querySelector('[data-bw-astro-settings-btn="1"]');
        if (settingsBtnIcon) {
            setTab2AstroSettingsIcon(settingsBtnIcon);
        }
        var idle = cell.querySelector('[data-bw-astro-idle="1"]');
        if (!idle) {
            idle = cell.ownerDocument.createElement('span');
            idle.setAttribute('data-bw-astro-idle', '1');
            idle.textContent = '–';
            cell.appendChild(idle);
        }
        var prevSlot = panel.getAttribute('data-bw-astro-slot');
        var ready = panel.getAttribute('data-bw-astro-ready') === '1';
        panel.setAttribute('data-bw-astro-slot', slotStr);
        hideTab2AstroNative(cell);
        wireTab2AstroPanelControls(panel, row, table, hostDoc);
        syncTab2AstroPanelVisibility(row, table);
        if (ready && prevSlot === slotStr) {
            if (isTab2AstroEinActive(row, table) &&
                panel.getAttribute('data-bw-astro-dp-synced') !== '1' &&
                !isTab2AstroPanelBusy()) {
                refreshTab2AstroPanelForRow(row, table, hostDoc, false);
            }
            return;
        }
        if (ready && prevSlot !== slotStr) {
            panel.removeAttribute('data-bw-astro-dp-synced');
        }
        if (created) {
            applyTab2AstroPanelValues(panel, slot, defaultAstroTypForSlot(slot), 0);
        }
        panel.setAttribute('data-bw-astro-ready', '1');
        if (isTab2AstroEinActive(row, table) &&
            panel.getAttribute('data-bw-astro-dp-synced') !== '1' &&
            !isTab2AstroPanelBusy()) {
            refreshTab2AstroPanelForRow(row, table, hostDoc, false);
        }
    }

    function applyTab2AstroCells(table, doc) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getAstroCell(row, table);
            if (!cell) {
                return;
            }
            ensureTab2AstroPanel(cell, row, table, doc);
            syncTab2AstroPanelVisibility(row, table);
        });
        fitAllTab2AstroSummaryFonts(doc || parentDoc());
    }

    function hideTab2WochentagNative(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-wochentag-cell', '1');
        cell.querySelectorAll(':scope > *').forEach(function (child) {
            if (child.getAttribute('data-bw-wochentag-picker') === '1' ||
                child.querySelector('[data-bw-wochentag-picker="1"]')) {
                return;
            }
            child.style.setProperty('display', 'none', 'important');
            child.style.setProperty('visibility', 'hidden', 'important');
            child.style.setProperty('width', '0', 'important');
            child.style.setProperty('height', '0', 'important');
            child.style.setProperty('overflow', 'hidden', 'important');
            child.style.setProperty('pointer-events', 'none', 'important');
            child.style.setProperty('opacity', '0', 'important');
            child.style.setProperty('margin', '0', 'important');
            child.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('.MuiInputBase-root, input, textarea, .MuiInputAdornment-root, [data-bw-dots-wrap="1"], .MuiButton-root, .MuiIconButton-root').forEach(function (el) {
            if (el.closest('[data-bw-wochentag-picker="1"]')) {
                return;
            }
            if (el.closest('[data-bw-role]') || el.closest('[data-bw-active-toggle="1"]')) {
                return;
            }
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('width', '0', 'important');
            el.style.setProperty('height', '0', 'important');
            el.style.setProperty('overflow', 'hidden', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
            el.style.setProperty('opacity', '0', 'important');
        });
    }

    function showTab2WochentagPicker(picker) {
        if (!picker) {
            return;
        }
        picker.style.setProperty('display', 'inline-flex', 'important');
        picker.style.setProperty('visibility', 'visible', 'important');
        picker.style.setProperty('opacity', '1', 'important');
        picker.style.setProperty('width', BW_WOCHENTAG_PICKER_W + 'px', 'important');
        picker.style.setProperty('min-width', BW_WOCHENTAG_PICKER_W + 'px', 'important');
        picker.style.setProperty('height', BTN_SIZE + 'px', 'important');
        picker.style.setProperty('align-items', 'center', 'important');
        picker.style.setProperty('gap', BW_WOCHENTAG_GAP + 'px', 'important');
        picker.style.setProperty('position', 'relative', 'important');
        picker.style.setProperty('z-index', '2', 'important');
        picker.style.setProperty('pointer-events', 'auto', 'important');
    }

    function wochentagButtonWrap(btn) {
        return btn ? btn.closest('[data-bw-wochentag-wrap="1"]') : null;
    }

    function ensureWochentagButtonWrapped(btn) {
        if (!btn) {
            return null;
        }
        var wrap = wochentagButtonWrap(btn);
        if (!wrap && btn.parentNode) {
            wrap = btn.ownerDocument.createElement('span');
            wrap.setAttribute('data-bw-wochentag-wrap', '1');
            btn.parentNode.insertBefore(wrap, btn);
            wrap.appendChild(btn);
        }
        btn.setAttribute('data-bw-wochentag-inner', '1');
        btn.classList.add('bw-wochentag-btn', 'bw-action-btn', 'bw-action-inner');
        styleActionButton(btn, true);
        if (!wrap) {
            return null;
        }
        wrap.style.setProperty('width', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('height', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('min-width', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('max-width', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('min-height', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('flex', '0 0 ' + BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('display', 'inline-flex', 'important');
        wrap.style.setProperty('align-items', 'center', 'important');
        wrap.style.setProperty('justify-content', 'center', 'important');
        wrap.style.setProperty('box-sizing', 'border-box', 'important');
        wrap.style.setProperty('overflow', 'visible', 'important');
        ensurePressable3D(wrap);
        return wrap;
    }

    var bwZeitAnalogOpen = false;
    var bwAstroSettingsOpen = false;

    function collectModalHostDocs(hostDoc) {
        var docs = [];
        var seen = {};
        function addDoc(d) {
            if (!d || !d.body || seen[d]) {
                return;
            }
            seen[d] = true;
            docs.push(d);
            var frames;
            try {
                frames = d.querySelectorAll('iframe');
            } catch (eFrames) {
                return;
            }
            var fi;
            for (fi = 0; fi < frames.length; fi += 1) {
                try {
                    if (frames[fi].contentDocument) {
                        addDoc(frames[fi].contentDocument);
                    }
                } catch (eFrame) {}
            }
        }
        addDoc(hostDoc);
        addDoc(resolvePickerDocument(hostDoc));
        addDoc(parentDoc());
        try {
            if (window.top && window.top.document) {
                addDoc(window.top.document);
            }
        } catch (eTop) {}
        return docs;
    }

    function closeTab2AstroSettingsModal(hostDoc) {
        collectModalHostDocs(hostDoc).forEach(function (doc) {
            doc.querySelectorAll('#bw-astro-settings-backdrop,[data-bw-astro-settings="1"]').forEach(function (backdrop) {
                if (typeof backdrop._bwMessageCleanup === 'function') {
                    backdrop._bwMessageCleanup();
                }
                backdrop.remove();
            });
        });
        bwAstroSettingsOpen = false;
    }

    function showTab2AstroSettingsModal(hostDoc, initialTyp, initialOffset, callback) {
        closeTab2AstroSettingsModal(hostDoc);
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (!pickerDoc || !pickerDoc.body) {
            return;
        }
        bwAstroSettingsOpen = true;

        var finished = false;
        var typInit = normalizeAstroTypValue(initialTyp, 1);
        var offInit = normalizeAstroOffsetValue(initialOffset);

        function finish(action, payload) {
            if (finished) {
                return;
            }
            finished = true;
            closeTab2AstroSettingsModal(hostDoc);
            if (typeof callback === 'function') {
                callback(payload, action);
            }
        }

        var backdrop = pickerDoc.createElement('div');
        backdrop.id = 'bw-astro-settings-backdrop';
        backdrop.setAttribute('data-bw-astro-settings', '1');
        backdrop.innerHTML =
            '<div class="bw-astro-settings-modal">' +
            '<iframe title="Astro-Einstellungen" src="' + TAB2_ASTRO_SETTINGS_URL +
            '&typ=' + encodeURIComponent(typInit) +
            '&offset=' + encodeURIComponent(String(offInit)) + '"></iframe>' +
            '</div>';
        pickerDoc.body.appendChild(backdrop);

        function onMessage(e) {
            if (!e || !e.data || e.data.source !== 'bw-tab2-astro-settings') {
                return;
            }
            if (e.data.type === 'ok') {
                var p = e.data.payload || {};
                finish('ok', {
                    typ: normalizeAstroTypValue(p.typ, 1),
                    offset: normalizeAstroOffsetValue(p.offset)
                });
            } else if (e.data.type === 'cancel') {
                finish('cancel', null);
            }
        }

        var views = [];
        if (pickerDoc.defaultView) {
            pickerDoc.defaultView.addEventListener('message', onMessage);
            views.push(pickerDoc.defaultView);
        }
        if (window.addEventListener) {
            window.addEventListener('message', onMessage);
            views.push(window);
        }
        backdrop._bwMessageCleanup = function () {
            views.forEach(function (vw) {
                try {
                    vw.removeEventListener('message', onMessage);
                } catch (eMsg) {}
            });
        };

        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) {
                finish('cancel', null);
            }
        });
        pickerDoc.addEventListener('keydown', function onKey(e) {
            if (e.key === 'Escape') {
                pickerDoc.removeEventListener('keydown', onKey, true);
                finish('cancel', null);
            }
        }, true);
    }

    function openTab2AstroSettingsForRow(row, table) {
        if (!row || !table) {
            return;
        }
        if (!isTab2AstroEinActive(row, table)) {
            return;
        }
        var cell = getAstroCell(row, table);
        if (!cell) {
            return;
        }
        var panel = cell.querySelector('[data-bw-astro-panel="1"]');
        if (!panel) {
            return;
        }
        var slot = schaltzeitSlotForRowIndex(getTimeRowIndex(row, table));
        var typInit = panel.getAttribute('data-bw-astro-typ-val') || defaultAstroTypForSlot(slot);
        var offInit = panel.getAttribute('data-bw-astro-offset-val');
        if (offInit == null || offInit === '') {
            offInit = 0;
        }
        var modalDoc = parentDoc() || cell.ownerDocument;
        showTab2AstroSettingsModal(modalDoc, typInit, offInit, function (payload, action) {
            if (action !== 'ok' || !payload) {
                return;
            }
            applyTab2AstroPanelValues(panel, slot, payload.typ, payload.offset);
            pushTimeAstroSettingsState(row, table, payload.typ, payload.offset);
        });
    }

    function closeTab2AnalogClockModal(hostDoc) {
        var docs = [];
        if (hostDoc) {
            docs.push(hostDoc);
        }
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (pickerDoc && docs.indexOf(pickerDoc) < 0) {
            docs.push(pickerDoc);
        }
        docs.forEach(function (doc) {
            var backdrop = doc.getElementById('bw-zeit-analog-backdrop');
            if (!backdrop) {
                return;
            }
            if (typeof backdrop._bwMessageCleanup === 'function') {
                backdrop._bwMessageCleanup();
            }
            backdrop.remove();
        });
        bwZeitAnalogOpen = false;
    }

    function showTab2AnalogClockModal(hostDoc, initialValue, callback, keepRaw) {
        if (bwZeitAnalogOpen) {
            return;
        }
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (!pickerDoc || !pickerDoc.body) {
            return;
        }
        closeTab2AnalogClockModal(hostDoc);
        bwZeitAnalogOpen = true;

        var finished = false;
        var initial = keepRaw ? nachtruheNorm(initialValue, '22:00') : normalizeTab2ZeitValue(initialValue, 0);

        function finish(action, value) {
            if (finished) {
                return;
            }
            finished = true;
            closeTab2AnalogClockModal(hostDoc);
            if (typeof callback === 'function') {
                callback(value, action);
            }
        }

        var backdrop = pickerDoc.createElement('div');
        backdrop.id = 'bw-zeit-analog-backdrop';
        backdrop.setAttribute('data-bw-zeit-analog', '1');
        backdrop.innerHTML =
            '<div class="bw-zeit-analog-modal">' +
            '<iframe title="Schaltzeit Zeitauswahl" src="' + TAB2_ANALOG_CLOCK_URL +
            '&value=' + encodeURIComponent(initial || '') + '"></iframe>' +
            '</div>';
        pickerDoc.body.appendChild(backdrop);

        function onMessage(e) {
            if (!e || !e.data || e.data.source !== 'bw-tab2-analog-clock') {
                return;
            }
            if (e.data.type === 'ok') {
                finish('ok', e.data.value != null ? String(e.data.value) : '');
            } else if (e.data.type === 'cancel') {
                finish('cancel', null);
            }
        }

        var views = [];
        if (pickerDoc.defaultView) {
            pickerDoc.defaultView.addEventListener('message', onMessage);
            views.push(pickerDoc.defaultView);
        }
        if (window.addEventListener) {
            window.addEventListener('message', onMessage);
            views.push(window);
        }
        backdrop._bwMessageCleanup = function () {
            views.forEach(function (vw) {
                try {
                    vw.removeEventListener('message', onMessage);
                } catch (eMsg) {}
            });
        };

        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) {
                finish('cancel', null);
            }
        });
        pickerDoc.addEventListener('keydown', function onKey(e) {
            if (e.key === 'Escape') {
                pickerDoc.removeEventListener('keydown', onKey, true);
                finish('cancel', null);
            }
        }, true);
    }

    function openTab2AnalogClockForRow(row, table, rowIndex) {
        if (!row || !table) {
            return;
        }
        if (bwZeitAnalogOpen) {
            var hostDoc = parentDoc() || (row.ownerDocument || document);
            if (!hostDoc.getElementById('bw-zeit-analog-backdrop')) {
                bwZeitAnalogOpen = false;
            } else {
                return;
            }
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell) {
            return;
        }
        var input = cell.querySelector('input, .MuiInputBase-input');
        if (!input) {
            return;
        }
        var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
        var initial = String(el.value || '').trim();
        var modalDoc = parentDoc() || el.ownerDocument;
        showTab2AnalogClockModal(modalDoc, initial, function (value, action) {
            if (action !== 'ok') {
                return;
            }
            var zVal = normalizeTab2ZeitValue(value, rowIndex >= 0 ? rowIndex : 0, false);
            var stored = isTab2ZeitEmptyValue(zVal) ? '' : zVal;
            var wroteField = updateTab2ReactRows(el, rowIndex >= 0 ? rowIndex : 0, { zeit: stored });
            if (!wroteField) {
                wroteField = invokeTab2ConfigField(el, stored);
            }
            try {
                var descZeit = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
                if (descZeit && descZeit.set) {
                    descZeit.set.call(el, stored);
                } else {
                    el.value = stored;
                }
            } catch (eZeitSet) {
                el.value = stored;
            }
            paintTab2ZeitValueColor(el, stored);
            applyTab2ZeitRowHint(row, table, rowIndex >= 0 ? rowIndex : 0);
            commitTab2ZeitFromRow(row, table, { force: true, skipNative: wroteField });
        });
    }

    function hideTab2ZeitPersistentHelp(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        var needle = 'HH:MM eintippen';
        var roots = [table];
        var panel = table.closest('[role="tabpanel"]');
        if (panel && roots.indexOf(panel) < 0) {
            roots.push(panel);
        }
        roots.forEach(function (root) {
            root.querySelectorAll('.MuiFormHelperText-root, .MuiTypography-caption, .MuiTypography-body2, p, span, div').forEach(function (el) {
                if (el.getAttribute('data-bw-zeit-help-suppressed') === '1') {
                    return;
                }
                if (el.closest('#' + TIP_LAYER_ID)) {
                    return;
                }
                var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (txt !== needle && txt.indexOf('digitale Zeitauswahl') < 0 && txt.indexOf('analoge Wahluhr') < 0) {
                    return;
                }
                if (txt.length > 120) {
                    return;
                }
                el.setAttribute('data-bw-zeit-help-suppressed', '1');
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('visibility', 'hidden', 'important');
                el.style.setProperty('height', '0', 'important');
                el.style.setProperty('overflow', 'hidden', 'important');
                el.style.setProperty('margin', '0', 'important');
                el.style.setProperty('padding', '0', 'important');
            });
        });
        table.querySelectorAll('.MuiTableHead-root .MuiTableCell-root, .MuiTableHead-root th').forEach(function (cell) {
            var label = (cell.textContent || '').replace(/\s+/g, ' ').trim();
            if (label.indexOf('Zeit') !== 0 && label.indexOf('time') !== 0 && label !== 'Time' && label !== 'Nächste Zeitschalt' && label !== 'Next switch') {
                return;
            }
            cell.querySelectorAll('[title], [aria-label]').forEach(function (el) {
                var t = ((el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
                if (t.indexOf('hh:mm') >= 0 || t.indexOf('wahluhr') >= 0) {
                    el.removeAttribute('title');
                    el.removeAttribute('aria-label');
                }
            });
        });
    }

    function applyTab2ZeitColumnTooltips(table, fieldTips) {
        if (!table || !isTab2VentilTable(table) || !fieldTips || !fieldTips.zeit) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            if (isAddRow(row)) {
                return;
            }
            var zeitCell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!zeitCell) {
                return;
            }
            zeitCell.setAttribute('data-bw-zeit-cell', '1');
            setTooltip(zeitCell, fieldTips.zeit, 'bottom');
            zeitCell.querySelectorAll('input, textarea, .MuiInputBase-input, .MuiInputBase-root, .MuiFormControl-root').forEach(clearTooltip);
        });
        hideTab2ZeitPersistentHelp(table);
    }

    function hideTab2ZeitCellClearButtons(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-zeit-no-clear', '1');
        cell.querySelectorAll('.MuiButton-root, .MuiIconButton-root, [data-bw-clear-eraser="1"]').forEach(function (btn) {
            if (btn.getAttribute('data-bw-zeit-clock-btn') === '1') {
                return;
            }
            if (isTextClearButton(btn) || btn.getAttribute('data-bw-clear-eraser') === '1') {
                hideTab2ZeitClearButton(btn);
            }
        });
    }

    function ensureTab2ZeitClearButtons(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        removeTab2StandaloneClockButtons(table);
        getVentilDataRows(table).forEach(function (row, rowIndex) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell) {
                return;
            }
            cell.setAttribute('data-bw-zeit-cell', '1');
            hideTab2ZeitCellClearButtons(cell);
            ensureTab2ZeitClockEndButton(row, table, rowIndex);
        });
    }

    function paintTab2ZeitValueColor(input, value) {
        if (!input) {
            return;
        }
        if (isCompleteTab2ZeitValue(value)) {
            input.style.setProperty('color', '#1976d2', 'important');
            input.style.setProperty('-webkit-text-fill-color', '#1976d2', 'important');
            input.style.setProperty('font-weight', '700', 'important');
        } else {
            input.style.removeProperty('color');
            input.style.removeProperty('-webkit-text-fill-color');
            input.style.removeProperty('font-weight');
        }
    }

    function applyTab2ZeitRowHint(row, table, rowIndex) {
        if (!row || !table || !isTab2VentilTable(table)) {
            return;
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-zeit-cell', '1');
        hideTab2ZeitCellClearButtons(cell);
        var input = cell.querySelector('input, .MuiInputBase-input');
        if (!input) {
            return;
        }
        input.setAttribute('data-bw-tab2-zeit-input', '1');
        input.setAttribute('inputmode', 'numeric');
        input.setAttribute('maxlength', '5');
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('spellcheck', 'false');
        clearTooltip(input);
        wireTab2ZeitInputCommit(input, row, table);
        if (isTab2ZeitInputFocused(input)) {
            return;
        }
        if (cell.getAttribute('data-bw-zeit-dp-synced') === '1') {
            if (rowIndex > 0) {
                input.setAttribute('placeholder', TAB2_ZEIT_HINT);
            } else {
                input.removeAttribute('placeholder');
            }
            paintTab2ZeitValueColor(input, String(input.value || '').trim());
            return;
        }
        var val = String(input.value || '').trim();
        if (isVentilLikeZeitValue(val)) {
            val = defaultSchaltzeitZeitForRowIndex(rowIndex);
            if (val) {
                setReactInputValue(input, val);
            }
        }
        input.setAttribute('placeholder', TAB2_ZEIT_HINT);
        if (!val) {
            cell.setAttribute('data-bw-zeit-empty', '1');
        } else {
            cell.removeAttribute('data-bw-zeit-empty');
        }
        paintTab2ZeitValueColor(input, val);
    }

    function refreshTab2ZeitCell(cell, row, table, socket, force, done) {
        if (!cell || !row || !table || !socket) {
            if (done) {
                done();
            }
            return;
        }
        if (isTab2ZeitCellEditing(cell)) {
            if (done) {
                done();
            }
            return;
        }
        if (cell.getAttribute('data-bw-zeit-refreshing') === '1' && !force) {
            if (done) {
                done();
            }
            return;
        }
        cell.setAttribute('data-bw-zeit-refreshing', '1');
        var idx = getTimeRowIndex(row, table);
        var slot = schaltzeitSlotForRowIndex(idx);
        var stateIds = [schaltzeitZeitStateId(slot)];
        var legacyZeitId = schaltzeitLegacyFlatId(slot, 'time');
        if (legacyZeitId && stateIds.indexOf(legacyZeitId) < 0) {
            stateIds.push(legacyZeitId);
        }
        function finishRefresh(rawVal, hadErr, stateIdUsed) {
            var rawTrim = String(rawVal != null ? rawVal : '').trim();
            if (isTab2ZeitEmptyValue(rawTrim || rawVal)) {
                rawTrim = '';
            }
            var fromDp = isCompleteTab2ZeitValue(rawTrim);
            var zVal = fromDp ? normalizeTab2ZeitValue(rawTrim, idx, false) : '';
            var input = cell.querySelector('input, .MuiInputBase-input');
            if (input && fromDp && zVal) {
                var curVal = normalizeTab2ZeitValue(readTab2ZeitCellValue(row, table), idx, false);
                var shouldApply = !!force || !tab2ZeitCellHasPendingLocalValue(cell, row, table);
                if (shouldApply && (force || curVal !== zVal)) {
                    if (force && curVal !== zVal) {
                        cell.removeAttribute('data-bw-zeit-draft');
                    }
                    row.setAttribute('data-bw-zeit-sync', '1');
                    setReactInputValue(input, zVal);
                    saveTab2ZeitDraft(cell, input, zVal);
                    cell.setAttribute('data-bw-zeit-dp-value', zVal);
                    cell.setAttribute('data-bw-zeit-dp-synced', '1');
                    cell.removeAttribute('data-bw-zeit-empty');
                    if (stateIdUsed) {
                        cell.setAttribute('data-bw-zeit-state-id', stateIdUsed);
                    }
                    markTab2SchaltzeitNativeFromRow(row, table, { zeit: zVal });
                    window.setTimeout(function () {
                        row.removeAttribute('data-bw-zeit-sync');
                    }, 0);
                }
            } else if (input && force && !fromDp && !hadErr && !isTab2ZeitCellEditing(cell)) {
                var curEmpty = normalizeTab2ZeitValue(readTab2ZeitCellValue(row, table), idx, false);
                if (curEmpty) {
                    cell.removeAttribute('data-bw-zeit-draft');
                    row.setAttribute('data-bw-zeit-sync', '1');
                    setReactInputValue(input, '');
                    saveTab2ZeitDraft(cell, input, '');
                    cell.setAttribute('data-bw-zeit-dp-value', '');
                    cell.setAttribute('data-bw-zeit-dp-synced', '1');
                    cell.setAttribute('data-bw-zeit-empty', '1');
                    cell.removeAttribute('data-bw-zeit-state-id');
                    markTab2SchaltzeitNativeFromRow(row, table, { zeit: '' });
                    window.setTimeout(function () {
                        row.removeAttribute('data-bw-zeit-sync');
                    }, 0);
                }
            } else if (!hadErr) {
                var rawDisplay = rawVal === true || rawVal === false
                    ? ''
                    : String(rawVal != null ? rawVal : '').trim();
                if (rawDisplay === tab2ZeitDpValueForEmpty()) {
                    cell.setAttribute('data-bw-zeit-dp-value', rawDisplay);
                    cell.setAttribute('data-bw-zeit-dp-synced', '1');
                    cell.setAttribute('data-bw-zeit-empty', '1');
                } else {
                    cell.removeAttribute('data-bw-zeit-dp-synced');
                    cell.removeAttribute('data-bw-zeit-dp-value');
                    cell.removeAttribute('data-bw-zeit-state-id');
                    if (!rawDisplay) {
                        cell.setAttribute('data-bw-zeit-empty', '1');
                    }
                }
            }
            cell.removeAttribute('data-bw-zeit-refreshing');
            if (done) {
                done();
            }
        }
        function tryRead(pos) {
            if (pos >= stateIds.length) {
                finishRefresh('', true);
                return;
            }
            getStateViaAdmin(socket, stateIds[pos], function (err, st) {
                var raw = !err && st && st.val != null ? st.val : '';
                var rawDisplay = raw === true || raw === false ? raw : String(raw).trim();
                var isEmptySentinel = rawDisplay === tab2ZeitDpValueForEmpty();
                var isInvalidEmpty = isTab2ZeitEmptyValue(raw) && !isEmptySentinel;
                if (isInvalidEmpty && pos + 1 < stateIds.length) {
                    tryRead(pos + 1);
                    return;
                }
                finishRefresh(raw, !!err, (isEmptySentinel || isCompleteTab2ZeitValue(rawDisplay)) ? stateIds[pos] : '');
            });
        }
        schaltzeitZeitDpExistsViaAdmin(socket, slot, function (exists) {
            if (!exists) {
                finishRefresh('', false, '');
                return;
            }
            tryRead(0);
        });
    }

    function wireTab2ZeitInputCommit(input, row, table) {
        if (!input || !row || !table) {
            return;
        }
        var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
        if (!el || el.getAttribute('data-bw-tab2-zeit-commit-wired') === '1') {
            return;
        }
        el.setAttribute('data-bw-tab2-zeit-commit-wired', '1');
        var commitTimer = null;
        function flushCommit() {
            if (commitTimer) {
                window.clearTimeout(commitTimer);
                commitTimer = null;
            }
            applyTab2ZeitAutoFormat(input);
            commitTab2ZeitFromRow(row, table);
        }
        function scheduleCommit() {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            applyTab2ZeitAutoFormat(input);
            var current = readTab2ZeitCellValue(row, table);
            if (cell) {
                saveTab2ZeitDraft(cell, input, current);
                markActiveUserChange(row);
                var idx = getTimeRowIndex(row, table);
                var commitVal = resolveTab2ZeitCommitValue(current, idx);
                var dpVal = cell.getAttribute('data-bw-zeit-dp-value') || '';
                if (!(commitVal && commitVal === dpVal && cell.getAttribute('data-bw-zeit-dp-synced') === '1')) {
                    cell.removeAttribute('data-bw-zeit-dp-synced');
                }
                if (commitVal && isCompleteTab2ZeitValue(commitVal)) {
                    markTab2SchaltzeitNativeFromRow(row, table, { zeit: commitVal });
                }
            }
            if (commitTimer) {
                window.clearTimeout(commitTimer);
            }
            commitTimer = window.setTimeout(flushCommit, 450);
        }
        el.addEventListener('focusout', function () {
            flushCommit();
        }, true);
        el.addEventListener('input', function () {
            scheduleCommit();
        }, true);
        el.addEventListener('change', function () {
            flushCommit();
        }, true);
    }

    function refreshAllTab2ZeitCells(doc, force, done) {
        if (!doc) {
            if (done) {
                done();
            }
            return;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done();
                }
                return;
            }
            var cells = [];
            doc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
                getVentilDataRows(table).forEach(function (row) {
                    var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
                    if (cell) {
                        cells.push({ cell: cell, row: row, table: table });
                    }
                });
            });
            if (!cells.length) {
                if (done) {
                    done();
                }
                return;
            }
            var pending = cells.length;
            cells.forEach(function (item) {
                refreshTab2ZeitCell(item.cell, item.row, item.table, socket, !!force, function () {
                    pending -= 1;
                    if (pending <= 0 && done) {
                        done();
                    }
                });
            });
        });
    }

    function flushPendingTab2ZeitToDp(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell || cell.getAttribute('data-bw-zeit-dp-synced') === '1') {
                return;
            }
            if (isTab2ZeitCellEditing(cell)) {
                return;
            }
            var zVal = resolveTab2ZeitCommitValue(readTab2ZeitCellValue(row, table), idx);
            if (zVal === null) {
                return;
            }
            if (isLegacyFactorySchaltzeitZeitForIndex(idx, zVal) &&
                row.getAttribute('data-bw-active-user') !== '1') {
                return;
            }
            commitTab2ZeitFromRow(row, table, { force: true });
        });
    }

    function invalidateTab2ZeitDpSync(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('[data-bw-zeit-cell="1"]').forEach(function (cell) {
            cell.removeAttribute('data-bw-zeit-dp-synced');
            cell.removeAttribute('data-bw-zeit-dp-value');
            cell.removeAttribute('data-bw-zeit-state-id');
            cell.removeAttribute('data-bw-zeit-refreshing');
            cell.removeAttribute('data-bw-zeit-draft');
        });
    }

    function clearTab2ZeitDrafts(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (cell) {
                cell.removeAttribute('data-bw-zeit-draft');
            }
            row.removeAttribute('data-bw-active-user');
        });
    }

    function resetTab2TableDpSyncFlags(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        table._bwTimeDpSyncDone = false;
        table._bwSchaltzeitDpsEnsured = false;
    }

    function handleTab2AdapterConfigReentry(doc, tables) {
        if (!doc || !tables || !tables.length) {
            return;
        }
        invalidateTab2ZeitDpSync(doc);
        invalidateTab2WochentagDpSync(doc);
        invalidateTab2AstroEinDpSync(doc);
        invalidateTab2AstroDpSync(doc);
        tables.forEach(function (table) {
            if (!isTab2VentilTable(table)) {
                return;
            }
            resetTab2TableDpSyncFlags(table);
            clearTab2ZeitDrafts(table);
            scheduleSyncTimeTableFromDp(table, doc);
            scheduleEnsureTableSchaltzeitDps(table);
        });
        refreshAllTab2ZeitCells(doc, true);
    }

    function ensureTab2ZeitRowsWired(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell) {
                return;
            }
            var input = cell.querySelector('input, .MuiInputBase-input');
            var el = getTab2ZeitInputEl(input);
            if (el && el.getAttribute('data-bw-tab2-zeit-commit-wired') === '1') {
                return;
            }
            applyTab2ZeitRowHint(row, table, idx);
        });
        ensureTab2ZeitClockButtons(table);
    }

    function applyTab2ZeitInputHints(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        var rows = getVentilDataRows(table);
        if (!rows.length) {
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            var pending = rows.length;
            function rowDone() {
                pending -= 1;
                if (pending > 0) {
                    return;
                }
                applyTab2ZeitColumnTooltips(table, TAB2_FIELD_TIPS);
                ensureTab2ZeitClockButtons(table);
                flushPendingTab2ZeitToDp(table);
            }
            rows.forEach(function (row, idx) {
                var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
                function afterRefresh() {
                    applyTab2ZeitRowHint(row, table, idx);
                    rowDone();
                }
                if (cell && socket && cell.getAttribute('data-bw-zeit-dp-synced') !== '1' &&
                    !isTab2ZeitCellEditing(cell)) {
                    refreshTab2ZeitCell(cell, row, table, socket, false, afterRefresh);
                } else {
                    afterRefresh();
                }
            });
        });
    }

    function ensureTab2ZeitInputHints(table) {
        if (!table || !isTab2VentilTable(table) || table._bwTab2ZeitHintBound) {
            return;
        }
        table._bwTab2ZeitHintBound = true;

        function zeitCellFromEvent(e) {
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return null;
            }
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell || !cell.contains(e.target)) {
                return null;
            }
            return cell;
        }

        function refreshFromEvent(e) {
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell || !cell.contains(e.target)) {
                return;
            }
            var idx = getVentilDataRows(table).indexOf(row);
            window.setTimeout(function () {
                if (isTab2ZeitCellEditing(cell)) {
                    return;
                }
                applyTab2ZeitRowHint(row, table, idx >= 0 ? idx : 0);
            }, 0);
        }

        table.addEventListener('keydown', function (e) {
            if (e.target.closest('[data-bw-zeit-clock-btn="1"]')) {
                return;
            }
            var cell = zeitCellFromEvent(e);
            if (!cell || !getTab2ZeitInputFromEvent(e, table)) {
                return;
            }
            if (isAllowedTab2ZeitControlKey(e)) {
                return;
            }
            var input = getTab2ZeitInputFromEvent(e, table);
            var el = getTab2ZeitInputEl(input);
            var k = e.key;
            if (k.length === 1 && k >= '0' && k <= '9') {
                if (el) {
                    var start = el.selectionStart == null ? String(el.value || '').length : el.selectionStart;
                    var end = el.selectionEnd == null ? start : el.selectionEnd;
                    if (!wouldAcceptTab2ZeitInput(el.value, start, end, k)) {
                        e.preventDefault();
                    }
                }
                return;
            }
            if (k === ':') {
                e.preventDefault();
                return;
            }
            e.preventDefault();
        }, true);

        table.addEventListener('paste', function (e) {
            var cell = zeitCellFromEvent(e);
            if (!cell) {
                return;
            }
            var input = getTab2ZeitInputFromEvent(e, table);
            if (!input) {
                return;
            }
            e.preventDefault();
            var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
            var paste = '';
            try {
                paste = (e.clipboardData || window.clipboardData).getData('text') || '';
            } catch (ePaste) {
                paste = '';
            }
            var start = el.selectionStart == null ? String(el.value || '').length : el.selectionStart;
            var end = el.selectionEnd == null ? start : el.selectionEnd;
            var merged = String(el.value || '').slice(0, start) + paste + String(el.value || '').slice(end);
            var formatted = formatTab2ZeitInput(merged);
            var digitsBefore = String(merged.slice(0, start)).replace(/\D/g, '').length +
                String(paste).replace(/\D/g, '').length;
            el._bwZeitFormatting = true;
            try {
                var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
                if (desc && desc.set) {
                    desc.set.call(el, formatted);
                } else {
                    el.value = formatted;
                }
                var caret = tab2ZeitCaretPos(formatted, digitsBefore);
                try {
                    el.setSelectionRange(caret, caret);
                } catch (eCaret) {}
                el.dispatchEvent(new Event('input', { bubbles: true }));
            } finally {
                el._bwZeitFormatting = false;
            }
            saveTab2ZeitDraft(cell, input, formatted);
            var pasteRow = e.target.closest('.MuiTableRow-root, tr');
            if (pasteRow && isDataRow(pasteRow)) {
                markActiveUserChange(pasteRow);
            }
            refreshFromEvent(e);
        }, true);

        table.addEventListener('input', function (e) {
            var cell = zeitCellFromEvent(e);
            if (!cell) {
                return;
            }
            var input = getTab2ZeitInputFromEvent(e, table);
            if (!input) {
                return;
            }
            var row = e.target.closest('.MuiTableRow-root, tr');
            var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
            if (el._bwZeitFormatting) {
                refreshFromEvent(e);
                return;
            }
            applyTab2ZeitAutoFormat(input);
            saveTab2ZeitDraft(cell, input, String(el.value || '').trim());
            if (row && isDataRow(row)) {
                markActiveUserChange(row);
            }
            refreshFromEvent(e);
        }, true);

        function commitZeitFromEvent(e) {
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (!cell || !cell.contains(e.target)) {
                return;
            }
            commitTab2ZeitFromRow(row, table);
        }

        table.addEventListener('change', function (e) {
            refreshFromEvent(e);
            commitZeitFromEvent(e);
        }, true);

        table.addEventListener('blur', function (e) {
            var cell = zeitCellFromEvent(e);
            if (!cell) {
                refreshFromEvent(e);
                return;
            }
            var input = getTab2ZeitInputFromEvent(e, table);
            if (input) {
                applyTab2ZeitAutoFormat(input);
            }
            refreshFromEvent(e);
            commitZeitFromEvent(e);
        }, true);

        table.addEventListener('dblclick', function (e) {
            if (bwZeitAnalogOpen || e.target.closest('[data-bw-zeit-clock-btn="1"]')) {
                return;
            }
            var input = getTab2ZeitInputFromEvent(e, table);
            if (!input) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var idx = getVentilDataRows(table).indexOf(row);
            openTab2AnalogClockForRow(row, table, idx >= 0 ? idx : 0);
        }, true);
    }

    function wochentagToneForSuffix(suffix) {
        if (suffix === BW_WOCHENTAG_FT_KEY) {
            return 'ft';
        }
        if (suffix === 'saturday' || suffix === 'sunday') {
            return 'weekend';
        }
        return 'weekday';
    }

    function wochentagActiveStyleForSuffix(suffix, hover) {
        var tone = wochentagToneForSuffix(suffix);
        if (tone === 'ft') {
            return {
                face: hover ? ACTIVE_WOCHENTAG_FT_HOVER : ACTIVE_WOCHENTAG_FT,
                text: '#000'
            };
        }
        if (tone === 'weekend') {
            return {
                face: hover ? ACTIVE_WOCHENTAG_WEEKEND_HOVER : ACTIVE_WOCHENTAG_WEEKEND,
                text: '#fff'
            };
        }
        return {
            face: hover ? ACTIVE_BLUE_HOVER : ACTIVE_BLUE,
            text: '#fff'
        };
    }

    function invalidateTab2WochentagDpSync(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('[data-bw-wochentag-picker="1"]').forEach(function (picker) {
            picker.removeAttribute('data-bw-wochentag-dp-synced');
            picker.removeAttribute('data-bw-wochentag-refreshing');
        });
    }

    function readAdminBoolState(st, fallback) {
        if (!st || !Object.prototype.hasOwnProperty.call(st, 'val')) {
            return !!fallback;
        }
        var v = st.val;
        if (v === true || v === 1 || v === '1' || v === 'true' || v === 'TRUE') {
            return true;
        }
        if (v === false || v === 0 || v === '0' || v === 'false' || v === 'FALSE') {
            return false;
        }
        return !!fallback;
    }

    function setWochentagButtonVisual(btn, on) {
        if (!btn) {
            return;
        }
        var suffix = btn.getAttribute('data-bw-wochentag') || '';
        var tone = wochentagToneForSuffix(suffix);
        var want = on ? '1' : '0';
        var wrapCheck = wochentagButtonWrap(btn);
        if (btn.getAttribute('data-bw-active') === want &&
            wrapCheck &&
            wrapCheck.getAttribute('data-bw-active') === want &&
            wrapCheck.getAttribute('data-bw-wochentag-tone') === tone) {
            return;
        }
        var wrap = ensureWochentagButtonWrapped(btn);
        btn.setAttribute('data-bw-active', want);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (wrap) {
            wrap.setAttribute('data-bw-active', want);
            wrap.setAttribute('data-bw-wochentag-tone', tone);
            if (on) {
                var activeStyle = wochentagActiveStyleForSuffix(suffix, false);
                wrap.style.setProperty('background', activeStyle.face, 'important');
                wrap.style.setProperty('background-color', activeStyle.face, 'important');
                wrap.style.setProperty('border-color', activeStyle.face, 'important');
                btn.style.setProperty('color', activeStyle.text, 'important');
            } else {
                wrap.style.setProperty('background', WOCHENTAG_OFF_FACE, 'important');
                wrap.style.setProperty('background-color', WOCHENTAG_OFF_FACE, 'important');
                wrap.style.setProperty('border', WOCHENTAG_OFF_BORDER, 'important');
                btn.style.setProperty('color', WOCHENTAG_OFF_TEXT, 'important');
                syncPressableVisual(wrap);
            }
        }
    }

    function styleWochentagButton(btn) {
        if (!btn) {
            return;
        }
        var suffix = btn.getAttribute('data-bw-wochentag') || '';
        var wrap = ensureWochentagButtonWrapped(btn);
        btn.style.setProperty('font-size', suffix === BW_WOCHENTAG_FT_KEY ? '15px' : '18px', 'important');
        btn.style.setProperty('font-weight', '700', 'important');
        btn.style.setProperty('line-height', '1', 'important');
        if (wrap) {
            wrap.setAttribute('data-bw-wochentag-tone', wochentagToneForSuffix(suffix));
            wrap.style.setProperty('width', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('height', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('min-width', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('max-width', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('min-height', BTN_SIZE + 'px', 'important');
        }
    }

    function syncWochentagSuffixForSlot(doc, slot, suffix, on) {
        if (!doc || !suffix || !slot) {
            return;
        }
        doc.querySelectorAll(
            '[data-bw-wochentag-picker="1"][data-bw-wochentag-slot="' + slot + '"] [data-bw-wochentag="' + suffix + '"]'
        ).forEach(function (btn) {
            setWochentagButtonVisual(btn, on);
        });
    }

    var BW_FEIERTAG_KEYS = ['neujahr','dreikoenige','weiberfastnacht','wfbrueckentag','rosenmontag','faschingsdienstag','aschermittwoch','valentinstag','weltfrauentag','palmsonntag','gruendonnerstag','karfreitag','ostersonntag','ostermontag','itatderbefreiung','walpurgisnacht','maifeiertag','tderbefreiung','chimmelfahrt','chbrueckentag','muttertag','kindertag','itanationalday','pfingstsonntag','pfingstmontag','siebenschlaefer','fronleichnam','flbrueckentag','suinationaltag','friedensfest','mhimmelfahrt','wkinder','michaelistag','erntedankfest','einheitstag','autnationaltag','reformationstag','allerheiligen','allerseelen','martinstag','volkstrauertag','bussbettag','totensonntag','nikolaustag','mempfaengnis','advent1','advent2','advent3','advent4','heiligabend','weihnachtstag1','weihnachtstag2','silvester'];
    var BW_FEIERTAG_ALLE = ['neujahr','karfreitag','ostermontag','maifeiertag','chimmelfahrt','pfingstmontag','einheitstag','weihnachtstag1','weihnachtstag2'];
    var BW_FEIERTAG_EXTRA = {
        BW: ['dreikoenige','fronleichnam','allerheiligen'],
        BY: ['dreikoenige','fronleichnam','mhimmelfahrt','allerheiligen'],
        BE: ['weltfrauentag','tderbefreiung'],
        BB: ['ostersonntag','pfingstsonntag','reformationstag'],
        HB: ['reformationstag'],
        HH: ['reformationstag'],
        HE: ['fronleichnam'],
        MV: ['weltfrauentag','reformationstag'],
        NI: ['reformationstag'],
        NW: ['fronleichnam','allerheiligen'],
        RP: ['fronleichnam','allerheiligen'],
        SL: ['fronleichnam','mhimmelfahrt','allerheiligen'],
        SN: ['reformationstag','bussbettag'],
        ST: ['dreikoenige','reformationstag'],
        SH: ['reformationstag'],
        TH: ['reformationstag','wkinder']
    };
    var bwFeiertagOrteCache = null;

    function feiertagKalenderStateId() {
        return BW_ADAPTER_NS + '.control.timer.holidayCalendar';
    }

    function bwQueryObjectView(socket, type, start, end, done) {
        function finish(result) {
            done(null, extractObjectViewIds(result));
        }
        if (socket && typeof socket.getObjectViewSystem === 'function') {
            try {
                var p = socket.getObjectViewSystem(type, start, end);
                if (p && typeof p.then === 'function') {
                    p.then(finish).catch(function () {
                        done(null, []);
                    });
                    return;
                }
            } catch (eView) {}
        }
        if (socket && typeof socket.emit === 'function') {
            socket.emit('getObjectView', 'system', type, { startkey: start, endkey: end }, function (a, b) {
                var result = b !== undefined && b !== null ? b : a;
                if (typeof result === 'string') {
                    done(null, []);
                    return;
                }
                finish(result);
            });
            return;
        }
        done(null, []);
    }

    function bwFindAdapterInstances(socket, adapterName, done) {
        var start = 'system.adapter.' + adapterName + '.';
        bwQueryObjectView(socket, 'instance', start, start + '\uffff', function (_err, ids) {
            var re = new RegExp('^system\\.adapter\\.' + adapterName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.\\d+$');
            var found = (ids || []).filter(function (id) {
                return re.test(id);
            }).map(function (id) {
                return id.replace(/^system\.adapter\./, '');
            });
            if (found.length) {
                done(null, found);
                return;
            }
            var pending = 4;
            var probed = [];
            for (var n = 0; n < 4; n += 1) {
                (function (nr) {
                    getObjectViaAdmin(socket, 'system.adapter.' + adapterName + '.' + nr, function (err, obj) {
                        if (!err && obj && obj.common) {
                            probed.push(adapterName + '.' + nr);
                        }
                        pending -= 1;
                        if (pending <= 0) {
                            done(null, probed);
                        }
                    });
                })(n);
            }
        });
    }

    function loadFeiertagOrte(done) {
        if (bwFeiertagOrteCache) {
            done(null, bwFeiertagOrteCache);
            return;
        }
        var url = 'feiertag-orte.json?v=1';
        try {
            url = new URL('feiertag-orte.json?v=1', window.location.href).href;
        } catch (eUrl) {}
        fetch(url).then(function (res) {
            if (!res.ok) {
                throw new Error('orte');
            }
            return res.json();
        }).then(function (data) {
            bwFeiertagOrteCache = data;
            done(null, data);
        }).catch(function () {
            done(null, null);
        });
    }

    function closeTab2FeiertagModal(hostDoc) {
        var docs = [];
        if (hostDoc) {
            docs.push(hostDoc);
        }
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (pickerDoc && docs.indexOf(pickerDoc) < 0) {
            docs.push(pickerDoc);
        }
        docs.forEach(function (doc) {
            var backdrop = doc.getElementById('bw-ft-backdrop');
            if (backdrop) {
                backdrop.remove();
            }
        });
    }

    function showTab2FeiertagModal(hostDoc, slot, callback) {
        closeTab2FeiertagModal(hostDoc);
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (!pickerDoc || !pickerDoc.body) {
            return;
        }
        var savedSource = 'feiertage';
        var savedLand = '';
        var savedCountry = 'DE';
        var savedState = '';
        var savedRegion = '';
        try {
            savedSource = window.localStorage.getItem('bw-feiertag-source') || savedSource;
            savedLand = window.localStorage.getItem('bw-feiertag-land') || '';
            savedCountry = window.localStorage.getItem('bw-feiertag-country') || 'DE';
            savedState = window.localStorage.getItem('bw-feiertag-state') || '';
            savedRegion = window.localStorage.getItem('bw-feiertag-region') || '';
        } catch (eStore) {}

        var backdrop = pickerDoc.createElement('div');
        backdrop.id = 'bw-ft-backdrop';
        backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:300000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
        var dialog = pickerDoc.createElement('div');
        dialog.style.cssText = 'background:#fff;border:' + BTN_BORDER + '!important;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.28);width:min(680px,96vw);max-height:88vh;display:flex;flex-direction:column;overflow:hidden';
        dialog.innerHTML =
            '<div style="padding:14px 18px;background:#2d6a4f;color:#fff;font-weight:600;font-size:16px">Feiertage für Schaltzeit ' + slot + '</div>' +
            '<div style="padding:14px 18px;overflow:auto;display:flex;flex-direction:column;gap:10px">' +
            '<label style="font-size:13px;font-weight:600">Quelle</label>' +
            '<select id="bw-ft-source" style="padding:8px;font-size:14px;border:1px solid #ccc;border-radius:4px">' +
            '<option value="feiertage">Deutschland – Adapter feiertage</option>' +
            '<option value="public-holidays">International – Adapter public-holidays</option>' +
            '</select>' +
            '<div id="bw-ft-hint" style="display:none;padding:10px 12px;background:#fff8e1;border:1px solid #f9a825;border-radius:4px;font-size:13px;line-height:1.4"></div>' +
            '<div id="bw-ft-de">' +
            '<label style="font-size:13px;font-weight:600">Bundesland</label>' +
            '<select id="bw-ft-land" style="width:100%;margin-top:4px;padding:8px;font-size:14px;border:1px solid #ccc;border-radius:4px"></select>' +
            '<div style="margin-top:6px;font-size:12px;color:#555">Damit gelten die gesetzlichen Feiertage dieses Bundeslandes.</div>' +
            '</div>' +
            '<div id="bw-ft-intl" style="display:none;flex-direction:column;gap:8px">' +
            '<label style="font-size:13px;font-weight:600">Land</label>' +
            '<select id="bw-ft-country" style="padding:8px;font-size:14px;border:1px solid #ccc;border-radius:4px"></select>' +
            '<label style="font-size:13px;font-weight:600">Bundesland / Staat</label>' +
            '<select id="bw-ft-state" style="padding:8px;font-size:14px;border:1px solid #ccc;border-radius:4px"></select>' +
            '<label style="font-size:13px;font-weight:600">Gebiet</label>' +
            '<select id="bw-ft-region" style="padding:8px;font-size:14px;border:1px solid #ccc;border-radius:4px"></select>' +
            '</div>' +
            '<label style="font-size:13px;font-weight:600">Nächster Feiertag</label>' +
            '<div style="display:flex;gap:8px;align-items:center">' +
            '<div id="bw-ft-next" style="flex:1;min-width:0;padding:8px 10px;font-size:14px;border:1px solid #ccc;border-radius:4px;background:#f7f7f7;color:#212121">—</div>' +
            '<button type="button" id="bw-ft-dp" title="Datenpunkt für Feiertage korrigieren" aria-label="Datenpunkt für Feiertage korrigieren" style="flex:0 0 40px;width:40px;height:36px;padding:0;border:1px solid #ccc;border-radius:4px;background:#fff;cursor:pointer;font-size:18px;letter-spacing:1px;line-height:1">...</button>' +
            '</div>' +
            '<div id="bw-ft-dp-box" style="display:none;flex-direction:column;gap:8px">' +
            '<input id="bw-ft-search" type="text" placeholder="Datenpunkt suchen, z. B. heute.boolean" style="padding:8px 10px;font-size:14px;border:1px solid #ccc;border-radius:4px">' +
            '<div id="bw-ft-list" style="min-height:120px;max-height:28vh;overflow:auto;border:1px solid #e0e0e0;border-radius:4px"></div>' +
            '</div>' +
            '<div id="bw-ft-status" style="font-size:12px;color:#555;min-height:16px"></div>' +
            '</div>' +
            '<div style="padding:12px 18px;border-top:1px solid #e0e0e0;display:flex;gap:10px;justify-content:flex-end">' +
            '<button type="button" id="bw-ft-cancel" style="padding:8px 16px;border:' + BTN_BORDER + '!important;border-radius:4px;background:#e0e0e0;cursor:pointer">Abbrechen</button>' +
            '<button type="button" id="bw-ft-ok" style="padding:8px 16px;border:' + BTN_BORDER + '!important;border-radius:4px;background:#2d6a4f;color:#fff;cursor:pointer">Übernehmen</button>' +
            '</div>';
        backdrop.appendChild(dialog);
        pickerDoc.body.appendChild(backdrop);

        var sourceEl = dialog.querySelector('#bw-ft-source');
        var hintEl = dialog.querySelector('#bw-ft-hint');
        var deBox = dialog.querySelector('#bw-ft-de');
        var intlBox = dialog.querySelector('#bw-ft-intl');
        var landEl = dialog.querySelector('#bw-ft-land');
        var countryEl = dialog.querySelector('#bw-ft-country');
        var stateEl = dialog.querySelector('#bw-ft-state');
        var regionEl = dialog.querySelector('#bw-ft-region');
        var nextEl = dialog.querySelector('#bw-ft-next');
        var dpBox = dialog.querySelector('#bw-ft-dp-box');
        var searchEl = dialog.querySelector('#bw-ft-search');
        var listEl = dialog.querySelector('#bw-ft-list');
        var statusEl = dialog.querySelector('#bw-ft-status');
        var orte = null;
        var instances = { feiertage: [], 'public-holidays': [] };
        var points = [];
        var picked = '';
        var finished = false;
        var adminSocket = null;

        function fillSelect(select, rows, placeholder, selected) {
            select.innerHTML = '';
            var empty = pickerDoc.createElement('option');
            empty.value = '';
            empty.textContent = placeholder;
            select.appendChild(empty);
            (rows || []).forEach(function (row) {
                var opt = pickerDoc.createElement('option');
                opt.value = row.id;
                opt.textContent = row.name ? (row.name + ' (' + row.id + ')') : row.id;
                select.appendChild(opt);
            });
            select.value = selected && select.querySelector('option[value="' + selected + '"]') ? selected : '';
        }

        function currentInstance() {
            var list = instances[sourceEl.value] || [];
            return list[0] || '';
        }

        function defaultPoint() {
            var inst = currentInstance();
            if (sourceEl.value === 'public-holidays') {
                return (inst || 'public-holidays.0') + '.today.isHoliday';
            }
            return (inst || 'feiertage.0') + '.heute.boolean';
        }

        function renderList() {
            var q = String(searchEl.value || '').trim().toLowerCase();
            var rows = points.filter(function (id) {
                return !q || id.toLowerCase().indexOf(q) >= 0;
            });
            var suggested = defaultPoint();
            if (rows.indexOf(suggested) < 0) {
                rows.unshift(suggested);
            }
            listEl.innerHTML = '';
            if (!picked) {
                picked = suggested;
            }
            rows.slice(0, 80).forEach(function (id) {
                var item = pickerDoc.createElement('button');
                item.type = 'button';
                item.textContent = id;
                item.style.cssText = 'display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:' +
                    (id === picked ? '#e8f5e9' : 'transparent') + ';cursor:pointer;font-size:13px;font-family:monospace';
                item.addEventListener('click', function () {
                    picked = id;
                    renderList();
                });
                listEl.appendChild(item);
            });
        }

        function showHint(text) {
            if (!text) {
                hintEl.style.display = 'none';
                hintEl.textContent = '';
                return;
            }
            hintEl.style.display = 'block';
            hintEl.textContent = text;
        }

        function sourceInstalled(source) {
            return ((instances[source] || []).length > 0);
        }

        function paintSourceOptions() {
            var current = sourceEl.value;
            var specs = [
                {
                    value: 'feiertage',
                    label: 'Deutschland – Adapter feiertage',
                    missing: 'nicht installiert – Adapter „feiertage“ installieren'
                },
                {
                    value: 'public-holidays',
                    label: 'International – Adapter public-holidays',
                    missing: 'nicht installiert – Adapter „public-holidays“ installieren'
                }
            ];
            sourceEl.innerHTML = '';
            specs.forEach(function (spec) {
                var installed = sourceInstalled(spec.value);
                var opt = pickerDoc.createElement('option');
                opt.value = spec.value;
                opt.disabled = !installed;
                opt.textContent = installed ? spec.label : (spec.label + ' (' + spec.missing + ')');
                opt.style.color = installed ? '#212121' : '#9e9e9e';
                sourceEl.appendChild(opt);
            });
            if (sourceInstalled(current)) {
                sourceEl.value = current;
            } else {
                var fallback = specs.filter(function (spec) {
                    return sourceInstalled(spec.value);
                })[0];
                sourceEl.value = fallback ? fallback.value : (current || 'feiertage');
            }
            var active = sourceInstalled(sourceEl.value);
            sourceEl.style.color = active ? '#212121' : '#9e9e9e';
            sourceEl.style.background = active ? '#fff' : '#f3f3f3';
        }

        function formatHolidayDate(raw) {
            var text = String(raw || '').trim();
            var iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (iso) {
                return iso[3] + '.' + iso[2] + '.' + iso[1];
            }
            return text;
        }

        function showNextHoliday() {
            if (!sourceInstalled(sourceEl.value)) {
                nextEl.textContent = '—';
                return;
            }
            if (!adminSocket) {
                nextEl.textContent = '…';
                return;
            }
            var inst = currentInstance();
            var dateId;
            var nameId;
            if (sourceEl.value === 'public-holidays') {
                var pub = inst || 'public-holidays.0';
                dateId = pub + '.next.date';
                nameId = pub + '.next.name';
            } else {
                var de = inst || 'feiertage.0';
                dateId = de + '.naechster.Datum';
                nameId = de + '.naechster.Name';
            }
            getStateViaAdmin(adminSocket, dateId, function (_dateErr, dateSt) {
                getStateViaAdmin(adminSocket, nameId, function (_nameErr, nameSt) {
                    var date = formatHolidayDate(dateSt && dateSt.val);
                    var name = nameSt && nameSt.val ? String(nameSt.val).trim() : '';
                    if (!date) {
                        nextEl.textContent = 'kein kommender Feiertag';
                        return;
                    }
                    nextEl.textContent = name ? (name + ' · ' + date) : date;
                });
            });
        }

        function refreshPlaces() {
            var states = orte && orte.states && orte.states[countryEl.value] ? orte.states[countryEl.value] : [];
            fillSelect(stateEl, states, states.length ? 'gesamtes Land' : 'kein Bundesland nötig', savedState);
            var regions = orte && orte.regions && orte.regions[countryEl.value + ':' + stateEl.value] ? orte.regions[countryEl.value + ':' + stateEl.value] : [];
            fillSelect(regionEl, regions, regions.length ? 'gesamtes Gebiet' : 'kein Gebiet nötig', savedRegion);
            regionEl.parentElement && (regionEl.style.display = regions.length ? '' : 'none');
            var regionLabel = regionEl.previousElementSibling;
            if (regionLabel && regionLabel.tagName === 'LABEL') {
                regionLabel.style.display = regions.length ? '' : 'none';
            }
        }

        function refreshSource() {
            paintSourceOptions();
            var international = sourceEl.value === 'public-holidays';
            var installed = sourceInstalled(sourceEl.value);
            deBox.style.display = international ? 'none' : 'block';
            intlBox.style.display = international ? 'flex' : 'none';
            deBox.style.opacity = installed || international ? '1' : '0.45';
            intlBox.style.opacity = installed || !international ? '1' : '0.45';
            if (!installed) {
                showHint(international
                    ? 'Adapter „public-holidays“ ist nicht installiert. Im Admin unter Adapter installieren und eine Instanz anlegen, damit diese Quelle funktioniert.'
                    : 'Adapter „feiertage“ ist nicht installiert. Im Admin unter Adapter installieren und eine Instanz anlegen, damit diese Quelle funktioniert.');
            } else {
                showHint('');
            }
            if (!picked) {
                picked = defaultPoint();
            }
            renderList();
            showNextHoliday();
        }

        function loadPoints(socket) {
            var prefix = sourceEl.value === 'public-holidays' ? 'public-holidays.' : 'feiertage.';
            bwQueryObjectView(socket, 'state', prefix, prefix + '\uffff', function (_err, ids) {
                points = (ids || []).filter(function (id) {
                    return id.indexOf(prefix) === 0;
                });
                renderList();
            });
        }

        sourceEl.value = savedSource === 'public-holidays' ? 'public-holidays' : 'feiertage';
        sourceEl.addEventListener('change', function () {
            picked = '';
            refreshSource();
            getAdminSocketAsync(hostDoc, function (err, socket) {
                if (!err && socket) {
                    loadPoints(socket);
                }
            });
        });
        countryEl.addEventListener('change', function () {
            savedState = '';
            savedRegion = '';
            refreshPlaces();
        });
        stateEl.addEventListener('change', function () {
            savedRegion = '';
            refreshPlaces();
        });
        searchEl.addEventListener('input', renderList);
        dialog.querySelector('#bw-ft-dp').addEventListener('click', function () {
            var open = dpBox.style.display === 'none';
            dpBox.style.display = open ? 'flex' : 'none';
            if (open) {
                searchEl.focus();
            }
        });
        dialog.querySelector('#bw-ft-cancel').addEventListener('click', function () {
            if (finished) {
                return;
            }
            finished = true;
            closeTab2FeiertagModal(hostDoc);
            if (typeof callback === 'function') {
                callback('cancel');
            }
        });
        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) {
                dialog.querySelector('#bw-ft-cancel').click();
            }
        });

        function setFeiertagKalenderState(socket, dp, done) {
            if (socket && typeof socket.emit === 'function') {
                var finished = false;
                var watchdog = window.setTimeout(function () {
                    if (finished) {
                        return;
                    }
                    finished = true;
                    done('timeout');
                }, 8000);
                socket.emit('setState', feiertagKalenderStateId(), dp, function (err) {
                    if (finished) {
                        return;
                    }
                    finished = true;
                    window.clearTimeout(watchdog);
                    done(err ? String(err) : null);
                });
                return;
            }
            setStateViaAdmin(socket, feiertagKalenderStateId(), dp, done);
        }

        function rememberFeiertagChoice(source, land) {
            try {
                window.localStorage.setItem('bw-feiertag-source', source);
                window.localStorage.setItem('bw-feiertag-land', land || '');
                window.localStorage.setItem('bw-feiertag-country', countryEl.value || '');
                window.localStorage.setItem('bw-feiertag-state', stateEl.value || '');
                window.localStorage.setItem('bw-feiertag-region', regionEl.value || '');
            } catch (eSave) {}
        }

        function applyHolidayAdapterSettings(socket, source, land) {
            var inst = currentInstance();
            if (!socket || !inst) {
                return;
            }
            getObjectViaAdmin(socket, 'system.adapter.' + inst, function (objErr, obj) {
                if (objErr || !obj) {
                    return;
                }
                obj.native = obj.native || {};
                obj.common = obj.common || {};
                obj.common.enabled = true;
                if (source === 'feiertage') {
                    var on = {};
                    BW_FEIERTAG_ALLE.forEach(function (key) { on[key] = true; });
                    (BW_FEIERTAG_EXTRA[land] || []).forEach(function (key) { on[key] = true; });
                    BW_FEIERTAG_KEYS.forEach(function (key) {
                        obj.native['enable_' + key] = !!on[key];
                    });
                } else {
                    obj.native.country = countryEl.value || '';
                    obj.native.state = stateEl.value || '';
                    obj.native.region = regionEl.value || '';
                    obj.native.typePublic = true;
                }
                setObjectViaAdmin(socket, 'system.adapter.' + inst, obj, function () {});
            });
        }

        dialog.querySelector('#bw-ft-ok').addEventListener('click', function () {
            if (finished) {
                return;
            }
            var source = sourceEl.value;
            var dp = picked || String(searchEl.value || '').trim() || defaultPoint();
            var land = landEl.value;
            if (!sourceInstalled(source)) {
                statusEl.textContent = 'Diese Quelle ist nicht installiert. Bitte den genannten Adapter installieren.';
                return;
            }
            if (source === 'feiertage' && !land) {
                statusEl.textContent = 'Bitte ein Bundesland wählen.';
                return;
            }
            if (source === 'public-holidays' && !countryEl.value) {
                statusEl.textContent = 'Bitte ein Land wählen.';
                return;
            }
            var okBtn = dialog.querySelector('#bw-ft-ok');
            okBtn.disabled = true;
            statusEl.textContent = 'Wird gespeichert …';
            getAdminSocketAsync(hostDoc, function (err, socket) {
                if (err || !socket) {
                    okBtn.disabled = false;
                    statusEl.textContent = 'Keine Verbindung zum Admin.';
                    return;
                }
                setFeiertagKalenderState(socket, dp, function (setErr) {
                    if (setErr) {
                        okBtn.disabled = false;
                        statusEl.textContent = 'Datenpunkt konnte nicht gespeichert werden.';
                        return;
                    }
                    rememberFeiertagChoice(source, land);
                    applyHolidayAdapterSettings(socket, source, land);
                    finished = true;
                    closeTab2FeiertagModal(hostDoc);
                    if (typeof callback === 'function') {
                        callback('ok');
                    }
                });
            });
        });

        loadFeiertagOrte(function (_orteErr, data) {
            orte = data;
            var deStates = data && data.states && data.states.DE ? data.states.DE : [
                { id: 'BW', name: 'Baden-Württemberg' }, { id: 'BY', name: 'Bayern' }, { id: 'BE', name: 'Berlin' },
                { id: 'BB', name: 'Brandenburg' }, { id: 'HB', name: 'Bremen' }, { id: 'HH', name: 'Hamburg' },
                { id: 'HE', name: 'Hessen' }, { id: 'MV', name: 'Mecklenburg-Vorpommern' }, { id: 'NI', name: 'Niedersachsen' },
                { id: 'NW', name: 'Nordrhein-Westfalen' }, { id: 'RP', name: 'Rheinland-Pfalz' }, { id: 'SL', name: 'Saarland' },
                { id: 'SN', name: 'Sachsen' }, { id: 'ST', name: 'Sachsen-Anhalt' }, { id: 'SH', name: 'Schleswig-Holstein' },
                { id: 'TH', name: 'Thüringen' }
            ];
            fillSelect(landEl, deStates, 'Bundesland wählen', savedLand);
            var countries = data && data.countries ? data.countries : [
                { id: 'DE', name: 'Deutschland' }, { id: 'AT', name: 'Österreich' }, { id: 'CH', name: 'Schweiz' },
                { id: 'FR', name: 'Frankreich' }, { id: 'IT', name: 'Italien' }, { id: 'NL', name: 'Niederlande' },
                { id: 'PL', name: 'Polen' }, { id: 'ES', name: 'Spanien' }, { id: 'GB', name: 'Vereinigtes Königreich' },
                { id: 'US', name: 'United States of America' }
            ];
            fillSelect(countryEl, countries, 'Land wählen', savedCountry);
            refreshPlaces();
        });

        getAdminSocketAsync(hostDoc, function (err, socket) {
            if (err || !socket) {
                showHint('Keine Verbindung zum Admin. Die Adapter können so nicht geprüft werden.');
                paintSourceOptions();
                renderList();
                return;
            }
            adminSocket = socket;
            getStateViaAdmin(socket, feiertagKalenderStateId(), function (_stErr, st) {
                var current = st && st.val ? String(st.val) : '';
                if (current.indexOf('public-holidays.') === 0) {
                    sourceEl.value = 'public-holidays';
                } else if (current.indexOf('feiertage.') === 0) {
                    sourceEl.value = 'feiertage';
                }
                bwFindAdapterInstances(socket, 'feiertage', function (_e1, feier) {
                    instances.feiertage = feier || [];
                    bwFindAdapterInstances(socket, 'public-holidays', function (_e2, pub) {
                        instances['public-holidays'] = pub || [];
                        if (current) {
                            picked = current;
                        }
                        refreshSource();
                        loadPoints(socket);
                    });
                });
            });
        });
    }

    function wireTab2WochentagButton(btn, doc, slot, suffix) {
        if (!btn || btn.getAttribute('data-bw-wochentag-click-wired') === '1') {
            return;
        }
        btn.setAttribute('data-bw-wochentag-click-wired', '1');
        var wrap = ensureWochentagButtonWrapped(btn);
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            var picker = btn.closest('[data-bw-wochentag-picker="1"]');
            var slotNow = parseInt(picker && picker.getAttribute('data-bw-wochentag-slot'), 10);
            if (!Number.isFinite(slotNow) || slotNow < 1) {
                slotNow = slot;
            }
            var isOn = btn.getAttribute('data-bw-active') === '1';
            if (suffix === BW_WOCHENTAG_FT_KEY && !isOn) {
                showTab2FeiertagModal(doc || parentDoc(), slotNow, function (action) {
                    if (action === 'ok') {
                        toggleTab2WochentagTag(doc || parentDoc(), slotNow, suffix, true);
                    }
                });
                return;
            }
            toggleTab2WochentagTag(doc || parentDoc(), slotNow, suffix, !isOn);
        }, true);
        if (wrap) {
            wireActionPressAnimation(wrap);
        } else {
            wireActionPressAnimation(btn);
        }
    }

    function syncWochentagPickerButtons(picker, states) {
        if (!picker) {
            return;
        }
        BW_ZS_TAG_SUFFIX.forEach(function (suffix) {
            var btn = picker.querySelector('[data-bw-wochentag="' + suffix + '"]');
            if (!btn) {
                return;
            }
            setWochentagButtonVisual(btn, !!(states && states[suffix]));
        });
        var ftBtn = picker.querySelector('[data-bw-wochentag="' + BW_WOCHENTAG_FT_KEY + '"]');
        if (ftBtn) {
            setWochentagButtonVisual(ftBtn, !!(states && states[BW_WOCHENTAG_FT_KEY]));
        }
    }

    function refreshTab2WochentagPicker(picker, socket, force) {
        if (!picker || !socket) {
            return;
        }
        if (picker.getAttribute('data-bw-wochentag-refreshing') === '1') {
            if (!force) {
                return;
            }
            picker.removeAttribute('data-bw-wochentag-refreshing');
        }
        picker.setAttribute('data-bw-wochentag-refreshing', '1');
        var slot = parseInt(picker.getAttribute('data-bw-wochentag-slot'), 10);
        if (!Number.isFinite(slot) || slot < 1) {
            slot = 1;
        }
        var keys = BW_ZS_TAG_SUFFIX.concat([BW_WOCHENTAG_FT_KEY]);
        var pending = keys.length;
        var states = {};
        var hadError = false;
        keys.forEach(function (key) {
            var defOn = key === BW_WOCHENTAG_FT_KEY ? false : !!BW_ZS_TAG_DEFAULTS[key];
            getStateViaAdmin(socket, schaltzeitWochentagPickerStateId(slot, key), function (err, st) {
                if (err) {
                    hadError = true;
                }
                states[key] = !err && readAdminBoolState(st, defOn);
                pending -= 1;
                if (pending <= 0) {
                    syncWochentagPickerButtons(picker, states);
                    picker.removeAttribute('data-bw-wochentag-refreshing');
                    if (!hadError) {
                        picker.setAttribute('data-bw-wochentag-dp-synced', '1');
                        publishTab2WochentagReactField(picker.ownerDocument || parentDoc(), slot, states);
                    } else {
                        picker.removeAttribute('data-bw-wochentag-dp-synced');
                    }
                }
            });
        });
    }

    function refreshAllTab2WochentagPickers(doc, force) {
        if (!doc) {
            return;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            doc.querySelectorAll('[data-bw-wochentag-picker="1"]').forEach(function (picker) {
                refreshTab2WochentagPicker(picker, socket, !!force);
            });
        });
    }

    function toggleTab2WochentagTag(doc, slot, suffix, wantOn) {
        var hostDoc = doc || parentDoc();
        var n = parseInt(slot, 10);
        if (!suffix || !hostDoc || !Number.isFinite(n) || n < 1) {
            return;
        }
        var next = !!wantOn;
        syncWochentagSuffixForSlot(hostDoc, n, suffix, next);
        var picker = hostDoc.querySelector('[data-bw-wochentag-picker="1"][data-bw-wochentag-slot="' + n + '"]');
        var fullTags = wochentagTagStatesFromPicker(picker);
        fullTags[suffix] = next;
        var tagPatch = {};
        tagPatch[suffix] = next;
        patchTab2SchaltzeitNativeConfig(hostDoc, n, { tags: tagPatch });
        publishTab2WochentagReactField(hostDoc, n, fullTags);
        getAdminSocketAsync(hostDoc, function (err, socket) {
            if (err || !socket) {
                refreshAllTab2WochentagPickers(hostDoc, true);
                return;
            }
            setStateViaAdmin(socket, schaltzeitWochentagPickerStateId(n, suffix), next, function (setErr) {
                if (setErr) {
                    try {
                        console.warn('smart-watering Wochentag setState:', schaltzeitWochentagPickerStateId(n, suffix), setErr);
                    } catch (eLog) {}
                }
                refreshAllTab2WochentagPickers(hostDoc, true);
            });
        });
    }

    function markTab2WochentagHeader(table) {
        if (!table) {
            return;
        }
        var headRow = table.querySelector('.MuiTableHead-root tr, thead tr');
        if (!headRow) {
            return;
        }
        headRow.querySelectorAll('th, .MuiTableCell-head').forEach(function (th) {
            var label = String(th.textContent || '').trim();
            if (label.indexOf('Wochentag') >= 0 || label.indexOf('Weekday') >= 0) {
                th.setAttribute('data-bw-wochentag-head', '1');
            }
        });
    }

    function ensureTab2WochentagPicker(cell, table, doc) {
        if (!cell || !table) {
            return;
        }
        var hostDoc = doc || cell.ownerDocument || parentDoc();
        var row = cell.closest('.MuiTableRow-root, tr');
        var slot = schaltzeitSlotForRowIndex(row ? getTimeRowIndex(row, table) : 0);
        var slotStr = String(slot);
        var picker = cell.querySelector('[data-bw-wochentag-picker="1"]');
        if (!picker) {
            picker = cell.ownerDocument.createElement('div');
            picker.setAttribute('data-bw-wochentag-picker', '1');
            cell.appendChild(picker);
        }
        var prevSlot = picker.getAttribute('data-bw-wochentag-slot');
        var ready = picker.getAttribute('data-bw-wochentag-ready') === '1';
        if (ready && prevSlot === slotStr) {
            hideTab2WochentagNative(cell);
            showTab2WochentagPicker(picker);
            if (picker.getAttribute('data-bw-wochentag-dp-synced') !== '1') {
                getAdminSocketAsync(hostDoc, function (err, socket) {
                    if (!err && socket) {
                        refreshTab2WochentagPicker(picker, socket, false);
                    }
                });
            }
            return;
        }
        if (ready && prevSlot !== slotStr) {
            picker.querySelectorAll('[data-bw-wochentag-btn="1"]').forEach(function (btn) {
                btn.removeAttribute('data-bw-wochentag-click-wired');
            });
            picker.removeAttribute('data-bw-wochentag-dp-synced');
        }
        picker.setAttribute('data-bw-wochentag-slot', slotStr);
        BW_ZS_TAG_SUFFIX.forEach(function (suffix, i) {
            var btn = picker.querySelector('[data-bw-wochentag="' + suffix + '"]');
            var created = false;
            if (!btn) {
                created = true;
                btn = cell.ownerDocument.createElement('button');
                btn.type = 'button';
                btn.setAttribute('data-bw-wochentag-btn', '1');
                btn.setAttribute('data-bw-wochentag', suffix);
                btn.textContent = BW_WOCHENTAG_LABELS[i];
                btn.setAttribute('aria-label', BW_WOCHENTAG_LABELS[i]);
                picker.appendChild(btn);
            }
            if (created) {
                setWochentagButtonVisual(btn, false);
                styleWochentagButton(btn);
            }
            wireTab2WochentagButton(btn, hostDoc, slot, suffix);
        });
        var ftBtn = picker.querySelector('[data-bw-wochentag="' + BW_WOCHENTAG_FT_KEY + '"]');
        var ftCreated = false;
        if (!ftBtn) {
            ftCreated = true;
            ftBtn = cell.ownerDocument.createElement('button');
            ftBtn.type = 'button';
            ftBtn.setAttribute('data-bw-wochentag-btn', '1');
            ftBtn.setAttribute('data-bw-wochentag', BW_WOCHENTAG_FT_KEY);
            ftBtn.setAttribute('data-bw-wochentag-ft', '1');
            ftBtn.textContent = BW_WOCHENTAG_FT_LABEL;
            ftBtn.setAttribute('aria-label', 'Feiertage');
            picker.appendChild(ftBtn);
        }
        if (ftCreated) {
            setWochentagButtonVisual(ftBtn, false);
            styleWochentagButton(ftBtn);
        }
        wireTab2WochentagButton(ftBtn, hostDoc, slot, BW_WOCHENTAG_FT_KEY);
        hideTab2WochentagNative(cell);
        showTab2WochentagPicker(picker);
        picker.setAttribute('data-bw-wochentag-ready', '1');
        getAdminSocketAsync(hostDoc, function (err, socket) {
            if (!err && socket) {
                refreshTab2WochentagPicker(picker, socket, false);
            }
        });
    }

    function applyTab2WochentagCells(table, doc) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        markTab2WochentagHeader(table);
        getVentilDataRows(table).forEach(function (row) {
            var cell = getWochentagCell(row, table);
            if (!cell) {
                return;
            }
            ensureTab2WochentagPicker(cell, table, doc);
        });
    }

    function getAdapterConfigWindow(doc) {
        var configDoc = getSmartWateringConfigDoc(doc);
        if (configDoc && configDoc.defaultView) {
            return configDoc.defaultView;
        }
        return parentWin(doc);
    }

    function getReactFiberHost(el) {
        if (!el) {
            return null;
        }
        var keys = Object.keys(el);
        var i;
        for (i = 0; i < keys.length; i += 1) {
            if (keys[i].indexOf('__reactFiber') === 0 || keys[i].indexOf('__reactInternalInstance') === 0) {
                return el[keys[i]];
            }
        }
        return null;
    }

    function isJsonConfigRootComponent(comp) {
        return !!(comp && comp.state && comp.state.data && comp.state.schema && typeof comp.onSave === 'function');
    }

    function isJsonConfigComponentInstance(comp) {
        return !!(comp && typeof comp.onChange === 'function' && comp.state &&
            typeof comp.state.originalData === 'string' && comp.props &&
            typeof comp.props.onChange === 'function' && comp.props.data);
    }

    function adminConfigComponentScore(comp) {
        if (!comp || typeof comp.setState !== 'function' || !comp.state) {
            return 0;
        }
        if (isJsonConfigComponentInstance(comp)) {
            return 100;
        }
        if (isJsonConfigRootComponent(comp)) {
            return 90;
        }
        if (typeof comp.state.changed === 'boolean' && comp.savedNative) {
            return 50;
        }
        return 0;
    }

    function cloneAdminConfigObject(obj) {
        try {
            return JSON.parse(JSON.stringify(obj || {}));
        } catch (eClone) {
            return {};
        }
    }

    function getAdminConfigDataObject(comp) {
        if (!comp) {
            return {};
        }
        if (isJsonConfigComponentInstance(comp)) {
            return comp.props.data || {};
        }
        if (isJsonConfigRootComponent(comp)) {
            return comp.state.data || {};
        }
        if (comp.state && comp.state.native) {
            return comp.state.native;
        }
        if (comp.savedNative) {
            return comp.savedNative;
        }
        return {};
    }

    function getAdminConfigSavedBaseline(comp) {
        if (!comp) {
            return null;
        }
        if (isJsonConfigComponentInstance(comp)) {
            try {
                return JSON.parse(comp.state.originalData);
            } catch (eParse) {
                return cloneAdminConfigObject(comp.props.data);
            }
        }
        if (isJsonConfigRootComponent(comp)) {
            if (comp.state.originalData) {
                delete comp._bwConfigBaseline;
                return comp.state.originalData;
            }
            if (!comp._bwConfigBaseline) {
                comp._bwConfigBaseline = cloneAdminConfigObject(comp.state.data);
            }
            return comp._bwConfigBaseline;
        }
        return comp.savedNative || null;
    }

    function findAdminConfigPublishTarget(doc) {
        var configDoc = getSmartWateringConfigDoc(doc);
        if (!configDoc) {
            return null;
        }
        var starts = [];
        var saveBtn = configDoc.querySelector('button[aria-label="Speichern"], button[aria-label="Save"], button.btn-save');
        if (saveBtn) {
            starts.push(saveBtn);
        }
        var adapterRoot = configDoc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering');
        if (adapterRoot) {
            starts.push(adapterRoot);
        }
        var tab2Table = configDoc.querySelector('.MuiTable-root[data-bw-tab2-events-table="1"]');
        if (tab2Table) {
            starts.push(tab2Table);
        }
        var appRoot = configDoc.querySelector('.App');
        if (appRoot) {
            starts.push(appRoot);
        }
        if (configDoc.body) {
            starts.push(configDoc.body);
        }
        var seenFiber = {};
        var best = null;
        var bestScore = 0;
        function walkFiber(fiber, depth) {
            if (!fiber || depth > 260 || seenFiber[fiber]) {
                return;
            }
            seenFiber[fiber] = true;
            var node = fiber.stateNode;
            var score = adminConfigComponentScore(node);
            if (score > bestScore) {
                bestScore = score;
                best = node;
            }
            walkFiber(fiber.child, depth + 1);
            walkFiber(fiber.sibling, depth + 1);
        }
        var si;
        for (si = 0; si < starts.length; si += 1) {
            walkFiber(getReactFiberHost(starts[si]), 0);
        }
        return bestScore > 0 ? best : null;
    }

    function publishAdminConfigData(doc, data) {
        var comp = findAdminConfigPublishTarget(doc || parentDoc());
        if (!comp || !data) {
            return false;
        }
        try {
            if (isJsonConfigComponentInstance(comp)) {
                comp.onChange(data, undefined);
                return true;
            }
            if (isJsonConfigRootComponent(comp)) {
                var baseline = getAdminConfigSavedBaseline(comp);
                var changedFlag = true;
                if (baseline) {
                    try {
                        changedFlag = JSON.stringify(data) !== JSON.stringify(baseline);
                    } catch (eCmp) {
                        changedFlag = true;
                    }
                }
                comp.setState({ data: data, changed: changedFlag });
                return true;
            }
            if (comp.savedNative) {
                var legacyChanged = typeof comp.getIsChanged === 'function' ? comp.getIsChanged(data) : true;
                comp.setState({ native: data, changed: legacyChanged });
                return true;
            }
        } catch (ePub) {
            return false;
        }
        return false;
    }

    function findAdminConfigReactComponent(doc) {
        return findAdminConfigPublishTarget(doc);
    }

    function schaltzeitZsConfigKey(slot, suffix) {
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            return '';
        }
        return 'zsSchaltzeit' + n + String(suffix || '');
    }

    function sanitizeTimeEventRowZeit(row, index) {
        if (!row || typeof row !== 'object') {
            return;
        }
        if (typeof row.zeit === 'boolean' || row.zeit === 'true' || row.zeit === 'false') {
            row.zeit = defaultSchaltzeitZeitForRowIndex(index >= 0 ? index : 0) || '';
            return;
        }
        if (row.zeit != null && String(row.zeit).trim() !== '') {
            row.zeit = normalizeTab2ZeitValue(row.zeit, index >= 0 ? index : 0, false);
        } else if (isLegacyFactorySchaltzeitZeitForIndex(index >= 0 ? index : 0, row.zeit)) {
            row.zeit = '';
        }
    }

    function patchTab2SchaltzeitNativeConfig(doc, slot, patch) {
        if (!patch || typeof patch !== 'object') {
            return false;
        }
        var comp = findAdminConfigPublishTarget(doc || parentDoc());
        if (!comp) {
            return false;
        }
        var native = cloneAdminConfigObject(getAdminConfigDataObject(comp));
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            return false;
        }
        var rowIndex = n - 1;
        var changed = false;

        function ensureTimeEventRow() {
            if (!Array.isArray(native.timeEvents)) {
                native.timeEvents = [];
            }
            while (native.timeEvents.length <= rowIndex) {
                native.timeEvents.push(emptyTimeRowData(rowIndex));
            }
            if (!native.timeEvents[rowIndex] || typeof native.timeEvents[rowIndex] !== 'object') {
                native.timeEvents[rowIndex] = emptyTimeRowData(rowIndex);
            }
            return native.timeEvents[rowIndex];
        }

        function sanitizeAllTimeEventRows() {
            if (!Array.isArray(native.timeEvents)) {
                return;
            }
            native.timeEvents.forEach(function (row, idx) {
                sanitizeTimeEventRowZeit(row, idx);
            });
        }

        if (patch.enabled !== undefined) {
            var rowEnabled = ensureTimeEventRow();
            rowEnabled.enabled = !!patch.enabled;
            native[schaltzeitZsConfigKey(n, 'active')] = !!patch.enabled;
            changed = true;
        }
        if (patch.zeit !== undefined) {
            var rowZeit = ensureTimeEventRow();
            var zVal = normalizeTab2ZeitValue(patch.zeit, rowIndex, false);
            if (isCompleteTab2ZeitValue(zVal)) {
                rowZeit.zeit = zVal;
                native[schaltzeitZsConfigKey(n, '')] = zVal;
                changed = true;
            } else if (isTab2ZeitEmptyValue(patch.zeit)) {
                rowZeit.zeit = '';
                native[schaltzeitZsConfigKey(n, '')] = '';
                changed = true;
            }
        }
        if (patch.astro !== undefined) {
            var rowAstro = ensureTimeEventRow();
            rowAstro.astroEin = !!patch.astro;
            native[schaltzeitZsConfigKey(n, 'Astro')] = !!patch.astro;
            changed = true;
        }
        if (patch.astroTyp !== undefined) {
            var rowTyp = ensureTimeEventRow();
            var typVal = normalizeAstroTypValue(patch.astroTyp, n);
            rowTyp.astroTyp = typVal;
            native[schaltzeitZsConfigKey(n, 'astroType')] = typVal;
            applyAstroValuesToTimeEventRow(rowTyp, typVal, rowTyp.astroOffset != null ? rowTyp.astroOffset : 0, n);
            changed = true;
        }
        if (patch.astroOffset !== undefined) {
            var rowOff = ensureTimeEventRow();
            var offVal = normalizeAstroOffsetValue(patch.astroOffset);
            rowOff.astroOffset = offVal;
            native[schaltzeitZsConfigKey(n, 'AstroOffset')] = offVal;
            applyAstroValuesToTimeEventRow(
                rowOff,
                rowOff.astroTyp || defaultAstroTypForSlot(n),
                offVal,
                n
            );
            changed = true;
        }
        if (patch.tags && typeof patch.tags === 'object') {
            var rowTags = ensureTimeEventRow();
            Object.keys(patch.tags).forEach(function (suffix) {
                native[schaltzeitZsConfigKey(n, suffix)] = !!patch.tags[suffix];
                rowTags[suffix] = !!patch.tags[suffix];
                changed = true;
            });
            rowTags.wochentag = serializeWochentagTags(wochentagTagStatesFromTimeEventRow(rowTags));
        }
        if (!changed) {
            return false;
        }
        sanitizeAllTimeEventRows();
        return publishAdminConfigData(doc || parentDoc(), native);
    }

    function mergeTab2TimeEventsFromDomToNative(doc) {
        var configDoc = doc || parentDoc();
        var comp = findAdminConfigPublishTarget(configDoc);
        if (!comp) {
            return false;
        }
        var native = cloneAdminConfigObject(getAdminConfigDataObject(comp));
        if (!Array.isArray(native.timeEvents)) {
            native.timeEvents = [];
        }
        var changed = false;
        configDoc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
            getVentilDataRows(table).forEach(function (row, idx) {
                var slot = idx + 1;
                while (native.timeEvents.length <= idx) {
                    native.timeEvents.push(emptyTimeRowData(idx));
                }
                if (!native.timeEvents[idx] || typeof native.timeEvents[idx] !== 'object') {
                    native.timeEvents[idx] = emptyTimeRowData(idx);
                }
                var teRow = native.timeEvents[idx];
                var domData = readRowDataFromDom(row, table);
                var enabled = !!domData.enabled;
                if (!!teRow.enabled !== enabled) {
                    teRow.enabled = enabled;
                    changed = true;
                }
                var aktivKey = schaltzeitZsConfigKey(slot, 'active');
                if (!!native[aktivKey] !== enabled) {
                    native[aktivKey] = enabled;
                    changed = true;
                }
                var einCell = getAstroEinCell(row, table);
                if (einCell) {
                    var astroOn = readActiveChecked(einCell);
                    if (!!teRow.astroEin !== astroOn) {
                        teRow.astroEin = astroOn;
                        changed = true;
                    }
                    var astroKey = schaltzeitZsConfigKey(slot, 'Astro');
                    if (!!native[astroKey] !== astroOn) {
                        native[astroKey] = astroOn;
                        changed = true;
                    }
                }
                var rawZeit = readTab2ZeitCellValue(row, table);
                var zVal = resolveTab2ZeitCommitValue(rawZeit, idx);
                if (zVal === null) {
                    zVal = normalizeTab2ZeitValue(rawZeit, idx, false);
                }
                if (isCompleteTab2ZeitValue(zVal)) {
                    if (teRow.zeit !== zVal) {
                        teRow.zeit = zVal;
                        changed = true;
                    }
                    var zeitKey = schaltzeitZsConfigKey(slot, '');
                    if (native[zeitKey] !== zVal) {
                        native[zeitKey] = zVal;
                        changed = true;
                    }
                } else if (String(rawZeit != null ? rawZeit : '').trim() === '') {
                    if (teRow.zeit !== '') {
                        teRow.zeit = '';
                        changed = true;
                    }
                    var emptyKey = schaltzeitZsConfigKey(slot, '');
                    if (native[emptyKey] !== '') {
                        native[emptyKey] = '';
                        changed = true;
                    }
                }
            });
        });
        if (changed) {
            publishAdminConfigData(configDoc, native);
        }
        return changed;
    }

    function wireTab2SaveHook(doc) {
        var configDoc = getSmartWateringConfigDoc(doc || parentDoc());
        if (!configDoc) {
            return;
        }
        var saveBtn = configDoc.querySelector(
            'button[aria-label="Speichern"], button[aria-label="Save"], button.btn-save',
        );
        if (!saveBtn || saveBtn.getAttribute('data-bw-tab2-save-hook') === '1') {
            return;
        }
        saveBtn.setAttribute('data-bw-tab2-save-hook', '1');
        function preSaveTab2Zeit() {
            configDoc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
                getVentilDataRows(table).forEach(function (row) {
                    var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
                    if (cell && isTab2ZeitCellEditing(cell)) {
                        applyTab2ZeitAutoFormat(cell.querySelector('input, .MuiInputBase-input'));
                    }
                    commitTab2ZeitFromRow(row, table, { force: true });
                });
            });
            mergeTab2TimeEventsFromDomToNative(configDoc);
        }
        saveBtn.addEventListener('mousedown', preSaveTab2Zeit, true);
        saveBtn.addEventListener('click', preSaveTab2Zeit, true);
    }

    function markTab2SchaltzeitNativeFromRow(row, table, patch) {
        if (!row || !table || !patch) {
            return false;
        }
        var doc = parentDoc() || (row.ownerDocument || null);
        return patchTab2SchaltzeitNativeConfig(doc, schaltzeitSlotForRowIndex(getTimeRowIndex(row, table)), patch);
    }

    function pushTimeActiveStates(row, table, enabled, opts) {
        var idx = getTimeRowIndex(row, table);
        var doc = parentDoc() || (row ? row.ownerDocument : null);
        if (!opts || !opts.skipNative) {
            markTab2SchaltzeitNativeFromRow(row, table, { enabled: !!enabled });
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, schaltzeitAktivStateId(idx + 1), !!enabled, function () {});
        });
    }

    function pushTimeAstroStates(row, table, enabled, opts) {
        var idx = getTimeRowIndex(row, table);
        var doc = parentDoc() || (row ? row.ownerDocument : null);
        if (!opts || !opts.skipNative) {
            markTab2SchaltzeitNativeFromRow(row, table, { astro: !!enabled });
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, schaltzeitAstroStateId(idx + 1), !!enabled, function () {});
        });
    }

    function toggleTab2AstroEinCell(cell, row, table, muiCb, input, toggleBtn) {
        if (!cell || !input || !row || !table) {
            return false;
        }
        var astroOn = readActiveChecked(cell);
        applyTab2WechselMode(row, table, astroOn ? 'off' : 'astro');
        return !astroOn;
    }

    function refreshTab2AstroEinCell(cell, row, table, socket, force) {
        if (!cell || !row || !table || !socket) {
            return;
        }
        if (cell.getAttribute('data-bw-astro-ein-refreshing') === '1' && !force) {
            return;
        }
        cell.removeAttribute('data-bw-astro-ein-refreshing');
        syncTab2ModeToggles(row, table);
        if (isTab2AstroEinActive(row, table) && socket) {
            var astroCell = getAstroCell(row, table);
            if (astroCell) {
                refreshTab2AstroPanel(astroCell, row, table, socket, !!force);
            }
        }
        cell.setAttribute('data-bw-astro-ein-dp-synced', '1');
    }

    function refreshAllTab2AstroEinCells(doc, force) {
        if (!doc) {
            return;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            doc.querySelectorAll('.MuiTable-root[data-bw-tab2-events-table="1"]').forEach(function (table) {
                getVentilDataRows(table).forEach(function (row) {
                    var cell = getAstroEinCell(row, table);
                    if (cell) {
                        refreshTab2AstroEinCell(cell, row, table, socket, !!force);
                    }
                });
            });
        });
    }

    function invalidateTab2AstroEinDpSync(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('[data-bw-astro-ein-cell="1"]').forEach(function (cell) {
            cell.removeAttribute('data-bw-astro-ein-dp-synced');
            cell.removeAttribute('data-bw-astro-ein-refreshing');
        });
    }

    function ensureTab2AstroEinButton(cell, row, table, doc) {
        if (!cell || !row || !table) {
            return;
        }
        var muiCb = cell.querySelector('.MuiCheckbox-root');
        var input = cell.querySelector('input[type="checkbox"]');
        if (!muiCb || !input) {
            return;
        }

        alignTab2AstroEinCell(cell);
        hideNativeActiveCheckbox(muiCb);

        var btn = cell.querySelector('[data-bw-active-toggle="1"]');
        if (!btn) {
            btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-active-toggle', '1');
            btn.setAttribute('data-bw-toggle-kind', 'astro-ein');
            ensureActiveKnob(btn);
            btn.setAttribute('data-bw-active-click-wired', '1');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleTab2AstroEinCell(cell, row, table, muiCb, input, btn);
            }, true);
            cell.appendChild(btn);
        } else if (btn.getAttribute('data-bw-active-click-wired') !== '1') {
            btn.setAttribute('data-bw-toggle-kind', 'astro-ein');
            btn.setAttribute('data-bw-active-click-wired', '1');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleTab2AstroEinCell(cell, row, table, muiCb, input, btn);
            }, true);
        } else {
            btn.setAttribute('data-bw-toggle-kind', 'astro-ein');
        }

        if (!input.hasAttribute('data-bw-active-listener')) {
            input.setAttribute('data-bw-active-listener', '1');
            input.addEventListener('change', function () {
                if (row.getAttribute('data-bw-astro-sync') === '1') {
                    return;
                }
                markActiveUserChange(row);
                var checked = readActiveChecked(cell);
                syncTab2ModeToggles(row, table);
                if (checked) {
                    refreshTab2AstroPanelForRow(row, table, doc || parentDoc(), true);
                }
                pushTimeAstroStates(row, table, checked);
            });
        }

        styleActiveToggle(btn);
        syncTab2ModeToggles(row, table);
        wireActionPressAnimation(btn);

        if (cell.getAttribute('data-bw-astro-ein-dp-synced') !== '1') {
            getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
                if (!err && socket) {
                    refreshTab2AstroEinCell(cell, row, table, socket, false);
                }
            });
        }
    }

    function applyTab2AstroEinCells(table, doc) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getAstroEinCell(row, table);
            if (!cell) {
                return;
            }
            ensureTab2AstroEinButton(cell, row, table, doc);
        });
    }

    function readTab2ZeitCellValue(row, table) {
        if (!row || !table) {
            return '';
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell) {
            return '';
        }
        var input = cell.querySelector('input, .MuiInputBase-input');
        if (!input) {
            return '';
        }
        var el = input.tagName === 'INPUT' ? input : (input.querySelector('input') || input);
        return String(el.value || '').trim();
    }

    function readTab2RowDomState(row, table, index) {
        index = index >= 0 ? index : getTimeRowIndex(row, table);
        var slot = schaltzeitSlotForRowIndex(index);
        var state = {
            enabled: false,
            zeit: readTab2ZeitCellValue(row, table),
            wochentag: '',
            astroEin: false,
            astroTyp: defaultAstroTypForSlot(slot),
            astroOffset: 0,
            astro: serializeAstroField(defaultAstroTypForSlot(slot), 0, slot)
        };
        var zeitCell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (zeitCell) {
            var draft = readTab2ZeitDraft(zeitCell, zeitCell.querySelector('input, .MuiInputBase-input'));
            if (draft) {
                state.zeit = draft;
            }
        }
        var enabledCell = getCellByHeader(row, table, ['Aktiv', 'Active']);
        if (enabledCell) {
            state.enabled = readActiveChecked(enabledCell);
        }
        var wtCell = getWochentagCell(row, table);
        if (wtCell) {
            var picker = wtCell.querySelector('[data-bw-wochentag-picker="1"]');
            var tags = picker ? wochentagTagStatesFromPicker(picker) : defaultWochentagTagStates();
            state.wochentag = serializeWochentagTags(tags);
            allWochentagTagKeys().forEach(function (key) {
                state[key] = tags[key];
            });
            var wtInput = wtCell.querySelector('input, textarea, .MuiInputBase-input');
            if (wtInput && String(wtInput.value || '').trim()) {
                state.wochentag = String(wtInput.value).trim();
            }
        }
        var einCell = getAstroEinCell(row, table);
        if (einCell) {
            state.astroEin = readActiveChecked(einCell);
        }
        var astroCell = getAstroCell(row, table);
        if (astroCell) {
            var astroInput = astroCell.querySelector('input, textarea, .MuiInputBase-input');
            if (astroInput && String(astroInput.value || '').trim()) {
                state.astro = String(astroInput.value).trim();
                var av = astroValuesFromTimeEventRow({ astro: state.astro }, slot);
                state.astroTyp = av.typ;
                state.astroOffset = av.offset;
            }
        }
        return state;
    }

    function collectTab2TableDomSnapshot(table) {
        var snapshot = [];
        if (!table || !isTab2VentilTable(table)) {
            return snapshot;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            snapshot.push(readTab2RowDomState(row, table, idx));
        });
        return snapshot;
    }

    function permuteTab2Snapshot(snapshot, index, direction) {
        var next = snapshot.slice();
        var j = direction === 'up' ? index - 1 : index + 1;
        if (j < 0 || j >= next.length) {
            return next;
        }
        var tmp = next[index];
        next[index] = next[j];
        next[j] = tmp;
        return next;
    }

    function domStateToTimeEventRow(domState, index) {
        var slot = schaltzeitSlotForRowIndex(index >= 0 ? index : 0);
        var tags = wochentagTagStatesFromTimeEventRow(domState);
        var astro = astroValuesFromTimeEventRow(domState, slot);
        var row = {
            enabled: !!(domState && domState.enabled),
            zeit: normalizeTab2ZeitValue(domState && domState.zeit != null ? domState.zeit : '', index, false),
            wochentag: domState && domState.wochentag ? domState.wochentag : serializeWochentagTags(tags),
            astroEin: !!(domState && domState.astroEin),
            astroTyp: astro.typ,
            astroOffset: astro.offset,
            astro: domState && domState.astro
                ? domState.astro
                : serializeAstroField(astro.typ, astro.offset, slot)
        };
        allWochentagTagKeys().forEach(function (key) {
            row[key] = domState && domState[key] !== undefined ? !!domState[key] : !!tags[key];
        });
        return row;
    }

    function publishTab2TimeEventsToNative(doc, timeEvents) {
        if (!Array.isArray(timeEvents) || !timeEvents.length) {
            return false;
        }
        var configDoc = doc || parentDoc();
        var comp = findAdminConfigPublishTarget(configDoc);
        if (!comp) {
            return false;
        }
        var native = cloneAdminConfigObject(getAdminConfigDataObject(comp));
        native.timeEvents = timeEvents.map(function (ev, idx) {
            var row = cloneAdminConfigObject(ev || {});
            sanitizeTimeEventRowZeit(row, idx);
            return row;
        });
        timeEvents.forEach(function (ev, idx) {
            var slot = idx + 1;
            var te = native.timeEvents[idx];
            if (!te) {
                return;
            }
            native[schaltzeitZsConfigKey(slot, 'active')] = !!te.enabled;
            native[schaltzeitZsConfigKey(slot, 'Astro')] = !!te.astroEin;
            native[schaltzeitZsConfigKey(slot, 'astroType')] = te.astroTyp;
            native[schaltzeitZsConfigKey(slot, 'AstroOffset')] = te.astroOffset;
            var zVal = normalizeTab2ZeitValue(te.zeit, idx, false);
            if (isCompleteTab2ZeitValue(zVal)) {
                native[schaltzeitZsConfigKey(slot, '')] = zVal;
            } else {
                native[schaltzeitZsConfigKey(slot, '')] = '';
            }
        });
        return publishAdminConfigData(configDoc, native);
    }

    function publishTab2SnapshotToNative(table, snapshot) {
        if (!table || !Array.isArray(snapshot) || !snapshot.length) {
            return false;
        }
        var configDoc = parentDoc();
        var comp = findAdminConfigPublishTarget(configDoc);
        if (!comp) {
            return false;
        }
        var native = cloneAdminConfigObject(getAdminConfigDataObject(comp));
        native.timeEvents = snapshot.map(function (domState, idx) {
            return domStateToTimeEventRow(domState, idx);
        });
        snapshot.forEach(function (domState, idx) {
            var slot = idx + 1;
            var te = native.timeEvents[idx];
            native[schaltzeitZsConfigKey(slot, 'active')] = !!te.enabled;
            native[schaltzeitZsConfigKey(slot, 'Astro')] = !!te.astroEin;
            native[schaltzeitZsConfigKey(slot, 'astroType')] = te.astroTyp;
            native[schaltzeitZsConfigKey(slot, 'AstroOffset')] = te.astroOffset;
            var zVal = resolveTab2ZeitCommitValue(te.zeit, idx);
            if (zVal === null) {
                zVal = normalizeTab2ZeitValue(te.zeit, idx, false);
            }
            if (isCompleteTab2ZeitValue(zVal)) {
                native[schaltzeitZsConfigKey(slot, '')] = zVal;
            } else if (isTab2ZeitEmptyValue(te.zeit) || !String(te.zeit || '').trim()) {
                native[schaltzeitZsConfigKey(slot, '')] = '';
            }
        });
        return publishAdminConfigData(configDoc, native);
    }

    function applyTab2RowDomState(row, table, domState, index) {
        if (!row || !table || !domState) {
            return;
        }
        index = index >= 0 ? index : getTimeRowIndex(row, table);
        var slot = schaltzeitSlotForRowIndex(index);
        markActiveUserChange(row);
        writeRowDataToDom(row, table, {
            enabled: !!domState.enabled,
            zeit: domState.zeit != null ? domState.zeit : ''
        });
        var zeitCell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (zeitCell) {
            zeitCell.removeAttribute('data-bw-zeit-dp-synced');
            zeitCell.removeAttribute('data-bw-zeit-dp-value');
            saveTab2ZeitDraft(zeitCell, zeitCell.querySelector('input, .MuiInputBase-input'), domState.zeit);
        }
        var wtCell = getWochentagCell(row, table);
        if (wtCell) {
            var picker = wtCell.querySelector('[data-bw-wochentag-picker="1"]');
            if (picker) {
                syncWochentagPickerButtons(picker, wochentagTagStatesFromTimeEventRow(domState));
            }
            publishTab2WochentagReactField(parentDoc(), slot, wochentagTagStatesFromTimeEventRow(domState));
        }
        var astroCell = getAstroCell(row, table);
        if (astroCell && domState.astro) {
            var astroInput = astroCell.querySelector('input, textarea, .MuiInputBase-input');
            if (astroInput) {
                row.setAttribute('data-bw-astro-sync', '1');
                setReactInputValue(astroInput, domState.astro);
                window.setTimeout(function () {
                    row.removeAttribute('data-bw-astro-sync');
                }, 0);
            }
        }
        commitTab2ZeitFromRow(row, table, { force: true });
    }

    function applyTab2TableDomSnapshot(table, snapshot) {
        if (!table || !Array.isArray(snapshot)) {
            return;
        }
        var rows = getVentilDataRows(table);
        rows.forEach(function (row, idx) {
            if (!snapshot[idx]) {
                return;
            }
            applyTab2RowDomState(row, table, snapshot[idx], idx);
        });
        publishTab2SnapshotToNative(table, snapshot);
    }

    function reapplyTab2RowsAfterMove(table) {
        if (!table || !isTab2VentilTable(table) || !table._bwTab2MovePending) {
            return;
        }
        var pending = table._bwTab2MovePending;
        var permuted = permuteTab2Snapshot(pending.snapshot, pending.index, pending.direction);
        applyTab2TableDomSnapshot(table, permuted);
        reapplyTab2ZeitDrafts(table);
        paintVentilNr(table);
        reorderActions(table);
    }

    function wireTab2RowMovePreserve(table) {
        if (!table || !isTab2VentilTable(table) || table._bwTab2MovePreserveBound) {
            return;
        }
        table._bwTab2MovePreserveBound = true;
        table.addEventListener('mousedown', function (e) {
            var upWrap = e.target.closest('[data-bw-role="up"][data-bw-show="1"]:not([data-bw-disabled="1"])');
            var downWrap = e.target.closest('[data-bw-role="down"][data-bw-show="1"]:not([data-bw-disabled="1"])');
            var wrap = upWrap || downWrap;
            if (!wrap) {
                return;
            }
            var row = wrap.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var rows = getVentilDataRows(table);
            var idx = rows.indexOf(row);
            if (idx < 0) {
                return;
            }
            if (upWrap && idx === 0) {
                return;
            }
            if (downWrap && idx >= rows.length - 1) {
                return;
            }
            flushTab2ZeitInputsFromTable(table);
            table._bwTab2MovePending = {
                snapshot: collectTab2TableDomSnapshot(table),
                index: idx,
                direction: upWrap ? 'up' : 'down'
            };
            [40, 120, 260].forEach(function (delay, attempt, attempts) {
                window.setTimeout(function () {
                    if (!table._bwTab2MovePending) {
                        return;
                    }
                    reapplyTab2RowsAfterMove(table);
                    if (attempt === attempts.length - 1) {
                        table._bwTab2MovePending = null;
                    }
                }, delay);
            });
        }, true);
    }

    function commitTab2ZeitFromRow(row, table, options) {
        if (!row || !table || !isTab2VentilTable(table)) {
            return;
        }
        if (options && options.initial) {
            return;
        }
        if (row.getAttribute('data-bw-zeit-sync') === '1' && !(options && options.force)) {
            return;
        }
        var idx = getTimeRowIndex(row, table);
        var zVal = resolveTab2ZeitCommitValue(readTab2ZeitCellValue(row, table), idx);
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (zVal === null) {
            return;
        }
        if (!options || !options.force) {
            if (cell && cell.getAttribute('data-bw-zeit-dp-synced') === '1' &&
                cell.getAttribute('data-bw-zeit-dp-value') === zVal) {
                return;
            }
        }
        row.setAttribute('data-bw-zeit-sync', '1');
        pushTimeZeitState(row, table, zVal, function (setErr) {
            if (!setErr && cell) {
                cell.setAttribute('data-bw-zeit-dp-value', zVal);
                cell.setAttribute('data-bw-zeit-dp-synced', '1');
                if (isCompleteTab2ZeitValue(zVal)) {
                    saveTab2ZeitDraft(cell, cell.querySelector('input, .MuiInputBase-input'), zVal);
                } else if (zVal === tab2ZeitDpValueForEmpty()) {
                    cell.removeAttribute('data-bw-zeit-draft');
                }
            } else if (cell) {
                cell.removeAttribute('data-bw-zeit-dp-synced');
                cell.removeAttribute('data-bw-zeit-dp-value');
            }
            window.setTimeout(function () {
                row.removeAttribute('data-bw-zeit-sync');
            }, 0);
        }, options);
    }

    function pushTimeZeitState(row, table, zeitValue, done, opts) {
        var idx = getTimeRowIndex(row, table);
        var slot = idx + 1;
        var doc = parentDoc() || (row ? row.ownerDocument : null);
        var zVal = normalizeTab2ZeitValue(zeitValue, idx, false);
        if (isTab2ZeitEmptyValue(zVal)) {
            zVal = tab2ZeitDpValueForEmpty();
        } else if (!isCompleteTab2ZeitValue(zVal)) {
            if (done) {
                done(new Error('Ungültige Schaltzeit'));
            }
            return;
        }
        var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        markActiveUserChange(row);
        if (!opts || !opts.skipNative) {
            markTab2SchaltzeitNativeFromRow(row, table, { zeit: zVal });
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            var writeIds = schaltzeitZeitWriteStateIds(slot, cell);
            var writePos = 0;
            var hadSuccess = false;
            var lastErr = null;
            function finishAll() {
                if (hadSuccess) {
                    if (cell) {
                        cell.setAttribute('data-bw-zeit-state-id', writeIds[0]);
                    }
                    if (done) {
                        done(null);
                    }
                    return;
                }
                if (lastErr && isMissingStateError(lastErr)) {
                    ensureSchaltzeitStatesForNr(slot, function (ensureErr) {
                        if (ensureErr) {
                            if (done) {
                                done(ensureErr);
                            }
                            return;
                        }
                        setStateViaAdmin(socket, schaltzeitZeitStateId(slot), zVal, function (retryErr) {
                            if (done) {
                                done(retryErr);
                            }
                        });
                    });
                    return;
                }
                if (done) {
                    done(lastErr || new Error('setState fehlgeschlagen'));
                }
            }
            function writeNext() {
                if (writePos >= writeIds.length) {
                    finishAll();
                    return;
                }
                var sid = writeIds[writePos];
                writePos += 1;
                setStateViaAdmin(socket, sid, zVal, function (setErr) {
                    if (!setErr) {
                        hadSuccess = true;
                    } else {
                        lastErr = setErr;
                        try {
                            console.warn('pushTimeZeitState setState:', sid, setErr);
                        } catch (eLog) {}
                    }
                    writeNext();
                });
            }
            writeNext();
        });
    }

    function getSchleifeVentilSlot(row, table) {
        if (!row || !table || !isDataRow(row)) {
            return null;
        }
        var rows = getVentilDataRows(table);
        var idx = rows.indexOf(row);
        if (idx < 0 || idx >= BW_SCHLEIFE_VENTIL_MAX) {
            return null;
        }
        return idx + 1;
    }

    function applySchleifeActiveToRow(row, table, checked) {
        var cell = getActiveCell(row);
        if (!cell) {
            return;
        }
        var want = !!checked;
        var current = readActiveChecked(cell);
        var input = cell.querySelector('input[type="checkbox"]');
        row.setAttribute('data-bw-schleife-sync', '1');
        if (current !== want) {
            setNativeActiveChecked(cell, cell.querySelector('.MuiCheckbox-root'), input, want);
        }
        var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
        var host = row.closest('.MuiTable-root');
        if (host && isTab1VentilTable(host)) {
            applyTab1AusgangVisual(row, host);
        } else {
            syncActiveToggle(toggle, readActiveChecked(cell));
        }
        var slot = getSchleifeVentilSlot(row, table);
        if (slot) {
            row.setAttribute('data-bw-schleife-slot', String(slot));
        }
        window.setTimeout(function () {
            row.removeAttribute('data-bw-schleife-sync');
        }, 0);
    }

    function pumpZeileOhneAusgang(row, table) {
        var cell = getObjectIdCell(row, table);
        return !normalizeObjectIdKey(getObjectIdCellValue(cell));
    }

    function setPumpAktivSperre(row, gesperrt) {
        var cell = getActiveCell(row);
        var toggle = cell && cell.querySelector('[data-bw-active-toggle="1"]');
        if (!toggle) {
            return;
        }
        if (gesperrt) {
            toggle.setAttribute('data-bw-pump-oid-leer', '1');
            toggle.style.setProperty('opacity', '0.55', 'important');
            toggle.style.setProperty('cursor', 'not-allowed', 'important');
            setTooltip(toggle, 'Ohne Objekt-ID (Ausgang) kann die Pumpe nicht aktiviert werden');
            return;
        }
        if (toggle.getAttribute('data-bw-pump-oid-leer') !== '1') {
            return;
        }
        toggle.removeAttribute('data-bw-pump-oid-leer');
        toggle.style.removeProperty('opacity');
        toggle.style.removeProperty('cursor');
        syncActiveToggle(toggle, readActiveChecked(cell));
    }

    function syncPumpAktivMitAusgang(row, table) {
        if (!row || !table || !isPurePumpTable(table)) {
            return false;
        }
        var leer = pumpZeileOhneAusgang(row, table);
        setPumpAktivSperre(row, leer);
        if (!leer) {
            return false;
        }
        var cell = getActiveCell(row);
        if (cell && readActiveChecked(cell)) {
            applySchleifeActiveToRow(row, table, false);
            pushPumpActiveState(row, table, false);
        }
        return true;
    }

    function pushPumpActiveState(row, table, enabled) {
        if (!row || !table || !isPurePumpTable(table)) {
            return;
        }
        var nr = getVentilNrFromRow(row, table);
        if (!nr) {
            return;
        }
        var doc = parentDoc() || row.ownerDocument;
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, pumpFeldId(nr, 'active'), !!enabled, function () {});
        });
    }

    function pushVentilActiveStates(row, table, enabled) {
        var ventilNr = resolveVentilNrForRow(row, table);
        if (!ventilNr) {
            return;
        }
        var slot = getSchleifeVentilSlot(row, table);
        var doc = parentDoc() || (row ? row.ownerDocument : null);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            if (slot) {
                setStateViaAdmin(socket, schleifeVentilDpId(slot), !!enabled, function () {});
            }
            setStateViaAdmin(socket, ventilAktiviertStateId(ventilNr), !!enabled, function () {});
        });
    }

    function normalizeVentilObjectIdsInTable(table) {
        if (!table) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getObjectIdCell(row, table);
            if (!cell) {
                return;
            }
            var nr = parseVentilNrFromObjectId(getObjectIdCellValue(cell));
            if (nr > 0) {
                setObjectIdCellValue(cell, canonicalVentilObjectId(nr));
                rememberRowVentilDeleteNr(row, table);
            }
        });
    }

    var BW_OID_DUP_WARN_ID = 'bw-oid-dup-warn';
    var BW_OID_DUP_WARN_TEXT = 'Gleiche Objekt-ID (Ausgang) in mehreren Zeilen – „Aktiv“ ist deaktiviert.';

    function normalizeObjectIdKey(value) {
        return String(value == null ? '' : value).trim();
    }

    function buildObjectIdDuplicateMap(table) {
        var counts = {};
        getVentilDataRows(table).forEach(function (row) {
            var cell = getObjectIdCell(row, table);
            var key = normalizeObjectIdKey(getObjectIdCellValue(cell));
            if (!key) {
                return;
            }
            counts[key] = (counts[key] || 0) + 1;
        });
        var dups = {};
        Object.keys(counts).forEach(function (key) {
            if (counts[key] > 1) {
                dups[key] = true;
            }
        });
        return dups;
    }

    function isRowObjectIdDuplicate(row, table, dupMap) {
        if (!row || !table) {
            return false;
        }
        var map = dupMap || buildObjectIdDuplicateMap(table);
        var cell = getObjectIdCell(row, table);
        var key = normalizeObjectIdKey(getObjectIdCellValue(cell));
        return !!(key && map[key]);
    }

    function hasObjectIdDuplicates(table) {
        return Object.keys(buildObjectIdDuplicateMap(table)).length > 0;
    }

    function setActiveToggleDuplicateBlocked(row, blocked) {
        var cell = getActiveCell(row);
        if (!cell) {
            return;
        }
        var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
        if (!toggle) {
            return;
        }
        if (blocked) {
            toggle.setAttribute('data-bw-oid-dup-blocked', '1');
            toggle.style.setProperty('opacity', '0.55', 'important');
            toggle.style.setProperty('cursor', 'not-allowed', 'important');
        } else {
            toggle.removeAttribute('data-bw-oid-dup-blocked');
            toggle.style.removeProperty('opacity');
            toggle.style.removeProperty('cursor');
        }
    }

    function enforceDuplicateObjectIdActiveRules(table) {
        if (!table) {
            return false;
        }
        var dupMap = buildObjectIdDuplicateMap(table);
        var hasDup = Object.keys(dupMap).length > 0;
        getVentilDataRows(table).forEach(function (row) {
            var isDup = isRowObjectIdDuplicate(row, table, dupMap);
            row.setAttribute('data-bw-oid-dup', isDup ? '1' : '0');
            setActiveToggleDuplicateBlocked(row, isDup);
            if (isDup) {
                var activeCell = getActiveCell(row);
                if (activeCell && readActiveChecked(activeCell)) {
                    applySchleifeActiveToRow(row, table, false);
                    pushVentilActiveStates(row, table, false);
                }
            }
        });
        return hasDup;
    }

    function findObjectIdDuplicateWarningHost(table) {
        if (!table) {
            return null;
        }
        return table.closest('.MuiGrid-item, .MuiGrid2-root, [class*="MuiGrid"]') || table.parentElement;
    }

    function ensureObjectIdDuplicateWarning(table, doc, show) {
        if (!table || !doc) {
            return;
        }
        var host = findObjectIdDuplicateWarningHost(table);
        if (!host) {
            return;
        }
        var el = host.querySelector('#' + BW_OID_DUP_WARN_ID);
        if (!show) {
            if (el) {
                el.style.setProperty('display', 'none', 'important');
            }
            return;
        }
        if (!el) {
            el = doc.createElement('div');
            el.id = BW_OID_DUP_WARN_ID;
            el.className = 'bw-oid-dup-warn';
            el.setAttribute('role', 'alert');
            el.textContent = isTankTable(table)
                ? 'Gleiche Objekt-ID (Füllstand) in mehreren Zeilen – „Aktiv“ ist deaktiviert.'
                : BW_OID_DUP_WARN_TEXT;
            host.insertBefore(el, table);
        }
        el.style.setProperty('display', 'block', 'important');
    }

    function flashObjectIdDuplicateHint(table) {
        if (!table) {
            return;
        }
        var doc = parentDoc() || (table.ownerDocument || document);
        ensureObjectIdDuplicateWarning(table, doc, true);
    }

    function refreshObjectIdDuplicateState(table, doc) {
        if (!table || table.getAttribute('data-bw-events-table') !== '1') {
            return;
        }
        var hasDup = enforceDuplicateObjectIdActiveRules(table);
        ensureObjectIdDuplicateWarning(table, doc || parentDoc(), hasDup);
    }

    function wireObjectIdDuplicateWatch(table) {
        if (!table || table._bwOidDupBound) {
            return;
        }
        table._bwOidDupBound = true;
        function onOidFieldChange(e) {
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var oidCell = getObjectIdCell(row, table);
            if (!oidCell || !oidCell.contains(e.target)) {
                return;
            }
            row.setAttribute('data-bw-oid-user', '1');
            markActiveUserChange(row);
            refreshObjectIdDuplicateState(table, parentDoc());
        }
        table.addEventListener('input', onOidFieldChange, true);
        table.addEventListener('change', onOidFieldChange, true);
    }

    var bwSchleifeSyncTimer = null;

    function syncAllSchleifeActiveFromDp(table, doc) {
        if (!table) {
            return;
        }
        var rows = getVentilDataRows(table);
        getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
            if (err || !socket) {
                refreshObjectIdDuplicateState(table, doc);
                return;
            }
            var pending = 0;
            rows.forEach(function (row, idx) {
                if (idx >= BW_SCHLEIFE_VENTIL_MAX) {
                    return;
                }
                if (row.getAttribute('data-bw-active-user') === '1') {
                    return;
                }
                pending += 1;
                var slot = idx + 1;
                getStateViaAdmin(socket, schleifeVentilDpId(slot), function (errState, state) {
                    var val = false;
                    if (!errState && state && Object.prototype.hasOwnProperty.call(state, 'val')) {
                        val = !!state.val;
                    }
                    applySchleifeActiveToRow(row, table, val);
                    pending -= 1;
                    if (pending <= 0) {
                        refreshObjectIdDuplicateState(table, doc);
                    }
                });
            });
            if (pending <= 0) {
                refreshObjectIdDuplicateState(table, doc);
            }
        });
    }

    function scheduleSyncAllSchleifeActiveFromDp(table, doc) {
        if (!table || table._bwSchleifeSyncDone) {
            return;
        }
        if (bwSchleifeSyncTimer) {
            window.clearTimeout(bwSchleifeSyncTimer);
        }
        bwSchleifeSyncTimer = window.setTimeout(function () {
            bwSchleifeSyncTimer = null;
            syncAllSchleifeActiveFromDp(table, doc);
            table._bwSchleifeSyncDone = true;
        }, 100);
    }

    /** Schwelle.comparison: false/unten = untere Schwelle, true/oben = obere Schwelle */
    function parseVergleichOben(val, fallbackOben) {
        if (fallbackOben == null) {
            fallbackOben = true;
        }
        var s = String(val != null ? val : '').trim().toLowerCase();
        if (s === 'untere schwelle' || s === 'untere' || s === 'unten' || s === '0' || s === 'false') {
            return false;
        }
        if (s === 'obere schwelle' || s === 'obere' || s === 'oben' || s === '1' || s === 'true') {
            return true;
        }
        if (val === false || val === 0) {
            return false;
        }
        if (val === true || val === 1) {
            return true;
        }
        return !!fallbackOben;
    }

    function ventilFieldDefault(field) {
        if (field.type === 'vergleich') {
            return field.def !== false;
        }
        if (field.type === 'checkbox') {
            return false;
        }
        if (field.type === 'wahl') {
            return field.def || '';
        }
        if (field.type === 'number') {
            return 0;
        }
        return '';
    }

    function isMissingStateError(err) {
        if (!err) {
            return false;
        }
        var msg = String(err).toLowerCase();
        return msg.indexOf('not exist') >= 0 ||
            msg.indexOf('not found') >= 0 ||
            msg.indexOf('unknown') >= 0 ||
            msg.indexOf('nicht') >= 0 ||
            msg.indexOf('existiert nicht') >= 0;
    }

    function readVentilStateValue(field, sid, err, state) {
        if (err && !isMissingStateError(err)) {
            return { val: ventilFieldDefault(field), err: sid + ': ' + err };
        }
        if (!state || !Object.prototype.hasOwnProperty.call(state, 'val')) {
            return { val: ventilFieldDefault(field), err: null };
        }
        if (state.id && state.id !== sid) {
            return { val: ventilFieldDefault(field), err: null };
        }
        if (field.type === 'vergleich') {
            return { val: parseVergleichOben(state.val, false), err: null };
        }
        return { val: state.val, err: null };
    }

    function loadVentilConfigValues(socket, nr, done) {
        var values = {};
        var errors = [];
        var pending = BW_VENTIL_FIELDS.length;
        var finished = false;
        if (!pending) {
            done(null, values, errors);
            return;
        }
        var timer = window.setTimeout(function () {
            if (finished) {
                return;
            }
            finished = true;
            errors.push('Zeitüberschreitung beim Laden der Datenpunkte.');
            done(null, values, errors);
        }, 12000);
        function finishOne() {
            if (pending > 0 || finished) {
                return;
            }
            finished = true;
            window.clearTimeout(timer);
            done(null, values, errors);
        }
        BW_VENTIL_FIELDS.forEach(function (field) {
            var sid = ventilDpId(nr, field.path);
            getStateViaAdmin(socket, sid, function (err, state) {
                pending -= 1;
                var parsed = readVentilStateValue(field, sid, err, state);
                values[sid] = parsed.val;
                if (parsed.err) {
                    errors.push(parsed.err);
                }
                finishOne();
            });
        });
    }

    function fitOidInputWidth(inp) {
        if (!inp) {
            return;
        }
        // Im Trockenlauf-Raster die Spalten nicht durch min-width quetschen.
        if (inp.closest && inp.closest('.bw-vip-trocken-stack')) {
            inp.style.width = 'auto';
            inp.style.flex = '1 1 auto';
            inp.style.minWidth = '0';
            inp.style.maxWidth = '100%';
            return;
        }
        var len = String(inp.value || '').length;
        var chars = Math.max(22, len + 2);
        if (chars > 64) {
            chars = 64;
        }
        inp.style.width = 'auto';
        inp.style.flex = '1 1 auto';
        inp.style.minWidth = chars + 'ch';
        inp.style.maxWidth = 'none';
    }

    function appendVentilFieldControl(uiDoc, hostDoc, socket, nr, field, val, container, row, table) {
        var sid = ventilDpId(nr, field.path);
        function refreshLiveIfSchwelle() {
            bwSchwelleFarbeAt = 0;
            if (!field.path || field.path.indexOf('threshold.') !== 0) {
                return;
            }
            var panel = container.closest('.bw-ventil-inline-panel');
            if (panel) {
                refreshVentilLivePanel(panel, socket, nr);
            }
        }
        function refreshLiveIfOid() {
            if (field.type !== 'oid') {
                return;
            }
            var panel = container.closest('.bw-ventil-inline-panel');
            if (panel) {
                refreshVentilLivePanel(panel, socket, nr);
            }
        }
        var wrap = uiDoc.createElement('div');
        wrap.setAttribute('data-bw-vip-path', field.path);
        if (field.nur) {
            wrap.setAttribute('data-bw-wasser-nur', field.nur);
        }
        wrap.className = 'bw-vip-field' +
            (field.type === 'oid' ? ' bw-vip-field-oid' : '') +
            (field.type === 'checkbox' ? ' bw-vip-field-check' : '') +
            (field.type === 'vergleich' ? ' bw-vip-field-check' : '') +
            (field.pair ? ' bw-vip-field-pair' : '') +
            (field.type !== 'vergleich' && (field.group === 'obj-feucht' || field.group === 'obj-temp' || field.group === 'obj-wasser') ? ' bw-vip-field-threshold' : '');
        if (field.wenn) {
            wrap.setAttribute('data-bw-wenn', field.wenn);
        }
        if (field.label && !field.hideLabel) {
            appendVipFieldHead(uiDoc, wrap, field);
        }

        if (field.type === 'checkbox') {
            var checkWrap = uiDoc.createElement('label');
            checkWrap.className = field.hideLabel
                ? 'bw-vip-check bw-vip-check-inline-head'
                : 'bw-vip-check';
            var cb = uiDoc.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!val;
            cb.addEventListener('change', function () {
                var panel = wrap.closest('.bw-ventil-inline-panel');
                if (panel && (field.path === 'config.controlPump' || field.path === 'threshold.waterActive')) {
                    zeigeWasserQuelle(panel);
                }
                if (panel) {
                    zeigeSchwellenVergleich(panel);
                    aktualisiereLiveLagen(panel);
                    zeigeAktuellNachAktiv(panel);
                }
                setStateViaAdmin(socket, sid, cb.checked, function (err) {
                    if (err) {
                        alertVentilErr(hostDoc, err);
                        return;
                    }
                    refreshLiveIfSchwelle();
                    if (panel) {
                        refreshVentilLivePanel(panel, socket, nr);
                    }
                });
            });
            checkWrap.appendChild(cb);
            if (field.hideLabel) {
                var checkTxt = uiDoc.createElement('span');
                checkTxt.className = 'bw-vip-check-text';
                checkTxt.textContent = field.label;
                checkWrap.appendChild(checkTxt);
            } else if (field.label) {
                checkWrap.appendChild(uiDoc.createTextNode(' ' + field.label));
            }
            wrap.appendChild(checkWrap);
        } else if (field.type === 'oid') {
            var oidWrap = uiDoc.createElement('div');
            oidWrap.className = 'bw-vip-oid-wrap';
            var inp = uiDoc.createElement('input');
            inp.type = 'text';
            inp.className = 'bw-vip-input bw-vip-oid';
            inp.value = val != null ? String(val) : '';
            fitOidInputWidth(inp);
            inp.addEventListener('input', function () {
                fitOidInputWidth(inp);
                refreshLiveIfOid();
            });
            var pick = uiDoc.createElement('button');
            pick.type = 'button';
            pick.className = 'bw-vip-picker';
            pick.textContent = '…';
            pick.title = 'Objekt-ID wählen';
            function saveOid() {
                setStateViaAdmin(socket, sid, inp.value.trim(), function (err) {
                    if (err) {
                        alertVentilErr(hostDoc, err);
                        return;
                    }
                    refreshLiveIfOid();
                });
            }
            inp.addEventListener('change', saveOid);
            pick.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (row && table) {
                    var opened = openNativeRowObjectIdPicker(row, table, inp.value.trim(), function (chosen) {
                        inp.value = chosen || '';
                        fitOidInputWidth(inp);
                        inp.dispatchEvent(new Event('input', { bubbles: true }));
                        inp.dispatchEvent(new Event('change', { bubbles: true }));
                        saveOid();
                        refreshLiveIfOid();
                    });
                    if (opened) {
                        return;
                    }
                }
                alertVentilErr(hostDoc, 'Objektauswahl nicht verfügbar – bitte „…“ in der Tabellen-Spalte Objekt-ID verwenden.');
            });
            oidWrap.appendChild(inp);
            oidWrap.appendChild(pick);
            wrap.appendChild(oidWrap);
        } else if (field.type === 'vergleich') {
            var invertWrap = uiDoc.createElement('label');
            invertWrap.className = 'bw-vip-check bw-vip-check-inline-head';
            var invertCb = uiDoc.createElement('input');
            invertCb.type = 'checkbox';
            invertCb.checked = !parseVergleichOben(val, field.def !== false);
            invertCb.addEventListener('change', function () {
                var panel = wrap.closest('.bw-ventil-inline-panel') || wrap.closest('.bw-vip-panel');
                if (panel) {
                    zeigeSchwellenVergleich(panel);
                    zeigeWasserQuelle(panel);
                    aktualisiereLiveLagen(panel);
                }
                setStateViaAdmin(socket, sid, !invertCb.checked, function (err) {
                    if (err) {
                        alertVentilErr(hostDoc, err);
                        return;
                    }
                    refreshLiveIfSchwelle();
                });
            });
            invertWrap.appendChild(invertCb);
            var invertTxt = uiDoc.createElement('span');
            invertTxt.className = 'bw-vip-check-text';
            invertTxt.textContent = field.label || 'Schwelle invertieren';
            invertWrap.appendChild(invertTxt);
            wrap.appendChild(invertWrap);
        } else if (field.type === 'wahl') {
            var sel = uiDoc.createElement('select');
            sel.className = 'bw-vip-input bw-vip-wahl';
            (field.options || []).forEach(function (opt) {
                var option = uiDoc.createElement('option');
                option.value = opt.value;
                option.textContent = opt.label;
                option.selected = String(val || field.def || '') === opt.value;
                sel.appendChild(option);
            });
            if (field.path === 'config.waterType') {
                sel.value = String(val) === 'tank' ? 'tank' : 'analog';
            }
            if (field.path === 'config.waterState') {
                sel.value = String(val) === 'aus' ? 'aus' : 'ein';
            }
            sel.addEventListener('change', function () {
                var panel = wrap.closest('.bw-ventil-inline-panel');
                zeigeWasserQuelle(panel);
                if (panel) {
                    aktualisiereLiveLagen(panel);
                    zeigeAktuellNachAktiv(panel);
                }
                setStateViaAdmin(socket, sid, sel.value, function (err) {
                    if (err) {
                        alertVentilErr(hostDoc, err);
                        return;
                    }
                    refreshLiveIfSchwelle();
                    if (panel) {
                        refreshVentilLivePanel(panel, socket, nr);
                    }
                });
            });
            wrap.appendChild(sel);
        } else {
            var numWrap = uiDoc.createElement('div');
            numWrap.className = 'bw-vip-input-with-unit';
            var num = uiDoc.createElement('input');
            num.type = 'number';
            num.className = 'bw-vip-input bw-vip-input-num';
            if (field.min != null) {
                num.min = String(field.min);
            }
            if (field.max != null) {
                num.max = String(field.max);
            }
            if (field.step != null) {
                num.step = String(field.step);
            }
            num.value = val != null ? String(val) : '';
            if (field.path === 'config.wateringDuration' || field.path === 'config.repetitions') {
                num.addEventListener('input', function () {
                    var panel = wrap.closest('.bw-ventil-inline-panel');
                    if (panel) {
                        aktualisiereLiveLagen(panel);
                    }
                });
            }
            num.addEventListener('change', function () {
                var parsed = parseFloat(num.value);
                if (isNaN(parsed)) {
                    return;
                }
                var panelAlle = wrap.closest('.bw-ventil-inline-panel') || wrap.closest('.bw-vip-panel');
                var alleBox = panelAlle && panelAlle.querySelector('[data-bw-vip-alle="1"]');
                if (alleBox && alleBox.checked && (field.path === 'config.wateringDuration' || field.path === 'config.repetitions')) {
                    var vorgabeRel = field.path === 'config.wateringDuration'
                        ? 'control.preset.wateringDuration'
                        : 'control.preset.repetitions';
                    var spiegel = panelAlle.querySelector(field.path === 'config.wateringDuration' ? '[data-bw-alle="dauer"]' : '[data-bw-alle="wdh"]');
                    if (spiegel) {
                        spiegel.value = String(parsed);
                    }
                    setStateViaAdmin(socket, BW_ADAPTER_NS + '.' + vorgabeRel, parsed, function (err) {
                        if (err) {
                            alertVentilErr(hostDoc, err);
                            return;
                        }
                        refreshLiveIfSchwelle();
                    });
                    return;
                }
                setStateViaAdmin(socket, sid, parsed, function (err) {
                    if (err) {
                        alertVentilErr(hostDoc, err);
                        return;
                    }
                    refreshLiveIfSchwelle();
                });
            });
            numWrap.appendChild(num);
            if (field.unit && !(field.labelMeta && (field.group === 'water' || field.group === 'obj-feucht' || field.group === 'obj-temp' || field.group === 'obj-wasser'))) {
                var unitEl = uiDoc.createElement('span');
                unitEl.className = 'bw-vip-input-unit';
                unitEl.textContent = field.unit;
                numWrap.appendChild(unitEl);
            }
            wrap.appendChild(numWrap);
        }
        container.appendChild(wrap);
    }

    function renderVentilFieldsInto(uiDoc, hostDoc, socket, nr, values, panelRoot, row, table) {
        BW_VENTIL_FIELDS.forEach(function (field) {
            var sid = ventilDpId(nr, field.path);
            var groupKey = field.group || 'water';
            var host = panelRoot.querySelector('[data-bw-vip-group="' + groupKey + '"]');
            if (host) {
                var val = Object.prototype.hasOwnProperty.call(values, sid)
                    ? values[sid]
                    : ventilFieldDefault(field);
                appendVentilFieldControl(uiDoc, hostDoc, socket, nr, field, val, host, row, table);
            }
        });
        zeigeWasserQuelle(panelRoot);
        zeigeSchwellenVergleich(panelRoot);
        zeigeAktuellNachAktiv(panelRoot);
        aktualisiereLiveLagen(panelRoot);
    }

    function zeigeSchwellenVergleich(panel) {
        if (!panel) {
            return;
        }
        panel.querySelectorAll('[data-bw-wenn]').forEach(function (el) {
            el.hidden = !lesePanelCheck(panel, el.getAttribute('data-bw-wenn'));
        });
        [
            { note: 'feucht', path: 'threshold.humidityComparison' },
            { note: 'temp', path: 'threshold.temperatureComparison' }
        ].forEach(function (item) {
            var ziel = panel.querySelector('[data-bw-grenze-note="' + item.note + '"]');
            if (!ziel) {
                return;
            }
            ziel.textContent = leseVergleichObenAusPanel(panel, item.path)
                ? 'Oben: Wert darüber sperrt den Start. Bis Ende der Bewässerung ignoriert.'
                : 'Unten: Wert darunter erlaubt den Start. Bis Ende der Bewässerung ignoriert.';
        });
    }

    function leseModeCheck(panel, attr) {
        var box = panel && panel.querySelector('[' + attr + '="1"]');
        return !!(box && box.checked);
    }

    function zeigeSicherSpuelBloecke(panel) {
        if (!panel) {
            return;
        }
        var sicherAn = leseModeCheck(panel, 'data-bw-vip-sicherheit') || lesePanelCheck(panel, 'threshold.waterActive');
        var spuelAn = leseModeCheck(panel, 'data-bw-vip-pruefung');
        var sicherCard = panel.querySelector('[data-bw-vip-block="sicherheit"]');
        var spuelCard = panel.querySelector('[data-bw-vip-block="spuel"]');
        if (sicherCard) {
            if (sicherAn) {
                sicherCard.hidden = false;
                sicherCard.removeAttribute('hidden');
            } else {
                sicherCard.hidden = true;
                sicherCard.setAttribute('hidden', '');
            }
        }
        if (spuelCard) {
            if (spuelAn) {
                spuelCard.hidden = false;
                spuelCard.removeAttribute('hidden');
            } else {
                spuelCard.hidden = true;
                spuelCard.setAttribute('hidden', '');
            }
        }
    }

    function zeigeWasserQuelle(panel) {
        if (!panel) {
            return;
        }
        zeigeSicherSpuelBloecke(panel);
        var sel = panel.querySelector('[data-bw-vip-path="config.waterType"] select');
        if (sel && sel.value !== 'tank' && sel.value !== 'analog') {
            sel.value = 'analog';
        }
        var art = sel && sel.value === 'tank' ? 'tank' : 'analog';
        var zustandSel = panel.querySelector('[data-bw-vip-path="config.waterState"] select');
        var zustand = zustandSel ? String(zustandSel.value || 'ein') : 'ein';
        panel.querySelectorAll('[data-bw-wasser-nur]').forEach(function (el) {
            var nur = el.getAttribute('data-bw-wasser-nur');
            var zeigen = nur === art;
            el.hidden = !zeigen;
            if (zeigen) {
                el.removeAttribute('hidden');
                el.style.removeProperty('display');
            } else {
                el.setAttribute('hidden', '');
                el.style.setProperty('display', 'none', 'important');
            }
        });
        [
            'config.waterSensor',
            'config.waterType',
            'config.waterState',
            'threshold.waterTime',
            'threshold.invertWaterTime',
            'threshold.waterDelay',
            'threshold.waterDelayOff'
        ].forEach(function (path) {
            var el = panel.querySelector('[data-bw-vip-path="' + path + '"]');
            if (!el) {
                return;
            }
            el.hidden = false;
            el.removeAttribute('hidden');
            el.style.setProperty('display', 'flex', 'important');
            el.style.setProperty('visibility', 'visible', 'important');
            el.style.setProperty('opacity', '1', 'important');
            el.style.setProperty('max-height', 'none', 'important');
            el.style.setProperty('overflow', 'visible', 'important');
        });
        var note = panel.querySelector('[data-bw-wasser-note]');
        if (note) {
            if (art === 'analog') {
                note.textContent = zustand === 'aus'
                    ? 'Schalter: Aus sperrt.'
                    : 'Schalter: Ein sperrt.';
            } else if (leseVergleichObenAusPanel(panel, 'threshold.waterComparison')) {
                note.textContent = 'Unter der oberen Schwelle pausiert die Schleife, die Pumpe füllt bis zur oberen Schwelle.';
            } else {
                note.textContent = 'Unter der unteren Schwelle pausiert die Schleife, die Pumpe füllt bis zur unteren Schwelle.';
            }
        }
        var sensorHead = panel.querySelector('[data-bw-vip-path="config.waterSensor"] .bw-vip-col-head');
        if (sensorHead) {
            sensorHead.textContent = art === 'analog' ? 'Kontakt' : 'Füllstand';
        }
    }

    var bwOpenInlinePanelRow = null;

    function getInlinePanelRow(dataRow) {
        if (!dataRow || !dataRow.nextElementSibling) {
            return null;
        }
        var next = dataRow.nextElementSibling;
        return next.getAttribute('data-bw-inline-panel') === '1' ? next : null;
    }

    function closeInlinePanelRow(panelRow, dataRow) {
        if (panelRow) {
            var panel = panelRow.querySelector('.bw-ventil-inline-panel');
            if (panel) {
                stopVentilLivePanel(panel);
            }
            panelRow.remove();
        }
        if (dataRow) {
            var btn = dataRow.querySelector('[data-bw-edit-btn="1"] .bw-edit-btn');
            if (btn) {
                btn.classList.remove('bw-edit-btn-active');
            }
            var nameTable = dataRow.closest('.MuiTable-root');
            if (isPumpTable(nameTable) && !isTankTable(nameTable)) {
                malePumpNameAusCache(dataRow, nameTable, pumpNameNr(dataRow, nameTable));
            }
        }
        if (bwOpenInlinePanelRow === dataRow) {
            bwOpenInlinePanelRow = null;
        }
    }

    function closeAllInlinePanels(table) {
        if (!table) {
            return;
        }
        table.querySelectorAll('tr[data-bw-inline-panel="1"]').forEach(function (tr) {
            var offen = tr.querySelector('.bw-ventil-inline-panel');
            if (offen) stopVentilLivePanel(offen);
            tr.remove();
        });
        table.querySelectorAll('[data-bw-edit-btn="1"] .bw-edit-btn').forEach(function (btn) {
            btn.classList.remove('bw-edit-btn-active');
        });
        bwOpenInlinePanelRow = null;
    }

    function countVentilTableColumns(table) {
        var headRow = table.querySelector('.MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr');
        if (!headRow) {
            return 6;
        }
        var n = headRow.querySelectorAll('.MuiTableCell-root, th, td').length;
        return n > 0 ? n : 6;
    }

    function formatVentilLiveDisplay(row, val) {
        if (row.type === 'checkbox') {
            return val ? 'Ein' : 'Aus';
        }
        if (row.type === 'indicator') {
            return val ? 'Ja' : 'Nein';
        }
        if (row.type === 'wetter') {
            var roh = val == null ? '' : String(val).trim();
            if (!roh || roh === 'Keine Daten' || roh === '–' || roh === '-') {
                return 'kein Messwert';
            }
            var wn = Number(roh);
            if (!Number.isNaN(wn)) {
                var wt = row.unit === '\u00B0C' ? wn.toFixed(1) : String(Math.round(wn * 10) / 10);
                return row.unit ? wt + ' ' + row.unit : wt;
            }
            return roh;
        }
        if (row.type === 'sensor') {
            if (val === null || val === undefined || val === '') {
                return '';
            }
            var sn = Number(val);
            if (!Number.isNaN(sn)) {
                var st = row.unit === '\u00B0C' ? sn.toFixed(1) : String(Math.round(sn * 10) / 10);
                return row.unit ? st + ' ' + row.unit : st;
            }
            return String(val);
        }
        if (row.type === 'vergleich') {
            return parseVergleichOben(val, false) ? 'Oben' : 'Unten';
        }
        if (row.type === 'number') {
            if (val === null || val === undefined || val === '') {
                return '—';
            }
            var num = Number(val);
            if (Number.isNaN(num)) {
                return String(val);
            }
            var text = row.unit === '\u00B0C' ? num.toFixed(1) : String(num);
            return row.unit ? text + ' ' + row.unit : text;
        }
        return val == null || val === '' ? '—' : String(val);
    }

    function updateVentilLiveValEl(valEl, row, val) {
        if (!valEl) {
            return;
        }
        valEl.textContent = formatVentilLiveDisplay(row, val);
        valEl.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
        if (row.type === 'checkbox') {
            valEl.classList.add(val ? 'bw-live-on' : 'bw-live-off');
        } else if (row.type === 'indicator') {
            valEl.classList.add(val ? 'bw-live-alarm' : 'bw-live-on');
        }
    }

    function readOidFromPanelInput(panel, sensorPath) {
        if (!panel || !sensorPath) {
            return '';
        }
        var group = sensorPath === 'config.humiditySensor' ? 'obj-feucht'
            : (sensorPath === 'config.waterSensor' ? 'obj-wasser' : 'obj-temp');
        var host = panel.querySelector('[data-bw-vip-group="' + group + '"]');
        var inp = host ? host.querySelector('input.bw-vip-oid') : null;
        return inp ? String(inp.value || '').trim() : '';
    }

    function refreshVentilLiveRow(panel, socket, nr, row, valEl, done) {
        if (!valEl || !valEl.isConnected) {
            if (typeof done === 'function') {
                done();
            }
            return;
        }
        if (row.type === 'lage' && row.quelle === 'wasser') {
            getStateViaAdmin(socket, ventilDpId(nr, 'threshold.waterPosition'), function (err, st) {
                if (!err && st && st.val != null) {
                    panel._bwWasserLageDp = String(st.val);
                }
                if (typeof done === 'function') {
                    done();
                }
            });
            return;
        }
        if (row.type === 'wetter' && row.mess) {
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.' + row.mess, function (err, state) {
                if (valEl.isConnected && !isTimeoutError(err)) {
                    var sv = state && Object.prototype.hasOwnProperty.call(state, 'val') ? state.val : null;
                    updateVentilLiveValEl(valEl, row, sv);
                }
                if (typeof done === 'function') {
                    done();
                }
            });
            return;
        }
        if (row.type === 'lage' || row.type === 'zeit' || row.type === 'wetter-lage' || row.type === 'gesamt' || row.type === 'hinweis') {
            if (typeof done === 'function') {
                done();
            }
            return;
        }
        if (row.type === 'pumpe') {
            getStateViaAdmin(socket, ventilDpId(nr, 'config.controlPump'), function (errAktiv, stAktiv) {
                if (!valEl.isConnected) {
                    if (typeof done === 'function') {
                        done();
                    }
                    return;
                }
                var steuern = !errAktiv && stAktiv && (stAktiv.val === true || stAktiv.val === 1 || stAktiv.val === 'true');
                if (!steuern) {
                    valEl.textContent = 'aus';
                    valEl.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
                    valEl.classList.add('bw-live-off');
                    if (typeof done === 'function') {
                        done();
                    }
                    return;
                }
                getStateViaAdmin(socket, ventilDpId(nr, 'config.pumpOutput'), function (errOid, stOid) {
                    var oid = !errOid && stOid && stOid.val != null ? String(stOid.val).trim() : '';
                    if (!oid) {
                        valEl.textContent = '—';
                        valEl.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
                        if (typeof done === 'function') {
                            done();
                        }
                        return;
                    }
                    getStateViaAdmin(socket, oid, function (errHw, stHw) {
                        var an = !errHw && stHw && (stHw.val === true || stHw.val === 1 || stHw.val === 'true' || stHw.val === 'ein' || stHw.val === 'on');
                        valEl.textContent = an ? 'Ein' : 'Aus';
                        valEl.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
                        valEl.classList.add(an ? 'bw-live-on' : 'bw-live-off');
                        if (typeof done === 'function') {
                            done();
                        }
                    });
                });
            });
            return;
        }
        if (row.type === 'sensor' && row.sensorPath) {
            var cfgId = ventilDpId(nr, row.sensorPath);
            getStateViaAdmin(socket, cfgId, function (err, cfgState) {
                if (!valEl.isConnected) {
                    if (typeof done === 'function') {
                        done();
                    }
                    return;
                }
                var oid = '';
                if (!isTimeoutError(err) && cfgState && cfgState.val != null) {
                    oid = String(cfgState.val).trim();
                }
                if (!oid) {
                    oid = readOidFromPanelInput(panel, row.sensorPath);
                }
                if (!oid) {
                    updateVentilLiveValEl(valEl, row, null);
                    if (typeof done === 'function') {
                        done();
                    }
                    return;
                }
                getStateViaAdmin(socket, oid, function (err2, sensorState) {
                    if (valEl.isConnected && !isTimeoutError(err2)) {
                        var sv = sensorState && Object.prototype.hasOwnProperty.call(sensorState, 'val')
                            ? sensorState.val
                            : null;
                        updateVentilLiveValEl(valEl, row, sv);
                    }
                    if (typeof done === 'function') {
                        done();
                    }
                });
            });
            return;
        }
        var sid = ventilDpId(nr, row.path);
        getStateViaAdmin(socket, sid, function (err, state) {
            if (valEl.isConnected && !isTimeoutError(err)) {
                var field = { type: row.type, unit: row.unit };
                var parsed = readVentilStateValue(field, sid, err, state);
                updateVentilLiveValEl(valEl, row, parsed.val);
            }
            if (typeof done === 'function') {
                done();
            }
        });
    }

