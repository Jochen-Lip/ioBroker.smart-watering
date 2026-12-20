    function ventilAusgangStateId(nr) {
        return ventilDpId(nr, 'config.valve' + nr + 'Ausgang');
    }

    function ventilAktiviertStateId(nr) {
        return ventilDpId(nr, 'config.enabled');
    }

    function syncVentilDefaultToDp(nr, enabled, done) {
        if (typeof enabled === 'function') {
            done = enabled;
            enabled = false;
        }
        if (!nr || nr < 1) {
            if (done) {
                done(new Error('Ungültige Ventil-Nr'));
            }
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            var pending = 2;
            var hadErr = null;
            function finishOne(setErr) {
                if (setErr && !hadErr) {
                    hadErr = setErr;
                }
                pending -= 1;
                if (pending <= 0 && done) {
                    done(hadErr);
                }
            }
            setStateViaAdmin(socket, ventilAusgangStateId(nr), '', finishOne);
            setStateViaAdmin(socket, ventilAktiviertStateId(nr), !!enabled, finishOne);
        });
    }

    function wireNrColumnProtect(table) {
        if (!table || table._bwNrProtectBound) {
            return;
        }
        table._bwNrProtectBound = true;
        function blockNrEdit(e) {
            var input = e.target.closest("[data-bw-nr-auto=\"1\"]");
            if (!input) {
                var nrCell = e.target.closest("[data-bw-nr-cell=\"1\"]");
                if (nrCell) {
                    input = nrCell.querySelector("input, .MuiInputBase-input");
                }
            }
            if (!input) {
                return;
            }
            var nrCell = input.closest("[data-bw-nr-cell=\"1\"]");
            if (nrCell && nrCell.getAttribute("data-bw-nr-permanent") === "1") {
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            var nr = input._bwLockedNr;
            if (nr == null) {
                var cell = input.closest("[data-bw-nr-cell=\"1\"]");
                nr = cell ? cell.getAttribute("data-bw-nr") : null;
            }
            if (e.type === "keydown") {
                e.preventDefault();
                e.stopPropagation();
                input.blur();
                return false;
            }
            if (e.type === "focusin" || e.type === "mousedown" || e.type === "click") {
                e.preventDefault();
                e.stopPropagation();
                input.blur();
                return false;
            }
            if ((e.type === "input" || e.type === "change") && nr != null && String(input.value) !== String(nr)) {
                setNrInputSilent(input, nr);
            }
        }
        table.addEventListener("keydown", blockNrEdit, true);
        table.addEventListener("focusin", blockNrEdit, true);
        table.addEventListener("mousedown", blockNrEdit, true);
        table.addEventListener("click", blockNrEdit, true);
        table.addEventListener("input", blockNrEdit, true);
        table.addEventListener("change", blockNrEdit, true);
    }




    function getColumnIndexByHeader(table, labels) {
        var headRow = table.querySelector(".MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr");
        if (!headRow) {
            return -1;
        }
        var cells = headRow.querySelectorAll(".MuiTableCell-root, th, td");
        var i;
        for (i = 0; i < cells.length; i += 1) {
            var label = (cells[i].textContent || "").replace(/\s+/g, " ").trim();
            var j;
            for (j = 0; j < labels.length; j += 1) {
                if (label === labels[j]) {
                    return i;
                }
            }
        }
        return -1;
    }

    function getNameCell(row, table) {
        var nameCol = getColumnIndexByHeader(table, ["Name", "Zeit", "time"]);
        if (nameCol < 0) {
            nameCol = 2;
        } else {
            nameCol = mapHeaderColToBodyCol(table, nameCol);
        }
        var rowCells = row.querySelectorAll(":scope > .MuiTableCell-root, :scope > td");
        return rowCells[nameCol] || null;
    }

    function markTab1NameColumn(table) {
        if (!isTab1VentilTable(table)) {
            return;
        }
        var headRow = table.querySelector(".MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr");
        if (headRow) {
            var headCells = headRow.querySelectorAll(":scope > .MuiTableCell-root, :scope > th, :scope > td");
            var hi;
            for (hi = 0; hi < headCells.length; hi += 1) {
                var label = (headCells[hi].textContent || "").replace(/\s+/g, " ").trim();
                if (label === "Name") {
                    headCells[hi].setAttribute("data-bw-name-head", "1");
                } else {
                    headCells[hi].removeAttribute("data-bw-name-head");
                }
            }
        }
        if (getColumnIndexByHeader(table, ["Name"]) < 0) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var cell = getNameCell(row, table);
            if (!cell) {
                return;
            }
            cell.setAttribute("data-bw-name-cell", "1");
            cell.querySelectorAll("input, textarea, .MuiInputBase-input").forEach(function (inp) {
                if (inp.closest("[data-bw-name-pencil=\"1\"]")) {
                    return;
                }
                inp.setAttribute("data-bw-name-input", "1");
            });
        });
    }

    function stripNameSuffix(name) {
        return String(name || "").replace(/-\d+$/, "").replace(/\.\d+$/, "").replace(/\s+\(\d+\)$/, "");
    }

    function isBlankSprinkleNameValue(value) {
        var s = String(value == null ? "" : value).trim();
        return s === "" || s === "null";
    }



    var NAME_FORMAT_HINT = "Manuell: Punkt (.) in Namen ist nicht erlaubt.\nManuell erlaubt: Bindestrich-Suffix, z.B. Garten-1.\nAutomatisch bei Duplikaten: Punkt, z.B. Garten.1.";

    function hasDotSuffix(value) {
        return /\.\d+$/.test(String(value == null ? "" : value).trim());
    }

function isForbiddenManualName(value, previousValue) {
        return false;
    }

function ensureNameInputValidation(table) {
        if (!table || table._bwNameValBound) {
            return;
        }
        table._bwNameValBound = true;
        table.addEventListener("focusin", function (e) {
            var row = e.target.closest(".MuiTableRow-root, tr");
            if (!row || !isDataRow(row)) {
                return;
            }
            var cell = getNameCell(row, table);
            var input = cell ? cell.querySelector("input, .MuiInputBase-input") : null;
            if (!input || !cell.contains(e.target)) {
                return;
            }
            input._bwLastGoodName = String(input.value || "");
            markUserNameChoice(table, row, input);
        }, true);
        table.addEventListener("change", function (e) {
            var row = e.target.closest(".MuiTableRow-root, tr");
            if (!row || !isDataRow(row)) {
                return;
            }
            var cell = getNameCell(row, table);
            var input = cell ? cell.querySelector("input, .MuiInputBase-input") : null;
            if (!input || !cell.contains(e.target)) {
                return;
            }
            input.removeAttribute("data-bw-auto-name");
            input._bwLastGoodName = String(input.value || "");
            markUserNameChoice(table, row, input);
        }, true);
    }

    function getRowNameKey(row, table) {
        var nr = row.getAttribute("data-bw-ventil-nr");
        if (nr) {
            return "nr:" + nr;
        }
        var rows = getVentilDataRows(table);
        var idx = rows.indexOf(row);
        return "idx:" + (idx >= 0 ? idx : 0);
    }

    function markUserNameChoice(table, row, input) {
        if (!table || !row || !input) {
            return;
        }
        var val = String(input.value == null ? "" : input.value).trim();
        table._bwUserNameChoices = table._bwUserNameChoices || {};
        table._bwUserNameChoices[getRowNameKey(row, table)] = val;
        input.setAttribute("data-bw-user-name", "1");
        input.setAttribute("data-bw-no-auto-dot", "1");
        row.setAttribute("data-bw-free-name", "1");
    }

    function shouldSkipNameNormalize(table, row, input) {
        if (!row || !input) {
            return false;
        }
        if (input.getAttribute("data-bw-user-name") === "1" || row.getAttribute("data-bw-free-name") === "1") {
            return true;
        }
        if (!table || !table._bwUserNameChoices) {
            return false;
        }
        var key = getRowNameKey(row, table);
        var val = String(input.value == null ? "" : input.value).trim();
        return table._bwUserNameChoices[key] === val;
    }

function ensureNamesNormalized(table) {
    }

    var dedupeNamesBusy = false;

    function applyAutoNameValue(input, newName) {
        if (!input) {
            return;
        }
        var cur = String(input.value == null ? "" : input.value).trim();
        if (cur === newName) {
            return;
        }
        input.setAttribute("data-bw-auto-name", "1");
        setReactInputValue(input, newName);
    }

    function expectedAutoDuplicateName(base, indexInGroup) {
        if (indexInGroup <= 1) {
            return base;
        }
        return base + "." + (indexInGroup - 1);
    }

    function normalizeExistingNames(table) {
        if (!table || dedupeNamesBusy) {
            return;
        }
        var dataRows = getVentilDataRows(table);
        if (!dataRows.length) {
            return;
        }
        var entries = [];
        dataRows.forEach(function (row) {
            var cell = getNameCell(row, table);
            var input = cell ? cell.querySelector("input, .MuiInputBase-input") : null;
            if (!input) {
                return;
            }
            var raw = String(input.value == null ? "" : input.value).trim();
            if (isBlankSprinkleNameValue(raw)) {
                return;
            }
            if (shouldSkipNameNormalize(table, row, input)) {
                return;
            }
            entries.push({ row: row, input: input, raw: raw, base: stripNameSuffix(raw) });
        });
        var groups = {};
        entries.forEach(function (e) {
            if (!groups[e.base]) {
                groups[e.base] = [];
            }
            groups[e.base].push(e);
        });
        dedupeNamesBusy = true;
        try {
            Object.keys(groups).forEach(function (base) {
                var list = groups[base];
                if (list.length === 1) {
                    var one = list[0];
                    if (shouldSkipNameNormalize(table, one.row, one.input)) {
                        return;
                    }
                    var raw = one.raw;
                    var fixed = null;
                    if (/\s+\(\d+\)$/.test(raw) || /\.\d+$/.test(raw)) {
                        fixed = base;
                    }
                    if (fixed && fixed !== raw) {
                        applyAutoNameValue(one.input, fixed);
                    }
                    return;
                }
                list.forEach(function (e, idx) {
                    if (shouldSkipNameNormalize(table, e.row, e.input)) {
                        return;
                    }
                    var expected = expectedAutoDuplicateName(base, idx + 1);
                    if (e.raw !== expected) {
                        applyAutoNameValue(e.input, expected);
                    }
                });
            });
        } finally {
            dedupeNamesBusy = false;
        }
    }

