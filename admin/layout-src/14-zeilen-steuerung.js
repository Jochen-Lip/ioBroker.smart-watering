    function runAddEmptyVentilRow(table) {
        if (!table) {
            return false;
        }
        var before = getVentilDataRows(table).length;
        if (!triggerNativeAdd(table)) {
            return false;
        }
        waitForNewDataRow(table, before, function (newRow) {
            finishAddEmptyVentilRow(table, newRow);
        }, function () {
            window.alert('Neue Zeile wurde nicht erkannt. Bitte Seite neu laden und erneut versuchen.');
        });
        return true;
    }

    function wireCustomAddButton(btn, table) {
        if (!btn || !table) {
            return;
        }
        if (btn._bwAddHandler) {
            btn.removeEventListener('click', btn._bwAddHandler, true);
        }
        btn._bwAddHandler = function (e) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (!runAddEmptyVentilRow(table)) {
                window.alert(isTab2VentilTable(table)
                    ? 'Neue Schaltzeit konnte nicht angelegt werden.'
                    : (isTankTable(table)
                        ? 'Neuer Tank konnte nicht angelegt werden.'
                        : (isPumpTable(table)
                            ? 'Neue Pumpe konnte nicht angelegt werden.'
                            : 'Neues Ventil konnte nicht angelegt werden.')));
            }
        };
        btn.addEventListener('click', btn._bwAddHandler, true);
    }

    function ensureCustomAddButton(cell, table, addCol) {
        var col = addCol || ADD_SPACER_COL;
        var wrap = cell.querySelector('[data-bw-custom-add="1"]');
        if (!wrap) {
            wrap = cell.ownerDocument.createElement('span');
            wrap.setAttribute('data-bw-custom-add', '1');
            var btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.className = 'bw-action-btn bw-add-btn';
            btn.setAttribute('aria-label', roleTipsForTable(table).add);
            wrap.appendChild(btn);
            cell.appendChild(wrap);
        }
        wireCustomAddButton(wrap.querySelector('.bw-add-btn'), table);
        wrap.setAttribute('data-bw-floating-add', '1');
        enableAddWrap(wrap);
        tagWrap(wrap, 'add', col, true);
        setTooltipOnWrap(wrap, roleTipsForTable(table).add);
        styleActionSlot(wrap);
        var inner = wrap.querySelector('.bw-add-btn');
        if (inner) {
            styleActionButton(inner, true);
            applyActionRoleIcon(inner, 'add', false);
        }
        return wrap;
    }


    function placeAddInLastRow(table, rows) {
        if (!table || !rows || !rows.length) {
            return;
        }
        var lastRow = rows[rows.length - 1];
        var lastCell = getActionCell(lastRow);
        table.querySelectorAll('[data-bw-floating-add="1"], [data-bw-role="add"], [data-bw-custom-add="1"]').forEach(function (addWrap) {
            if (!lastCell || !lastCell.contains(addWrap)) {
                addWrap.removeAttribute('data-bw-floating-add');
                addWrap.setAttribute('data-bw-show', '0');
                addWrap.style.setProperty('display', 'none', 'important');
                addWrap.style.setProperty('visibility', 'hidden', 'important');
                addWrap.style.setProperty('pointer-events', 'none', 'important');
            }
        });
        rows.forEach(function (row) {
            clearAddSpacer(getActionCell(row));
        });
        if (lastCell) {
            ensureCustomAddButton(lastCell, table, actionColForTable(table, 3));
        }
    }

    function reorderActions(table) {
        var tbody = table.querySelector('.MuiTableBody-root');
        if (!tbody) {
            return [];
        }

        var dataRows = [];
        tbody.querySelectorAll(':scope > .MuiTableRow-root, :scope > tr').forEach(function (row) {
            if (isDataRow(row)) {
                dataRows.push(row);
            }
        });

        var cols = actionColsForTable(table);
        var aWidth = actionWidthForTable(table);
        var c2 = actionColForTable(table, 2);
        var c3 = actionColForTable(table, 3);
        var c4 = actionColForTable(table, 4);

        dataRows.forEach(function (row, idx) {
            var cell = getActionCell(row);
            if (!cell) {
                return;
            }

            cell.style.setProperty('display', 'grid', 'important');
            cell.style.setProperty('grid-template-columns', 'repeat(' + cols + ', ' + BTN_SIZE + 'px)', 'important');
            cell.style.setProperty('grid-template-rows', BTN_SIZE + 'px', 'important');
            cell.style.setProperty('justify-content', 'end', 'important');
            cell.style.setProperty('align-items', 'center', 'important');
            cell.style.setProperty('gap', GAP + 'px', 'important');

            cell.style.setProperty('width', aWidth + 'px', 'important');
            cell.style.setProperty('min-width', aWidth + 'px', 'important');
            cell.style.setProperty('max-width', aWidth + 'px', 'important');
            cell.style.setProperty('grid-auto-rows', '0', 'important');
            cell.querySelectorAll(':scope > div').forEach(function (extra) {
                if (extra.getAttribute('data-bw-role') || extra.getAttribute('data-bw-edit-btn') || extra.querySelector('button, img, svg')) {
                    return;
                }
                extra.setAttribute('data-bw-show', '0');
                extra.style.setProperty('display', 'none', 'important');
            });

            var editWrap = ensureEditButton(cell, row, idx, table);

            var clone = moveWrapToActionCell(cell, wrapForRow(row, CLONE_IDS));
            var up = moveWrapToActionCell(cell, wrapForRow(row, UP_IDS));
            var down = moveWrapToActionCell(cell, wrapForRow(row, DOWN_IDS));
            var del = moveWrapToActionCell(cell, wrapForRow(row, DEL_IDS));
            var isFirst = idx === 0;
            var isLast = idx === dataRows.length - 1;

            row.setAttribute('data-bw-row', isFirst ? 'first' : isLast ? 'last' : 'mid');

            if (isFirst) {
                if (clone && clone.getAttribute('data-bw-custom-clone') !== '1') {
                    tagWrap(clone, 'clone', c2, false);
                }
                clone = ensureFirstRowCloneButton(cell, table);
            }
            if (!isFirst) {
                var oldCustomClone = cell.querySelector('[data-bw-custom-clone="1"]');
                if (oldCustomClone) {
                    oldCustomClone.setAttribute('data-bw-show', '0');
                    oldCustomClone.style.setProperty('display', 'none', 'important');
                    oldCustomClone.style.setProperty('pointer-events', 'none', 'important');
                }
            }

            if (isFirst && isLast) {
                tagWrap(clone, 'clone', c2, true);
                tagWrapDisabled(down, 'down', c3);
                tagWrapDisabled(del, 'del', c4);
                tagWrap(up, 'up', c2, false);
                ensureCustomAddButton(cell, table, c3);
                clearAddSpacer(cell);
            } else if (isFirst) {
                tagWrap(clone, 'clone', c2, true);
                tagWrap(down, 'down', c3, true);
                tagWrapDisabled(del, 'del', c4);
                tagWrap(up, 'up', c2, false);
                clearAddSpacer(cell);
            } else if (isLast) {
                tagWrap(up, 'up', c2, true);
                tagWrap(clone, 'clone', c3, false);
                ensureCustomAddButton(cell, table, c3);
                tagWrap(del, 'del', c4, true);
                tagWrap(down, 'down', c3, false);
                clearAddSpacer(cell);
            } else {
                tagWrap(up, 'up', c2, true);
                tagWrap(down, 'down', c3, true);
                tagWrap(del, 'del', c4, true);
                tagWrap(clone, 'clone', c2, false);
                clearAddSpacer(cell);
            }

            cleanupSteuerungCell(row, cell);
            cell.querySelectorAll(':scope > .MuiIconButton-root, :scope > button').forEach(function (btn) {
                if (btn.getAttribute('data-bw-show') === '1') {
                    return;
                }
                btn.setAttribute('data-bw-show', '0');
                btn.style.setProperty('display', 'none', 'important');
            });

            if (isFirst) {
                [editWrap, clone, down, del].forEach(function (wrap) {
                    if (wrap && wrap.getAttribute('data-bw-show') === '1') {
                        uniformFirstRowActionWrap(wrap, wrap.getAttribute('data-bw-disabled') === '1');
                    }
                });
            } else {
                [editWrap, clone, up, down, del].forEach(function (wrap) {
                    if (wrap && wrap.getAttribute('data-bw-show') === '1') {
                        if (wrap.getAttribute('data-bw-disabled') === '1') {
                            grayActionIcon(wrap);
                        } else if (wrap.getAttribute('data-bw-edit-btn') === '1') {
                            styleEditActionWrap(wrap, false);
                        } else {
                            styleActionSlot(wrap);
                        }
                    }
                });
            }
        });

        if (isTab2VentilTable(table)) {
            applyTab2SharedColumnMarkers(table);
        }

        return dataRows;
    }
    var observerStarted = false;
    var scrollBound = false;
    var busy = false;
    var bwAdapterConfigActive = false;
    var bwLastAdapterInstanceId = null;

    function detectTab2AdapterConfigReentry(doc) {
        var root = getAdapterRoot(doc);
        var active = !!(root && root.isConnected);
        if (!active) {
            bwAdapterConfigActive = false;
            return false;
        }
        var instanceId = resolveBwAdapterInstanceId(doc);
        if (instanceId && instanceId !== BW_ADAPTER_NS) {
            BW_ADAPTER_NS = instanceId;
        }
        var reenter = false;
        if (!bwAdapterConfigActive && bwLastAdapterInstanceId !== null) {
            reenter = true;
        } else if (bwAdapterConfigActive && instanceId && bwLastAdapterInstanceId &&
            instanceId !== bwLastAdapterInstanceId) {
            reenter = true;
        }
        bwAdapterConfigActive = true;
        if (instanceId) {
            bwLastAdapterInstanceId = instanceId;
        }
        return reenter;
    }



    function isDataFieldFocus(target) {
        if (!target || !target.closest) {
            return false;
        }
        if (target.closest("[data-bw-role], [data-bw-edit-btn], [data-bw-floating-add], [data-bw-custom-add]")) {
            return false;
        }
        var row = target.closest(".MuiTableRow-root, tr");
        if (!row || !isDataRow(row)) {
            return false;
        }
        var actionCell = getActionCell(row);
        if (actionCell && actionCell.contains(target)) {
            return false;
        }
        return !!(target.matches && target.matches("input, textarea, .MuiInputBase-input, [contenteditable=\"true\"]"))
            || !!target.closest(".MuiCheckbox-root, [data-bw-active-toggle=\"1\"], .MuiInputBase-root");
    }

    function markFocusedRow(table, row) {
        if (!table || !row || !isDataRow(row)) {
            return;
        }
        table._bwLastFocusRow = row;
        table._bwActiveRow = row;
        table.querySelectorAll("[data-bw-focused-row=\"1\"]").forEach(function (r) {
            r.removeAttribute("data-bw-focused-row");
            r.style.removeProperty("outline");
            r.style.removeProperty("outline-offset");
        });
        row.setAttribute("data-bw-focused-row", "1");
        row.style.setProperty("outline", "2px solid #1976d2", "important");
        row.style.setProperty("outline-offset", "-2px", "important");
    }

    function getCellByHeader(row, table, labels) {
        var col = getColumnIndexByHeader(table, labels);
        if (col < 0) {
            return null;
        }
        col = mapHeaderColToBodyCol(table, col);
        var cells = row.querySelectorAll(":scope > .MuiTableCell-root, :scope > td");
        return cells[col] || null;
    }

    function readRowDataFromDom(row, table) {
        var data = { enabled: false, sprinkleName: "", zeit: "", name: "", wochentag: "" };
        var enabledCell = getCellByHeader(row, table, ["Aktiv", "Active"]);
        if (enabledCell) {
            if (isTab2VentilTable(table)) {
                var cbTab2 = enabledCell.querySelector("input[type=\"checkbox\"]");
                data.enabled = !!(cbTab2 && cbTab2.checked);
            } else {
                var cb = enabledCell.querySelector("input[type=\"checkbox\"]");
                if (cb) {
                    data.enabled = !!cb.checked;
                } else {
                    var toggle = enabledCell.querySelector("[data-bw-active-toggle=\"1\"]");
                    if (toggle) {
                        data.enabled = toggle.getAttribute("data-bw-active") === "1";
                    }
                }
            }
        }
        var nameCell = isTab2VentilTable(table)
            ? getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch'])
            : getCellByHeader(row, table, ["Name", "Zeit"]);
        if (nameCell) {
            var nameInput = nameCell.querySelector("input, .MuiInputBase-input");
            if (nameInput) {
                var val = String(nameInput.value || "").trim();
                if (isTab2VentilTable(table)) {
                    data.zeit = normalizeTab2ZeitValue(val, getVentilDataRows(table).indexOf(row));
                } else {
                    data.sprinkleName = val;
                }
            }
        }
        var oidCell = getObjectIdCell(row, table);
        if (oidCell && !isTab2VentilTable(table)) {
            var oidVal = getObjectIdCellValue(oidCell);
            data.name = oidVal;
        }
        return data;
    }

    function writeRowDataToDom(row, table, data) {
        var nameCell = isTab2VentilTable(table)
            ? getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch'])
            : getCellByHeader(row, table, ["Name", "Zeit"]);
        if (nameCell) {
            var textVal = isTab2VentilTable(table)
                ? normalizeTab2ZeitValue(
                    data.zeit != null ? data.zeit : (data.sprinkleName || ''),
                    getVentilDataRows(table).indexOf(row)
                )
                : data.sprinkleName;
            if (textVal != null) {
                var nameInput = nameCell.querySelector("input, .MuiInputBase-input");
                if (nameInput) {
                    if (isTab2VentilTable(table)) {
                        var pendingDraft = readTab2ZeitDraft(nameCell, nameInput);
                        if (pendingDraft && tab2ZeitCellHasPendingLocalValue(nameCell, row, table)) {
                            textVal = pendingDraft;
                        }
                    }
                    setReactInputValue(nameInput, textVal);
                    if (!isTab2VentilTable(table)) {
                        markUserNameChoice(table, row, nameInput);
                    }
                    nameInput._bwLastGoodName = String(textVal || "");
                }
            }
        }
        var oidCell = getObjectIdCell(row, table);
        if (oidCell) {
            if (isTab2VentilTable(table)) {
                setObjectIdCellValue(oidCell, '');
            } else {
                var oidRaw = data.name;
                if (oidRaw != null) {
                    var oidNr = parseVentilNrFromObjectId(oidRaw);
                    var oidText = oidNr > 0 ? canonicalVentilObjectId(oidNr) : String(oidRaw || '').trim();
                    setObjectIdCellValue(oidCell, oidText);
                    rememberRowVentilDeleteNr(row, table);
                }
            }
        }
        var enabledCell = getCellByHeader(row, table, ["Aktiv", "Active"]);
        if (enabledCell && data.enabled != null) {
            var toggle = enabledCell.querySelector("[data-bw-active-toggle=\"1\"]");
            var isOn = false;
            if (toggle) {
                isOn = toggle.getAttribute("data-bw-active") === "1";
            } else {
                var cb = enabledCell.querySelector("input[type=\"checkbox\"]");
                if (cb) {
                    isOn = !!cb.checked;
                }
            }
            if (isOn !== !!data.enabled) {
                markActiveUserChange(row);
                var cbToggle = enabledCell.querySelector("input[type=\"checkbox\"]");
                if (cbToggle) {
                    cbToggle.click();
                } else if (toggle) {
                    toggle.click();
                }
            }
        }
        if (isTab2VentilTable(table)) {
            applyTab2ZeitRowHint(row, table, getVentilDataRows(table).indexOf(row));
            var zeitCellHint = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (zeitCellHint) {
                restoreTab2ZeitDraftIfNeeded(
                    zeitCellHint,
                    zeitCellHint.querySelector('input, .MuiInputBase-input'),
                    row,
                    table
                );
            }
        }
        if (isPumpTable(table)) {
            applyPumpRows(table);
        }
    }

    function triggerTableAdd(table) {
        if (!table) {
            return false;
        }
        var rows = getVentilDataRows(table);
        if (rows.length) {
            var lastCell = getActionCell(rows[rows.length - 1]);
            if (lastCell) {
                ensureCustomAddButton(lastCell, table, 3);
            }
        }
        return runAddEmptyVentilRow(table);
    }


    function applyClonedNameStyle(row, table) {
        if (!row || !table) {
            return;
        }
        var cell = getNameCell(row, table);
        if (!cell) {
            cell = getCellByHeader(row, table, ["Name"]);
        }
        if (!cell) {
            return;
        }
        var input = cell.querySelector("input, .MuiInputBase-input, textarea");
        row.setAttribute("data-bw-cloned-name", "1");
        cell.setAttribute("data-bw-cloned-name", "1");
        if (input) {
            input.setAttribute("data-bw-cloned-name", "1");
            input.style.setProperty("color", "#9e9e9e", "important");
            input.style.setProperty("font-style", "italic", "important");
            input.style.setProperty("font-weight", "400", "important");
        }
    }

    function clearClonedNameStyle(el) {
        if (!el) {
            return;
        }
        el.removeAttribute("data-bw-cloned-name");
        if (el.style) {
            el.style.removeProperty("color");
            el.style.removeProperty("font-style");
            el.style.removeProperty("font-weight");
        }
    }

    function markClonedNameHighlight(row, table) {
        if (!row || !table) {
            return;
        }
        table._bwClonedRows = table._bwClonedRows || {};
        var key = row.getAttribute("data-bw-ventil-nr");
        if (!key) {
            key = "r" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
            row.setAttribute("data-bw-cloned-key", key);
        }
        table._bwClonedRows[key] = true;
        applyClonedNameStyle(row, table);
        window.setTimeout(function () {
            applyClonedNameStyle(row, table);
        }, 120);
        window.setTimeout(function () {
            applyClonedNameStyle(row, table);
        }, 400);
    }

    function reapplyClonedNameHighlights(table) {
        if (!table || !table._bwClonedRows) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var key = row.getAttribute("data-bw-ventil-nr") || row.getAttribute("data-bw-cloned-key");
            if (key && table._bwClonedRows[key]) {
                applyClonedNameStyle(row, table);
            }
        });
    }

    function clearAllClonedNameHighlights(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('[data-bw-cloned-name="1"]').forEach(function (el) {
            clearClonedNameStyle(el);
        });
        doc.querySelectorAll('.MuiTable-root[data-bw-events-table="1"]').forEach(function (table) {
            table._bwClonedRows = {};
        });
    }

    function cloneMarkedRow(table, sourceRow) {
        return runCloneMarkedRow(table, sourceRow);
    }

    function wireVentilEditClick(table) {
        if (!table || table._bwEditClickBound) {
            return;
        }
        table._bwEditClickBound = true;
        table.addEventListener('click', function (e) {
            var editWrap = e.target.closest('[data-bw-edit-btn="1"], [data-bw-role="edit"][data-bw-show="1"]');
            if (!editWrap) {
                return;
            }
            var row = editWrap.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            openVentilConfigPanel(row);
        }, true);
    }

    function ensureFocusRowTracking(table) {
        if (!table || table._bwFocusBound) {
            return;
        }
        table._bwFocusBound = true;
        function maybeMarkRowFromEvent(e) {
            if (e.target.closest('[data-bw-custom-clone="1"], [data-bw-role="clone"], [data-bw-floating-add="1"], [data-bw-custom-add="1"], [data-bw-active-toggle="1"]')) {
                return;
            }
            var row = e.target.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            if (e.target.closest('[data-bw-role], [data-bw-edit-btn]')) {
                return;
            }
            var actionCell = getActionCell(row);
            if (actionCell && actionCell.contains(e.target)) {
                return;
            }
            markFocusedRow(table, row);
        }
        table.addEventListener('focusin', function (e) {
            if (!isDataFieldFocus(e.target)) {
                return;
            }
            markFocusedRow(table, e.target.closest('.MuiTableRow-root, tr'));
        }, true);
        table.addEventListener('mousedown', maybeMarkRowFromEvent, true);
        table.addEventListener('click', maybeMarkRowFromEvent, true);
    }


    function isOnlyDataRowLeft(row, table) {
        var rows = getVentilDataRows(table);
        return rows.length === 1 && rows[0] === row;
    }

    function formatProtectedFirstRow(row, table) {
        if (!row || !table) {
            return;
        }
        writeRowDataToDom(row, table, isTab2VentilTable(table) ? {
            zeit: TAB2_ZEIT_ROW1_DEFAULT,
            wochentag: '',
            enabled: false
        } : {
            sprinkleName: defaultVentilSprinkleName(1),
            name: '',
            enabled: false
        });
        if (isTab2VentilTable(table)) {
            var cell = getCellByHeader(row, table, ['Zeit', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (cell) {
                cell.removeAttribute('data-bw-zeit-dp-synced');
                cell.removeAttribute('data-bw-zeit-dp-value');
            }
            commitTab2ZeitFromRow(row, table, { force: true });
        }
        row.setAttribute('data-bw-delete-ventil-nr', '1');
        row.setAttribute('data-bw-hard-row', '1');
        row.removeAttribute("data-bw-cloned-name");
        row.removeAttribute("data-bw-free-name");
        var nameCell = getNameCell(row, table);
        if (nameCell) {
            nameCell.removeAttribute("data-bw-cloned-name");
            var nameInput = nameCell.querySelector("input, .MuiInputBase-input");
            if (nameInput) {
                clearClonedNameStyle(nameInput);
                nameInput.removeAttribute("data-bw-user-name");
                nameInput.removeAttribute("data-bw-no-auto-dot");
                nameInput._bwLastGoodName = defaultVentilSprinkleName(1);
            }
        }
        if (table._bwClonedRows) {
            var key = row.getAttribute("data-bw-ventil-nr") || row.getAttribute("data-bw-cloned-key");
            if (key) {
                delete table._bwClonedRows[key];
            }
        }
        paintVentilNr(table);
        if (isTab2VentilTable(table)) {
            applyTab2ZeitRowHint(row, table, getVentilDataRows(table).indexOf(row));
            return;
        }
        ensureVentilStatesForNr(1, function (ensureErr) {
            if (ensureErr) {
                try {
                    console.warn('ensureHardFirstRow Ventil1:', ensureErr);
                } catch (eLog) {}
                return;
            }
            syncVentilDefaultToDp(1, false, function () {});
        });
    }

    function cleanupOrphanInlinePanels(table) {
        if (!table) {
            return;
        }
        table.querySelectorAll('tr[data-bw-inline-panel="1"]').forEach(function (panelRow) {
            var prev = panelRow.previousElementSibling;
            if (!prev || !isDataRow(prev) || prev.nextElementSibling !== panelRow) {
                panelRow.remove();
            }
        });
        if (bwOpenInlinePanelRow && (!bwOpenInlinePanelRow.isConnected || !table.contains(bwOpenInlinePanelRow))) {
            bwOpenInlinePanelRow = null;
        }
    }

    function wireCloseInlineOnDelete(table) {
        if (!table || table._bwDelInlineBound) {
            return;
        }
        table._bwDelInlineBound = true;
        table.addEventListener('click', function (e) {
            var delWrap = e.target.closest('[data-bw-role="del"]');
            if (!delWrap || delWrap.getAttribute('data-bw-show') !== '1') {
                return;
            }
            var row = delWrap.closest('.MuiTableRow-root, tr');
            if (!row || !isDataRow(row)) {
                return;
            }
            var panelRow = getInlinePanelRow(row);
            var dataRow = row;
            window.setTimeout(function () {
                if (!dataRow.isConnected) {
                    if (panelRow && panelRow.isConnected) {
                        panelRow.remove();
                    }
                    if (bwOpenInlinePanelRow === dataRow) {
                        bwOpenInlinePanelRow = null;
                    }
                    cleanupOrphanInlinePanels(table);
                    return;
                }
                if (panelRow || bwOpenInlinePanelRow === dataRow) {
                    closeInlinePanelRow(getInlinePanelRow(dataRow) || panelRow, dataRow);
                }
            }, 0);
        }, false);
    }

    function wireProtectFirstRowDelete(table) {
        if (!table || table._bwDelProtectBound) {
            return;
        }
        table._bwDelProtectBound = true;
        function blockDeleteOnFirstRow(e) {
            var delWrap = e.target.closest('[data-bw-role="del"]');
            if (!delWrap || delWrap.getAttribute("data-bw-show") !== "1") {
                return;
            }
            if (isTab1VentilTable(table)) {
                return;
            }
            var row = delWrap.closest(".MuiTableRow-root, tr");
            if (!row || !isDataRow(row) || !isOnlyDataRowLeft(row, table)) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (e.type === "click") {
                if (isTab1VentilTable(table)) {
                    resetVentilRowSettings(table, row);
                } else {
                    formatProtectedFirstRow(row, table);
                }
            }
            return false;
        }
        table.addEventListener("mousedown", blockDeleteOnFirstRow, true);
        table.addEventListener("click", blockDeleteOnFirstRow, true);
    }

    function getMarkedCloneSourceRow(table) {
        if (!table) {
            return null;
        }
        var row = table.querySelector('[data-bw-focused-row="1"]');
        if (row && isDataRow(row)) {
            return row;
        }
        if (table._bwLastFocusRow && table._bwLastFocusRow.isConnected && isDataRow(table._bwLastFocusRow)) {
            return table._bwLastFocusRow;
        }
        if (table._bwActiveRow && table._bwActiveRow.isConnected && isDataRow(table._bwActiveRow)) {
            return table._bwActiveRow;
        }
        return null;
    }

    function notifyUser(message) {
        var win = window;
        try {
            var doc = parentDoc();
            if (doc && doc.defaultView) {
                win = doc.defaultView;
            }
        } catch (eDoc) {}
        try {
            if (win.top && win.top !== win) {
                win = win.top;
            }
        } catch (eTop) {}
        win.alert(message);
    }

    function resolveCloneSourceRow(table, pendingRow) {
        if (pendingRow && pendingRow.isConnected && isDataRow(pendingRow)) {
            return pendingRow;
        }
        var marked = getMarkedCloneSourceRow(table);
        if (marked) {
            return marked;
        }
        var rows = getVentilDataRows(table);
        return rows.length ? rows[0] : null;
    }

    function wireVentilRowClone(table) {
        if (!table || table._bwRowCloneBound) {
            return;
        }
        table._bwRowCloneBound = true;
        table.addEventListener('click', function (e) {
            var cloneWrap = e.target.closest('[data-bw-role="clone"][data-bw-show="1"]');
            if (!cloneWrap || cloneWrap.getAttribute('data-bw-custom-clone') === '1') {
                return;
            }
            var sourceRow = cloneWrap.closest('.MuiTableRow-root, tr');
            if (!sourceRow || !isDataRow(sourceRow)) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (!runCloneMarkedRow(table, sourceRow)) {
                notifyUser('Zeile konnte nicht kopiert werden.');
            }
        }, true);
    }

    function wireCloneToFocusedRow(table) {
        if (!table || table._bwCloneFocusBound) {
            return;
        }
        table._bwCloneFocusBound = true;
        table.addEventListener("mousedown", function (e) {
            if (!e.target.closest('[data-bw-custom-clone="1"][data-bw-show="1"]')) {
                return;
            }
            table._bwClonePendingRow = getMarkedCloneSourceRow(table);
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        }, true);
        table.addEventListener("click", function (e) {
            var cloneWrap = e.target.closest('[data-bw-custom-clone="1"]');
            if (!cloneWrap || cloneWrap.getAttribute("data-bw-show") !== "1") {
                return;
            }
            var sourceRow = resolveCloneSourceRow(table, table._bwClonePendingRow);
            table._bwClonePendingRow = null;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (!sourceRow || !isDataRow(sourceRow)) {
                notifyUser('Bitte zuerst die zu kopierende Zeile anklicken (wird blau markiert).');
                return;
            }
            if (!runCloneMarkedRow(table, sourceRow)) {
                notifyUser('Zeile konnte nicht kopiert werden.');
            }
        }, true);
    }


    function ensureObserver(doc, root) {
        if (observerStarted || !doc || !root || !window.MutationObserver) {
            return;
        }
        observerStarted = true;
        var scheduled = false;
        new MutationObserver(function (mutations) {
            if (scheduled) {
                return;
            }
            scheduled = true;
            window.requestAnimationFrame(function () {
                scheduled = false;
                run();
            });
        }).observe(root, { childList: true, subtree: true });

        var win = parentWin(doc);
        if (win && !scrollBound) {
            scrollBound = true;
            win.addEventListener('scroll', run, true);
            win.addEventListener('resize', run, true);
        }
    }



    function colorTab1SchwelleHint(doc) {
        if (!doc || !doc.querySelectorAll) {
            return;
        }
        var nodes = doc.querySelectorAll('span');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            var el = nodes[i];
            if (el.getAttribute('data-bw-schwelle-hint') === '1' || el.children.length) {
                continue;
            }
            var text = el.textContent || '';
            var html = '';
            if (text.indexOf('Grün wird bewässert') >= 0) {
                html = text
                    .replace('Hellorange', '<span style="color:#ffcc80;font-weight:700">Hellorange</span>')
                    .replace('Grün', '<span style="color:#69f0ae;font-weight:700">Grün</span>')
                    .replace('Rot', '<span style="color:#ff5252;font-weight:700">Rot</span>')
                    .replace('Weiß', '<span style="color:#ffffff;font-weight:700">Weiß</span>')
                    .replace(/(?<!Hell)Orange/, '<span style="color:#ef6c00;font-weight:700">Orange</span>');
            } else if (text.indexOf('Green is watered') >= 0) {
                html = text
                    .replace('Light orange', '<span style="color:#ffcc80;font-weight:700">Light orange</span>')
                    .replace('Green', '<span style="color:#69f0ae;font-weight:700">Green</span>')
                    .replace('Red', '<span style="color:#ff5252;font-weight:700">Red</span>')
                    .replace('White', '<span style="color:#ffffff;font-weight:700">White</span>')
                    .replace('Orange', '<span style="color:#ef6c00;font-weight:700">Orange</span>');
            }
            if (!html) {
                continue;
            }
            el.innerHTML = html;
            el.setAttribute('data-bw-schwelle-hint', '1');
        }
    }

    function findNamedConfigInput(root, key) {
        var inputs = root.querySelectorAll('input, textarea');
        var i;
        for (i = 0; i < inputs.length; i += 1) {
            var name = inputs[i].getAttribute('name') || '';
            if (name === key || name.indexOf(key) >= 0) {
                return inputs[i];
            }
        }
        return null;
    }

    var NACHRICHTEN_LEGACY_STATE_IDS = {
        WhatsApp_Aktiv: 'whatsAppActive', WhatsApp_Instanz: 'whatsAppInstance', WhatsApp_TestSenden: 'whatsAppSendTest',
        Telegram_Aktiv: 'telegramActive', Telegram_Instanz: 'telegramInstance', Telegram_User: 'telegramUser',
        Telegram_ChatId: 'telegramChatId', Telegram_TestSenden: 'telegramSendTest',
        Email_Aktiv: 'emailActive', Email_Instanz: 'emailInstance', Email_Adresse: 'emailAddress', Email_TestSenden: 'emailSendTest',
        Pushover_Aktiv: 'pushoverActive', Pushover_Instanz: 'pushoverInstance', Pushover_TestSenden: 'pushoverSendTest',
        Stil: 'style', WartenSekunden: 'waitSeconds', Still: 'silent', NurFehler: 'errorsOnly',
        BeiManuell: 'onManual', BeiZeitgesteuert: 'onScheduled',
        Anzeige_Naechster: 'showNext', Anzeige_Aktuell: 'showCurrent', Anzeige_Start: 'showStart', Anzeige_Stopp: 'showStop',
        Anzeige_Ventile: 'showValves',
        Anzeige_Uhrzeit: 'showTime', Anzeige_Tank: 'showTank', Anzeige_Dauer: 'showDuration',
        Anzeige_Wiederholungen: 'showRepetitions', Anzeige_Tankanzeige: 'showTankDisplay', Anzeige_Pumpe: 'showPump',
        Anzeige_Pause: 'showPause', Anzeige_Ventil: 'showValve', Anzeige_Astro: 'showAstro',
        Anzeige_Schaltzeit: 'showSchedule', Anzeige_Wartung: 'showMaintenance',
        Anzeige_Frei_Aktiv: 'showCustomActive', Anzeige_Frei: 'showCustom'
    };

    function canonicalNachrichtenSuffix(suffix) {
        if (NACHRICHTEN_LEGACY_STATE_IDS[suffix]) {
            return NACHRICHTEN_LEGACY_STATE_IDS[suffix];
        }
        var match = String(suffix || '').match(/^Anzeige_Ventil(\d+)$/);
        return match ? 'showValve' + match[1] : suffix;
    }

    function nachrichtenStateId(suffix) {
        return BW_ADAPTER_NS + '.notifications.config.' + canonicalNachrichtenSuffix(suffix);
    }

    function writeNachrichtenState(suffix, val, sourceInput) {
        if (sourceInput) {
            sourceInput._bwNachrichtenSchreibenBis = Date.now() + 1000;
        }
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, nachrichtenStateId(suffix), val, function () {});
        });
    }

    function paintNachrichtenSwitch(input) {
        var row = input && input.closest('[data-bw-nachrichten-row="1"]');
        var btn = row && row.querySelector('[data-bw-nachrichten-toggle="1"]');
        if (!btn) {
            return;
        }
        var on = !!input.checked;
        btn.setAttribute('data-bw-active', on ? '1' : '0');
        btn.setAttribute('role', 'switch');
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        syncActiveKnobPosition(btn, on);
        syncPressableVisual(btn);
        var label = row.querySelector('.MuiFormControlLabel-label');
        if (label) {
            label.style.setProperty('color', on ? ZEIT_MASTER_TEXT_ON : '#616161', 'important');
            label.style.setProperty('font-weight', '700', 'important');
        }
    }

    function flashNachrichtenTestButton(test) {
        test.setAttribute('data-bw-test-clicked', '1');
        test.style.setProperty('background', '#2e7d32', 'important');
        test.style.setProperty('border-color', '#1b5e20', 'important');
        test.style.setProperty('color', '#ffffff', 'important');
        if (test._bwTestResetTimer) {
            clearTimeout(test._bwTestResetTimer);
        }
        test._bwTestResetTimer = setTimeout(function () {
            test.removeAttribute('data-bw-test-clicked');
            test.style.removeProperty('background');
            test.style.removeProperty('border-color');
            test.style.removeProperty('color');
            test._bwTestResetTimer = null;
        }, 900);
    }

    function styleNachrichtenSwitch(input, labelText) {
        if (!input || input.getAttribute('data-bw-nachrichten-wired') === '1') {
            return;
        }
        var nativeRoot = findNativeToggleRoot(input);
        var formLabel = input.closest('.MuiFormControlLabel-root');
        var row = input.closest('.MuiGrid-item, .MuiGrid2-root') || formLabel;
        if (!row || !nativeRoot) {
            return;
        }
        input.setAttribute('data-bw-nachrichten-wired', '1');
        row.setAttribute('data-bw-nachrichten-row', '1');
        hideNativeActiveCheckbox(nativeRoot);
        var host = row.querySelector('[data-bw-nachrichten-host="1"]');
        if (!host) {
            host = row.ownerDocument.createElement('span');
            host.setAttribute('data-bw-nachrichten-host', '1');
            if (formLabel) {
                var labelEl = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
                if (labelEl) {
                    formLabel.insertBefore(host, labelEl);
                } else {
                    formLabel.insertBefore(host, nativeRoot);
                }
            } else {
                row.insertBefore(host, row.firstChild);
            }
        }
        var btn = host.querySelector('[data-bw-nachrichten-toggle="1"]');
        if (!btn) {
            btn = row.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-nachrichten-toggle', '1');
            btn.setAttribute('data-bw-active-toggle', '1');
            ensureActiveKnob(btn);
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var before = !!input.checked;
                input.click();
                if (!!input.checked === before) {
                    input.checked = !before;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }, true);
            host.appendChild(btn);
            var test = row.ownerDocument.createElement('button');
            test.type = 'button';
            test.setAttribute('data-bw-nachrichten-test', '1');
            test.textContent = 'Test';
            test.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var suffix = input.getAttribute('data-bw-nachrichten-test-id');
                if (suffix) {
                    flashNachrichtenTestButton(test);
                    writeNachrichtenState(suffix, true);
                }
            }, true);
            row.appendChild(test);
        }
        input.addEventListener('change', function () {
            paintNachrichtenSwitch(input);
            var suffix = input.getAttribute('data-bw-nachrichten-state');
            if (suffix) {
                writeNachrichtenState(suffix, !!input.checked, input);
            }
        });
        styleActiveToggle(btn);
        wireActionPressAnimation(btn);
        paintNachrichtenSwitch(input);
        if (labelText) {
            input.setAttribute('aria-label', labelText);
        }
    }

    function bindNachrichtenText(input) {
        if (!input || input.getAttribute('data-bw-nachrichten-text') === '1') {
            return;
        }
        input.setAttribute('data-bw-nachrichten-text', '1');
        input.addEventListener('change', function () {
            var suffix = input.getAttribute('data-bw-nachrichten-state');
            if (suffix) {
                writeNachrichtenState(suffix, String(input.value || '').trim(), input);
            }
        });
    }

    function ensureNachrichtenStatus(root) {
        var info = null;
        var nodes = root.querySelectorAll('.MuiTypography-root, p, span');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            if ((nodes[i].textContent || '').indexOf('E-Mail-Betreff: Bewässerung') >= 0) {
                info = nodes[i];
                break;
            }
        }
        var box = root.querySelector('[data-bw-nachrichten-status="1"]');
        if (!box) {
            box = root.ownerDocument.createElement('div');
            box.setAttribute('data-bw-nachrichten-status', '1');
            box.textContent = 'Status wird gelesen …';
            var lines = root.querySelector('[data-bw-nachrichten-lines="1"]');
            if (lines && lines.parentElement) {
                if (lines.nextSibling) {
                    lines.parentElement.insertBefore(box, lines.nextSibling);
                } else {
                    lines.parentElement.appendChild(box);
                }
            } else if (info && info.parentElement) {
                info.parentElement.appendChild(box);
            } else {
                root.appendChild(box);
            }
        }
        return box;
    }

    function refreshNachrichtenStatus(box) {
        if (!box) {
            return;
        }
        var now = Date.now();
        if (box._bwNachrichtenAt && now - box._bwNachrichtenAt < 2500) {
            return;
        }
        box._bwNachrichtenAt = now;
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                box.textContent = 'Keine Verbindung zum Adapter.';
                return;
            }
            var ids = [
                BW_ADAPTER_NS + '.control.status',
                BW_ADAPTER_NS + '.loopControl.currentValve',
                BW_ADAPTER_NS + '.notifications.displays.status',
                BW_ADAPTER_NS + '.notifications.displays.lastSent',
                BW_ADAPTER_NS + '.notifications.displays.lastMessage'
            ];
            var left = ids.length;
            var vals = {};
            ids.forEach(function (id) {
                getStateViaAdmin(socket, id, function (getErr, state) {
                    vals[id] = !getErr && state ? state.val : '';
                    left -= 1;
                    if (left > 0) {
                        return;
                    }
                    var ventil = parseInt(vals[ids[1]], 10) || 0;
                    var letzte = String(vals[ids[4]] || '').trim();
                    box.textContent = [
                        'Nächster Start: ' + (vals[ids[0]] || '–'),
                        'Gerade angesteuert: ' + (ventil > 0 ? ('Ventil ' + ventil) : 'keines'),
                        'Versand: ' + (vals[ids[3]] || '–'),
                        'Status: ' + (vals[ids[2]] || 'Bereit'),
                        letzte ? ('\nLetzte Nachricht:\n' + letzte) : ''
                    ].join('\n');
                });
            });
        });
    }

    function refreshNachrichtenEinstellungen(panel) {
        if (!panel) {
            return;
        }
        var now = Date.now();
        if (panel._bwNachrichtenReadAt && now - panel._bwNachrichtenReadAt < 2500) {
            return;
        }
        panel._bwNachrichtenReadAt = now;
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                return;
            }
            panel.querySelectorAll('[data-bw-nachrichten-state], [data-bw-nachrichten-suffix]').forEach(function (input) {
                var suffix = input.getAttribute('data-bw-nachrichten-state') || input.getAttribute('data-bw-nachrichten-suffix');
                if (!suffix || input === panel.ownerDocument.activeElement || (input._bwNachrichtenSchreibenBis || 0) > Date.now()) {
                    return;
                }
                getStateViaAdmin(socket, nachrichtenStateId(suffix), function (getErr, state) {
                    if (getErr || !state || state.val === null || typeof state.val === 'undefined' || !input.isConnected) {
                        return;
                    }
                    if (input.type === 'checkbox') {
                        input.checked = state.val === true || state.val === 'true';
                        paintNachrichtenSwitch(input);
                    } else {
                        var value = String(state.val);
                        if (String(input.value || '') !== value) {
                            setReactInputValue(input, value);
                        }
                        var form = input.closest('.MuiFormControl-root');
                        var select = form && form.querySelector('[data-bw-nachrichten-instance="1"]');
                        if (select) {
                            var option = Array.from(select.options).find(function (opt) { return opt.value === value; });
                            if (!option && value) {
                                option = panel.ownerDocument.createElement('option');
                                option.value = value;
                                option.textContent = value;
                                select.appendChild(option);
                            }
                            select.value = value;
                            select.setAttribute('data-bw-options', Array.from(select.options).map(function (opt) { return opt.value; }).join('|') + '#' + value);
                        }
                    }
                    var ownBox = input.closest('[data-bw-nachrichten-panel="1"]');
                    if (ownBox) {
                        aktualisiereNachrichtenAktuell(ownBox);
                    }
                });
            });
        });
    }

    function findConfigControl(root, caption) {
        var nodes = root.querySelectorAll('label, .MuiFormLabel-root, .MuiInputLabel-root, .MuiFormControlLabel-label');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            var text = (nodes[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (text !== caption) {
                continue;
            }
            var form = nodes[i].closest('.MuiFormControl-root, .MuiFormControlLabel-root') || nodes[i].parentElement;
            var input = form && form.querySelector('input, textarea');
            if (input) {
                return input;
            }
        }
        return null;
    }

    function findNachrichtenPanel(doc) {
        var nodes = doc.querySelectorAll('p, span, div, label');
        var i;
        var hint = null;
        for (i = 0; i < nodes.length; i += 1) {
            if ((nodes[i].textContent || '').indexOf('E-Mail-Betreff: Bewässerung') >= 0
                && (nodes[i].textContent || '').length < 400) {
                hint = nodes[i];
                break;
            }
        }
        if (!hint) {
            return null;
        }
        var panel = hint.parentElement;
        while (panel && panel !== doc.body && !findConfigControl(panel, 'WhatsApp')) {
            panel = panel.parentElement;
        }
        return panel && findConfigControl(panel, 'WhatsApp') ? panel : null;
    }

    function nachrichtenGridOf(input) {
        if (!input) {
            return null;
        }
        return input.closest('.MuiGrid-item, .MuiGrid2-root') || input.closest('.MuiFormControl-root, .MuiFormControlLabel-root') || input.parentElement;
    }

    function listAdapterInstancesViaAdmin(socket, done) {
        var params = { startkey: 'system.adapter.', endkey: 'system.adapter.\u9999' };
        function take(res) {
            var rows = (res && res.rows) || [];
            var ids = [];
            var i;
            for (i = 0; i < rows.length; i += 1) {
                var id = String((rows[i] && rows[i].id) || '');
                var match = id.match(/^system\.adapter\.([A-Za-z0-9_-]+)\.(\d+)$/);
                if (match) {
                    ids.push(match[1] + '.' + match[2]);
                }
            }
            done(ids);
        }
        if (!socket) {
            done([]);
            return;
        }
        if (typeof socket.getObjectView === 'function') {
            try {
                var pending = socket.getObjectView('system', 'instance', params);
                if (pending && typeof pending.then === 'function') {
                    pending.then(function (res) {
                        take(res);
                    }).catch(function () {
                        done([]);
                    });
                    return;
                }
            } catch (e) {}
        }
        if (typeof socket.emit === 'function') {
            socket.emit('getObjectView', 'system', 'instance', params, function (err, res) {
                take(err ? null : res);
            });
            return;
        }
        done([]);
    }

    function attachNachrichtenInstanzSelect(input, adapterNames, known) {
        if (!input) {
            return;
        }
        var doc = input.ownerDocument;
        var form = input.closest('.MuiFormControl-root') || input.parentElement;
        var existing = form ? form.querySelectorAll('[data-bw-nachrichten-instance="1"]') : [];
        var select = existing[0];
        var extra;
        for (extra = 1; extra < existing.length; extra += 1) {
            if (existing[extra].parentElement) {
                existing[extra].parentElement.removeChild(existing[extra]);
            }
        }
        if (!select) {
            select = doc.createElement('select');
            select.setAttribute('data-bw-nachrichten-instance', '1');
            if (form) {
                form.appendChild(select);
            }
            input.style.setProperty('position', 'absolute', 'important');
            input.style.setProperty('opacity', '0', 'important');
            input.style.setProperty('pointer-events', 'none', 'important');
            input.style.setProperty('width', '1px', 'important');
            select.addEventListener('change', function () {
                setReactInputValue(input, select.value);
                var suffix = input.getAttribute('data-bw-nachrichten-state');
                if (suffix) {
                    writeNachrichtenState(suffix, select.value, input);
                }
            });
        }
        var current = String(input.value || '').trim();
        var options = [];
        var i;
        for (i = 0; i < known.length; i += 1) {
            var name = known[i].split('.')[0];
            if (adapterNames.indexOf(name) >= 0 && options.indexOf(known[i]) < 0) {
                options.push(known[i]);
            }
        }
        if (current && options.indexOf(current) < 0) {
            options.unshift(current);
        }
        if (!options.length) {
            options.push('');
        }
        var signature = options.join('|') + '#' + current;
        if (select.getAttribute('data-bw-options') === signature) {
            return;
        }
        select.setAttribute('data-bw-options', signature);
        select.innerHTML = '';
        for (i = 0; i < options.length; i += 1) {
            var opt = doc.createElement('option');
            opt.value = options[i];
            opt.textContent = options[i] || 'keine Instanz';
            select.appendChild(opt);
        }
        select.value = current && options.indexOf(current) >= 0 ? current : options[0];
    }

    function parkNachrichtenNative(panel, caption) {
        var root = panel && panel.parentElement ? panel.parentElement : panel;
        var nodes = root.querySelectorAll('label, .MuiFormLabel-root, .MuiInputLabel-root, .MuiFormControlLabel-label');
        var input = null;
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            if (nodes[i].closest('[data-bw-nachrichten-panel="1"], [data-bw-nachrichten-lines="1"]')) {
                continue;
            }
            var text = (nodes[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (text !== caption) {
                continue;
            }
            var form = nodes[i].closest('.MuiFormControl-root, .MuiFormControlLabel-root') || nodes[i].parentElement;
            var found = form && form.querySelector('input, textarea, select');
            if (found && !found.closest('[data-bw-nachrichten-panel="1"]')) {
                input = found;
                break;
            }
        }
        var grid = null;
        var walk = input;
        while (walk && walk !== panel && walk !== root) {
            if (walk.matches && walk.matches('.MuiGrid-root, .MuiGrid-item, .MuiGrid2-root, .MuiFormControl-root')
                && !walk.querySelector('[data-bw-nachrichten-lines="1"], [data-bw-nachrichten-panel="1"], [data-bw-nachrichten-status="1"]')) {
                grid = walk;
            }
            walk = walk.parentElement;
        }
        if (grid && !grid.closest('[data-bw-nachrichten-panel="1"]')) {
            grid.style.setProperty('display', 'none', 'important');
            grid.style.setProperty('height', '0', 'important');
            grid.style.setProperty('min-height', '0', 'important');
            grid.style.setProperty('margin', '0', 'important');
            grid.style.setProperty('padding', '0', 'important');
            grid.style.setProperty('overflow', 'hidden', 'important');
        }
        return input;
    }

    function syncNachrichtenNative(input, value, suffix, isCheck) {
        if (input) {
            if (isCheck) {
                input.checked = !!value;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            } else if (input.tagName === 'SELECT' || input.tagName === 'TEXTAREA') {
                input.value = value;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
                setReactInputValue(input, value);
            }
        }
        if (suffix) {
            writeNachrichtenState(suffix, isCheck ? !!value : value, input);
        }
    }

    function nachrichtenServiceOf(row) {
        var label = row && row.querySelector('.MuiFormControlLabel-label');
        var text = label ? (label.textContent || '').replace(/\s+/g, ' ').trim() : '';
        if (text.indexOf('Telegram') >= 0) {
            return 'telegram';
        }
        if (text.indexOf('E-Mail') >= 0 || text.indexOf('Email') >= 0) {
            return 'email';
        }
        if (text.indexOf('WhatsApp') >= 0) {
            return 'whatsapp';
        }
        if (text.indexOf('Pushover') >= 0) {
            return 'pushover';
        }
        return '';
    }

    function showNachrichtenPanelFor(box, service) {
        var names = { telegram: 'Telegram', email: 'E-Mail', whatsapp: 'WhatsApp', pushover: 'Pushover' };
        var title = box.querySelector('.bw-vip-title');
        if (title) {
            title.textContent = (names[service] || 'Einstellungen') + ' – Einstellungen';
        }
        var nodes = box.querySelectorAll('[data-bw-field-service]');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            var own = nodes[i].getAttribute('data-bw-field-service');
            if (own === service || own === 'optional') {
                nodes[i].removeAttribute('hidden');
            } else {
                nodes[i].setAttribute('hidden', 'hidden');
            }
        }
        box.setAttribute('data-bw-nachrichten-dienst', service || '');
        refreshNachrichtenEinstellungen(box.closest('[data-bw-nachrichten="1"]'));
        aktualisiereNachrichtenAktuell(box);
    }

    function aktualisiereNachrichtenAktuell(box) {
        if (!box || !box.querySelector('[data-bw-vip-live-panel="1"]')) return;
        function feld(suffix) {
            var el = box.querySelector('[data-bw-nachrichten-suffix="' + suffix + '"]');
            if (!el) return '';
            if (el.type === 'checkbox') return !!el.checked;
            return String(el.value || '').trim();
        }
        function setze(key, text, sichtbar, label) {
            var row = box.querySelector('[data-bw-live-key="' + key + '"]');
            if (!row) return;
            row.hidden = !sichtbar;
            if (label) {
                var lab = row.querySelector('.bw-vip-live-label');
                if (lab) lab.textContent = label;
            }
            var el = row.querySelector('[data-bw-live-val]');
            if (!el) return;
            el.textContent = text || '—';
            el.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
            if (text === 'Ein') el.classList.add('bw-live-on');
        }
        var dienst = box.getAttribute('data-bw-nachrichten-dienst') || '';
        var dienstNamen = { telegram: 'Telegram', email: 'E-Mail', whatsapp: 'WhatsApp', pushover: 'Pushover' };
        var stilWert = String(feld('Stil') || 'normal');
        var stilNamen = { kurz: 'Kurz', normal: 'Normal', ausfuehrlich: 'Ausführlich', auswahl: 'Eigene Auswahl' };
        var warten = parseInt(feld('WartenSekunden'), 10);
        if (!Number.isFinite(warten)) warten = 0;
        var namen = [];
        box.querySelectorAll('[data-bw-nachrichten-suffix^="Anzeige_"]').forEach(function (inp) {
            if (inp.type !== 'checkbox' || !inp.checked) return;
            var suffix = inp.getAttribute('data-bw-nachrichten-suffix') || '';
            if (suffix === 'Anzeige_Frei_Aktiv') return;
            var span = inp.parentElement && inp.parentElement.querySelector('span');
            if (span && span.textContent) namen.push(String(span.textContent).trim());
        });
        var freiText = String(feld('Anzeige_Frei') || '').replace(/\s+/g, ' ').trim();
        if (freiText.length > 28) freiText = freiText.slice(0, 28) + '…';
        var ziel = '—';
        var zielLabel = 'Empfänger';
        var zielSichtbar = dienst === 'telegram' || dienst === 'email';
        if (dienst === 'email') {
            zielLabel = 'Adresse';
            ziel = String(feld('Email_Adresse') || '') || '—';
        } else if (dienst === 'telegram') {
            var user = String(feld('Telegram_User') || '');
            var chat = String(feld('Telegram_ChatId') || '');
            ziel = user && chat ? (user + ' · ' + chat) : (user || chat || '—');
        }
        setze('dienst', dienstNamen[dienst] || '—', true);
        setze('ziel', ziel, zielSichtbar, zielLabel);
        setze('stil', stilNamen[stilWert] || stilWert, true);
        setze('warten', warten + ' s', true);
        setze('manuell', feld('BeiManuell') === true ? 'Ein' : 'Aus', true);
        setze('zeitgesteuert', feld('BeiZeitgesteuert') === true ? 'Ein' : 'Aus', true);
        setze('still', 'Ein', feld('Still') === true);
        setze('fehler', 'Ein', feld('NurFehler') === true);
        setze('auswahl', namen.length ? namen.join(', ') : '—', stilWert === 'auswahl');
        setze('frei', freiText || 'Ein', feld('Anzeige_Frei_Aktiv') === true);
    }

    function ensureNachrichtenSettingsPanel(panel) {
        var existing = panel.querySelector('[data-bw-nachrichten-panel="1"]');
        if (existing && (!existing.querySelector('[data-bw-nachrichten-apply="1"]') || !existing.querySelector('[data-bw-punkte-ver="1551"]') || !existing.querySelector('[data-bw-nachrichten-frei-schalt="1"]') || !existing.querySelector('[data-bw-vip-live-panel="1"]'))) {
            if (existing.parentElement) {
                existing.parentElement.removeChild(existing);
            }
            existing = null;
        }
        if (existing) {
            return existing;
        }
        var doc = panel.ownerDocument;
        var box = doc.createElement('div');
        box.className = 'bw-ventil-inline-panel';
        box.setAttribute('data-bw-nachrichten-panel', '1');
        box.hidden = true;
        var header = doc.createElement('div');
        header.className = 'bw-vip-header bw-vip-header-inline';
        var title = doc.createElement('h3');
        title.className = 'bw-vip-title';
        title.textContent = 'Einstellungen';
        header.appendChild(title);
        box.appendChild(header);
        var specific = doc.createElement('div');
        specific.className = 'bw-vip-fields';
        var optionalFields = doc.createElement('div');
        optionalFields.className = 'bw-vip-fields';
        var checks = doc.createElement('div');
        checks.className = 'bw-vip-checks';
        checks.setAttribute('data-bw-field-service', 'optional');
        function addControl(spec, target) {
            var nativeInput = parkNachrichtenNative(panel, spec.caption);
            var wrap = doc.createElement('label');
            wrap.className = spec.kind === 'check' ? 'bw-vip-wartung-point' : 'bw-vip-field';
            wrap.setAttribute('data-bw-field-service', spec.service);
            if (spec.kind !== 'check') {
                var head = doc.createElement('span');
                head.className = 'bw-vip-col-head';
                head.textContent = spec.label;
                wrap.appendChild(head);
            }
            var input;
            if (spec.kind === 'stil') {
                input = doc.createElement('select');
                input.className = 'bw-vip-input';
                var options = [['normal', 'Normal'], ['kurz', 'Kurz'], ['ausfuehrlich', 'Ausführlich']];
                var o;
                for (o = 0; o < options.length; o += 1) {
                    var opt = doc.createElement('option');
                    opt.value = options[o][0];
                    opt.textContent = options[o][1];
                    input.appendChild(opt);
                }
                input.value = nativeInput && nativeInput.value ? nativeInput.value : 'normal';
            } else if (spec.kind === 'number') {
                input = doc.createElement('input');
                input.className = 'bw-vip-input';
                input.type = 'number';
                input.min = '0';
                input.max = '300';
                input.value = nativeInput ? String(nativeInput.value || '0') : '0';
            } else if (spec.kind === 'check') {
                input = doc.createElement('input');
                input.type = 'checkbox';
                input.checked = !!(nativeInput && nativeInput.checked);
                var span = doc.createElement('span');
                span.textContent = spec.label;
                wrap.appendChild(input);
                wrap.appendChild(span);
            } else {
                input = doc.createElement('input');
                input.className = 'bw-vip-input';
                input.type = 'text';
                input.value = nativeInput ? String(nativeInput.value || '') : '';
            }
            input.setAttribute('data-bw-nachrichten-suffix', spec.suffix);
            input.addEventListener('change', function () {
                var val = spec.kind === 'check' ? input.checked : (spec.kind === 'number' ? String(parseInt(input.value, 10) || 0) : input.value);
                syncNachrichtenNative(nativeInput, val, spec.suffix, spec.kind === 'check');
            });
            if (spec.kind !== 'check') {
                wrap.appendChild(input);
            }
            target.appendChild(wrap);
        }
        addControl({ label: 'Empfänger', caption: 'Telegram-Empfänger', suffix: 'Telegram_User', kind: 'text', service: 'telegram' }, specific);
        addControl({ label: 'Chat-ID', caption: 'Telegram-Chat-ID', suffix: 'Telegram_ChatId', kind: 'text', service: 'telegram' }, specific);
        addControl({ label: 'Adresse', caption: 'E-Mail-Adresse', suffix: 'Email_Adresse', kind: 'text', service: 'email' }, specific);
        box.appendChild(specific);
        var optionalHead = doc.createElement('div');
        optionalHead.className = 'bw-vip-col-head';
        optionalHead.setAttribute('data-bw-nachrichten-optional', '1');
        optionalHead.textContent = 'Optional';
        box.appendChild(optionalHead);
        var stilNative = parkNachrichtenNative(panel, 'Benachrichtigungsstil');
        var stilWert = stilNative && stilNative.value ? stilNative.value : 'normal';
        var stilBox = doc.createElement('div');
        stilBox.className = 'bw-vip-field';
        stilBox.setAttribute('data-bw-field-service', 'optional');
        stilBox.setAttribute('data-bw-nachrichten-stil-scope', '1');
        stilBox.setAttribute('data-bw-nachrichten-stil-select', '1');
        var stilHead = doc.createElement('span');
        stilHead.className = 'bw-vip-col-head';
        stilHead.textContent = 'Benachrichtigungsstil';
        stilBox.appendChild(stilHead);
        var stilZeile = doc.createElement('div');
        stilZeile.className = 'bw-stil-zeile';
        var stilChoices = [
            ['kurz', 'Kurz', 'Nächster Start und das Ventil, das gerade läuft.'],
            ['normal', 'Normal', 'Dazu Auslösung, Uhrzeit, Wassertank und der Status jedes Ventils.'],
            ['ausfuehrlich', 'Ausführlich', 'Wie Normal, zusätzlich der Hinweis auf gesperrte Ventile und nicht erfüllte Parameter.'],
            ['auswahl', 'Eigene Auswahl', 'Nur die angehakten Punkte. Start nur beim Start, Stopp nur beim Stopp.']
        ];
        var punkteWrap = null;
        var stilSelect = doc.createElement('select');
        stilSelect.className = 'bw-vip-input';
        stilSelect.setAttribute('data-bw-nachrichten-suffix', 'Stil');
        var stilUmfang = doc.createElement('span');
        stilUmfang.className = 'bw-stil-umfang';
        function setzeStilText(wert) {
            var treffer = stilChoices[1];
            var s;
            for (s = 0; s < stilChoices.length; s += 1) {
                if (stilChoices[s][0] === wert) treffer = stilChoices[s];
            }
            stilUmfang.textContent = treffer[2];
            if (punkteWrap) punkteWrap.setAttribute('data-bw-eigene-offen', wert === 'auswahl' ? '1' : '0');
        }
        var stilIndex;
        for (stilIndex = 0; stilIndex < stilChoices.length; stilIndex += 1) {
            var opt = doc.createElement('option');
            opt.value = stilChoices[stilIndex][0];
            opt.textContent = stilChoices[stilIndex][1];
            stilSelect.appendChild(opt);
        }
        stilSelect.value = stilWert;
        if (stilSelect.value !== stilWert) stilSelect.value = 'normal';
        setzeStilText(stilSelect.value);
        stilSelect.addEventListener('change', function () {
            syncNachrichtenNative(stilNative, stilSelect.value, 'Stil', false);
            setzeStilText(stilSelect.value);
        });
        stilZeile.appendChild(stilSelect);
        stilZeile.appendChild(stilUmfang);
        stilBox.appendChild(stilZeile);
        optionalFields.appendChild(stilBox);
        addControl({ label: 'Warten auf den Versand (Sekunden)', caption: 'Warten auf den Versand (Sekunden)', suffix: 'WartenSekunden', kind: 'number', service: 'optional' }, optionalFields);
        box.appendChild(optionalFields);
        punkteWrap = doc.createElement('div');
        punkteWrap.setAttribute('data-bw-eigene-punkte', '1');
        punkteWrap.setAttribute('data-bw-punkte-ver', '1551');
        punkteWrap.setAttribute('data-bw-field-service', 'optional');
        punkteWrap.setAttribute('data-bw-eigene-offen', stilSelect.value === 'auswahl' ? '1' : '0');
        var extraHead = doc.createElement('div');
        extraHead.className = 'bw-vip-col-head';
        extraHead.setAttribute('data-bw-nachrichten-optional', '1');
        extraHead.setAttribute('data-bw-nachrichten-extra', '1');
        extraHead.textContent = 'Eigene Auswahl';
        punkteWrap.appendChild(extraHead);
        var extraHinweis = doc.createElement('div');
        extraHinweis.className = 'bw-stil-umfang';
        extraHinweis.textContent = 'Jeder Punkt wird einzeln gesendet. Start nur beim Start, Stopp nur beim Stopp.';
        punkteWrap.appendChild(extraHinweis);
        var extras = doc.createElement('div');
        extras.className = 'bw-vip-checks';
        extras.setAttribute('data-bw-field-service', 'optional');
        addControl({ label: 'Nächster Start', caption: 'Nächster Start', suffix: 'Anzeige_Naechster', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Gerade angesteuert', caption: 'Gerade angesteuert', suffix: 'Anzeige_Aktuell', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Start', caption: 'Start', suffix: 'Anzeige_Start', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Stopp', caption: 'Stopp', suffix: 'Anzeige_Stopp', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Uhrzeit', caption: 'Uhrzeit', suffix: 'Anzeige_Uhrzeit', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Wassertank', caption: 'Wassertank', suffix: 'Anzeige_Tank', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Alle aktiven Ventile', caption: 'Alle aktiven Ventile', suffix: 'Anzeige_Ventile', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Ventil 1', caption: 'Ventil 1', suffix: 'Anzeige_Ventil1', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Ventil 2', caption: 'Ventil 2', suffix: 'Anzeige_Ventil2', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Ventil 3', caption: 'Ventil 3', suffix: 'Anzeige_Ventil3', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Ventil 4', caption: 'Ventil 4', suffix: 'Anzeige_Ventil4', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Eingestellte Dauer', caption: 'Eingestellte Dauer', suffix: 'Anzeige_Dauer', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Schleife Wiederholungen', caption: 'Schleife Wiederholungen', suffix: 'Anzeige_Wiederholungen', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Tankanzeige', caption: 'Tankanzeige', suffix: 'Anzeige_Tankanzeige', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Pumpenstatus', caption: 'Pumpenstatus', suffix: 'Anzeige_Pumpe', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Zeitraum ohne Bewässerung', caption: 'Zeitraum ohne Bewässerung', suffix: 'Anzeige_Pause', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Ventil-Einstellungen', caption: 'Ventil-Einstellungen', suffix: 'Anzeige_Ventil', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Astro', caption: 'Astro', suffix: 'Anzeige_Astro', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Schaltzeiten', caption: 'Schaltzeiten', suffix: 'Anzeige_Schaltzeit', kind: 'check', service: 'optional' }, extras);
        addControl({ label: 'Wartung', caption: 'Wartung', suffix: 'Anzeige_Wartung', kind: 'check', service: 'optional' }, extras);
        var freiAktivNative = parkNachrichtenNative(panel, 'Eigene Anzeige');
        var freiOn = !!(freiAktivNative && freiAktivNative.checked);
        var freiToggle = doc.createElement('label');
        freiToggle.className = 'bw-vip-wartung-point';
        freiToggle.setAttribute('data-bw-field-service', 'optional');
        freiToggle.setAttribute('data-bw-nachrichten-frei-schalt', '1');
        var freiCheck = doc.createElement('input');
        freiCheck.type = 'checkbox';
        freiCheck.checked = freiOn;
        freiCheck.setAttribute('data-bw-nachrichten-suffix', 'Anzeige_Frei_Aktiv');
        var freiSpan = doc.createElement('span');
        freiSpan.textContent = 'Eigene Anzeige';
        freiCheck.addEventListener('change', function () {
            syncNachrichtenNative(freiAktivNative, freiCheck.checked, 'Anzeige_Frei_Aktiv', true);
            freiWrap.setAttribute('data-bw-frei-offen', freiCheck.checked ? '1' : '0');
        });
        freiToggle.appendChild(freiCheck);
        freiToggle.appendChild(freiSpan);
        extras.appendChild(freiToggle);
        punkteWrap.appendChild(extras);
        var freiWrap = doc.createElement('label');
        freiWrap.className = 'bw-vip-field';
        freiWrap.setAttribute('data-bw-field-service', 'optional');
        freiWrap.setAttribute('data-bw-nachrichten-frei', '1');
        freiWrap.setAttribute('data-bw-frei-offen', freiOn ? '1' : '0');
        var freiInput = doc.createElement('textarea');
        freiInput.className = 'bw-vip-input';
        freiInput.setAttribute('data-bw-nachrichten-suffix', 'Anzeige_Frei');
        freiInput.setAttribute('rows', '3');
        freiInput.setAttribute('placeholder', 'Freier Text oder Objekt-ID, eine Zeile je Eintrag');
        var freiNative = parkNachrichtenNative(panel, 'Eigene Anzeige Text');
        freiInput.value = freiNative ? String(freiNative.value || '') : '';
        freiInput.addEventListener('change', function () {
            syncNachrichtenNative(freiNative, freiInput.value, 'Anzeige_Frei', false);
        });
        freiWrap.appendChild(freiInput);
        punkteWrap.appendChild(freiWrap);
        box.appendChild(punkteWrap);
        addControl({ label: 'Bei manueller Bewässerung', caption: 'Bei manueller Bewässerung', suffix: 'BeiManuell', kind: 'check', service: 'optional' }, checks);
        addControl({ label: 'Bei zeitgesteuerter Bewässerung', caption: 'Bei zeitgesteuerter Bewässerung', suffix: 'BeiZeitgesteuert', kind: 'check', service: 'optional' }, checks);
        addControl({ label: 'Stille Nachricht', caption: 'Stille Nachricht', suffix: 'Still', kind: 'check', service: 'optional' }, checks);
        addControl({ label: 'Nachricht nur bei Fehler', caption: 'Nachricht nur bei Fehler', suffix: 'NurFehler', kind: 'check', service: 'optional' }, checks);
        box.appendChild(checks);
        var actions = doc.createElement('div');
        actions.className = 'bw-vip-actions';
        var apply = doc.createElement('button');
        apply.type = 'button';
        apply.className = 'bw-vip-apply bw-vip-close';
        apply.setAttribute('data-bw-nachrichten-apply', '1');
        apply.textContent = 'Übernehmen';
        apply.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var inputs = box.querySelectorAll('input, select, textarea');
            var n;
            for (n = 0; n < inputs.length; n += 1) {
                inputs[n].dispatchEvent(new Event('change', { bubbles: true }));
            }
            box.hidden = true;
        }, true);
        actions.appendChild(apply);
        actions.className = 'bw-vip-actions bw-vip-actions-inline-vergleich';
        box.appendChild(actions);
        var settings = doc.createElement('div');
        settings.className = 'bw-vip-inline-settings';
        var liveWrap = doc.createElement('div');
        liveWrap.className = 'bw-vip-inline-with-live';
        var kopf = box.querySelector('.bw-vip-header');
        var knot = kopf ? kopf.nextSibling : box.firstChild;
        while (knot && knot !== actions) {
            var next = knot.nextSibling;
            settings.appendChild(knot);
            knot = next;
        }
        liveWrap.appendChild(settings);
        liveWrap.insertAdjacentHTML('beforeend', bwVipLiveAsideFromRows([
            { key: 'dienst', label: 'Dienst' },
            { key: 'ziel', label: 'Empfänger' },
            { key: 'stil', label: 'Stil' },
            { key: 'warten', label: 'Warten' },
            { key: 'manuell', label: 'Bei manuell' },
            { key: 'zeitgesteuert', label: 'Bei zeitgesteuert' },
            { key: 'still', label: 'Still' },
            { key: 'fehler', label: 'Nur Fehler' },
            { key: 'auswahl', label: 'Auswahl' },
            { key: 'frei', label: 'Eigene Anzeige' }
        ], 'Aktuelle Nachrichteneinstellungen'));
        box.insertBefore(liveWrap, actions);
        box.addEventListener('input', function () { aktualisiereNachrichtenAktuell(box); });
        box.addEventListener('change', function () { aktualisiereNachrichtenAktuell(box); });
        aktualisiereNachrichtenAktuell(box);
        return box;
    }

    function ensureNachrichtenKonfig(panel) {
        var lines = panel.querySelectorAll('[data-bw-nachrichten-line="1"]');
        var i;
        for (i = 0; i < lines.length; i += 1) {
            var line = lines[i];
            var test = line.querySelector('[data-bw-nachrichten-test="1"]');
            if (!test) {
                continue;
            }
            var cfg = line.querySelector('[data-bw-nachrichten-config="1"]');
            if (cfg && cfg.getAttribute('data-bw-nachrichten-config-ver') === '1551') {
                continue;
            }
            if (!cfg) {
                cfg = panel.ownerDocument.createElement('button');
                cfg.type = 'button';
                cfg.setAttribute('data-bw-nachrichten-config', '1');
                cfg.setAttribute('aria-label', 'Einstellungen');
                cfg.title = 'Einstellungen';
                line.insertBefore(cfg, test);
                setEditIcon(cfg);
            } else {
                var fresh = cfg.cloneNode(true);
                cfg.parentElement.replaceChild(fresh, cfg);
                cfg = fresh;
            }
            cfg.setAttribute('data-bw-nachrichten-config-ver', '1551');
            cfg.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var row = e.currentTarget.closest('[data-bw-nachrichten-line="1"]');
                var box = ensureNachrichtenSettingsPanel(panel);
                var open = !box.hidden && box.previousSibling === row;
                if (open) {
                    box.hidden = true;
                    return;
                }
                showNachrichtenPanelFor(box, nachrichtenServiceOf(row));
                box.hidden = false;
                if (row.nextSibling) {
                    row.parentElement.insertBefore(box, row.nextSibling);
                } else {
                    row.parentElement.appendChild(box);
                }
            }, true);
        }
        var hide = ['Telegram-Empfänger', 'Telegram-Chat-ID', 'E-Mail-Adresse', 'Benachrichtigungsstil', 'Warten auf den Versand (Sekunden)', 'Stille Nachricht', 'Nachricht nur bei Fehler', 'Nächster Start', 'Gerade angesteuert', 'Start', 'Stopp', 'Uhrzeit', 'Wassertank', 'Ventil 1', 'Ventil 2', 'Ventil 3', 'Ventil 4', 'Eingestellte Dauer', 'Schleife Wiederholungen', 'Tankanzeige', 'Pumpenstatus', 'Zeitraum ohne Bewässerung', 'Ventil-Einstellungen', 'Astro', 'Schaltzeiten', 'Wartung', 'Eigene Anzeige', 'Eigene Anzeige Text'];
        for (i = 0; i < hide.length; i += 1) {
            parkNachrichtenNative(panel, hide[i]);
        }
    }

    function layoutNachrichtenLines(panel, services) {
        var hosts = panel.querySelectorAll('[data-bw-nachrichten-lines="1"]');
        if (hosts.length) {
            var drop;
            for (drop = 1; drop < hosts.length; drop += 1) {
                if (hosts[drop].parentElement) {
                    hosts[drop].parentElement.removeChild(hosts[drop]);
                }
            }
            var stale = hosts[0].querySelectorAll('[data-bw-nachrichten-line="1"]');
            var s;
            for (s = 0; s < stale.length; s += 1) {
                if (!stale[s].querySelector('input, select, [data-bw-nachrichten-toggle="1"]')) {
                    stale[s].parentElement.removeChild(stale[s]);
                }
            }
            if (hosts[0].querySelector('[data-bw-nachrichten-toggle="1"]')) {
                return;
            }
        }
        var hint = null;
        var nodes = panel.querySelectorAll('p, span, div');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            if ((nodes[i].textContent || '').indexOf('E-Mail-Betreff: Bewässerung') >= 0 && (nodes[i].textContent || '').length < 400) {
                hint = nodes[i];
                break;
            }
        }
        var host = panel.ownerDocument.createElement('div');
        host.setAttribute('data-bw-nachrichten-lines', '1');
        var anchor = hint ? (hint.closest('.MuiGrid-item, .MuiGrid2-root') || hint.parentElement) : null;
        if (anchor && anchor.parentElement) {
            if (anchor.nextSibling) {
                anchor.parentElement.insertBefore(host, anchor.nextSibling);
            } else {
                anchor.parentElement.appendChild(host);
            }
        } else {
            panel.appendChild(host);
        }
        for (i = 0; i < services.length; i += 1) {
            var spec = services[i];
            var line = panel.ownerDocument.createElement('div');
            line.setAttribute('data-bw-nachrichten-line', '1');
            var parts = [spec.name].concat(spec.fields);
            var p;
            for (p = 0; p < parts.length; p += 1) {
                var field = findConfigControl(panel, parts[p]);
                var grid = nachrichtenGridOf(field);
                if (grid && grid.parentElement !== line) {
                    line.appendChild(grid);
                }
            }
            var test = line.querySelector('[data-bw-nachrichten-test="1"]');
            if (test) {
                line.appendChild(test);
            }
            if (line.childNodes.length) {
                host.appendChild(line);
            }
        }
        panel.setAttribute('data-bw-nachrichten-lined', '1');
    }

    function tightenNachrichtenLayout(panel) {
        var host = panel.querySelector('[data-bw-nachrichten-lines="1"]');
        var status = panel.querySelector('[data-bw-nachrichten-status="1"]');
        var hint = null;
        var hintNodes = panel.querySelectorAll('p, span, div');
        var hintLen = 401;
        var hi;
        for (hi = 0; hi < hintNodes.length; hi += 1) {
            if (hintNodes[hi].closest('[data-bw-nachrichten-lines="1"], [data-bw-nachrichten-status="1"]')) {
                continue;
            }
            var hintText = hintNodes[hi].textContent || '';
            if (hintText.indexOf('E-Mail-Betreff: Bewässerung') >= 0 && hintText.length < hintLen) {
                hint = hintNodes[hi];
                hintLen = hintText.length;
            }
        }
        if (host && hint && hint.parentElement && hint.nextSibling !== host) {
            hint.parentElement.insertBefore(host, hint.nextSibling);
        }
        var shrink = hint ? hint.parentElement : null;
        while (shrink && shrink !== panel) {
            shrink.style.setProperty('min-height', '0', 'important');
            shrink = shrink.parentElement;
        }
        if (host && status && host.parentElement && host.nextSibling !== status) {
            if (host.nextSibling) {
                host.parentElement.insertBefore(status, host.nextSibling);
            } else {
                host.parentElement.appendChild(status);
            }
        }
        var captions = {
            'WhatsApp-Adapter': 'Instanz',
            'Telegram-Adapter': 'Instanz',
            'E-Mail-Instanz': 'Instanz',
            'Pushover-Instanz': 'Instanz'
        };
        var names = Object.keys(captions);
        var n;
        for (n = 0; n < names.length; n += 1) {
            var input = findConfigControl(panel, names[n]);
            var grid = nachrichtenGridOf(input);
            if (!grid || grid.querySelector('[data-bw-nachrichten-cap="1"]')) {
                continue;
            }
            var cap = panel.ownerDocument.createElement('span');
            cap.setAttribute('data-bw-nachrichten-cap', '1');
            cap.textContent = captions[names[n]];
            grid.insertBefore(cap, grid.firstChild);
        }
            var forms = panel.querySelectorAll('[data-bw-nachrichten-line="1"] .MuiFormControl-root');
        var f;
        for (f = 0; f < forms.length; f += 1) {
            var floating = forms[f].querySelectorAll('.MuiInputLabel-root, .MuiFormLabel-root, .MuiInputAdornment-root');
            var h;
            for (h = 0; h < floating.length; h += 1) {
                floating[h].style.setProperty('display', 'none', 'important');
            }
            if (forms[f].querySelector('[data-bw-nachrichten-instance="1"]')) {
                var base = forms[f].querySelector('.MuiInputBase-root');
                if (base) {
                    base.style.setProperty('display', 'none', 'important');
                }
            }
        }
        var items = panel.querySelectorAll('.MuiGrid-item, .MuiGrid2-root');
        var i;
        for (i = 0; i < items.length; i += 1) {
            var el = items[i];
            if (el.closest('[data-bw-nachrichten-lines="1"]')) {
                continue;
            }
            if (el.querySelector('[data-bw-nachrichten-lines="1"], [data-bw-nachrichten-status="1"]')) {
                continue;
            }
            var text = (el.textContent || '');
            if (text.indexOf('E-Mail-Betreff: Bewässerung') >= 0 || text.indexOf('Nächster Start:') >= 0) {
                continue;
            }
            if (el.querySelector('input, select, button, textarea')) {
                continue;
            }
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('min-height', '0', 'important');
            el.style.setProperty('height', '0', 'important');
            el.style.setProperty('margin', '0', 'important');
            el.style.setProperty('padding', '0', 'important');
        }
    }

    function applyNachrichtenPanel(doc) {
        var panel = findNachrichtenPanel(doc);
        if (!panel) {
            var old = doc.querySelector('[data-bw-nachrichten="1"]');
            if (old) {
                old.removeAttribute('data-bw-nachrichten');
            }
            return;
        }
        panel.setAttribute('data-bw-nachrichten', '1');
        var services = [
            { name: 'WhatsApp', state: 'WhatsApp_Aktiv', test: 'WhatsApp_TestSenden', fields: ['WhatsApp-Adapter'], adapters: ['whatsapp-cmb', 'whatsapp'], instance: 'WhatsApp-Adapter' },
            { name: 'Telegram', state: 'Telegram_Aktiv', test: 'Telegram_TestSenden', fields: ['Telegram-Adapter'], adapters: ['telegram'], instance: 'Telegram-Adapter' },
            { name: 'E-Mail', state: 'Email_Aktiv', test: 'Email_TestSenden', fields: ['E-Mail-Instanz'], adapters: ['email'], instance: 'E-Mail-Instanz' },
            { name: 'Pushover', state: 'Pushover_Aktiv', test: 'Pushover_TestSenden', fields: ['Pushover-Instanz'], adapters: ['pushover'], instance: 'Pushover-Instanz' }
        ];
        var i;
        for (i = 0; i < services.length; i += 1) {
            var input = findConfigControl(panel, services[i].name);
            if (!input) {
                continue;
            }
            input.setAttribute('data-bw-nachrichten-state', services[i].state);
            input.setAttribute('data-bw-nachrichten-test-id', services[i].test);
            styleNachrichtenSwitch(input, services[i].name);
        }
        var texts = [
            ['WhatsApp-Adapter', 'WhatsApp_Instanz'],
            ['Telegram-Adapter', 'Telegram_Instanz'],
            ['Telegram-Empfänger', 'Telegram_User'],
            ['Telegram-Chat-ID', 'Telegram_ChatId'],
            ['E-Mail-Instanz', 'Email_Instanz'],
            ['E-Mail-Adresse', 'Email_Adresse'],
            ['Pushover-Instanz', 'Pushover_Instanz']
        ];
        for (i = 0; i < texts.length; i += 1) {
            var field = findConfigControl(panel, texts[i][0]);
            if (!field) {
                continue;
            }
            field.setAttribute('data-bw-nachrichten-state', texts[i][1]);
            bindNachrichtenText(field);
        }
        layoutNachrichtenLines(panel, services);
        tightenNachrichtenLayout(panel);
        ensureNachrichtenKonfig(panel);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            listAdapterInstancesViaAdmin(socket, function (known) {
                var n;
                for (n = 0; n < services.length; n += 1) {
                    attachNachrichtenInstanzSelect(findConfigControl(panel, services[n].instance), services[n].adapters, known);
                }
                tightenNachrichtenLayout(panel);
                ensureNachrichtenKonfig(panel);
            });
        });
        refreshNachrichtenStatus(ensureNachrichtenStatus(panel));
        refreshNachrichtenEinstellungen(panel);
        tightenNachrichtenLayout(panel);
    }

    function findWartungHint(doc) {
        var nodes = doc.querySelectorAll('p, span, div');
        var best = null;
        var bestLen = 281;
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            var text = nodes[i].textContent || '';
            if (text.indexOf('Jeder Schalter schaltet nur diesen Ausgang') >= 0 && text.length < bestLen) {
                best = nodes[i];
                bestLen = text.length;
            }
        }
        return best;
    }

    function placeWartungHost(hint, host) {
        if (!hint || !host || !hint.parentElement) {
            return;
        }
        if (hint.nextSibling !== host) {
            hint.parentElement.insertBefore(host, hint.nextSibling);
        }
        var node = host.nextSibling;
        while (node) {
            var next = node.nextSibling;
            if (node.nodeType === 1) {
                if (node.classList && node.classList.contains('MuiToolbar-root')) {
                    break;
                }
                if (node.querySelector && node.querySelector('.MuiToolbar-root')) {
                    break;
                }
                var text = (node.textContent || '').replace(/\s+/g, '');
                if (!text && !(node.querySelector && node.querySelector('table, input, button'))) {
                    node.style.setProperty('display', 'none', 'important');
                    node.style.setProperty('height', '0', 'important');
                    node.style.setProperty('min-height', '0', 'important');
                    node.style.setProperty('margin', '0', 'important');
                    node.style.setProperty('padding', '0', 'important');
                }
            }
            node = next;
        }
    }

    function wartungRowsFromNative(list) {
        var rows = [];
        var i;
        for (i = 0; i < (list || []).length; i += 1) {
            var row = list[i] || {};
            rows.push({
                nr: String(i + 1),
                name: String(row.sprinkleName || '').trim() || '–',
                oid: String(row.name || '').trim()
            });
        }
        return rows;
    }

    function loadAdapterNative(socket, done) {
        var id = 'system.adapter.' + BW_ADAPTER_NS;
        if (!socket) {
            done('Keine Admin-Verbindung', null);
            return;
        }
        if (typeof socket.getObject === 'function') {
            try {
                var pending = socket.getObject(id);
                if (pending && typeof pending.then === 'function') {
                    pending.then(function (obj) {
                        done(null, (obj && obj.native) || {});
                    }).catch(function (err) {
                        done(adminErrMsg(err) || 'getObject failed', null);
                    });
                    return;
                }
            } catch (e) {
                done(adminErrMsg(e) || 'getObject failed', null);
                return;
            }
        }
        if (typeof socket.emit === 'function') {
            socket.emit('getObject', id, function (err, obj) {
                done(err ? adminErrMsg(err) : null, (obj && obj.native) || {});
            });
            return;
        }
        done('getObject nicht verfügbar', null);
    }

    function paintWartungSwitch(btn, on) {
        btn.setAttribute('data-bw-active', on ? '1' : '0');
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        syncActiveKnobPosition(btn, on);
        syncPressableVisual(btn);
        var state = btn.parentElement && btn.parentElement.querySelector('[data-bw-wartung-state="1"]');
        if (state) {
            state.textContent = on ? 'Ein' : 'Aus';
            state.setAttribute('data-bw-on', on ? '1' : '0');
        }
    }

    function buildWartungColumn(doc, title, rows) {
        var col = doc.createElement('div');
        col.setAttribute('data-bw-wartung-col', '1');
        var head = doc.createElement('div');
        head.setAttribute('data-bw-wartung-title', '1');
        head.textContent = title;
        col.appendChild(head);
        var table = doc.createElement('table');
        table.setAttribute('data-bw-wartung-table', '1');
        table.innerHTML = '<thead><tr><th>Nr</th><th>Aus/Ein</th><th>Name</th><th>Objekt-ID (Ausgang)</th></tr></thead>';
        var body = doc.createElement('tbody');
        var i;
        if (!rows.length) {
            var empty = doc.createElement('tr');
            empty.innerHTML = '<td colspan="4">Keine Einträge</td>';
            body.appendChild(empty);
        }
        for (i = 0; i < rows.length; i += 1) {
            var item = rows[i];
            var tr = doc.createElement('tr');
            var nr = doc.createElement('td');
            nr.textContent = item.nr;
            var sw = doc.createElement('td');
            var btn = doc.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-wartung-toggle', '1');
            btn.setAttribute('data-bw-active-toggle', '1');
            btn.setAttribute('data-bw-oid', item.oid);
            btn.setAttribute('role', 'switch');
            ensureActiveKnob(btn);
            styleActiveToggle(btn);
            wireActionPressAnimation(btn);
            paintWartungSwitch(btn, false);
            if (!item.oid) {
                btn.disabled = true;
                btn.style.setProperty('opacity', '0.35', 'important');
                btn.style.setProperty('cursor', 'default', 'important');
            } else {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    var self = e.currentTarget;
                    var oid = self.getAttribute('data-bw-oid');
                    var next = self.getAttribute('data-bw-active') !== '1';
                    paintWartungSwitch(self, next);
                    getAdminSocketAsync(parentDoc(), function (err, socket) {
                        if (err || !socket) {
                            paintWartungSwitch(self, !next);
                            return;
                        }
                        setStateViaAdmin(socket, BW_ADAPTER_NS + '.maintenance.direct', oid + '\t' + (next ? '1' : '0'), function () {});
                    });
                }, true);
            }
            sw.appendChild(btn);
            var state = doc.createElement('span');
            state.setAttribute('data-bw-wartung-state', '1');
            state.textContent = 'Aus';
            sw.appendChild(state);
            var name = doc.createElement('td');
            name.textContent = item.name;
            var oidCell = doc.createElement('td');
            oidCell.textContent = item.oid || 'kein Ausgang';
            tr.appendChild(nr);
            tr.appendChild(sw);
            tr.appendChild(name);
            tr.appendChild(oidCell);
            body.appendChild(tr);
        }
        table.appendChild(body);
        col.appendChild(table);
        return col;
    }

    function refreshWartungSwitches(host) {
        var buttons = [].slice.call(host.querySelectorAll('[data-bw-wartung-toggle="1"]'));
        var now = Date.now();
        if (host._bwWartungAt && now - host._bwWartungAt < 2000) {
            return;
        }
        host._bwWartungAt = now;
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            if (err || !socket) {
                return;
            }
            buttons.forEach(function (btn) {
                var oid = btn.getAttribute('data-bw-oid');
                if (!oid) {
                    return;
                }
                getStateViaAdmin(socket, oid, function (getErr, state) {
                    if (getErr || !state) {
                        return;
                    }
                    var on = state.val === true || state.val === 1 || state.val === '1' || state.val === 'true' || state.val === 'on';
                    paintWartungSwitch(btn, on);
                });
            });
        });
    }

    function applyWartungPanel(doc) {
        var hint = findWartungHint(doc);
        if (!hint) {
            var old = doc.querySelector('div[data-bw-wartung="1"]');
            if (old && old.parentElement) {
                old.parentElement.removeChild(old);
            }
            return;
        }
        var host = doc.querySelector('div[data-bw-wartung="1"]');
        if (host && host.querySelector('[data-bw-wartung-state="1"]')) {
            placeWartungHost(hint, host);
            refreshWartungSwitches(host);
            return;
        }
        if (host && host.parentElement) {
            host.parentElement.removeChild(host);
        }
        host = doc.createElement('div');
        host.setAttribute('data-bw-wartung', '1');
        host.setAttribute('data-bw-wartung-tables', '1');
        host.textContent = 'Ausgänge werden gelesen …';
        placeWartungHost(hint, host);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                host.textContent = 'Keine Verbindung zum Adapter.';
                return;
            }
            loadAdapterNative(socket, function (loadErr, native) {
                host.textContent = '';
                if (loadErr || !native) {
                    host.textContent = 'Ausgänge konnten nicht gelesen werden.';
                    return;
                }
                host.appendChild(buildWartungColumn(doc, 'Ventile', wartungRowsFromNative(native.events)));
                host.appendChild(buildWartungColumn(doc, 'Pumpen', wartungRowsFromNative(native.pumpEvents)));
                refreshWartungSwitches(host);
            });
        });
    }

    function run() {
        if (busy) {
            return;
        }
        busy = true;
        try {
            var doc = parentDoc();
            if (!doc) {
                return;
            }
            ensureStyleLink(doc);
            injectCss(doc);
            colorTab1SchwelleHint(doc);
            hideWetterFormBlock(doc);
            ensureTooltipDelegation(doc);
            ensureTab2ZeitClockGlobalClick(doc);
            ensureTab2AstroSummaryResize(doc);
            registerObjectIdPicker(doc);
            registerVentilConfigApi(doc);
            var topWin = getTopWin(doc);
            if (topWin) {
                topWin.bwSetReactInputValue = setReactInputValue;
            }
            hideMuiTooltipPoppers(doc);
            disableAllAddButtons(doc);
            hideBottomAddRows(doc);
            applyAdapterPanelLayout(doc);
            applyTab2ZeitsteuerungSwitch(doc);
            applyPumpModeSwitch(doc);
            applyNachrichtenPanel(doc);
            applyWartungPanel(doc);
            applyVentilModeSwitch(doc);
            var root = getAdapterRoot(doc);
            if (root) {
                ensureObserver(doc, root);
            }
            var tables = findAllAdminTables(doc);
            var tab2Reentry = detectTab2AdapterConfigReentry(doc);
            if (tab2Reentry) {
                handleTab2AdapterConfigReentry(doc, tables);
            }
            var ti;
            for (ti = 0; ti < tables.length; ti += 1) {
                var table = tables[ti];
                tagAdminTable(table);
                hideTopLeftAddButton(table);
                hideHeaderTrash(table);
                applyTableBody3D(doc, table);
                if (table.getAttribute('data-bw-services-table') === '1') {
                    applyServicesTableRows(table);
                }
                if (table.getAttribute('data-bw-pump-table') === '1') {
                    ensureFocusRowTracking(table);
                    wirePumpDeleteDpCleanup(table);
                    wireProtectFirstRowDelete(table);
                    wireNrColumnProtect(table);
                    var pumpRows = reorderActions(table);
                    placeAddInLastRow(table, pumpRows);
                    paintVentilNr(table);
                    applyPumpRows(table);
                    continue;
                }
                if (isVentilLikeTable(table)) {
                    var tab1Ventil = isTab1VentilTable(table);
                    if (tab1Ventil) {
                        wireVentilEditClick(table);
                    }
                    ensureFocusRowTracking(table);
                    wireCloneToFocusedRow(table);
                    wireVentilRowClone(table);
                    wireProtectFirstRowDelete(table);
                    if (tab1Ventil) {
                        wireVentilDeleteDpCleanup(table);
                        wireTab1FormSave(table);
                    }
                    wireCloseInlineOnDelete(table);
                    if (tab1Ventil) {
                        ensureNameInputValidation(table);
                    }
                    wireNrColumnProtect(table);
                    if (tab1Ventil) {
                        wireObjectIdDuplicateWatch(table);
                    }
                    var rows = reorderActions(table);
                    placeAddInLastRow(table, rows);
                    paintVentilNr(table);
                    ensureHardFirstRow(table);
                    if (tab1Ventil) {
                        scheduleSyncVentilTableFromDp(table, doc);
                        scheduleEnsureTableVentilDps(table);
                        refreshObjectIdDuplicateState(table, doc);
                        refreshTab1AusgangSwitches(table, doc);
                        refreshTab1Wartung(table, doc);
                        refreshTab1Parallel(table, doc);
                    } else if (isTab2VentilTable(table)) {
                        wireSchaltzeitDeleteDpCleanup(table);
                        wireTab2RowMovePreserve(table);
                        ensureTab2ZeitInputHints(table);
                        wireTab2SaveHook(doc);
                        if (!tab2Reentry) {
                            scheduleSyncTimeTableFromDp(table, doc);
                            scheduleEnsureTableSchaltzeitDps(table);
                            reapplyTab2ZeitDrafts(table);
                        }
                    }
                    if (tab1Ventil) {
                        cleanupOrphanInlinePanels(table);
                        dedupeSprinkleNames(table);
                        refreshTab1SchwelleFarben(table, doc);
                        markTab1NameColumn(table);
                    }
                    reapplyClonedNameHighlights(table);
                    applyVentilTableTooltips(table, doc);
                }
            }
        } finally {
            busy = false;
        }
    }

    function getTopWinSafe() {
        try {
            return window.top;
        } catch (eTop) {
            return null;
        }
    }

    function ensureLayoutPoll() {
        var topWin = getTopWinSafe();
        run();
        if (!topWin) {
            return;
        }
        var ownerVer = topWin.__bwTabLayoutPollVer || 0;
        if (topWin.__bwTabLayoutPollId) {
            var owner = topWin.__bwTabLayoutPollOwner;
            var ownerDead = false;
            try {
                ownerDead = !owner || owner.closed || !owner.document;
            } catch (eOwner) {
                ownerDead = true;
            }
            if (!ownerDead && ownerVer >= BW_LAYOUT_VER) {
                return;
            }
            try {
                topWin.clearInterval(topWin.__bwTabLayoutPollId);
            } catch (eClear) {}
            topWin.__bwTabLayoutPollId = null;
            topWin.__bwTabLayoutPollOwner = null;
        }
        var n = 0;
        topWin.__bwTabLayoutPollOwner = window;
        topWin.__bwTabLayoutPollVer = BW_LAYOUT_VER;
        topWin.__bwTabLayoutPollId = window.setInterval(function () {
            run();
            n += 1;
            if (n >= 600) {
                window.clearInterval(topWin.__bwTabLayoutPollId);
                topWin.__bwTabLayoutPollId = null;
                topWin.__bwTabLayoutPollOwner = null;
            }
        }, 200);
        window.addEventListener('pagehide', function () {
            if (topWin.__bwTabLayoutPollOwner !== window) {
                return;
            }
            window.clearInterval(topWin.__bwTabLayoutPollId);
            topWin.__bwTabLayoutPollId = null;
            topWin.__bwTabLayoutPollOwner = null;
        });
    }

    ensureLayoutPoll();
