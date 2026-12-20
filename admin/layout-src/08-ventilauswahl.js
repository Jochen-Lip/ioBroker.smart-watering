    function refreshTab1VentilMode(doc) {
        if (bwVentilModeLoaded || !doc || !doc.querySelector('[data-bw-ventil-mode-toggle="1"]')) {
            return;
        }
        bwVentilModeLoaded = true;
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                bwVentilModeLoaded = false;
                return;
            }
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.loopControl.active', function (e2, state) {
                if (e2 || !state || !Object.prototype.hasOwnProperty.call(state, 'val')) {
                    bwVentilModeLoaded = false;
                    return;
                }
                var soll = ventilModusWahl();
                if (soll !== null || Date.now() < bwVentilModeHoldUntil) {
                    if (soll !== null) {
                        bwZeitsteuerungLive = !!soll;
                        bwVentilModeFromDp = true;
                        var heldBtn = doc.querySelector('[data-bw-ventil-mode-toggle="1"]');
                        if (heldBtn) {
                            syncVentilModeToggle(heldBtn, !!soll);
                        }
                    }
                    return;
                }
                bwZeitsteuerungLive = ausgangIstAn(state.val);
                bwVentilModeFromDp = true;
                var liveBtn = doc.querySelector('[data-bw-ventil-mode-toggle="1"]');
                if (liveBtn) {
                    syncVentilModeToggle(liveBtn, bwZeitsteuerungLive);
                }
                applyTab1AusgangLock(doc);
            });
        });
    }

    var bwAusgangCache = {};
    var bwAusgangHold = {};
    var bwZeitsteuerungLive = null;
    var bwVentilModeHoldUntil = 0;
    var bwAusgangBusy = false;
    var bwAusgangAt = 0;

    function ausgangIstAn(val) {
        if (val === true || val === 1) {
            return true;
        }
        var s = String(val == null ? '' : val).trim().toLowerCase();
        return s === 'true' || s === '1' || s === 'on' || s === 'ein' || s === 'an';
    }

    function tab1ZeitOn(doc) {
        if (bwZeitsteuerungLive !== null) {
            return bwZeitsteuerungLive;
        }
        var master = doc && doc.querySelector('[data-bw-ventil-mode-toggle="1"]');
        return !!(master && master.getAttribute('data-bw-active') === '1');
    }

    function tab1RowAusgangId(row, table) {
        var raw = normalizeObjectIdKey(getObjectIdCellValue(getObjectIdCell(row, table)));
        var nr = parseVentilNrFromObjectId(raw);
        if (nr < 1) {
            nr = ventilIdentityNr(row, table);
        }
        var kanal = nr ? (BW_ADAPTER_NS + '.valve' + nr) : '';
        if (raw && raw !== kanal) {
            return raw;
        }
        return '';
    }

    function tab1NurDiesesVentilAn(table, aktiveZeile, nr, socket) {
        if (!table) {
            return;
        }
        var gesehen = {};
        getVentilDataRows(table).forEach(function (row) {
            var other = ventilIdentityNr(row, table);
            var sw = tab1RowSwitch(row);
            var diese = row === aktiveZeile;
            if (diese) {
                row.setAttribute('data-bw-ausgang-row', '1');
            } else {
                row.removeAttribute('data-bw-ausgang-row');
            }
            if (sw) {
                syncActiveToggle(sw, diese);
            }
            if (!other || other === nr || gesehen[other]) {
                return;
            }
            gesehen[other] = true;
            var id = tab1RowAusgangId(row, table);
            if (!id) {
                return;
            }
            bwAusgangCache[id] = false;
            if (socket) {
                setStateViaAdmin(socket, id, false, function () {});
            }
        });
    }

    function tab1RowSwitch(row) {
        var cell = getActiveCell(row);
        return cell ? cell.querySelector('[data-bw-active-toggle="1"]') : null;
    }

    var bwWartungCache = {};
    var bwWartungTabCache = {};
    var bwParallelCache = {};
    var bwParallelAuswahlCache = {};
    var bwWartungBusy = false;
    var bwWartungAt = 0;

    function wartungStateId(nr) {
        return ventilDpId(nr, 'config.maintenance');
    }

    function wartungTabStateId(nr) {
        return ventilDpId(nr, 'config.underMaintenance');
    }

    function stateIstAn(state) {
        return !!(state && (state.val === true || state.val === 1 || state.val === '1' || state.val === 'true'));
    }

    function wartungArt(nr) {
        if (bwWartungTabCache[nr]) {
            return 'wartung';
        }
        if (bwWartungCache[nr]) {
            return 'reparatur';
        }
        return '';
    }

    function parallelStateId(nr) {
        return ventilDpId(nr, 'config.Parallel');
    }

    function parallelVentileStateId(nr) {
        return ventilDpId(nr, 'config.parallelValves');
    }

    function ensureWartungState(socket, nr, done) {
        var id = wartungStateId(nr);
        getObjectViaAdmin(socket, id, function (err, existing) {
            if (existing && existing.type === 'state') {
                done(null, id);
                return;
            }
            setObjectViaAdmin(socket, id, {
                type: 'state',
                common: {
                    name: 'Ventil ' + nr + ' Reparatur',
                    type: 'boolean',
                    role: 'switch',
                    read: true,
                    write: true,
                    def: false
                },
                native: {}
            }, function (setErr) {
                done(setErr || null, id);
            });
        });
    }

    function applyWartungRow(row, table, art) {
        if (!row || !table || !isTab1VentilTable(table)) {
            return;
        }
        var wartung = art === 'wartung' || art === 'reparatur';
        if (wartung) {
            row.setAttribute('data-bw-wartung', '1');
            row.setAttribute('data-bw-wartung-art', art);
        } else {
            row.removeAttribute('data-bw-wartung');
            row.removeAttribute('data-bw-wartung-art');
        }
        var nameCell = getNameCell(row, table);
        if (nameCell) {
            var label = nameCell.querySelector('[data-bw-wartung-label="1"]');
            if (wartung) {
                if (!label) {
                    label = row.ownerDocument.createElement('div');
                    label.setAttribute('data-bw-wartung-label', '1');
                    nameCell.appendChild(label);
                }
                label.textContent = art === 'wartung' ? 'WARTUNG' : 'REPARATUR';
            } else if (label) {
                label.remove();
            }
        }
        var oidCell = getObjectIdCell(row, table);
        if (oidCell) {
            oidCell.setAttribute('data-bw-object-id-cell', '1');
            oidCell.querySelectorAll('input, textarea').forEach(function (inp) {
                if (inp.type === 'checkbox' || inp.type === 'radio') {
                    return;
                }
                if (wartung) {
                    inp.setAttribute('readonly', 'readonly');
                } else {
                    inp.removeAttribute('readonly');
                }
            });
        }
        var sw = tab1RowSwitch(row);
        if (sw) {
            if (wartung) {
                sw.setAttribute('data-bw-manual-locked', '1');
                sw.style.setProperty('pointer-events', 'none', 'important');
                sw.style.setProperty('cursor', 'not-allowed', 'important');
            } else {
                sw.removeAttribute('data-bw-manual-locked');
                sw.style.removeProperty('pointer-events');
                sw.style.setProperty('cursor', 'pointer', 'important');
            }
        }
        var edit = row.querySelector('[data-bw-edit-btn="1"]');
        if (edit) {
            if (wartung) {
                edit.setAttribute('data-bw-wartung-konfig', '1');
            } else {
                edit.removeAttribute('data-bw-wartung-konfig');
            }
        }
        lockWartungRowControls(row, wartung);
        ensureWartungClickBlock(table);
    }

    function wartungLockNodes(row) {
        var nodes = [];
        var seen = [];
        function add(el) {
            if (!el || seen.indexOf(el) >= 0) {
                return;
            }
            if (el.closest && el.closest('[data-bw-edit-btn="1"]')) {
                return;
            }
            seen.push(el);
            nodes.push(el);
        }
        row.querySelectorAll('[data-bw-role="up"], [data-bw-role="down"], [data-bw-role="del"], [data-bw-dots-wrap="1"], [data-bw-dots-inner="1"], [data-bw-name-pencil="1"], [data-bw-active-toggle="1"]').forEach(add);
        row.querySelectorAll('button, [role="button"]').forEach(function (btn) {
            var label = (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
            if (label.indexOf('löschen') >= 0 || label.indexOf('delete') >= 0 || label.indexOf('nach oben') >= 0 || label.indexOf('nach unten') >= 0 || label === '...') {
                add(btn);
            }
        });
        return nodes;
    }

    function lockWartungRowControls(row, on) {
        wartungLockNodes(row).forEach(function (el) {
            if (on) {
                el.setAttribute('data-bw-wartung-lock', '1');
                el.style.setProperty('pointer-events', 'none', 'important');
                el.style.setProperty('cursor', 'not-allowed', 'important');
                el.style.setProperty('opacity', '0.4', 'important');
            } else if (el.getAttribute('data-bw-wartung-lock') === '1') {
                el.removeAttribute('data-bw-wartung-lock');
                el.style.removeProperty('pointer-events');
                el.style.removeProperty('cursor');
                el.style.removeProperty('opacity');
            }
        });
    }

    function ensureWartungClickBlock(table) {
        if (!table || table._bwWartungClickBlock) {
            return;
        }
        table._bwWartungClickBlock = true;
        function block(e) {
            var row = e.target.closest && e.target.closest('tr');
            if (!row || row.getAttribute('data-bw-wartung') !== '1') {
                return;
            }
            if (e.target.closest('[data-bw-edit-btn="1"]')) {
                return;
            }
            var hit = e.target.closest('[data-bw-wartung-lock="1"], [data-bw-role="up"], [data-bw-role="down"], [data-bw-role="del"], [data-bw-dots-wrap="1"], [data-bw-dots-inner="1"], [data-bw-name-pencil="1"], [data-bw-active-toggle="1"]');
            if (!hit || hit.closest('[data-bw-edit-btn="1"]')) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        }
        table.addEventListener('mousedown', block, true);
        table.addEventListener('click', block, true);
    }

    function applyWartungRows(table) {
        if (!table || !isTab1VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var nr = resolveVentilNrForRow(row, table);
            applyWartungRow(row, table, wartungArt(nr));
        });
        applyParallelRows(table);
    }

    function refreshTab1Wartung(table, doc) {
        applyWartungRows(table);
        var now = Date.now();
        if (bwWartungBusy || (now - bwWartungAt) < 1500) {
            return;
        }
        bwWartungBusy = true;
        bwWartungAt = now;
        getAdminSocketAsync(doc, function (err, socket) {
            bwWartungBusy = false;
            if (err || !socket || !table.isConnected) {
                return;
            }
            getVentilDataRows(table).forEach(function (row) {
                var nr = resolveVentilNrForRow(row, table);
                getStateViaAdmin(socket, wartungStateId(nr), function (gErr, state) {
                    if (gErr || !row.isConnected) {
                        return;
                    }
                    bwWartungCache[nr] = stateIstAn(state);
                    applyWartungRow(row, table, wartungArt(nr));
                    applyParallelRows(table);
                });
                getStateViaAdmin(socket, wartungTabStateId(nr), function (gErr, state) {
                    if (gErr || !row.isConnected) {
                        return;
                    }
                    bwWartungTabCache[nr] = stateIstAn(state);
                    applyWartungRow(row, table, wartungArt(nr));
                    applyParallelRows(table);
                });
            });
        });
    }

    var bwSpuelCache = {};

    function spuelStateId(nr) {
        return ventilDpId(nr, 'config.flushMode');
    }

    function sicherheitStateId(nr) {
        return ventilDpId(nr, 'threshold.waterActive');
    }

    function ensureSpuelState(socket, nr, done) {
        var id = spuelStateId(nr);
        getObjectViaAdmin(socket, id, function (err, existing) {
            if (existing && existing.type === 'state') {
                done(null, id);
                return;
            }
            setObjectViaAdmin(socket, id, {
                type: 'state',
                common: {
                    name: 'Ventil ' + nr + ' Spülbetrieb',
                    type: 'boolean',
                    role: 'switch',
                    read: true,
                    write: true,
                    def: false
                },
                native: {}
            }, function (setErr) {
                done(setErr || null, id);
            });
        });
    }

    function bindWartungControl(panel, hostDoc, socket, nr, row, table) {
        if (!panel || !socket || !nr) {
            return;
        }
        var box = panel.querySelector('[data-bw-vip-wartung="1"]');
        var inWart = panel.querySelector('[data-bw-vip-inwartung="1"]');
        var pruef = panel.querySelector('[data-bw-vip-pruefung="1"]');
        var sicher = panel.querySelector('[data-bw-vip-sicherheit="1"]');
        if (!box || box.getAttribute('data-bw-wartung-wired') === '1') {
            return;
        }
        box.setAttribute('data-bw-wartung-wired', '1');
        if (inWart) {
            inWart.setAttribute('data-bw-inwartung-wired', '1');
        }
        if (pruef) {
            pruef.setAttribute('data-bw-pruefung-wired', '1');
        }
        if (sicher) {
            sicher.setAttribute('data-bw-sicherheit-wired', '1');
        }
        function male() {
            box.checked = !!bwWartungCache[nr] && !bwWartungTabCache[nr];
            if (inWart) {
                inWart.checked = !!bwWartungTabCache[nr];
            }
            if (pruef) {
                pruef.checked = !!bwSpuelCache[nr];
            }
            zeigeAktuellNachAktiv(panel);
            if (typeof zeigeSicherSpuelBloecke === 'function') {
                zeigeSicherSpuelBloecke(panel);
            } else if (typeof zeigeWasserQuelle === 'function') {
                zeigeWasserQuelle(panel);
            }
            var live = livePanelRow(panel, row, table);
            if (live.row && live.table) {
                applyWartungRow(live.row, live.table, wartungArt(nr));
                applyParallelRows(live.table);
            }
        }
        function paint(val) {
            bwWartungCache[nr] = !!val;
            male();
        }
        function leseZeilenAusgang() {
            var live = livePanelRow(panel, row, table);
            if (!live.row || !live.table) {
                return '';
            }
            var cell = getObjectIdCell(live.row, live.table);
            return cell ? String(getObjectIdCellValue(cell) || '').trim() : '';
        }
        function schreibeWartungDirekt(an, done) {
            function senden(oid) {
                if (!oid) {
                    if (an) {
                        if (done) {
                            done('kein Ausgang');
                        }
                        return;
                    }
                    setStateViaAdmin(socket, wartungTabStateId(nr), false, function (err) {
                        if (done) {
                            done(err || null);
                        }
                    });
                    return;
                }
                setStateViaAdmin(socket, BW_ADAPTER_NS + '.maintenance.direct', oid + '\t' + (an ? '1' : '0'), function (err) {
                    if (done) {
                        done(err || null);
                    }
                });
            }
            var oid = leseZeilenAusgang();
            if (oid) {
                senden(oid);
                return;
            }
            getStateViaAdmin(socket, ventilDpId(nr, 'config.valve' + nr + 'Ausgang'), function (err, state) {
                var id = !err && state && state.val != null ? String(state.val).trim() : '';
                senden(id);
            });
        }
        ensureWartungState(socket, nr, function () {
            getStateViaAdmin(socket, wartungStateId(nr), function (err, state) {
                if (!box.isConnected) {
                    return;
                }
                paint(!err && stateIstAn(state));
            });
            getStateViaAdmin(socket, wartungTabStateId(nr), function (err, state) {
                if (!box.isConnected) {
                    return;
                }
                bwWartungTabCache[nr] = !err && stateIstAn(state);
                paint(!!bwWartungCache[nr]);
            });
        });
        ensureSpuelState(socket, nr, function () {
            getStateViaAdmin(socket, spuelStateId(nr), function (err, state) {
                if (!pruef || !pruef.isConnected) {
                    return;
                }
                bwSpuelCache[nr] = !err && stateIstAn(state);
                male();
            });
        });
        if (sicher) {
            getStateViaAdmin(socket, sicherheitStateId(nr), function (err, state) {
                if (!sicher.isConnected) {
                    return;
                }
                sicher.checked = !err && stateIstAn(state);
                if (typeof zeigeWasserQuelle === 'function') {
                    zeigeWasserQuelle(panel);
                }
            });
        }
        box.addEventListener('change', function () {
            var next = !!box.checked;
            if (next) {
                bwWartungTabCache[nr] = false;
            }
            paint(next);
            ensureWartungState(socket, nr, function (ensureErr) {
                if (ensureErr) {
                    alertVentilErr(hostDoc, ensureErr);
                    return;
                }
                function schreibeReparatur() {
                    setStateViaAdmin(socket, wartungStateId(nr), next, function (setErr) {
                        if (setErr) {
                            alertVentilErr(hostDoc, setErr);
                            paint(!next);
                        }
                    });
                }
                if (next) {
                    schreibeWartungDirekt(false, schreibeReparatur);
                    return;
                }
                schreibeReparatur();
            });
        });
        if (inWart) {
            inWart.addEventListener('change', function () {
                var next = !!inWart.checked;
                if (!next) {
                    bwWartungTabCache[nr] = false;
                    male();
                    schreibeWartungDirekt(false, function (err) {
                        if (err && String(err) !== 'kein Ausgang') {
                            alertVentilErr(hostDoc, err);
                        }
                    });
                    return;
                }
                schreibeWartungDirekt(true, function (err) {
                    if (err) {
                        if (String(err) !== 'kein Ausgang') {
                            alertVentilErr(hostDoc, err);
                        }
                        bwWartungTabCache[nr] = false;
                        male();
                        return;
                    }
                    bwWartungCache[nr] = false;
                    bwWartungTabCache[nr] = true;
                    male();
                    setStateViaAdmin(socket, wartungStateId(nr), false, function () {});
                });
            });
        }
        if (pruef) {
            pruef.addEventListener('change', function () {
                var next = !!pruef.checked;
                bwSpuelCache[nr] = next;
                male();
                ensureSpuelState(socket, nr, function (ensureErr) {
                    if (ensureErr) {
                        alertVentilErr(hostDoc, ensureErr);
                        bwSpuelCache[nr] = !next;
                        male();
                        return;
                    }
                    setStateViaAdmin(socket, spuelStateId(nr), next, function (setErr) {
                        if (setErr) {
                            alertVentilErr(hostDoc, setErr);
                            bwSpuelCache[nr] = !next;
                            male();
                        }
                    });
                });
            });
        }
        if (sicher) {
            sicher.addEventListener('change', function () {
                var next = !!sicher.checked;
                if (typeof zeigeWasserQuelle === 'function') {
                    zeigeWasserQuelle(panel);
                }
                setStateViaAdmin(socket, sicherheitStateId(nr), next, function (setErr) {
                    if (setErr) {
                        alertVentilErr(hostDoc, setErr);
                        sicher.checked = !next;
                        if (typeof zeigeWasserQuelle === 'function') {
                            zeigeWasserQuelle(panel);
                        }
                        return;
                    }
                    zeigeAktuellNachAktiv(panel);
                    refreshVentilLivePanel(panel, socket, nr);
                });
            });
        }
    }

    function livePanelRow(panel, row, table) {
        var liveRow = row && row.isConnected ? row : null;
        var panelTr = panel && panel.closest ? panel.closest('tr') : null;
        var prev = panelTr && panelTr.previousElementSibling;
        if ((!liveRow || liveRow.querySelector('.bw-ventil-inline-panel')) && prev && prev.getAttribute('data-bw-inline-panel') !== '1') {
            liveRow = prev;
        }
        var liveTable = table && table.isConnected ? table : null;
        if (!liveTable && liveRow && liveRow.closest) {
            liveTable = liveRow.closest('table');
        }
        return { row: liveRow, table: liveTable };
    }

    function ensureParallelState(socket, nr, done) {
        var id = parallelStateId(nr);
        getObjectViaAdmin(socket, id, function (err, existing) {
            if (existing && existing.type === 'state') {
                done(null, id);
                return;
            }
            setObjectViaAdmin(socket, id, {
                type: 'state',
                common: {
                    name: 'Ventil ' + nr + ' Parallelbetrieb',
                    type: 'boolean',
                    role: 'switch',
                    read: true,
                    write: true,
                    def: false
                },
                native: {}
            }, function (setErr) {
                done(setErr || null, id);
            });
        });
    }

    function parseParallelAuswahl(val) {
        var gesehen = {};
        var liste = [];
        String(val == null ? '' : val).split(/[^0-9]+/).forEach(function (teil) {
            var n = parseInt(teil, 10) || 0;
            if (n > 0 && !gesehen[n]) {
                gesehen[n] = true;
                liste.push(n);
            }
        });
        liste.sort(function (a, b) {
            return a - b;
        });
        return liste;
    }

    function formatParallelAuswahl(liste) {
        return parseParallelAuswahl((liste || []).join(',')).join(',');
    }

    function tab1Tabelle(doc) {
        var root = getAdapterRoot(doc || parentDoc());
        if (!root) {
            return null;
        }
        var tables = root.querySelectorAll('table, .MuiTable-root');
        var i;
        for (i = 0; i < tables.length; i += 1) {
            if (isTab1VentilTable(tables[i])) {
                return tables[i];
            }
        }
        return null;
    }

    function tab1VentilName(row, table, nr) {
        var cell = row && table ? getNameCell(row, table) : null;
        var input = cell ? cell.querySelector('input, .MuiInputBase-input') : null;
        var name = input ? String(input.value || '').trim() : '';
        if (!name) {
            name = 'valve' + nr;
        }
        return name;
    }

    function tabelleFuerPanel(panel, row, table) {
        if (table && table.isConnected) {
            return table;
        }
        var live = livePanelRow(panel, row, table);
        if (live.table && live.table.isConnected) {
            return live.table;
        }
        var tr = panel && panel.closest ? panel.closest('tr') : null;
        var prev = tr && tr.previousElementSibling;
        var fromPrev = prev && prev.closest ? prev.closest('table, .MuiTable-root') : null;
        if (fromPrev) {
            return fromPrev;
        }
        var fromPanel = panel && panel.closest ? panel.closest('table, .MuiTable-root') : null;
        if (fromPanel) {
            return fromPanel;
        }
        return tab1Tabelle(panel && panel.ownerDocument);
    }

    function tab1ParallelKandidaten(table, eigeneNr, eigeneRow) {
        var liste = [];
        var gesehen = {};
        if (!table) {
            return liste;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            if (eigeneRow && row === eigeneRow) {
                return;
            }
            var n = ventilIdentityNr(row, table);
            if (!n) {
                n = idx + 1;
            }
            if (!n || n === eigeneNr || gesehen[n]) {
                return;
            }
            gesehen[n] = true;
            liste.push({ nr: n, name: tab1VentilName(row, table, n), row: row });
        });
        if (!liste.length) {
            getVentilDataRows(table).forEach(function (row, idx) {
                if (eigeneRow && row === eigeneRow) {
                    return;
                }
                var n = idx + 1;
                if (n === eigeneNr || gesehen[n]) {
                    return;
                }
                gesehen[n] = true;
                liste.push({ nr: n, name: tab1VentilName(row, table, n), row: row });
            });
        }
        liste.sort(function (a, b) {
            return a.nr - b.nr;
        });
        return liste;
    }

    function ensureParallelVentileState(socket, nr, done) {
        var id = parallelVentileStateId(nr);
        getObjectViaAdmin(socket, id, function (err, existing) {
            if (existing && existing.type === 'state') {
                done(null, id);
                return;
            }
            setObjectViaAdmin(socket, id, {
                type: 'state',
                common: {
                    name: 'Ventil ' + nr + ' Parallel-Ventile',
                    type: 'string',
                    role: 'text',
                    read: true,
                    write: true,
                    def: ''
                },
                native: {}
            }, function (setErr) {
                done(setErr || null, id);
            });
        });
    }

    var PARALLEL_MARK_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><g fill="none" stroke="#9e9e9e" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.2H15"/><path d="M11.2 3.8 15.6 7.2 11.2 10.6"/><path d="M3.5 16.8H15"/><path d="M11.2 13.4 15.6 16.8 11.2 20.2"/></g></svg>';

    function applyParallelRow(row, table, on, titel) {
        if (!row || !table || !isTab1VentilTable(table)) {
            return;
        }
        var parallel = !!on;
        if (parallel) {
            row.setAttribute('data-bw-parallel', '1');
        } else {
            row.removeAttribute('data-bw-parallel');
        }
        var nameCell = getNameCell(row, table);
        if (!nameCell) {
            return;
        }
        var mark = nameCell.querySelector('[data-bw-parallel-mark="1"]');
        var pencil = nameCell.querySelector('[data-bw-name-pencil="1"]');
        if (parallel) {
            if (!mark) {
                mark = row.ownerDocument.createElement('span');
                mark.setAttribute('data-bw-parallel-mark', '1');
            }
            mark.innerHTML = PARALLEL_MARK_SVG;
            mark.setAttribute('title', titel || 'Parallelbetrieb');
            mark.setAttribute('aria-label', 'Parallelbetrieb');
            if (pencil && pencil.parentNode) {
                pencil.parentNode.insertBefore(mark, pencil);
                pencil.style.setProperty('display', 'none', 'important');
                pencil.style.setProperty('width', '0', 'important');
                pencil.style.setProperty('min-width', '0', 'important');
                pencil.style.setProperty('margin', '0', 'important');
            } else if (mark.parentNode !== nameCell) {
                nameCell.appendChild(mark);
            }
        } else {
            if (mark) {
                mark.remove();
            }
            if (pencil) {
                pencil.style.setProperty('display', 'inline-flex', 'important');
                pencil.style.setProperty('width', ERASER_BTN_SIZE + 'px', 'important');
                pencil.style.setProperty('min-width', ERASER_BTN_SIZE + 'px', 'important');
                pencil.style.setProperty('margin', '0 0 0 4px', 'important');
                pencil.style.setProperty('pointer-events', 'auto', 'important');
            }
        }
    }

    function applyParallelRows(table) {
        if (!table || !isTab1VentilTable(table)) {
            return;
        }
        var rows = getVentilDataRows(table).map(function (row) {
            return { row: row, nr: ventilIdentityNr(row, table) };
        }).filter(function (item) {
            return item.nr;
        });
        rows.sort(function (a, b) {
            return a.nr - b.nr;
        });
        var rolle = {};
        var titel = {};
        rows.forEach(function (item) {
            if (!bwParallelCache[item.nr]) {
                return;
            }
            var auswahl = bwParallelAuswahlCache[item.nr] || [];
            if (!auswahl.length) {
                return;
            }
            rolle[item.nr] = rolle[item.nr] || 'lead';
            var namen = [];
            auswahl.forEach(function (pnr) {
                if (!rolle[pnr]) {
                    rolle[pnr] = 'partner';
                }
                var partner = null;
                var i;
                for (i = 0; i < rows.length; i += 1) {
                    if (rows[i].nr === pnr) {
                        partner = rows[i];
                        break;
                    }
                }
                namen.push(partner ? tab1VentilName(partner.row, table, pnr) : ('valve' + pnr));
            });
            titel[item.nr] = 'Parallelbetrieb: zusammen mit ' + namen.join(', ');
        });
        rows.forEach(function (item) {
            if (rolle[item.nr] === 'partner' && !titel[item.nr]) {
                titel[item.nr] = 'Parallelbetrieb: wird zusammen mit einem anderen Ventil gesteuert';
            }
            applyParallelRow(item.row, table, !!rolle[item.nr], titel[item.nr] || '');
        });
    }

    var bwParallelBusy = false;
    var bwParallelAt = 0;

    function refreshTab1Parallel(table, doc) {
        applyParallelRows(table);
        var now = Date.now();
        if (bwParallelBusy || (now - bwParallelAt) < 1500) {
            return;
        }
        bwParallelBusy = true;
        bwParallelAt = now;
        getAdminSocketAsync(doc, function (err, socket) {
            bwParallelBusy = false;
            if (err || !socket || !table.isConnected) {
                return;
            }
            getVentilDataRows(table).forEach(function (row) {
                var nr = ventilIdentityNr(row, table);
                if (!nr) {
                    return;
                }
                getStateViaAdmin(socket, parallelStateId(nr), function (gErr, state) {
                    if (gErr || !row.isConnected) {
                        return;
                    }
                    bwParallelCache[nr] = !!(state && (state.val === true || state.val === 1 || state.val === 'true'));
                    getStateViaAdmin(socket, parallelVentileStateId(nr), function (aErr, auswahlState) {
                        if (!row.isConnected) {
                            return;
                        }
                        if (!aErr && auswahlState) {
                            bwParallelAuswahlCache[nr] = parseParallelAuswahl(auswahlState.val);
                        }
                        applyParallelRows(table);
                    });
                });
            });
        });
    }

    function parallelBelegtDurch() {
        var belegt = {};
        var leads = Object.keys(bwParallelAuswahlCache).map(function (key) {
            return parseInt(key, 10) || 0;
        }).filter(function (n) {
            return n && (bwParallelAuswahlCache[n] || []).length;
        }).sort(function (a, b) {
            return a - b;
        });
        leads.forEach(function (lead) {
            if (belegt[lead]) {
                return;
            }
            var frei = (bwParallelAuswahlCache[lead] || []).filter(function (pnr) {
                return pnr !== lead && !belegt[pnr];
            });
            if (!frei.length) {
                return;
            }
            belegt[lead] = lead;
            frei.forEach(function (pnr) {
                belegt[pnr] = lead;
            });
        });
        return belegt;
    }

    function ladeAlleParallelZustaende(socket, table, done) {
        var rows = table ? getVentilDataRows(table) : [];
        var nrs = [];
        rows.forEach(function (row, idx) {
            var n = ventilIdentityNr(row, table) || (idx + 1);
            if (n && nrs.indexOf(n) < 0) {
                nrs.push(n);
            }
        });
        var i = 0;
        function next() {
            if (i >= nrs.length) {
                done();
                return;
            }
            var n = nrs[i];
            i += 1;
            getStateViaAdmin(socket, parallelStateId(n), function (err, state) {
                if (!err && state) {
                    bwParallelCache[n] = !!(state.val === true || state.val === 1 || state.val === 'true');
                }
                getStateViaAdmin(socket, parallelVentileStateId(n), function (aErr, auswahlState) {
                    if (!aErr && auswahlState) {
                        bwParallelAuswahlCache[n] = parseParallelAuswahl(auswahlState.val);
                    }
                    next();
                });
            });
        }
        next();
    }

    function entferneDoppelbelegung(socket, eigeneNr, gewaehlt, done) {
        var ids = [];
        function merke(n) {
            n = parseInt(n, 10) || 0;
            if (n && n !== eigeneNr && ids.indexOf(n) < 0) {
                ids.push(n);
            }
        }
        Object.keys(bwParallelAuswahlCache).forEach(merke);
        (gewaehlt || []).forEach(merke);
        var i = 0;
        function next() {
            if (i >= ids.length) {
                if (done) {
                    done();
                }
                return;
            }
            var fremd = ids[i];
            i += 1;
            var alt = (bwParallelAuswahlCache[fremd] || []).slice();
            var istPartner = (gewaehlt || []).indexOf(fremd) >= 0;
            var liste = istPartner ? [] : alt.filter(function (n) {
                return n !== eigeneNr && (gewaehlt || []).indexOf(n) < 0;
            });
            var an = istPartner || liste.length > 0;
            if (liste.join(',') === alt.join(',') && !!bwParallelCache[fremd] === an) {
                next();
                return;
            }
            bwParallelCache[fremd] = an;
            speichereParallelAuswahl(socket, null, fremd, liste, function () {
                ensureParallelState(socket, fremd, function () {
                    setStateViaAdmin(socket, parallelStateId(fremd), an, function () {
                        next();
                    });
                });
            });
        }
        next();
    }

    function setzeParallelHaken(socket, nrs, an, done) {
        var liste = [];
        (nrs || []).forEach(function (n) {
            n = parseInt(n, 10) || 0;
            if (n && liste.indexOf(n) < 0) {
                liste.push(n);
            }
        });
        var i = 0;
        function next() {
            if (i >= liste.length) {
                if (done) {
                    done();
                }
                return;
            }
            var n = liste[i];
            i += 1;
            if (!an && (bwParallelAuswahlCache[n] || []).length) {
                next();
                return;
            }
            if (!!bwParallelCache[n] === !!an) {
                next();
                return;
            }
            bwParallelCache[n] = !!an;
            ensureParallelState(socket, n, function () {
                setStateViaAdmin(socket, parallelStateId(n), !!an, function () {
                    next();
                });
            });
        }
        next();
    }

    function syncPartnerHaken(socket, done) {
        var belegt = parallelBelegtDurch();
        var nrs = [];
        function merke(key) {
            var n = parseInt(key, 10) || 0;
            if (n && nrs.indexOf(n) < 0) {
                nrs.push(n);
            }
        }
        Object.keys(bwParallelCache).forEach(merke);
        Object.keys(bwParallelAuswahlCache).forEach(merke);
        Object.keys(belegt).forEach(merke);
        var i = 0;
        function next() {
            if (i >= nrs.length) {
                if (done) {
                    done();
                }
                return;
            }
            var n = nrs[i];
            i += 1;
            var owner = belegt[n];
            var soll = owner === n || (!!owner && owner !== n);
            if (!!bwParallelCache[n] === soll) {
                next();
                return;
            }
            bwParallelCache[n] = soll;
            ensureParallelState(socket, n, function () {
                setStateViaAdmin(socket, parallelStateId(n), soll, function () {
                    next();
                });
            });
        }
        next();
    }

    function bereinigeEigeneAuswahl(socket, nr, done) {
        var belegt = parallelBelegtDurch();
        var istPartner = !!(belegt[nr] && belegt[nr] !== nr);
        var alt = (bwParallelAuswahlCache[nr] || []).slice();
        var neu = istPartner ? [] : alt.filter(function (n) {
            return !belegt[n] || belegt[n] === nr;
        });
        var an = istPartner || neu.length > 0;
        if (neu.join(',') === alt.join(',') && !!bwParallelCache[nr] === an) {
            if (done) {
                done();
            }
            return;
        }
        bwParallelCache[nr] = an;
        speichereParallelAuswahl(socket, null, nr, neu, function () {
            ensureParallelState(socket, nr, function () {
                setStateViaAdmin(socket, parallelStateId(nr), an, function () {
                    if (done) {
                        done();
                    }
                });
            });
        });
    }

    function renderParallelAuswahl(panel, table, eigeneNr, eigeneRow) {
        var host = panel.querySelector('[data-bw-vip-parallel-list="1"]');
        var pick = panel.querySelector('[data-bw-vip-parallel-pick="1"]');
        if (!host || !pick) {
            return;
        }
        var box = panel.querySelector('[data-bw-vip-parallel="1"]');
        var offen = !!(box && box.checked);
        if (!offen) {
            pick.removeAttribute('data-bw-open');
            pick.style.setProperty('display', 'none', 'important');
            host.innerHTML = '';
            return;
        }
        pick.setAttribute('data-bw-open', '1');
        pick.style.setProperty('display', 'block', 'important');
        host.style.setProperty('display', 'flex', 'important');
        host.style.setProperty('flex-wrap', 'wrap', 'important');
        host.style.setProperty('gap', '6px 14px', 'important');
        var liveTable = tabelleFuerPanel(panel, eigeneRow, table);
        var alle = tab1ParallelKandidaten(liveTable, eigeneNr, eigeneRow);
        var belegt = parallelBelegtDurch();
        host.innerHTML = '';
        if (belegt[eigeneNr] && belegt[eigeneNr] !== eigeneNr) {
            var leadNr = belegt[eigeneNr];
            var gruppe = {};
            gruppe[leadNr] = true;
            (bwParallelAuswahlCache[leadNr] || []).forEach(function (n) {
                if (n !== eigeneNr) {
                    gruppe[n] = true;
                }
            });
            var zeigen = alle.filter(function (k) {
                return !!gruppe[k.nr];
            });
            if (!zeigen.length) {
                host.textContent = 'Parallelbetrieb ist aktiv.';
                return;
            }
            zeigen.forEach(function (k) {
                var label = panel.ownerDocument.createElement('label');
                label.className = 'bw-vip-parallel-item';
                label.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0;font-size:14px;font-weight:700;color:#1565c0;cursor:default;';
                var input = panel.ownerDocument.createElement('input');
                input.type = 'checkbox';
                input.checked = true;
                input.disabled = true;
                input.setAttribute('data-bw-vip-parallel-nr', String(k.nr));
                var span = panel.ownerDocument.createElement('span');
                span.textContent = k.name;
                label.appendChild(input);
                label.appendChild(span);
                host.appendChild(label);
            });
            return;
        }
        var gesetzt = {};
        (bwParallelAuswahlCache[eigeneNr] || []).forEach(function (n) {
            if (!belegt[n] || belegt[n] === eigeneNr) {
                gesetzt[n] = true;
            }
        });
        var kandidaten = alle.filter(function (k) {
            var owner = belegt[k.nr];
            return !owner || owner === eigeneNr;
        });
        if (!alle.length) {
            host.textContent = 'Keine weiteren Ventile in der Tabelle.';
            return;
        }
        if (!kandidaten.length) {
            host.textContent = 'Keine weiteren freien Ventile.';
            return;
        }
        kandidaten.forEach(function (k) {
            var label = panel.ownerDocument.createElement('label');
            label.className = 'bw-vip-parallel-item';
            label.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0;font-size:14px;font-weight:700;color:#1565c0;cursor:pointer;';
            var input = panel.ownerDocument.createElement('input');
            input.type = 'checkbox';
            input.setAttribute('data-bw-vip-parallel-nr', String(k.nr));
            input.checked = !!gesetzt[k.nr];
            var span = panel.ownerDocument.createElement('span');
            span.textContent = k.name;
            label.appendChild(input);
            label.appendChild(span);
            host.appendChild(label);
        });
    }

    function speichereParallelAuswahl(socket, hostDoc, nr, liste, done) {
        var text = formatParallelAuswahl(liste);
        bwParallelAuswahlCache[nr] = parseParallelAuswahl(text);
        ensureParallelVentileState(socket, nr, function (ensureErr) {
            if (ensureErr) {
                if (done) {
                    done(ensureErr);
                }
                return;
            }
            setStateViaAdmin(socket, parallelVentileStateId(nr), text, function (setErr) {
                if (done) {
                    done(setErr || null);
                }
            });
        });
    }

    function bindParallelControl(panel, hostDoc, socket, nr, row, table) {
        if (!panel || !socket || !nr) {
            return;
        }
        var box = panel.querySelector('[data-bw-vip-parallel="1"]');
        var host = panel.querySelector('[data-bw-vip-parallel-list="1"]');
        if (!box || box.getAttribute('data-bw-parallel-wired') === '1') {
            return;
        }
        box.setAttribute('data-bw-parallel-wired', '1');
        function aktuelleTabelle() {
            return tabelleFuerPanel(panel, row, table) || tab1Tabelle(hostDoc);
        }
        function paint(val) {
            var belegt = parallelBelegtDurch();
            var partner = !!(belegt[nr] && belegt[nr] !== nr);
            var an = partner || !!val;
            box.checked = an;
            bwParallelCache[nr] = partner ? true : !!val;
            renderParallelAuswahl(panel, aktuelleTabelle(), nr, row);
            aktualisiereLiveLagen(panel);
            var liveTable = aktuelleTabelle();
            if (liveTable) {
                applyParallelRows(liveTable);
            }
        }
        renderParallelAuswahl(panel, aktuelleTabelle(), nr, row);
        if (host && host.getAttribute('data-bw-parallel-list-wired') !== '1') {
            host.setAttribute('data-bw-parallel-list-wired', '1');
            host.addEventListener('change', function (ev) {
                var ziel = ev.target;
                if (!ziel || ziel.getAttribute('data-bw-vip-parallel-nr') == null) {
                    return;
                }
                var belegt = parallelBelegtDurch();
                if (belegt[nr] && belegt[nr] !== nr) {
                    renderParallelAuswahl(panel, aktuelleTabelle(), nr, row);
                    return;
                }
                var vorher = (bwParallelAuswahlCache[nr] || []).slice();
                var nums = [];
                host.querySelectorAll('input[data-bw-vip-parallel-nr]').forEach(function (inp) {
                    if (!inp.checked) {
                        return;
                    }
                    var gewaehlt = parseInt(inp.getAttribute('data-bw-vip-parallel-nr'), 10) || 0;
                    if (gewaehlt > 0 && gewaehlt !== nr && (!belegt[gewaehlt] || belegt[gewaehlt] === nr)) {
                        nums.push(gewaehlt);
                    }
                });
                var an = nums.length > 0;
                box.checked = an;
                bwParallelCache[nr] = an;
                aktualisiereLiveLagen(panel);
                ensureParallelState(socket, nr, function () {
                    setStateViaAdmin(socket, parallelStateId(nr), an, function () {
                        speichereParallelAuswahl(socket, hostDoc, nr, nums, function (setErr) {
                            if (setErr) {
                                alertVentilErr(hostDoc, setErr);
                                renderParallelAuswahl(panel, aktuelleTabelle(), nr, row);
                                return;
                            }
                            entferneDoppelbelegung(socket, nr, nums, function () {
                                var weg = vorher.filter(function (n) {
                                    return nums.indexOf(n) < 0;
                                });
                                setzeParallelHaken(socket, nums, true, function () {
                                    setzeParallelHaken(socket, weg, false, function () {
                                        renderParallelAuswahl(panel, aktuelleTabelle(), nr, row);
                                        var liveTable = aktuelleTabelle();
                                        if (liveTable) {
                                            applyParallelRows(liveTable);
                                        }
                                    });
                                });
                            });
                        });
                    });
                });
            });
        }
        ensureParallelState(socket, nr, function () {
            ensureParallelVentileState(socket, nr, function () {
                ladeAlleParallelZustaende(socket, aktuelleTabelle(), function () {
                    if (!box.isConnected) {
                        return;
                    }
                    bereinigeEigeneAuswahl(socket, nr, function () {
                        if (!box.isConnected) {
                            return;
                        }
                        syncPartnerHaken(socket, function () {
                            if (!box.isConnected) {
                                return;
                            }
                            paint(!!bwParallelCache[nr]);
                        });
                    });
                });
            });
        });
        box.addEventListener('change', function () {
            var next = !!box.checked;
            var belegt = parallelBelegtDurch();
            var alsPartner = !!(belegt[nr] && belegt[nr] !== nr);
            var vorher = (bwParallelAuswahlCache[nr] || []).slice();
            if (!next && alsPartner) {
                var lead = belegt[nr];
                var rest = (bwParallelAuswahlCache[lead] || []).filter(function (n) {
                    return n !== nr;
                });
                bwParallelAuswahlCache[lead] = rest.slice();
                bwParallelCache[lead] = rest.length > 0;
                bwParallelCache[nr] = false;
                paint(false);
                speichereParallelAuswahl(socket, hostDoc, lead, rest, function () {
                    var leadAn = rest.length > 0;
                    bwParallelCache[lead] = leadAn;
                    ensureParallelState(socket, lead, function () {
                        setStateViaAdmin(socket, parallelStateId(lead), leadAn, function () {
                            ensureParallelState(socket, nr, function () {
                                setStateViaAdmin(socket, parallelStateId(nr), false, function () {
                                    var liveTable = aktuelleTabelle();
                                    if (liveTable) {
                                        applyParallelRows(liveTable);
                                    }
                                });
                            });
                        });
                    });
                });
                return;
            }
            if (!next) {
                bwParallelAuswahlCache[nr] = [];
                bwParallelCache[nr] = false;
            }
            paint(next);
            ensureParallelState(socket, nr, function (ensureErr) {
                if (ensureErr) {
                    alertVentilErr(hostDoc, ensureErr);
                    return;
                }
                setStateViaAdmin(socket, parallelStateId(nr), next, function (setErr) {
                    if (setErr) {
                        alertVentilErr(hostDoc, setErr);
                        paint(!next);
                        return;
                    }
                    if (!next) {
                        speichereParallelAuswahl(socket, hostDoc, nr, [], function () {
                            setzeParallelHaken(socket, vorher, false, function () {
                                var liveTable = aktuelleTabelle();
                                if (liveTable) {
                                    applyParallelRows(liveTable);
                                }
                            });
                        });
                    }
                });
            });
        });
    }

    function applyTab1AusgangLock(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return;
        }
        root.querySelectorAll('.MuiTable-root').forEach(function (table) {
            if (!isTab1VentilTable(table)) {
                return;
            }
            getVentilDataRows(table).forEach(function (row) {
                var sw = tab1RowSwitch(row);
                row.removeAttribute('data-bw-row-inactive');
                if (!sw) {
                    return;
                }
                if (row.getAttribute('data-bw-wartung') === '1') {
                    sw.setAttribute('data-bw-manual-locked', '1');
                    sw.style.setProperty('pointer-events', 'none', 'important');
                    sw.style.setProperty('cursor', 'not-allowed', 'important');
                } else {
                    sw.removeAttribute('data-bw-manual-locked');
                    sw.style.removeProperty('pointer-events');
                    sw.style.setProperty('cursor', 'pointer', 'important');
                }
            });
            applyWartungRows(table);
        });
    }

    function tab1UebernehmeAusgangZeilen(table) {
        if (!table) {
            return;
        }
        var gesehen = {};
        getVentilDataRows(table).forEach(function (row) {
            var oid = tab1RowAusgangId(row, table);
            if (oid && Date.now() <= (bwAusgangHold[oid] || 0)) {
                if (row.getAttribute('data-bw-ausgang-row') === '1') {
                    gesehen[oid] = true;
                }
                return;
            }
            var an = !!(oid && Object.prototype.hasOwnProperty.call(bwAusgangCache, oid) && bwAusgangCache[oid]);
            if (an && !gesehen[oid]) {
                row.setAttribute('data-bw-ausgang-row', '1');
                gesehen[oid] = true;
            } else {
                row.removeAttribute('data-bw-ausgang-row');
            }
        });
    }

    function applyTab1AusgangVisual(row, table) {
        var sw = tab1RowSwitch(row);
        if (!sw) {
            return;
        }
        var oid = tab1RowAusgangId(row, table);
        if (oid && Object.prototype.hasOwnProperty.call(bwAusgangCache, oid) && Date.now() > (bwAusgangHold[oid] || 0)) {
            var an = !!bwAusgangCache[oid] && row.getAttribute('data-bw-ausgang-row') === '1';
            syncActiveToggle(sw, an);
        }
        applyTab1AusgangLock(row.ownerDocument);
    }

    function tab1ToggleAusgang(row, table, sw) {
        if (!row || !table || !sw) {
            return;
        }
        if (row.getAttribute('data-bw-wartung') === '1') {
            return;
        }
        var oid = tab1RowAusgangId(row, table);
        if (!oid) {
            return;
        }
        var next = sw.getAttribute('data-bw-active') !== '1';
        var nr = ventilIdentityNr(row, table);
        bwAusgangCache[oid] = next;
        bwAusgangHold[oid] = Date.now() + 2500;
        syncActiveToggle(sw, next);
        if (next) {
            tab1NurDiesesVentilAn(table, row, nr, null);
        } else {
            row.removeAttribute('data-bw-ausgang-row');
        }
        getAdminSocketAsync(row.ownerDocument, function (err, socket) {
            if (err || !socket) {
                return;
            }
            if (next) {
                tab1NurDiesesVentilAn(table, row, nr, socket);
            }
            setStateViaAdmin(socket, oid, next, function () {});
        });
    }

    function commitVentilMode(doc, zeitOn) {
        bwZeitsteuerungLive = !!zeitOn;
        applyTab1AusgangLock(doc);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.loopControl.active', !!zeitOn, function () {});
            if (!zeitOn) {
                return;
            }
            var root = getAdapterRoot(doc);
            if (!root) {
                return;
            }
            root.querySelectorAll('.MuiTable-root').forEach(function (table) {
                if (!isTab1VentilTable(table)) {
                    return;
                }
                getVentilDataRows(table).forEach(function (row) {
                    var oid = tab1RowAusgangId(row, table);
                    var sw = tab1RowSwitch(row);
                    if (oid) {
                        bwAusgangCache[oid] = false;
                        bwAusgangHold[oid] = Date.now() + 2500;
                        setStateViaAdmin(socket, oid, false, function () {});
                    }
                    if (sw) {
                        syncActiveToggle(sw, false);
                    }
                });
            });
        });
    }

    function refreshTab1AusgangSwitches(table, doc) {
        if (!table || !isTab1VentilTable(table)) {
            return;
        }
        var now = Date.now();
        if (bwAusgangBusy || (now - bwAusgangAt) < 1500) {
            applyTab1AusgangLock(doc);
            if (table.isConnected) {
                tab1UebernehmeAusgangZeilen(table);
                getVentilDataRows(table).forEach(function (r) {
                    applyTab1AusgangVisual(r, table);
                });
            }
            return;
        }
        bwAusgangBusy = true;
        bwAusgangAt = now;
        var watch = window.setTimeout(function () {
            bwAusgangBusy = false;
        }, 4000);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                window.clearTimeout(watch);
                bwAusgangBusy = false;
                return;
            }
            var rows = getVentilDataRows(table);
                var left = rows.length;
                if (!left) {
                    window.clearTimeout(watch);
                    bwAusgangBusy = false;
                    return;
                }
                rows.forEach(function (row) {
                    var oid = tab1RowAusgangId(row, table);
                    function doneRow() {
                        left -= 1;
                        if (left > 0) {
                            return;
                        }
                        window.clearTimeout(watch);
                        bwAusgangBusy = false;
                        if (table.isConnected) {
                            tab1UebernehmeAusgangZeilen(table);
                            getVentilDataRows(table).forEach(function (r) {
                                applyTab1AusgangVisual(r, table);
                            });
                        }
                    }
                    if (!oid) {
                        doneRow();
                        return;
                    }
                    getStateViaAdmin(socket, oid, function (e2, state) {
                        if (!e2 && state && Object.prototype.hasOwnProperty.call(state, 'val') && Date.now() > (bwAusgangHold[oid] || 0)) {
                            bwAusgangCache[oid] = ausgangIstAn(state.val);
                        }
                        doneRow();
                    });
                });
        });
    }

    function applyTableBody3D(doc, table) {
        if (!table) {
            return;
        }
        var tab2 = isTab2VentilTable(table);
        table.querySelectorAll('.MuiTableBody-root .MuiTableRow-root, .MuiTableBody-root tr').forEach(function (row) {
            if (isAddRow(row) || row.classList.contains('bw-hide-bottom-add')) {
                return;
            }
            if (isDataRow(row)) {
                ensureActiveButton(row);
            }
            var wochentagCell = tab2 ? getWochentagCell(row, table) : null;
            var astroCell = tab2 ? getAstroCell(row, table) : null;
            var zeitCell = tab2 ? getCellByHeader(row, table, ['Zeit', 'time', 'Time', 'Nächste Zeitschalt', 'Next switch']) : null;
            row.querySelectorAll(':scope > .MuiTableCell-root:not(:last-child), :scope > td:not(:last-child)').forEach(function (cell) {
                cell.querySelectorAll('.MuiButton-root, .MuiIconButton-root').forEach(function (btn) {
                    if (tab2 && wochentagCell && wochentagCell.contains(btn)) {
                        return;
                    }
                    if (tab2 && astroCell && astroCell.contains(btn)) {
                        return;
                    }
                    if (tab2 && zeitCell && zeitCell.contains(btn) && btn.getAttribute('data-bw-zeit-clock-btn') !== '1') {
                        if (isTextClearButton(btn)) {
                            hideTab2ZeitClearButton(btn);
                        }
                        return;
                    }
                    if (isTextClearButton(btn)) {
                        ensureEraserClearButton(btn);
                    } else if (btn.classList.contains('MuiButton-root')) {
                        ensureDotsButtonWrapped(btn);
                    }
                });
            });
        });
        if (tab2) {
            applyTab2WochentagCells(table, doc);
            applyTab2AstroEinCells(table, doc);
            applyTab2AstroCells(table, doc);
            ensureTab2ZeitClearButtons(table);
            ensureTab2ZeitRowsWired(table);
            applyTab2SharedColumnMarkers(table);
        }
    }

    function getAdapterRoot(doc) {
        return doc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering')
            || doc.querySelector('[class*="adapter-smart-watering"]')
            || doc.querySelector('.adapter-container')
            || doc.body;
    }

    function findVentilFieldsContainer(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return null;
        }
        var table = root.querySelector('.MuiTable-root[data-bw-events-table="1"]') ||
            root.querySelector('.MuiTable-root');
        if (!table) {
            return null;
        }
        var gridItem = table.closest('.MuiGrid2-root') || table.closest('.MuiGrid-item');
        if (!gridItem || !gridItem.parentElement) {
            return null;
        }
        return gridItem.parentElement;
    }

    function ventilNrFromGridChild(ch) {
        if (!ch) {
            return 0;
        }
        var html = ch.innerHTML || '';
        var m = html.match(/valve([1-4])\./);
        if (m) {
            return parseInt(m[1], 10);
        }
        var labels = ch.querySelectorAll('.MuiTypography-root, h4, h5, h6');
        var i;
        var lt;
        var hm;
        for (i = 0; i < labels.length; i += 1) {
            lt = (labels[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (lt.length > 100) {
                continue;
            }
            hm = lt.match(/^valve\s+([1-4])\s+[–\-]\s+Bew/i) ||
                lt.match(/^Valve\s+([1-4])\s+[–\-]\s+water/i);
            if (hm) {
                return parseInt(hm[1], 10);
            }
        }
        return 0;
    }

    function tagVentilGrid2Siblings(doc) {
        var container = findVentilFieldsContainer(doc);
        if (!container) {
            return 0;
        }
        var children = container.children;
        var i;
        var tableIdx = -1;
        var tagged = 0;
        var ventilIdx = 0;
        for (i = 0; i < children.length; i += 1) {
            if (children[i].querySelector && children[i].querySelector('.MuiTable-root')) {
                tableIdx = i;
            }
        }
        for (i = tableIdx >= 0 ? tableIdx + 1 : 0; i < children.length; i += 1) {
            var ch = children[i];
            if (!ch || !ch.querySelector) {
                continue;
            }
            if (ch.querySelector('iframe[src*="smart-watering"]')) {
                break;
            }
            var text = (ch.textContent || '').replace(/\s+/g, ' ').trim();
            if (text.indexOf('direkt mit smart-watering') >= 0 || text.indexOf('bound directly') >= 0) {
                ch.setAttribute('data-bw-ventil-info', '1');
                continue;
            }
            if (text.indexOf('Magnetventile und Aktoren') >= 0 || text.indexOf('Assign valves via object') >= 0) {
                continue;
            }
            var blockNr = ventilNrFromGridChild(ch);
            if (!blockNr && ch.querySelector('input, .MuiTextField-root, .MuiFormControl-root, .MuiSwitch-root')) {
                ventilIdx += 1;
                blockNr = ventilIdx;
            }
            if (blockNr >= 1 && blockNr <= 4) {
                tagVentilGridItem(ch, blockNr);
                tagged += 1;
            }
        }
        return tagged;
    }

    function ensureVentilHideStyle(doc, showNr) {
        if (!doc) {
            return;
        }
        var styleId = 'bw-ventil-hide-css';
        var el = doc.getElementById(styleId);
        if (!el) {
            el = doc.createElement('style');
            el.id = styleId;
            doc.head.appendChild(el);
        }
        var sel = '.m.adapter-smart-watering, .adapter-smart-watering';
        var rules = [
            sel + ' [data-bw-ventil-section-item]:not([data-bw-ventil-visible="1"]) {display:none!important;visibility:hidden!important;height:0!important;overflow:hidden!important;margin:0!important;padding:0!important}',
            sel + ' [data-bw-ventil-info]:not([data-bw-ventil-visible="1"]) {display:none!important}',
            sel + ' [data-bw-ventil-section-item][data-bw-ventil-visible="1"] {display:block!important;visibility:visible!important;height:auto!important;overflow:visible!important}'
        ];
        if (!showNr) {
            rules.push(sel + ' [data-bw-ventil-info] {display:none!important}');
        }
        el.textContent = rules.join('\n');
    }

    function wireActionPressAnimation(wrap) {
        if (!wrap || wrap.getAttribute('data-bw-press-wired') === '1') {
            return;
        }
        wrap.setAttribute('data-bw-press-wired', '1');
        function pressOn() {
            wrap.classList.add('bw-btn-pressed');
            applyPressableVisual(wrap, 'pressed');
        }
        function pressOff() {
            wrap.classList.remove('bw-btn-pressed');
            syncPressableVisual(wrap);
        }
        wrap.addEventListener('mouseenter', function () {
            if (!wrap.classList.contains('bw-btn-pressed')) {
                applyPressableVisual(wrap, 'hover');
            }
        });
        wrap.addEventListener('mouseleave', pressOff);
        wrap.addEventListener('mousedown', pressOn, true);
        wrap.addEventListener('mouseup', pressOff, true);
        wrap.addEventListener('touchstart', pressOn, { passive: true, capture: true });
        wrap.addEventListener('touchend', pressOff, true);
        wrap.addEventListener('touchcancel', pressOff, true);
    }

    function styleFlatActionWrap(wrap) {
        if (!wrap) {
            return;
        }
        wrap.classList.add('bw-action-wrap', 'bw-flat-action');
        wrap.style.setProperty('border-radius', BTN_RADIUS + 'px', 'important');
        wrap.style.setProperty('border', BTN_BORDER, 'important');
        wrap.style.setProperty('background', BTN_FACE, 'important');
        wrap.style.setProperty('background-color', BTN_FACE, 'important');
        wrap.style.setProperty('box-shadow', 'none', 'important');
        wrap.style.setProperty('transition', 'transform .08s ease, background-color .12s ease, border-color .12s ease', 'important');
        wrap.style.removeProperty('transform');
    }

    function styleEditActionWrap(wrap, muted) {
        if (!wrap) {
            return;
        }
        styleFlatActionWrap(wrap);
        wrap.style.setProperty('width', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('height', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('min-width', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('min-height', BTN_SIZE + 'px', 'important');
        wrap.style.setProperty('justify-self', 'center', 'important');
        wrap.style.setProperty('align-self', 'center', 'important');
        var btn = wrap.querySelector('.bw-edit-btn') || buttonFromWrap(wrap);
        if (btn) {
            btn.classList.add('bw-action-inner');
            btn.style.setProperty('width', '100%', 'important');
            btn.style.setProperty('height', '100%', 'important');
            btn.style.setProperty('border', 'none', 'important');
            btn.style.setProperty('background', 'transparent', 'important');
            btn.style.setProperty('background-color', 'transparent', 'important');
            btn.style.setProperty('box-shadow', 'none', 'important');
            applyActionRoleIcon(btn, 'edit', !!muted);
        }
        wireActionPressAnimation(wrap);
        syncPressableVisual(wrap);
    }

    function uniformFirstRowActionWrap(wrap, disabled) {
        if (!wrap) {
            return;
        }
        if (wrap.getAttribute('data-bw-edit-btn') === '1') {
            styleEditActionWrap(wrap, disabled);
        } else {
            styleFlatActionWrap(wrap);
            wrap.style.setProperty('width', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('height', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('min-width', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('min-height', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('justify-self', 'center', 'important');
            wrap.style.setProperty('align-self', 'center', 'important');
            var innerBtn = buttonFromWrap(wrap);
            if (innerBtn) {
                styleActionButton(innerBtn, wrap !== innerBtn);
                var role = wrap.getAttribute('data-bw-role');
                if (role) {
                    applyActionRoleIcon(wrap, role, disabled);
                }
            }
        }
        var btn = buttonFromWrap(wrap) || wrap.querySelector('.bw-edit-btn');
        if (disabled) {
            wrap.setAttribute('data-bw-disabled', '1');
            wrap.style.setProperty('pointer-events', 'none', 'important');
            wrap.style.setProperty('cursor', 'default', 'important');
            wrap.style.setProperty('background', BTN_FACE, 'important');
            wrap.style.setProperty('background-color', BTN_FACE, 'important');
            wrap.style.setProperty('border', BTN_BORDER, 'important');
            grayActionIcon(wrap);
            if (btn) {
                btn.setAttribute('disabled', 'disabled');
                btn.setAttribute('aria-disabled', 'true');
                btn.style.setProperty('pointer-events', 'none', 'important');
                btn.style.setProperty('cursor', 'default', 'important');
            }
            return;
        }
        wrap.removeAttribute('data-bw-disabled');
        if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('aria-disabled');
            btn.style.removeProperty('pointer-events');
            btn.style.removeProperty('cursor');
        }
        wireActionPressAnimation(wrap);
        syncPressableVisual(wrap);
    }

    function styleActionSlot(wrap) {
        if (!wrap) {
            return;
        }
        var btn = buttonFromWrap(wrap);
        if (btn && wrap !== btn) {
            styleActionButton(btn, true);
        } else {
            styleActionButton(wrap, false);
        }
        var role = wrap.getAttribute('data-bw-role');
        if (role) {
            applyActionRoleIcon(wrap, role, wrap.getAttribute('data-bw-disabled') === '1');
        }
        ensurePressable3D(wrap);
    }

    function buttonFromWrap(wrap) {
        if (!wrap) {
            return null;
        }
        return wrap.querySelector('.MuiIconButton-root, button');
    }