function dedupeSprinkleNames(table) {
    }

    function findAddWrap(table, doc) {
        if (!table) {
            return null;
        }
        var placed = table.querySelector('[data-bw-floating-add="1"]');
        if (placed) {
            return placed;
        }
        var head = table.querySelector('.MuiTableHead-root');
        if (head) {
            var headBtn = findIcon(head, ADD_IDS);
            if (headBtn) {
                return wrapNode(headBtn);
            }
        }
        var tbody = table.querySelector('.MuiTableBody-root');
        if (tbody) {
            var found = null;
            tbody.querySelectorAll(':scope > .MuiTableRow-root, :scope > tr').forEach(function (row) {
                if (found) {
                    return;
                }
                if (isAddRow(row)) {
                    var rowBtn = findIcon(row, ADD_IDS);
                    if (rowBtn) {
                        found = wrapNode(rowBtn);
                    }
                }
            });
            if (found) {
                return found;
            }
        }
        var removed = table.querySelector('[data-bw-add-removed="1"], [data-bw-top-add-removed="1"]');
        if (removed) {
            var svg = removed.querySelector ? removed.querySelector('svg[data-testid]') : null;
            var tid = svg ? svg.getAttribute('data-testid') : '';
            if (tid && ADD_IDS.indexOf(tid) >= 0) {
                return wrapNode(removed);
            }
        }
        if (!table._bwNativeAddBtn) {
            var anyAdd = findIcon(table, ADD_IDS);
            if (anyAdd) {
                table._bwNativeAddBtn = anyAdd;
            }
        }
        if (table._bwNativeAddBtn) {
            return wrapNode(table._bwNativeAddBtn);
        }
        return null;
    }


    function enableAddWrap(wrap) {
        if (!wrap) {
            return;
        }
        wrap.removeAttribute('data-bw-add-removed');
        wrap.removeAttribute('data-bw-top-add-removed');
        wrap.setAttribute('data-bw-floating-add', '1');
        var nodes = [wrap];
        wrap.querySelectorAll('.MuiIconButton-root, button').forEach(function (b) {
            nodes.push(b);
        });
        nodes.forEach(function (node) {
            node.removeAttribute('disabled');
            node.removeAttribute('aria-hidden');
            node.style.setProperty('display', 'inline-flex', 'important');
            node.style.setProperty('visibility', 'visible', 'important');
            node.style.setProperty('pointer-events', 'auto', 'important');
            node.style.setProperty('width', BTN_SIZE + 'px', 'important');
            node.style.setProperty('height', BTN_SIZE + 'px', 'important');
            node.style.setProperty('opacity', '1', 'important');
            node.style.setProperty('overflow', 'visible', 'important');
            if (node.classList) {
                node.classList.remove('MuiIconButton-colorPrimary');
            }
        });
    }

    function findNativeAddButton(table) {
        if (!table) {
            return null;
        }
        function pickBtn(node) {
            if (!node || !node.isConnected) {
                return null;
            }
            return node.closest('.MuiIconButton-root, button') || node;
        }
        if (table._bwNativeAddBtn && table._bwNativeAddBtn.isConnected) {
            return pickBtn(table._bwNativeAddBtn);
        }
        var removed = table.querySelector('[data-bw-top-add-removed="1"], [data-bw-add-removed="1"]');
        if (removed) {
            var removedSvg = removed.querySelector ? removed.querySelector('svg[data-testid]') : null;
            var removedTid = removedSvg ? removedSvg.getAttribute('data-testid') : '';
            if (removedTid && ADD_IDS.indexOf(removedTid) >= 0) {
                table._bwNativeAddBtn = pickBtn(removed);
                return table._bwNativeAddBtn;
            }
        }
        var head = table.querySelector('.MuiTableHead-root');
        if (head) {
            var headBtn = findIcon(head, ADD_IDS);
            if (headBtn) {
                table._bwNativeAddBtn = pickBtn(headBtn);
                return table._bwNativeAddBtn;
            }
        }
        var tbody = table.querySelector('.MuiTableBody-root');
        if (tbody) {
            var rows = tbody.querySelectorAll(':scope > .MuiTableRow-root, :scope > tr');
            var i;
            for (i = rows.length - 1; i >= 0; i -= 1) {
                var rowBtn = findIcon(rows[i], ADD_IDS);
                if (rowBtn) {
                    table._bwNativeAddBtn = pickBtn(rowBtn);
                    return table._bwNativeAddBtn;
                }
            }
        }
        var anyAdd = findIcon(table, ADD_IDS);
        if (anyAdd) {
            table._bwNativeAddBtn = pickBtn(anyAdd);
            return table._bwNativeAddBtn;
        }
        return null;
    }

    function prepareNativeAddButton(iconBtn) {
        if (!iconBtn) {
            return;
        }
        iconBtn.removeAttribute('disabled');
        iconBtn.removeAttribute('aria-disabled');
        iconBtn.removeAttribute('data-bw-top-add-removed');
        iconBtn.removeAttribute('data-bw-add-removed');
        iconBtn.style.setProperty('pointer-events', 'auto', 'important');
        iconBtn.style.setProperty('display', 'inline-flex', 'important');
        iconBtn.style.setProperty('visibility', 'visible', 'important');
        iconBtn.style.removeProperty('width');
        iconBtn.style.removeProperty('height');
        iconBtn.style.removeProperty('opacity');
        var wrap = iconBtn.closest('.MuiTooltip-root, span');
        if (wrap && wrap !== iconBtn) {
            wrap.style.setProperty('display', 'inline-flex', 'important');
            wrap.style.setProperty('visibility', 'visible', 'important');
            wrap.style.setProperty('pointer-events', 'auto', 'important');
        }
    }

    function triggerNativeAdd(table) {
        var native = findNativeAddButton(table);
        if (!native) {
            return false;
        }
        var iconBtn = native.closest('.MuiIconButton-root') || native;
        var row = iconBtn.closest('.MuiTableRow-root, tr');
        var rowWasHidden = row && (row.classList.contains('bw-hide-bottom-add') ||
            row.style.getPropertyValue('display') === 'none');
        var btnWasHidden = iconBtn.getAttribute('data-bw-top-add-removed') === '1' ||
            iconBtn.getAttribute('data-bw-add-removed') === '1' ||
            iconBtn.style.getPropertyValue('display') === 'none';
        if (rowWasHidden && row) {
            row.style.setProperty('display', 'table-row', 'important');
            row.style.setProperty('visibility', 'visible', 'important');
        }
        prepareNativeAddButton(iconBtn);
        dispatchNativeClick(iconBtn);
        if (rowWasHidden && row) {
            window.setTimeout(function () {
                row.classList.add('bw-hide-bottom-add');
                row.style.setProperty('display', 'none', 'important');
                row.style.setProperty('visibility', 'hidden', 'important');
            }, 120);
        }
        if (btnWasHidden && table) {
            window.setTimeout(function () {
                hideTopLeftAddButton(table);
            }, 120);
        }
        return true;
    }

    function findNativeCloneControl(row) {
        if (!row) {
            return null;
        }
        var wrap = wrapForRow(row, CLONE_IDS);
        if (!wrap) {
            var cell = getActionCell(row);
            if (cell) {
                wrap = cell.querySelector('[data-bw-role="clone"]');
            }
        }
        if (!wrap) {
            return null;
        }
        return buttonFromWrap(wrap) || wrap;
    }

    function triggerNativeRowClone(sourceRow) {
        var btn = findNativeCloneControl(sourceRow);
        if (!btn) {
            return false;
        }
        var wrap = btn.closest('[data-bw-role="clone"], [data-bw-custom-clone="1"]') || btn.parentElement;
        if (wrap) {
            wrap.style.setProperty('pointer-events', 'auto', 'important');
            wrap.style.setProperty('visibility', 'visible', 'important');
        }
        btn.removeAttribute('disabled');
        btn.removeAttribute('aria-disabled');
        btn.style.setProperty('pointer-events', 'auto', 'important');
        dispatchNativeClick(btn);
        return true;
    }

    function waitForNewDataRow(table, beforeCount, onReady, onTimeout) {
        var attempts = 0;
        function tryFill() {
            attempts += 1;
            var rows = getVentilDataRows(table);
            if (rows.length > beforeCount) {
                onReady(rows[rows.length - 1]);
                return;
            }
            if (attempts < 40) {
                window.setTimeout(tryFill, 80);
                return;
            }
            if (typeof onTimeout === 'function') {
                onTimeout();
            }
        }
        window.setTimeout(tryFill, 60);
    }


    function finishCloneVentilRow(table, sourceRow, newRow) {
        if (!table || !sourceRow || !newRow) {
            return;
        }
        var sourceData = readRowDataFromDom(sourceRow, table);
        resolveNextVentilNr(table, newRow, function (err, ventilNr) {
            if (err || !ventilNr) {
                ventilNr = 1;
            }
            if (isTab2VentilTable(table)) {
                var cloneIdx = getVentilDataRows(table).indexOf(newRow);
                var cloneData = {
                    enabled: sourceData.enabled,
                    zeit: sourceData.zeit || defaultSchaltzeitZeitForRowIndex(cloneIdx)
                };
                writeRowDataToDom(newRow, table, cloneData);
                reapplyRowDataToDom(newRow, table, cloneData);
            } else if (isTankTable(table)) {
                var tankClone = {
                    enabled: sourceData.enabled,
                    sprinkleName: sourceData.sprinkleName && !isAutoTankSprinkleName(sourceData.sprinkleName)
                        ? sourceData.sprinkleName
                        : defaultTankSprinkleName(ventilNr),
                    name: ''
                };
                writeRowDataToDom(newRow, table, tankClone);
                reapplyRowDataToDom(newRow, table, tankClone);
            } else if (isPumpTable(table)) {
                var pumpClone = {
                    enabled: sourceData.enabled,
                    sprinkleName: sourceData.sprinkleName && !isAutoVentilSprinkleName(sourceData.sprinkleName)
                        ? sourceData.sprinkleName
                        : defaultPumpSprinkleName(ventilNr),
                    name: ''
                };
                writeRowDataToDom(newRow, table, pumpClone);
                reapplyRowDataToDom(newRow, table, pumpClone);
            } else {
                writeRowDataToDom(newRow, table, {
                    enabled: sourceData.enabled,
                    sprinkleName: sourceData.sprinkleName || defaultVentilSprinkleName(ventilNr),
                    name: sourceData.name || ''
                });
                reapplyRowDataToDom(newRow, table, {
                    enabled: sourceData.enabled,
                    sprinkleName: sourceData.sprinkleName || defaultVentilSprinkleName(ventilNr),
                    name: sourceData.name || ''
                });
            }
            markClonedNameHighlight(newRow, table);
            markFocusedRow(table, newRow);
            paintVentilNr(table);
            dedupeSprinkleNames(table);
            var rows = reorderActions(table);
            placeAddInLastRow(table, rows);
            if (isTab2VentilTable(table)) {
                var slot = schaltzeitSlotForRowIndex(getVentilDataRows(table).indexOf(newRow));
                ensureSchaltzeitStatesForNr(slot, function (ensureErr) {
                    if (ensureErr) {
                        try {
                            console.warn('ensureSchaltzeit:', ensureErr);
                        } catch (eLog) {}
                        try {
                            (getTopWin(parentDoc()) || window).alert(
                                'Schaltzeit-DPs konnten nicht angelegt werden:\n' + (ensureErr.message || ensureErr)
                            );
                        } catch (eAlert) {}
                        return;
                    }
                    syncSchaltzeitDefaultToDp(slot, sourceData.enabled, sourceData.zeit, function (syncErr) {
                        if (syncErr) {
                            try {
                                console.warn('syncSchaltzeitDefaultToDp:', syncErr);
                            } catch (eSync) {}
                        }
                    });
                });
                return;
            }
            if (isPumpTable(table)) {
                applyPumpRows(table);
                return;
            }
            ensureVentilStatesForNr(ventilNr, function (ensureErr) {
                if (ensureErr) {
                    try {
                        console.warn('ensureVentil:', ensureErr);
                    } catch (eLog) {}
                    return;
                }
                syncVentilDefaultToDp(ventilNr, sourceData.enabled, function (syncErr) {
                    if (syncErr) {
                        try {
                            console.warn('syncVentilDefaultToDp:', syncErr);
                        } catch (eSync) {}
                    }
                    reapplyRowDataToDom(newRow, table, {
                        enabled: sourceData.enabled,
                        sprinkleName: sourceData.sprinkleName || defaultVentilSprinkleName(ventilNr),
                        name: sourceData.name || ''
                    }, [150, 450]);
                });
            });
        });
    }

    function triggerNewVentilTableRow(table, onNewRow, onTimeout) {
        var before = getVentilDataRows(table).length;
        if (!triggerNativeAdd(table)) {
            return false;
        }
        waitForNewDataRow(table, before, onNewRow, onTimeout);
        return true;
    }

    function runCloneMarkedRow(table, sourceRow) {
        if (!table || !sourceRow || !isDataRow(sourceRow)) {
            return false;
        }
        return triggerNewVentilTableRow(table, function (newRow) {
            finishCloneVentilRow(table, sourceRow, newRow);
        }, function () {
            notifyUser('Zeile konnte nicht kopiert werden. Bitte Seite neu laden und erneut versuchen.');
        });
    }

    function wireCustomCloneButton(btn, table) {
        if (!btn || !table || btn.getAttribute('data-bw-clone-wired') === '1') {
            return;
        }
        btn.setAttribute('data-bw-clone-wired', '1');
        btn.addEventListener('mousedown', function (e) {
            table._bwClonePendingRow = getMarkedCloneSourceRow(table);
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        }, true);
        btn.addEventListener('click', function (e) {
            var sourceRow = resolveCloneSourceRow(table, table._bwClonePendingRow);
            table._bwClonePendingRow = null;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (!sourceRow || !isDataRow(sourceRow)) {
                notifyUser('Bitte zuerst die zu kopierende Zeile anklicken (wird blau markiert).');
                return false;
            }
            if (!runCloneMarkedRow(table, sourceRow)) {
                notifyUser('Zeile konnte nicht kopiert werden.');
            }
            return false;
        }, true);
    }

    function ensureFirstRowCloneButton(cell, table) {
        if (!cell || !table) {
            return null;
        }
        var wrap = cell.querySelector('[data-bw-custom-clone="1"]');
        var btn;
        if (!wrap) {
            wrap = cell.ownerDocument.createElement('span');
            wrap.setAttribute('data-bw-custom-clone', '1');
            btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.className = 'bw-action-btn bw-clone-marked-btn';
            btn.setAttribute('aria-label', 'Markierte Zeile kopieren');
            wrap.appendChild(btn);
            cell.appendChild(wrap);
        }
        btn = wrap.querySelector('.bw-clone-marked-btn');
        if (btn) {
            wireCustomCloneButton(btn, table);
            btn.removeAttribute('disabled');
            btn.removeAttribute('aria-disabled');
            btn.style.setProperty('pointer-events', 'auto', 'important');
            btn.style.setProperty('cursor', 'pointer', 'important');
        }
        wrap.style.setProperty('pointer-events', 'auto', 'important');
        tagWrap(wrap, 'clone', actionColForTable(table, 2), true);
        setTooltipOnWrap(wrap, isTab2VentilTable(table) ? TAB2_ROLE_TIPS.clone : 'Markierte Zeile kopieren');
        styleActionSlot(wrap);
        uniformFirstRowActionWrap(wrap, false);
        if (btn) {
            styleActionButton(btn, true);
            applyActionRoleIcon(btn, 'clone', false);
        }
        return wrap;
    }

    function emptyVentilRowData(nr) {
        var n = nr > 0 ? nr : 1;
        return {
            enabled: false,
            sprinkleName: defaultVentilSprinkleName(n),
            name: ''
        };
    }

    function clearNewRowCloneStyles(row, table) {
        if (!row || !table) {
            return;
        }
        row.removeAttribute('data-bw-cloned-name');
        row.removeAttribute('data-bw-free-name');
        var nameCell = getNameCell(row, table);
        if (nameCell) {
            nameCell.removeAttribute('data-bw-cloned-name');
            var nameInput = nameCell.querySelector('input, .MuiInputBase-input');
            if (nameInput) {
                clearClonedNameStyle(nameInput);
                nameInput.removeAttribute('data-bw-user-name');
                nameInput.removeAttribute('data-bw-no-auto-dot');
                nameInput.removeAttribute('data-bw-auto-name');
                nameInput._bwLastGoodName = '';
            }
        }
        if (table._bwClonedRows) {
            var key = row.getAttribute('data-bw-ventil-nr') || row.getAttribute('data-bw-cloned-key');
            if (key) {
                delete table._bwClonedRows[key];
            }
        }
    }

    function getVentilNrForRow(row, table) {
        var rows = getVentilDataRows(table);
        var idx = rows.indexOf(row);
        return idx >= 0 ? idx + 1 : rows.length;
    }

    function resolveVentilNrForRow(row, table) {
        return getVentilNrForRow(row, table);
    }

    function parseVentilNrFromObjectId(oid) {
        var s = String(oid || '').trim();
        if (!s) {
            return 0;
        }
        var m = s.match(/(?:^|\.)valve(\d+)$/i);
        if (m) {
            return parseInt(m[1], 10);
        }
        m = s.match(/(?:^|\.)valve(\d+)(?:\.|$)/i);
        if (m) {
            return parseInt(m[1], 10);
        }
        m = s.match(/^(\d+)$/);
        if (m) {
            var n = parseInt(m[1], 10);
            if (n >= 1) {
                return n;
            }
        }
        return 0;
    }

    function canonicalVentilObjectId(nr) {
        var n = parseInt(nr, 10);
        if (!Number.isFinite(n) || n < 1) {
            return '';
        }
        return defaultVentilObjectId(n);
    }

    function collectUsedVentilNumbers(table, excludeRow) {
        var used = {};
        getVentilDataRows(table).forEach(function (row, idx) {
            if (excludeRow && row === excludeRow) {
                return;
            }
            used[idx + 1] = true;
        });
        return used;
    }

    function maxVentilNrInTable(table, excludeRow) {
        var used = collectUsedVentilNumbers(table, excludeRow);
        var max = 0;
        Object.keys(used).forEach(function (key) {
            var n = parseInt(key, 10);
            if (n > max) {
                max = n;
            }
        });
        return max;
    }

    function resolveNextVentilNr(table, excludeRow, done) {
        if (typeof excludeRow === 'function') {
            done = excludeRow;
            excludeRow = null;
        }
        var max = maxVentilNrInTable(table, excludeRow);
        if (max < 1) {
            var existingRows = getVentilDataRows(table).filter(function (row) {
                return row !== excludeRow;
            });
            max = existingRows.length;
        }
        var next = Math.max(1, max + 1);
        if (done) {
            done(null, next);
        }
    }

    function collectVentilNumbersFromTable(table) {
        var numbers = [];
        getVentilDataRows(table).forEach(function (row, idx) {
            var nr = idx + 1;
            if (table && table._bwSkipEnsureVentilNrs && table._bwSkipEnsureVentilNrs[nr]) {
                return;
            }
            numbers.push(nr);
        });
        numbers.sort(function (a, b) {
            return a - b;
        });
        return numbers;
    }

    function ensureTableVentilDps(table, done) {
        if (!table) {
            if (done) {
                done();
            }
            return;
        }
        var numbers = collectVentilNumbersFromTable(table);
        if (!numbers.length) {
            if (done) {
                done();
            }
            return;
        }
        var idx = 0;
        function next() {
            if (idx >= numbers.length) {
                if (done) {
                    done(null, numbers);
                }
                return;
            }
            var nr = numbers[idx];
            idx += 1;
            ensureVentilStatesForNr(nr, function (err) {
                if (err) {
                    try {
                        console.warn('ensureTableVentilDps Ventil' + nr + ':', err);
                    } catch (eLog) {}
                }
                next();
            });
        }
        next();
    }

    var bwEnsureTableDpsTimer = null;

    function scheduleEnsureTableVentilDps(table) {
        if (!table || table._bwTableDpsEnsured) {
            return;
        }
        if (bwEnsureTableDpsTimer) {
            window.clearTimeout(bwEnsureTableDpsTimer);
        }
        bwEnsureTableDpsTimer = window.setTimeout(function () {
            bwEnsureTableDpsTimer = null;
            clearSkipEnsureIfVentilBackInTable(table);
            normalizeVentilObjectIdsInTable(table);
            ensureTableVentilDps(table, function () {
                table._bwTableDpsEnsured = true;
            });
        }, 1200);
    }

    function resolveVentilDeleteNr(row, table) {
        if (!row) {
            return 0;
        }
        var ident = ventilIdentityNr(row, table);
        if (ident > 0) {
            row.setAttribute('data-bw-delete-ventil-nr', String(ident));
            return ident;
        }
        var stored = parseInt(row.getAttribute('data-bw-delete-ventil-nr'), 10);
        if (Number.isFinite(stored) && stored > 0) {
            return stored;
        }
        var nr = 0;
        var oidCell = getObjectIdCell(row, table);
        if (oidCell) {
            nr = parseVentilNrFromObjectId(getObjectIdCellValue(oidCell));
        }
        if (nr < 1) {
            row.querySelectorAll('input, textarea, .MuiInputBase-input').forEach(function (inp) {
                if (nr > 0) {
                    return;
                }
                if (!inp || inp.type === 'checkbox' || inp.type === 'radio') {
                    return;
                }
                nr = parseVentilNrFromObjectId(String(inp.value || '').trim());
            });
        }
        if (nr < 1) {
            nr = getVentilNrForRow(row, table);
        }
        if (nr > 0) {
            row.setAttribute('data-bw-delete-ventil-nr', String(nr));
        }
        return nr;
    }

    function isHardProtectedFirstRow(row, table) {
        if (!row || !table || !isDataRow(row)) {
            return false;
        }
        return getVentilDataRows(table)[0] === row;
    }

    function isProtectedVentilNr(nr) {
        var n = parseInt(nr, 10);
        return Number.isFinite(n) && n === 1;
    }

    function fillBlankVentilNames(table) {
        if (!table || isTab2VentilTable(table) || isPumpTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            if (row.getAttribute('data-bw-cleared') === '1') {
                return;
            }
            var nameCell = getNameCell(row, table);
            var nameInput = nameCell ? nameCell.querySelector('input, .MuiInputBase-input') : null;
            if (!nameInput || nameInput.type === 'checkbox' || nameInput.type === 'radio') {
                return;
            }
            if (!isBlankSprinkleNameValue(nameInput.value)) {
                return;
            }
            var name = defaultVentilSprinkleName(idx + 1);
            setReactInputValue(nameInput, name);
            commitJsonConfigAttr(nameInput, 'sprinkleName', name);
            nameInput._bwLastGoodName = name;
        });
    }

    function ensureHardFirstRow(table) {
        if (!table) {
            return;
        }
        var rows = getVentilDataRows(table);
        if (!rows.length) {
            return;
        }
        var row = rows[0];
        row.setAttribute('data-bw-hard-row', '1');
        row.setAttribute('data-bw-delete-ventil-nr', '1');
        if (isTab2VentilTable(table)) {
            row.setAttribute('data-bw-schaltzeit-slot', '1');
            return;
        }
        fillBlankVentilNames(table);
        if (!table._bwNameFillTimer) {
            table._bwNameFillTimer = window.setTimeout(function () {
                table._bwNameFillTimer = null;
                if (table.isConnected) {
                    fillBlankVentilNames(table);
                }
            }, 300);
        }
        var oidCell = getObjectIdCell(row, table);
        var oidVal = oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : '';
        // Geleerte Zeile bleibt leer: Name und Ausgang werden beim Löschen nicht wieder eingesetzt.
        if (!oidVal && row.getAttribute('data-bw-cleared') !== '1') {
            var nameCell = getNameCell(row, table);
            var nameInput = nameCell ? nameCell.querySelector('input, .MuiInputBase-input') : null;
            var sprinkleName = nameInput ? String(nameInput.value || '').trim() : '';
            if (!sprinkleName) {
                sprinkleName = defaultVentilSprinkleName(1);
            }
            writeRowDataToDom(row, table, {
                sprinkleName: sprinkleName,
                name: '',
                enabled: false
            });
        }
    }

    function rememberRowVentilDeleteNr(row, table) {
        return resolveVentilDeleteNr(row, table);
    }

    function countOtherRowsWithVentilNr(table, nr, excludeRow) {
        if (!table || !nr) {
            return 0;
        }
        var count = 0;
        getVentilDataRows(table).forEach(function (row) {
            if (excludeRow && row === excludeRow) {
                return;
            }
            if (resolveVentilDeleteNr(row, table) === nr) {
                count += 1;
            }
        });
        return count;
    }

    function markVentilNrDeleted(table, nr) {
        if (!table || !nr) {
            return;
        }
        cancelPendingTableDpEnsure(table);
        table._bwSkipEnsureVentilNrs = table._bwSkipEnsureVentilNrs || {};
        table._bwSkipEnsureVentilNrs[nr] = true;
    }

    function clearSkipEnsureIfVentilBackInTable(table) {
        if (!table || !table._bwSkipEnsureVentilNrs) {
            return;
        }
        var present = {};
        getVentilDataRows(table).forEach(function (row) {
            var nr = resolveVentilDeleteNr(row, table);
            if (nr > 0) {
                present[nr] = true;
            }
        });
        Object.keys(table._bwSkipEnsureVentilNrs).forEach(function (key) {
            var n = parseInt(key, 10);
            if (present[n]) {
                delete table._bwSkipEnsureVentilNrs[n];
            }
        });
    }

    function cancelPendingTableDpEnsure(table) {
        if (bwEnsureTableDpsTimer) {
            window.clearTimeout(bwEnsureTableDpsTimer);
            bwEnsureTableDpsTimer = null;
        }
        if (table) {
            table._bwTableDpsEnsured = true;
        }
    }

    function adapterSendTo(socket, command, payload) {
        return new Promise(function (resolve, reject) {
            if (!socket) {
                reject(new Error('Keine Socket-Verbindung'));
                return;
            }
            function finish(result) {
                if (result && result.error) {
                    reject(new Error(String(result.error)));
                    return;
                }
                resolve(result || {});
            }
            if (typeof socket.sendTo === 'function') {
                try {
                    var p = socket.sendTo(BW_ADAPTER_NS, command, payload);
                    if (p && typeof p.then === 'function') {
                        p.then(finish).catch(reject);
                        return;
                    }
                } catch (eSend) {
                    reject(eSend);
                    return;
                }
            }
            if (typeof socket.emit === 'function') {
                socket.emit('sendTo', BW_ADAPTER_NS, command, payload, function (res) {
                    finish(res);
                });
                return;
            }
            reject(new Error('sendTo nicht verfügbar'));
        });
    }

    function objectExistsViaAdmin(socket, objectId) {
        return new Promise(function (resolve) {
            if (!socket || !objectId) {
                resolve(false);
                return;
            }
            if (typeof socket.getObject === 'function') {
                socket.getObject(objectId).then(function (obj) {
                    resolve(!!(obj && (obj._id || obj.type)));
                }).catch(function () {
                    resolve(false);
                });
                return;
            }
            if (typeof socket.emit === 'function') {
                socket.emit('getObject', objectId, function (err, obj) {
                    resolve(!err && !!(obj && (obj._id || obj.type)));
                });
                return;
            }
            resolve(false);
        });
    }

    function ensureVentilStatesForNr(nr, done) {
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket || typeof socket.sendTo !== 'function') {
                if (done) {
                    done(err || new Error('sendTo nicht verfügbar'));
                }
                return;
            }
            socket.sendTo(BW_ADAPTER_NS, 'ensureVentil', { nr: nr }).then(function (res) {
                if (done) {
                    done(null, res);
                }
            }).catch(function (sendErr) {
                if (done) {
                    done(sendErr);
                }
            });
        });
    }

    function schaltzeitDeleteProbeId(slot) {
        return schaltzeitZeitStateId(slot);
    }

    function collectSchaltzeitDeleteFullIds(socket, slot) {
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            return Promise.reject(new Error('Ungültige Schaltzeit-Nr'));
        }
        var top = schaltzeitSlotChannelId(n);
        var rangeEnd = top + '.\uffff';
        var fixed = [];
        ['time', 'active', 'Astro', 'astroType', 'AstroOffset', 'weekendHoliday', 'display'].concat(BW_ZS_TAG_SUFFIX).forEach(function (field) {
            fixed.push(top + '.' + field);
        });
        if (fixed.indexOf(top) < 0) {
            fixed.push(top);
        }
        if (!socket) {
            return Promise.resolve(fixed.sort(function (a, b) {
                return b.split('.').length - a.split('.').length;
            }));
        }
        var scans = [];
        if (typeof socket.getObjectViewSystem === 'function') {
            scans.push(socket.getObjectViewSystem('state', top, rangeEnd));
            scans.push(socket.getObjectViewSystem('channel', top, rangeEnd));
        }
        if (!scans.length) {
            return Promise.resolve(fixed.sort(function (a, b) {
                return b.split('.').length - a.split('.').length;
            }));
        }
        return Promise.all(scans).then(function (results) {
            var ids = fixed.slice();
            var ri;
            for (ri = 0; ri < results.length; ri += 1) {
                extractObjectViewIds(results[ri]).forEach(function (id) {
                    if (id.indexOf(top) === 0) {
                        ids.push(id);
                    }
                });
            }
            var seen = {};
            var unique = [];
            ids.forEach(function (id) {
                if (!id || seen[id]) {
                    return;
                }
                seen[id] = true;
                unique.push(id);
            });
            unique.sort(function (a, b) {
                return b.split('.').length - a.split('.').length;
            });
            return unique;
        });
    }

    function isSchaltzeitSlotMarkedDeleted(slot) {
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            return false;
        }
        var doc = parentDoc();
        if (!doc) {
            return false;
        }
        var tables = findAllAdminTables(doc);
        var ti;
        for (ti = 0; ti < tables.length; ti += 1) {
            var table = tables[ti];
            if (!isTab2VentilTable(table) || !table._bwSkipEnsureSchaltzeitSlots) {
                continue;
            }
            if (table._bwSkipEnsureSchaltzeitSlots[n]) {
                return true;
            }
        }
        return false;
    }

    function notifyAdapterAfterTimeRowDelete(rowCount, done) {
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket || typeof socket.sendTo !== 'function') {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            adapterSendTo(socket, 'afterTimeRowDelete', { rowCount: rowCount }).then(function () {
                if (done) {
                    done(null);
                }
            }).catch(function (syncErr) {
                if (done) {
                    done(syncErr);
                }
            });
        });
    }

    function ensureSchaltzeitStatesForNr(slot, done) {
        if (isSchaltzeitSlotMarkedDeleted(slot)) {
            if (done) {
                done(null, { skipped: true, nr: slot, mode: 'deleted' });
            }
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            function finishEnsure(finishErr, stats) {
                if (done) {
                    done(finishErr, stats);
                }
            }
            function tryAdminFallback(adapterErr) {
                ensureSchaltzeitStatesViaAdmin(socket, slot, function (fbErr, fbStats) {
                    if (fbErr) {
                        finishEnsure(adapterErr || fbErr);
                        return;
                    }
                    finishEnsure(null, fbStats);
                });
            }
            if (typeof socket.sendTo !== 'function') {
                tryAdminFallback(new Error('sendTo nicht verfügbar'));
                return;
            }
            adapterSendTo(socket, 'ensureSchaltzeit', { nr: slot }).then(function (res) {
                if (res && res.error) {
                    tryAdminFallback(new Error(String(res.error)));
                    return;
                }
                objectExistsViaAdmin(socket, schaltzeitDeleteProbeId(slot)).then(function (exists) {
                    if (exists) {
                        finishEnsure(null, (res && res.stats) ? res.stats : res);
                        return;
                    }
                    tryAdminFallback(new Error('Schaltzeit-DP fehlt nach ensureSchaltzeit'));
                });
            }).catch(function (sendErr) {
                tryAdminFallback(sendErr);
            });
        });
    }

    function adminEnsureChannel(socket, channelId, name, done) {
        getObjectViaAdmin(socket, channelId, function (err, obj) {
            if (obj && (obj._id || obj.type)) {
                if (done) {
                    done(null);
                }
                return;
            }
            setObjectViaAdmin(socket, channelId, {
                type: 'channel',
                common: { name: name },
                native: {}
            }, done);
        });
    }

    function schaltzeitAdminTagBundle(base) {
        return BW_ZS_TAG_SUFFIX.map(function (suffix) {
            var defOn = !!BW_ZS_TAG_DEFAULTS[suffix];
            return {
                id: base + '.' + suffix,
                val: defOn,
                common: {
                    name: BW_ZS_TAG_NAMES[suffix] || suffix,
                    type: 'boolean',
                    role: 'switch',
                    read: true,
                    write: true,
                    def: defOn,
                    states: { false: 'Aus', true: 'Ein' }
                }
            };
        });
    }

    function schaltzeitAdminStateBundle(slot) {
        var n = parseInt(slot, 10);
        var defaultZeit = TAB2_ZEIT_EMPTY_DP;
        var astroTyp = n === 2 ? 'sunset' : 'sunrise';
        var base = schaltzeitSlotChannelId(n);
        return [
            { id: base + '.time', val: defaultZeit, common: { name: 'Zeit (HH:MM)', type: 'string', role: 'text', read: true, write: true, def: defaultZeit } },
            { id: base + '.active', val: false, common: { name: 'active', type: 'boolean', role: 'switch', read: true, write: true, def: false, states: { false: 'Aus', true: 'Ein' } } },
            { id: base + '.Astro', val: false, common: { name: 'Astro', type: 'boolean', role: 'switch', read: true, write: true, def: false, states: { false: 'Fest', true: 'Astro' } } },
            { id: base + '.astroType', val: astroTyp, common: { name: 'Astro-Typ', type: 'string', role: 'text', read: true, write: true, def: astroTyp } },
            { id: base + '.AstroOffset', val: 0, common: { name: 'Astro-Verschiebung', type: 'number', role: 'level', read: true, write: true, def: 0, min: -180, max: 180, unit: 'min' } },
            { id: base + '.weekendHoliday', val: false, common: { name: 'Wochenende/Feiertag', type: 'boolean', role: 'switch', read: true, write: true, def: false, states: { false: 'Aus', true: 'Ein' } } },
            { id: base + '.display', val: '–', common: { name: 'Berechnet', type: 'string', role: 'text', read: true, write: false, def: '–' } }
        ].concat(schaltzeitAdminTagBundle(base));
    }

    function ensureSchaltzeitStatesViaAdmin(socket, slot, done) {
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            if (done) {
                done(new Error('Ungültige Schaltzeit-Nr'));
            }
            return;
        }
        adminEnsureChannel(socket, BW_ADAPTER_NS + '.control', 'control', function (errSteuerung) {
            if (errSteuerung) {
                if (done) {
                    done(errSteuerung);
                }
                return;
            }
            adminEnsureChannel(socket, BW_ADAPTER_NS + '.control.timer', 'timer', function (errZs) {
                if (errZs) {
                    if (done) {
                        done(errZs);
                    }
                    return;
                }
                adminEnsureChannel(socket, schaltzeitSlotChannelId(n), 'Schaltzeit ' + n, function (errSlot) {
                    if (errSlot) {
                        if (done) {
                            done(errSlot);
                        }
                        return;
                    }
                    var bundle = schaltzeitAdminStateBundle(n);
                var idx = 0;
                var created = 0;
                var skipped = 0;
                function next() {
                    if (idx >= bundle.length) {
                        if (done) {
                            done(null, { created: created, skipped: skipped, nr: n, mode: 'admin' });
                        }
                        return;
                    }
                    var def = bundle[idx];
                    idx += 1;
                    getObjectViaAdmin(socket, def.id, function (getErr, existing) {
                        if (existing && (existing._id || existing.type) && existing.type === 'state') {
                            skipped += 1;
                            next();
                            return;
                        }
                        setObjectViaAdmin(socket, def.id, {
                            type: 'state',
                            common: def.common,
                            native: {}
                        }, function (setObjErr) {
                            if (setObjErr) {
                                if (done) {
                                    done(setObjErr);
                                }
                                return;
                            }
                            created += 1;
                            setStateViaAdmin(socket, def.id, def.val, function () {
                                next();
                            });
                        });
                    });
                }
                next();
                });
            });
        });
    }

    function deleteSchaltzeitStatesViaAdmin(socket, slot, done) {
        collectSchaltzeitDeleteFullIds(socket, slot).then(function (ids) {
            var idx = 0;
            var deleted = 0;
            var failed = 0;
            function next() {
                if (idx >= ids.length) {
                    if (done) {
                        done(null, { deleted: deleted, failed: failed, nr: slot, mode: 'admin' });
                    }
                    return;
                }
                var id = ids[idx];
                idx += 1;
                adminDelObject(socket, id).then(function () {
                    deleted += 1;
                    next();
                }).catch(function () {
                    failed += 1;
                    next();
                });
            }
            next();
        }).catch(function (err) {
            if (done) {
                done(err);
            }
        });
    }

    function deleteSchaltzeitStatesForNr(slot, done) {
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            if (done) {
                done(new Error('Ungültige Schaltzeit-Nr'));
            }
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            var schaltzeitRoot = schaltzeitSlotChannelId(n);
            function finishAfterAdapter(stats) {
                if (stats && stats.deleted > 0) {
                    if (done) {
                        done(null, stats);
                    }
                    return;
                }
                objectExistsViaAdmin(socket, schaltzeitRoot).then(function (exists) {
                    if (!exists) {
                        if (done) {
                            done(null, stats || { nr: n, deleted: 0, mode: 'adapter' });
                        }
                        return;
                    }
                    deleteSchaltzeitStatesViaAdmin(socket, n, function (fbErr, fbStats) {
                        if (fbErr) {
                            if (done) {
                                done(fbErr);
                            }
                            return;
                        }
                        objectExistsViaAdmin(socket, schaltzeitRoot).then(function (stillThere) {
                            if (stillThere && (!fbStats || !fbStats.deleted)) {
                                if (done) {
                                    done(new Error(schaltzeitRoot + ' existiert noch – Adapter-Neustart und erneut versuchen'));
                                }
                                return;
                            }
                            if (done) {
                                done(null, fbStats || stats || { nr: n, deleted: 0, mode: 'admin' });
                            }
                        });
                    });
                });
            }
            adapterSendTo(socket, 'deleteSchaltzeit', { nr: n }).then(function (res) {
                var stats = (res && res.stats) ? res.stats : (res || {});
                finishAfterAdapter(stats);
            }).catch(function (delErr) {
                deleteSchaltzeitStatesViaAdmin(socket, n, function (fbErr, fbStats) {
                    if (fbErr) {
                        if (done) {
                            done(delErr);
                        }
                        return;
                    }
                    if (done) {
                        done(null, fbStats);
                    }
                });
            });
        });
    }

    function syncSchaltzeitDefaultToDp(slot, enabled, zeitOrDone, done) {
        if (typeof zeitOrDone === 'function') {
            done = zeitOrDone;
            zeitOrDone = undefined;
        }
        if (typeof enabled === 'function') {
            done = enabled;
            enabled = false;
            zeitOrDone = undefined;
        }
        var n = parseInt(slot, 10);
        if (!Number.isFinite(n) || n < 1) {
            if (done) {
                done(new Error('Ungültige Schaltzeit-Nr'));
            }
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            var zVal = zeitOrDone != null
                ? normalizeTab2ZeitValue(zeitOrDone, n - 1, false)
                : '';
            if (isTab2ZeitEmptyValue(zVal)) {
                zVal = tab2ZeitDpValueForEmpty();
            }
            setStateViaAdmin(socket, schaltzeitAktivStateId(n), !!enabled, function (setErr) {
                if (setErr) {
                    if (done) {
                        done(setErr);
                    }
                    return;
                }
                setStateViaAdmin(socket, schaltzeitZeitStateId(n), zVal, function (zeitErr) {
                    if (done) {
                        done(zeitErr);
                    }
                });
            });
        });
    }

    function resolveSchaltzeitDeleteSlot(row, table) {
        if (!row) {
            return 0;
        }
        if (isHardProtectedFirstRow(row, table)) {
            row.setAttribute('data-bw-schaltzeit-slot', '1');
            return 1;
        }
        var stored = parseInt(row.getAttribute('data-bw-schaltzeit-slot'), 10);
        if (Number.isFinite(stored) && stored > 0) {
            return stored;
        }
        var slot = schaltzeitSlotForRowIndex(getTimeRowIndex(row, table));
        if (slot > 0) {
            row.setAttribute('data-bw-schaltzeit-slot', String(slot));
        }
        return slot;
    }

    function isProtectedSchaltzeitSlot(slot) {
        var n = parseInt(slot, 10);
        return Number.isFinite(n) && n === 1;
    }

    function countOtherRowsWithSchaltzeitSlot(table, slot, excludeRow) {
        if (!table || !slot) {
            return 0;
        }
        var count = 0;
        getVentilDataRows(table).forEach(function (row) {
            if (excludeRow && row === excludeRow) {
                return;
            }
            if (resolveSchaltzeitDeleteSlot(row, table) === slot) {
                count += 1;
            }
        });
        return count;
    }

    function rememberRowSchaltzeitDeleteSlot(row, table) {
        return resolveSchaltzeitDeleteSlot(row, table);
    }

    function markSchaltzeitSlotDeleted(table, slot) {
        if (!table || !slot) {
            return;
        }
        cancelPendingSchaltzeitDpEnsure(table);
        table._bwSkipEnsureSchaltzeitSlots = table._bwSkipEnsureSchaltzeitSlots || {};
        table._bwSkipEnsureSchaltzeitSlots[slot] = true;
    }

    function retryPendingSchaltzeitDpDeletes(table) {
        if (!table || !isTab2VentilTable(table) || !table._bwSkipEnsureSchaltzeitSlots) {
            return;
        }
        Object.keys(table._bwSkipEnsureSchaltzeitSlots).forEach(function (key) {
            var slot = parseInt(key, 10);
            if (!Number.isFinite(slot) || slot < 2 || isProtectedSchaltzeitSlot(slot)) {
                return;
            }
            if (table._bwSchaltzeitDeleteInFlight === slot) {
                return;
            }
            table._bwSchaltzeitDeleteInFlight = slot;
            deleteSchaltzeitStatesForNr(slot, function (delErr) {
                table._bwSchaltzeitDeleteInFlight = null;
                if (!delErr) {
                    delete table._bwSkipEnsureSchaltzeitSlots[key];
                }
            });
        });
    }

    function clearSkipEnsureIfSchaltzeitBackInTable(table) {
        if (!table || !table._bwSkipEnsureSchaltzeitSlots) {
            return;
        }
        var present = {};
        getVentilDataRows(table).forEach(function (row) {
            var slot = resolveSchaltzeitDeleteSlot(row, table);
            if (slot > 0) {
                present[slot] = true;
            }
        });
        Object.keys(table._bwSkipEnsureSchaltzeitSlots).forEach(function (key) {
            var n = parseInt(key, 10);
            if (present[n]) {
                delete table._bwSkipEnsureSchaltzeitSlots[n];
            }
        });
    }

    function collectSchaltzeitSlotsFromTable(table) {
        var numbers = [];
        getVentilDataRows(table).forEach(function (row, idx) {
            var slot = schaltzeitSlotForRowIndex(idx);
            if (table && table._bwSkipEnsureSchaltzeitSlots && table._bwSkipEnsureSchaltzeitSlots[slot]) {
                return;
            }
            numbers.push(slot);
        });
        numbers.sort(function (a, b) {
            return a - b;
        });
        return numbers;
    }

    function ensureTableSchaltzeitDps(table, done) {
        if (!table) {
            if (done) {
                done();
            }
            return;
        }
        var numbers = collectSchaltzeitSlotsFromTable(table);
        if (!numbers.length) {
            if (done) {
                done();
            }
            return;
        }
        var idx = 0;
        function next() {
            if (idx >= numbers.length) {
                if (done) {
                    done(null, numbers);
                }
                return;
            }
            var slot = numbers[idx];
            idx += 1;
            ensureSchaltzeitStatesForNr(slot, function (err) {
                if (err) {
                    try {
                        console.warn('ensureTableSchaltzeitDps Schaltzeit' + slot + ':', err);
                    } catch (eLog) {}
                }
                next();
            });
        }
        next();
    }

    var bwEnsureSchaltzeitDpsTimer = null;

    function cancelPendingSchaltzeitDpEnsure(table) {
        if (bwEnsureSchaltzeitDpsTimer) {
            window.clearTimeout(bwEnsureSchaltzeitDpsTimer);
            bwEnsureSchaltzeitDpsTimer = null;
        }
        if (table) {
            table._bwSchaltzeitDpsEnsured = true;
        }
    }

    function scheduleEnsureTableSchaltzeitDps(table) {
        if (!table || !isTab2VentilTable(table) || table._bwSchaltzeitDpsEnsured) {
            return;
        }
        if (bwEnsureSchaltzeitDpsTimer) {
            window.clearTimeout(bwEnsureSchaltzeitDpsTimer);
        }
        bwEnsureSchaltzeitDpsTimer = window.setTimeout(function () {
            bwEnsureSchaltzeitDpsTimer = null;
            clearSkipEnsureIfSchaltzeitBackInTable(table);
            ensureTableSchaltzeitDps(table, function () {
                table._bwSchaltzeitDpsEnsured = true;
                var hostDoc = parentDoc();
                if (hostDoc) {
                    invalidateTab2ZeitDpSync(hostDoc);
                    invalidateTab2WochentagDpSync(hostDoc);
                    invalidateTab2AstroEinDpSync(hostDoc);
                    invalidateTab2AstroDpSync(hostDoc);
                    refreshAllTab2ZeitCells(hostDoc, true, function () {
                        window.setTimeout(function () {
                            flushPendingTab2ZeitToDp(table);
                        }, 0);
                    });
                    refreshAllTab2WochentagPickers(hostDoc, true);
                    refreshAllTab2AstroEinCells(hostDoc, true);
                    refreshAllTab2AstroPanels(hostDoc, true);
                }
            });
        }, 1200);
    }

    function findSchaltzeitDeleteWrap(node, row) {
        return findVentilDeleteWrap(node, row);
    }

    function findSchaltzeitDeleteTarget(node, table) {
        if (!node || !table || !isTab2VentilTable(table)) {
            return null;
        }
        var delWrap = findSchaltzeitDeleteWrap(node, null);
        if (delWrap) {
            var rowWrap = delWrap.closest('.MuiTableRow-root, tr');
            if (rowWrap && isDataRow(rowWrap) && !isOnlyDataRowLeft(rowWrap, table)) {
                return {
                    row: rowWrap,
                    slot: resolveSchaltzeitDeleteSlot(rowWrap, table),
                    wrap: delWrap
                };
            }
        }
        var icon = node.closest('svg[data-testid="DeleteIcon"], svg[data-testid="DeleteOutlineIcon"]');
        if (icon) {
            var rowIcon = icon.closest('.MuiTableRow-root, tr');
            if (rowIcon && isDataRow(rowIcon) && !isOnlyDataRowLeft(rowIcon, table)) {
                return {
                    row: rowIcon,
                    slot: resolveSchaltzeitDeleteSlot(rowIcon, table),
                    wrap: findSchaltzeitDeleteWrap(icon, rowIcon)
                };
            }
        }
        var imgIcon = node.closest('img.bw-action-icon');
        if (imgIcon) {
            var rowImg = imgIcon.closest('.MuiTableRow-root, tr');
            var wrapImg = imgIcon.closest('[data-bw-role="del"]');
            if (rowImg && wrapImg && isDataRow(rowImg) && !isOnlyDataRowLeft(rowImg, table) &&
                wrapImg.getAttribute('data-bw-show') === '1' && wrapImg.getAttribute('data-bw-disabled') !== '1') {
                return {
                    row: rowImg,
                    slot: resolveSchaltzeitDeleteSlot(rowImg, table),
                    wrap: wrapImg
                };
            }
        }
        return null;
    }

    function queueSchaltzeitDpDelete(table, target) {
        if (!target || !target.row || !isTab2VentilTable(table)) {
            return;
        }
        if (isHardProtectedFirstRow(target.row, table)) {
            return;
        }
        rememberRowSchaltzeitDeleteSlot(target.row, table);
        var slot = target.slot > 0 ? target.slot : resolveSchaltzeitDeleteSlot(target.row, table);
        if (!slot || slot < 1 || isProtectedSchaltzeitSlot(slot)) {
            return;
        }
        if (countOtherRowsWithSchaltzeitSlot(table, slot, target.row) > 0) {
            return;
        }
        if (table._bwSchaltzeitDeleteInFlight === slot) {
            return;
        }
        var rowCountAfter = Math.max(1, getVentilDataRows(table).length - 1);
        cancelPendingSchaltzeitDpEnsure(table);
        markSchaltzeitSlotDeleted(table, slot);
        table._bwSchaltzeitDeleteInFlight = slot;
        notifyAdapterAfterTimeRowDelete(rowCountAfter, function (cfgErr) {
            if (cfgErr) {
                try {
                    console.warn('afterTimeRowDelete:', cfgErr);
                } catch (eCfg) {}
            }
            deleteSchaltzeitStatesForNr(slot, function (delErr) {
                table._bwSchaltzeitDeleteInFlight = null;
                window.setTimeout(function () {
                    clearSkipEnsureIfSchaltzeitBackInTable(table);
                }, 1500);
                if (delErr) {
                    try {
                        console.warn('deleteSchaltzeit:', delErr);
                    } catch (eLog) {}
                    try {
                        (getTopWin(parentDoc()) || window).alert(
                            'Schaltzeit-DPs konnten nicht gelöscht werden:\n' + (delErr.message || delErr)
                        );
                    } catch (eAlert) {}
                }
            });
        });
    }

    function wireSchaltzeitDeleteDpCleanup(table) {
        if (!table || !isTab2VentilTable(table) || table._bwSchaltzeitDelDpBound) {
            return;
        }
        table._bwSchaltzeitDelDpBound = true;
        /* Tab-2 wie Tab-1 (valve): Zeile N löschen → scheduleN-DPs entfernen */
        table.addEventListener('click', function (e) {
            var target = findSchaltzeitDeleteTarget(e.target, table);
            if (!target) {
                return;
            }
            queueSchaltzeitDpDelete(table, target);
        }, false);
    }

    function deleteVentilStatesViaAdmin(socket, nr, done) {
        collectVentilDeleteFullIds(socket, nr).then(function (ids) {
            var idx = 0;
            var deleted = 0;
            var failed = 0;
            function next() {
                if (idx >= ids.length) {
                    if (done) {
                        done(null, { deleted: deleted, failed: failed, nr: nr, mode: 'admin' });
                    }
                    return;
                }
                var id = ids[idx];
                idx += 1;
                adminDelObject(socket, id).then(function () {
                    deleted += 1;
                    next();
                }).catch(function () {
                    failed += 1;
                    next();
                });
            }
            next();
        }).catch(function (err) {
            if (done) {
                done(err);
            }
        });
    }

    function deleteVentilStatesForNr(nr, done) {
        var n = parseInt(nr, 10);
        if (!Number.isFinite(n) || n < 1) {
            if (done) {
                done(new Error('Ungültige Ventil-Nr'));
            }
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || new Error('Keine Admin-Verbindung'));
                }
                return;
            }
            var ventilRoot = BW_ADAPTER_NS + '.valve' + n;
            function finishAfterAdapter(stats) {
                if (stats && stats.deleted > 0) {
                    if (done) {
                        done(null, stats);
                    }
                    return;
                }
                objectExistsViaAdmin(socket, ventilRoot).then(function (exists) {
                    if (!exists) {
                        if (done) {
                            done(null, stats || { nr: n, deleted: 0, mode: 'adapter' });
                        }
                        return;
                    }
                    deleteVentilStatesViaAdmin(socket, n, function (fbErr, fbStats) {
                        if (fbErr) {
                            if (done) {
                                done(fbErr);
                            }
                            return;
                        }
                        objectExistsViaAdmin(socket, ventilRoot).then(function (stillThere) {
                            if (stillThere && (!fbStats || !fbStats.deleted)) {
                                if (done) {
                                    done(new Error(ventilRoot + ' existiert noch – Adapter-Neustart und erneut versuchen'));
                                }
                                return;
                            }
                            if (done) {
                                done(null, fbStats || stats || { nr: n, deleted: 0, mode: 'admin' });
                            }
                        });
                    });
                });
            }
            adapterSendTo(socket, 'deleteVentil', { nr: n }).then(function (res) {
                var stats = (res && res.stats) ? res.stats : (res || {});
                finishAfterAdapter(stats);
            }).catch(function (delErr) {
                deleteVentilStatesViaAdmin(socket, n, function (fbErr, fbStats) {
                    if (fbErr) {
                        if (done) {
                            done(delErr);
                        }
                        return;
                    }
                    if (done) {
                        done(null, fbStats);
                    }
                });
            });
        });
    }

    function deleteObjectViaAdmin(socket, objectId) {
        return adminDelObject(socket, objectId, { children: true });
    }

    function collectVentilDeleteFullIds(socket, nr) {
        var n = parseInt(nr, 10);
        if (!Number.isFinite(n) || n < 1) {
            return Promise.reject(new Error('Ungültige Ventil-Nr'));
        }
        var top = BW_ADAPTER_NS + '.valve' + n;
        var rangeEnd = top + '.\uffff';
        var fixed = [
            BW_ADAPTER_NS + '.loopControl.valve' + n,
            top
        ];
        var scans = [];
        if (typeof socket.getObjectViewSystem === 'function') {
            scans.push(socket.getObjectViewSystem('state', top, rangeEnd));
            scans.push(socket.getObjectViewSystem('channel', top, rangeEnd));
        }
        if (!scans.length) {
            return Promise.resolve(fixed);
        }
        return Promise.all(scans).then(function (results) {
            var ids = fixed.slice();
            var ri;
            for (ri = 0; ri < results.length; ri += 1) {
                extractObjectViewIds(results[ri]).forEach(function (id) {
                    ids.push(id);
                });
            }
            var seen = {};
            var unique = [];
            ids.forEach(function (id) {
                if (!id || seen[id]) {
                    return;
                }
                seen[id] = true;
                unique.push(id);
            });
            unique.sort(function (a, b) {
                return b.split('.').length - a.split('.').length;
            });
            return unique;
        });
    }

    function findVentilDeleteWrap(node, row) {
        if (!node) {
            return null;
        }
        var delWrap = node.closest('[data-bw-role="del"]');
        if (delWrap && delWrap.getAttribute('data-bw-show') === '1' && delWrap.getAttribute('data-bw-disabled') !== '1') {
            return delWrap;
        }
        if (row) {
            var cell = getActionCell(row);
            if (cell) {
                delWrap = cell.querySelector('[data-bw-role="del"][data-bw-show="1"]:not([data-bw-disabled="1"])');
                if (delWrap) {
                    return delWrap;
                }
            }
        }
        return null;
    }

    function findVentilDeleteTarget(node, table) {
        if (!node || !table) {
            return null;
        }
        var delWrap = findVentilDeleteWrap(node, null);
        if (delWrap) {
            var rowWrap = delWrap.closest('.MuiTableRow-root, tr');
            if (rowWrap && isDataRow(rowWrap) && !isOnlyDataRowLeft(rowWrap, table)) {
                return { row: rowWrap, nr: resolveVentilDeleteNr(rowWrap, table), wrap: delWrap };
            }
        }
        var icon = node.closest('svg[data-testid="DeleteIcon"], svg[data-testid="DeleteOutlineIcon"]');
        if (icon) {
            var rowIcon = icon.closest('.MuiTableRow-root, tr');
            if (rowIcon && isDataRow(rowIcon) && !isOnlyDataRowLeft(rowIcon, table)) {
                return {
                    row: rowIcon,
                    nr: resolveVentilDeleteNr(rowIcon, table),
                    wrap: findVentilDeleteWrap(icon, rowIcon)
                };
            }
        }
        var imgIcon = node.closest('img.bw-action-icon');
        if (imgIcon) {
            var rowImg = imgIcon.closest('.MuiTableRow-root, tr');
            var wrapImg = imgIcon.closest('[data-bw-role="del"]');
            if (rowImg && wrapImg && isDataRow(rowImg) && !isOnlyDataRowLeft(rowImg, table) &&
                wrapImg.getAttribute('data-bw-show') === '1' && wrapImg.getAttribute('data-bw-disabled') !== '1') {
                return {
                    row: rowImg,
                    nr: resolveVentilDeleteNr(rowImg, table),
                    wrap: wrapImg
                };
            }
        }
        return null;
    }

    function queueVentilDpDelete(table, target) {
        if (!target || !target.row || isTab2VentilTable(table)) {
            return;
        }
        rememberRowVentilDeleteNr(target.row, table);
        var nr = target.nr > 0 ? target.nr : resolveVentilDeleteNr(target.row, table);
        if (!nr || nr < 1) {
            return;
        }
        if (countOtherRowsWithVentilNr(table, nr, target.row) > 0) {
            return;
        }
        if (table._bwDeleteInFlight === nr) {
            return;
        }
        cancelPendingTableDpEnsure(table);
        markVentilNrDeleted(table, nr);
        table._bwDeleteInFlight = nr;
        deleteVentilStatesForNr(nr, function (delErr) {
            table._bwDeleteInFlight = null;
            clearSkipEnsureIfVentilBackInTable(table);
            if (delErr) {
                try {
                    console.warn('deleteVentil:', delErr);
                } catch (eLog) {}
                try {
                    (getTopWin(parentDoc()) || window).alert(
                        'Ventil-DPs konnten nicht gelöscht werden:\n' + (delErr.message || delErr)
                    );
                } catch (eAlert) {}
            }
        });
    }

    function wireVentilDeleteButton(wrap, table, row) {
        /* Zeilen-Löschen: natives ioBroker-Table-Delete (kein preventDefault – verhindert Hang-Schleife).
           Ventil-DPs werden beim Adapter-Neustart anhand gespeicherter Tab-Zeilen entfernt. */
    }

    function ventilIdentityNr(row, table) {
        if (!row) {
            return 0;
        }
        var stored = parseInt(row.getAttribute('data-bw-ventil-identity'), 10);
        var oidCell = getObjectIdCell(row, table);
        var raw = oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : '';
        var fromOid = parseVentilNrFromObjectId(raw);
        if (fromOid > 0) {
            return fromOid;
        }
        if (Number.isFinite(stored) && stored > 0) {
            return stored;
        }
        return getVentilNrForRow(row, table);
    }

    function resetOpenVentilPanel(table, nr) {
        var panel = table.querySelector('tr[data-bw-inline-panel="1"][data-bw-ventil-nr="' + nr + '"]');
        if (!panel) {
            return;
        }
        var werte = {
            'config.wateringDuration': '1',
            'config.repetitions': '2',
            'threshold.humidityLower': '0',
            'threshold.humidityValue': '40',
            'threshold.temperatureLower': '0',
            'threshold.temperatureValue': '25',
            'threshold.waterLower': '20',
            'threshold.waterUpper': '90',
            'threshold.waterDelay': '0',
            'threshold.waterDelayOff': '0'
        };
        panel.querySelectorAll('[data-bw-vip-path]').forEach(function (wrap) {
            var path = wrap.getAttribute('data-bw-vip-path') || '';
            if (path === 'config.humiditySensor' || path === 'config.temperatureSensor' || path === 'config.waterSensor') {
                return;
            }
            var select = wrap.querySelector('select');
            if (select) {
                select.value = 'tank';
                return;
            }
            var input = wrap.querySelector('input');
            if (!input) {
                return;
            }
            if (input.type === 'checkbox') {
                input.checked = false;
                return;
            }
            if (Object.prototype.hasOwnProperty.call(werte, path)) {
                input.value = werte[path];
            }
        });
        var wartung = panel.querySelector('[data-bw-vip-wartung="1"]');
        var pruefung = panel.querySelector('[data-bw-vip-pruefung="1"]');
        var parallel = panel.querySelector('[data-bw-vip-parallel="1"]');
        if (wartung) {
            wartung.checked = false;
        }
        if (pruefung) {
            pruefung.checked = false;
        }
        if (parallel) {
            parallel.checked = false;
        }
        var pick = panel.querySelector('[data-bw-vip-parallel-pick="1"]');
        if (pick) {
            pick.removeAttribute('data-bw-open');
            pick.style.setProperty('display', 'none', 'important');
        }
        var parallelListe = panel.querySelector('[data-bw-vip-parallel-list="1"]');
        if (parallelListe) {
            parallelListe.innerHTML = '';
        }
        bwParallelAuswahlCache[nr] = [];
    }

    function resetVentilRowSettings(table, row) {
        if (!table || !row || !isTab1VentilTable(table) || !isDataRow(row)) {
            return;
        }
        var nr = ventilIdentityNr(row, table);
        if (!nr || nr < 1) {
            return;
        }
        var oidCell = getObjectIdCell(row, table);
        var rawOid = oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : '';
        row.setAttribute('data-bw-ventil-identity', String(nr));
        row.setAttribute('data-bw-cleared', '1');
        row.setAttribute('data-bw-delete-ventil-nr', String(nr));
        var nameCell = getNameCell(row, table);
        var nameInput = nameCell ? nameCell.querySelector('input, .MuiInputBase-input') : null;
        if (nameInput) {
            setReactInputValue(nameInput, '');
            commitJsonConfigAttr(nameInput, 'sprinkleName', '');
            nameInput._bwLastGoodName = '';
            nameInput.removeAttribute('data-bw-user-name');
        }
        if (oidCell) {
            setObjectIdCellValue(oidCell, '');
            var oidInput = oidCell.querySelector('input, textarea, .MuiInputBase-input');
            if (oidInput && oidInput.type !== 'checkbox') {
                commitJsonConfigAttr(oidInput, 'name', '');
            }
        }
        var enabledCell = getCellByHeader(row, table, ['Aktiv', 'active', 'Active']);
        var cb = enabledCell ? enabledCell.querySelector('input[type="checkbox"]') : null;
        if (cb) {
            setNativeActiveChecked(enabledCell, cb.closest('.MuiCheckbox-root'), cb, false, true);
            commitJsonConfigAttr(cb, 'enabled', false);
        }
        var sw = tab1RowSwitch(row);
        if (sw) {
            syncActiveToggle(sw, false);
        }
        row.removeAttribute('data-bw-wartung');
        row.removeAttribute('data-bw-parallel');
        bwWartungCache[nr] = false;
        bwParallelCache[nr] = false;
        bwParallelAuswahlCache[nr] = [];
        var kanal = BW_ADAPTER_NS + '.valve' + nr;
        var hw = rawOid && rawOid !== kanal ? rawOid : '';
        bwAusgangCache[hw] = false;
        var offIds = [
            hw,
            ventilDpId(nr, 'config.enabled'),
            ventilDpId(nr, 'config.maintenance'),
            ventilDpId(nr, 'config.Parallel'),
            ventilDpId(nr, 'control.valve' + nr + '_AusAn'),
            ventilDpId(nr, 'control.Pause'),
            ventilDpId(nr, 'control.active'),
            ventilDpId(nr, 'control.thresholdLock'),
            ventilDpId(nr, 'threshold.humidityActive'),
            ventilDpId(nr, 'threshold.temperatureActive'),
            ventilDpId(nr, 'threshold.waterActive'),
            ventilDpId(nr, 'threshold.exceeded'),
            schleifeVentilDpId(nr)
        ];
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                return;
            }
            var seen = {};
            offIds.forEach(function (id) {
                if (!id || seen[id]) {
                    return;
                }
                seen[id] = true;
                setStateViaAdmin(socket, id, false, function () {});
            });
            setStateViaAdmin(socket, ventilDpId(nr, 'config.valve' + nr + 'Ausgang'), '', function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'config.parallelValves'), '', function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'config.wateringDuration'), 1, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'config.repetitions'), 2, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'threshold.humidityValue'), 40, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'threshold.temperatureValue'), 25, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'threshold.comparison'), true, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'control.state'), 1, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'control.currentRepetitions'), 0, function () {});
            setStateViaAdmin(socket, ventilDpId(nr, 'control.remainingTime'), 0, function () {});
        });
        resetOpenVentilPanel(table, nr);
        if (typeof applyParallelRows === 'function') {
            applyParallelRows(table);
        }
        if (typeof applyWartungRows === 'function') {
            applyWartungRows(table);
        }
    }

    function tab1CommitField(input, attr, value) {
        if (!input) {
            return;
        }
        commitJsonConfigAttr(input, attr, value);
    }

    function wireTab1FormSave(table) {
        if (!table || table._bwFormSaveBound || !isTab1VentilTable(table)) {
            return;
        }
        table._bwFormSaveBound = true;
        function onEdit(e) {
            if (!e.isTrusted) {
                return;
            }
            var input = e.target;
            if (!input || !input.closest || input.closest('tr[data-bw-inline-panel="1"]')) {
                return;
            }
            var row = input.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            if (input.type === 'checkbox') {
                var activeCell = getActiveCell(row);
                if (activeCell && activeCell.contains(input)) {
                    tab1CommitField(input, 'enabled', !!input.checked);
                }
                return;
            }
            var nameCell = getNameCell(row, table);
            if (nameCell && nameCell.contains(input)) {
                tab1CommitField(input, 'sprinkleName', input.value);
                return;
            }
            var oidCell = getObjectIdCell(row, table);
            if (oidCell && oidCell.contains(input)) {
                tab1CommitField(input, 'name', input.value);
            }
        }
        table.addEventListener('input', onEdit, true);
        table.addEventListener('change', onEdit, true);
    }

    function deletePumpeStatesForNr(nr, done) {
        var n = parseInt(nr, 10);
        if (!Number.isFinite(n) || n < 1) {
            if (done) done(new Error('Ungültige Pumpen-Nr'));
            return;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                if (done) done(err || new Error('Keine Admin-Verbindung'));
                return;
            }
            adapterSendTo(socket, 'deletePumpe', { nr: n }).then(function () {
                if (done) done(null);
            }).catch(function (delErr) {
                if (done) done(delErr);
            });
        });
    }

    function wirePumpDeleteDpCleanup(table) {
        if (!table || table._bwPumpDelBound || !isPumpTable(table) || isTankTable(table)) {
            return;
        }
        table._bwPumpDelBound = true;
        table.addEventListener('click', function (e) {
            var target = findVentilDeleteTarget(e.target, table);
            if (!target || !target.row) return;
            var nr = getVentilNrFromRow(target.row, table, getDataRowIndex(target.row, parentDoc()));
            if (!nr || nr < 1) nr = target.nr;
            if (!nr || nr < 1) return;
            deletePumpeStatesForNr(nr, function (delErr) {
                if (!delErr) return;
                try {
                    console.warn('deletePumpe:', delErr);
                } catch (eLog) {}
            });
        }, false);
    }

    function wireVentilDeleteDpCleanup(table) {
        if (!table || table._bwDelDpBound) {
            return;
        }
        table._bwDelDpBound = true;
        table.addEventListener('click', function (e) {
            var target = findVentilDeleteTarget(e.target, table);
            if (!target) {
                return;
            }
            queueVentilDpDelete(table, target);
        }, false);
    }

    function finishAddEmptyVentilRow(table, newRow) {
        resolveNextVentilNr(table, newRow, function (err, nr) {
            if (err || !nr) {
                nr = getVentilNrForRow(newRow, table);
            }
            var rowData = isTab2VentilTable(table)
                ? emptyTimeRowData(getVentilDataRows(table).indexOf(newRow))
                : (isTankTable(table)
                    ? { enabled: false, sprinkleName: defaultTankSprinkleName(nr), name: '' }
                    : (isPumpTable(table)
                        ? { enabled: false, sprinkleName: defaultPumpSprinkleName(nr), name: '' }
                        : emptyVentilRowData(nr)));
            writeRowDataToDom(newRow, table, rowData);
            reapplyRowDataToDom(newRow, table, rowData);
            clearNewRowCloneStyles(newRow, table);
            paintVentilNr(table);
            var rows = reorderActions(table);
            placeAddInLastRow(table, rows);
            if (isTab2VentilTable(table)) {
                var slot = schaltzeitSlotForRowIndex(getVentilDataRows(table).indexOf(newRow));
                ensureSchaltzeitStatesForNr(slot, function (ensureErr) {
                    if (ensureErr) {
                        try {
                            console.warn('ensureSchaltzeit:', ensureErr);
                        } catch (eLog) {}
                        try {
                            (getTopWin(parentDoc()) || window).alert(
                                'Schaltzeit-DPs konnten nicht angelegt werden:\n' + (ensureErr.message || ensureErr)
                            );
                        } catch (eAlert) {}
                        return;
                    }
                    syncSchaltzeitDefaultToDp(slot, false, function (syncErr) {
                        if (syncErr) {
                            try {
                                console.warn('syncSchaltzeitDefaultToDp:', syncErr);
                            } catch (eSync) {}
                        }
                    });
                });
                return;
            }
            if (isPumpTable(table)) {
                applyPumpRows(table);
                return;
            }
            ensureVentilStatesForNr(nr, function (ensureErr) {
                if (ensureErr) {
                    try {
                        console.warn('ensureVentil:', ensureErr);
                    } catch (eLog) {}
                    return;
                }
                syncVentilDefaultToDp(nr, false, function (syncErr) {
                    if (syncErr) {
                        try {
                            console.warn('syncVentilDefaultToDp:', syncErr);
                        } catch (eSync) {}
                    }
                });
            });
        });
    }

    function eventRowToDomData(ev, index) {
        var slot = index >= 0 ? index + 1 : 1;
        return {
            enabled: !!(ev && ev.enabled),
            sprinkleName: (ev && ev.sprinkleName) ? String(ev.sprinkleName).trim() : defaultVentilSprinkleName(slot),
            name: (ev && ev.name) ? String(ev.name).trim() : ''
        };
    }

    function applyTimeEventsToTable(table, timeEvents, done) {
        if (!table || !Array.isArray(timeEvents) || !timeEvents.length) {
            if (done) {
                done();
            }
            return;
        }
        function writeAll() {
            var rows = getVentilDataRows(table);
            var i;
            for (i = 0; i < timeEvents.length && i < rows.length; i += 1) {
                writeRowDataToDom(rows[i], table, timeEventRowToDomData(timeEvents[i], i));
            }
            paintVentilNr(table);
            reorderActions(table);
            if (isTab2VentilTable(table)) {
                applyTab2WochentagCells(table, parentDoc());
                applyTab2AstroEinCells(table, parentDoc());
                applyTab2AstroCells(table, parentDoc());
                applyTab2ZeitInputHints(table);
            }
            if (done) {
                done(rows.length >= timeEvents.length);
            }
        }
        var rowsNow = getVentilDataRows(table);
        if (rowsNow.length >= timeEvents.length) {
            writeAll();
            return;
        }
        var before = rowsNow.length;
        if (!triggerNativeAdd(table)) {
            writeAll();
            return;
        }
        waitForNewDataRow(table, before, function () {
            if (getVentilDataRows(table).length < timeEvents.length) {
                applyTimeEventsToTable(table, timeEvents, done);
                return;
            }
            writeAll();
        }, function () {
            writeAll();
        });
    }

    var bwTimeDpSyncTimer = null;

    function scheduleSyncTimeTableFromDp(table, doc) {
        if (!table || !isTab2VentilTable(table) || table._bwTimeDpSyncDone) {
            return;
        }
        if (bwTimeDpSyncTimer) {
            window.clearTimeout(bwTimeDpSyncTimer);
        }
        bwTimeDpSyncTimer = window.setTimeout(function () {
            bwTimeDpSyncTimer = null;
            getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
                if (err || !socket || typeof socket.sendTo !== 'function') {
                    return;
                }
                socket.sendTo(BW_ADAPTER_NS, 'syncTimeTableFromDp', {}).then(function (res) {
                    var timeEvents = res && res.native && res.native.timeEvents;
                    if (!timeEvents || !timeEvents.length) {
                        return;
                    }
                    publishTab2TimeEventsToNative(doc, timeEvents);
                    applyTimeEventsToTable(table, timeEvents, function (ok) {
                        if (ok !== false) {
                            table._bwTimeDpSyncDone = true;
                        }
                    });
                }).catch(function (syncErr) {
                    try {
                        console.warn('syncTimeTableFromDp:', syncErr);
                    } catch (eSync) {}
                });
            });
        }, 900);
    }

    function applyEventsToVentilTable(table, events, done) {
        if (!table || !Array.isArray(events) || !events.length) {
            if (done) {
                done();
            }
            return;
        }
        function writeAll() {
            var rows = getVentilDataRows(table);
            var i;
            for (i = 0; i < events.length && i < rows.length; i += 1) {
                writeRowDataToDom(rows[i], table, eventRowToDomData(events[i], i));
            }
            paintVentilNr(table);
            reorderActions(table);
            if (done) {
                done(rows.length >= events.length);
            }
        }
        var rowsNow = getVentilDataRows(table);
        if (rowsNow.length >= events.length) {
            writeAll();
            return;
        }
        var before = rowsNow.length;
        if (!triggerNativeAdd(table)) {
            writeAll();
            return;
        }
        waitForNewDataRow(table, before, function () {
            if (getVentilDataRows(table).length < events.length) {
                applyEventsToVentilTable(table, events, done);
                return;
            }
            writeAll();
        }, function () {
            writeAll();
        });
    }

    var bwVentilDpSyncTimer = null;

    function scheduleSyncVentilTableFromDp(table, doc) {
        if (!table || table._bwDpSyncDone) {
            return;
        }
        if (getVentilDataRows(table).length > 0) {
            table._bwDpSyncDone = true;
            return;
        }
        if (bwVentilDpSyncTimer) {
            window.clearTimeout(bwVentilDpSyncTimer);
        }
        bwVentilDpSyncTimer = window.setTimeout(function () {
            bwVentilDpSyncTimer = null;
            getAdminSocketAsync(doc || parentDoc(), function (err, socket) {
                if (err || !socket || typeof socket.sendTo !== 'function') {
                    return;
                }
                socket.sendTo(BW_ADAPTER_NS, 'syncVentilTableFromDp', {}).then(function (res) {
                    var events = res && res.native && res.native.events;
                    if (!events || !events.length) {
                        return;
                    }
                    applyEventsToVentilTable(table, events, function (ok) {
                        if (ok !== false) {
                            table._bwDpSyncDone = true;
                        }
                    });
                }).catch(function (syncErr) {
                    try {
                        console.warn('syncVentilTableFromDp:', syncErr);
                    } catch (eSync) {}
                });
            });
        }, 900);
    }

