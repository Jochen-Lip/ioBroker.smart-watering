    function readCellTextPlain(cell) {
        if (!cell) {
            return '';
        }
        var input = cell.querySelector('input, textarea');
        if (input) {
            return String(input.value || '').trim();
        }
        return String(cell.textContent || '').replace(/\s+/g, ' ').trim();
    }

    var bwOpenVentilSectionNr = null;

    function getVentilNrFromRow(row, table, rowIndex) {
        if (table && isTab1VentilTable(table)) {
            var ident = ventilIdentityNr(row, table);
            if (ident > 0) {
                return ident;
            }
        }
        var cell = getNrCell(row, table);
        if (cell) {
            var fromAttr = cell.getAttribute('data-bw-nr');
            if (fromAttr) {
                var na = parseInt(fromAttr, 10);
                if (!isNaN(na) && na >= 1) {
                    return na;
                }
            }
            var fromCell = parseInt(readCellTextPlain(cell), 10);
            if (!isNaN(fromCell) && fromCell >= 1) {
                return fromCell;
            }
        }
        var ri = rowIndex;
        if (ri == null || ri < 0) {
            ri = getDataRowIndex(row, row ? row.ownerDocument : null);
        }
        return (ri >= 0 ? ri : 0) + 1;
    }

    function getVentilHeaderGridItem(el) {
        if (!el) {
            return null;
        }
        return el.closest('.MuiGrid-item') || el;
    }

    function findVentilHeaders(doc) {
        var root = doc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering');
        if (!root) {
            return [];
        }
        var out = [];
        var seen = {};
        var nodes = root.querySelectorAll('.MuiGrid-item, h1, h2, h3, h4, h5, h6, .MuiTypography-root');
        var i;
        var text;
        var m;
        for (i = 0; i < nodes.length; i++) {
            if (nodes[i].children.length > 8) {
                continue;
            }
            text = (nodes[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (text.length > 100) {
                continue;
            }
            m = text.match(/^Ventil\s+([1-4])\s+[–\-]\s+Bew/i) ||
                text.match(/^Valve\s+([1-4])\s+[–\-]\s+water/i);
            if (!m || seen[m[1]]) {
                continue;
            }
            seen[m[1]] = true;
            out.push({ nr: parseInt(m[1], 10), el: nodes[i] });
        }
        out.sort(function (a, b) {
            if (a.el === b.el) {
                return 0;
            }
            return (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
        });
        return out;
    }

    function findVentilInfoItems(doc) {
        var root = doc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering');
        if (!root) {
            return [];
        }
        var items = [];
        root.querySelectorAll('.MuiGrid-item').forEach(function (item) {
            var t = (item.textContent || '').trim();
            if (t.indexOf('direkt mit smart-watering') >= 0 || t.indexOf('bound directly') >= 0) {
                items.push(item);
            }
        });
        return items;
    }

    function findInjectGridIndex(allItems) {
        var i;
        for (i = 0; i < allItems.length; i += 1) {
            if (allItems[i].querySelector('iframe[src*="smart-watering"]')) {
                return i;
            }
        }
        return allItems.length;
    }

    function gridItemVentilNr(item) {
        if (!item) {
            return 0;
        }
        var html = item.innerHTML || '';
        var m = html.match(/ventil([1-4])(?:Dauer|Wdh|Feucht|Temp|Vergleich|Header|Shw)/i);
        if (m) {
            return parseInt(m[1], 10);
        }
        m = html.match(/valve([1-4])\./);
        if (m) {
            return parseInt(m[1], 10);
        }
        var attrs = item.querySelectorAll('[id], [name], label[for]');
        var i;
        var s;
        for (i = 0; i < attrs.length; i += 1) {
            s = (attrs[i].id || '') + (attrs[i].name || '') + (attrs[i].getAttribute('for') || '');
            m = s.match(/ventil([1-4])/i);
            if (m) {
                return parseInt(m[1], 10);
            }
        }
        var text = (item.textContent || '').replace(/\s+/g, ' ').trim();
        if (text.length > 100) {
            return 0;
        }
        m = text.match(/^Ventil\s+([1-4])\s+[–\-]\s+Bew/i) ||
            text.match(/^Valve\s+([1-4])\s+[–\-]\s+water/i);
        if (m) {
            return parseInt(m[1], 10);
        }
        return 0;
    }

    function tagVentilGridItem(item, nr) {
        if (!item || nr < 1 || nr > 4) {
            return;
        }
        item.setAttribute('data-bw-ventil-section-item', '1');
        item.setAttribute('data-bw-ventil-nr', String(nr));
    }

    function tagAllVentilGridItems(doc) {
        var tagged = tagVentilGrid2Siblings(doc);
        if (tagged > 0) {
            return tagged;
        }
        var root = getAdapterRoot(doc);
        if (!root) {
            return 0;
        }
        var allItems = [];
        root.querySelectorAll('.MuiGrid2-root, .MuiGrid-item').forEach(function (item) {
            if (item.parentElement && item.parentElement.querySelector('.MuiTable-root')) {
                allItems.push(item);
            }
        });
        if (!allItems.length) {
            root.querySelectorAll('.MuiGrid2-root, .MuiGrid-item').forEach(function (item) {
                allItems.push(item);
            });
        }
        var built = buildVentilSectionsFallback(doc, allItems);
        var i;
        var j;
        for (i = 0; i < built.sections.length; i += 1) {
            for (j = 0; j < built.sections[i].items.length; j += 1) {
                tagVentilGridItem(built.sections[i].items[j], built.sections[i].nr);
                tagged += 1;
            }
        }
        return tagged;
    }

    function buildVentilSectionsFallback(doc, allItems) {
        var sections = [];
        var infoItems = [];
        var byNr = { 1: [], 2: [], 3: [], 4: [] };
        var tableIdx = -1;
        var i;
        for (i = 0; i < allItems.length; i += 1) {
            if (allItems[i].querySelector('.MuiTable-root')) {
                tableIdx = i;
            }
        }
        var start = tableIdx >= 0 ? tableIdx + 1 : 0;
        for (i = start; i < allItems.length; i += 1) {
            if (allItems[i].querySelector('iframe[src*="smart-watering"]')) {
                break;
            }
            var t = (allItems[i].textContent || '').trim();
            if (t.indexOf('direkt mit smart-watering') >= 0 || t.indexOf('bound directly') >= 0) {
                infoItems.push(allItems[i]);
                continue;
            }
            var nr = gridItemVentilNr(allItems[i]);
            if (nr >= 1 && nr <= 4) {
                byNr[nr].push(allItems[i]);
            }
        }
        for (i = 1; i <= 4; i += 1) {
            if (byNr[i].length) {
                sections.push({ nr: i, items: byNr[i] });
            }
        }
        return { sections: sections, infoItems: infoItems, allVentilItems: [] };
    }

    function buildVentilSections(doc) {
        var root = doc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering');
        if (!root) {
            return { sections: [], infoItems: [], allVentilItems: [] };
        }
        var allItems = [];
        root.querySelectorAll('.MuiGrid-item, .MuiGrid2-root').forEach(function (item) {
            allItems.push(item);
        });
        var headers = findVentilHeaders(doc);
        var injectIdx = findInjectGridIndex(allItems);
        var sections = [];
        var allVentilItems = [];
        var hi;
        for (hi = 0; hi < headers.length; hi += 1) {
            var startGi = getVentilHeaderGridItem(headers[hi].el);
            var endGi = hi + 1 < headers.length ? getVentilHeaderGridItem(headers[hi + 1].el) : null;
            var startIdx = allItems.indexOf(startGi);
            var endIdx = endGi ? allItems.indexOf(endGi) : injectIdx;
            if (startIdx < 0) {
                continue;
            }
            if (endIdx < 0 || endIdx < startIdx) {
                endIdx = injectIdx;
            }
            var slice = allItems.slice(startIdx, endIdx);
            sections.push({ nr: headers[hi].nr, items: slice });
            allVentilItems = allVentilItems.concat(slice);
        }
        if (!sections.length) {
            return buildVentilSectionsFallback(doc, allItems);
        }
        return {
            sections: sections,
            infoItems: findVentilInfoItems(doc),
            allVentilItems: allVentilItems
        };
    }

    function applyVentilVisibility(doc, showNr) {
        if (!doc) {
            return;
        }
        bwOpenVentilSectionNr = showNr || null;
        tagAllVentilGridItems(doc);
        ensureVentilHideStyle(doc, showNr || 0);
        var root = getAdapterRoot(doc);
        if (root) {
            root.querySelectorAll('[data-bw-ventil-section-item]').forEach(function (item) {
                var nr = parseInt(item.getAttribute('data-bw-ventil-nr'), 10);
                if (showNr && nr === showNr) {
                    item.setAttribute('data-bw-ventil-visible', '1');
                    item.style.removeProperty('display');
                } else {
                    item.removeAttribute('data-bw-ventil-visible');
                }
            });
            root.querySelectorAll('[data-bw-ventil-info]').forEach(function (item) {
                if (showNr) {
                    item.setAttribute('data-bw-ventil-visible', '1');
                    item.style.removeProperty('display');
                } else {
                    item.removeAttribute('data-bw-ventil-visible');
                }
            });
            findVentilInfoItems(doc).forEach(function (item) {
                item.setAttribute('data-bw-ventil-info', '1');
                if (showNr) {
                    item.setAttribute('data-bw-ventil-visible', '1');
                    item.style.removeProperty('display');
                } else {
                    item.removeAttribute('data-bw-ventil-visible');
                }
            });
        }
        if (!showNr) {
            doc.querySelectorAll('[data-bw-edit-btn="1"] .bw-edit-btn').forEach(function (btn) {
                btn.classList.remove('bw-edit-btn-active');
            });
        }
    }

    function setVentilDetailNr(doc, nr) {
        applyVentilVisibility(doc, nr || null);
    }

    function hideAllVentilSections(doc) {
        setVentilDetailNr(doc, 0);
    }

    function showOnlyVentilSection(doc, nr) {
        setVentilDetailNr(doc, nr);
    }

    function getVentilHeaderGridItemByNr(doc, nr) {
        var headers = findVentilHeaders(doc);
        var i;
        for (i = 0; i < headers.length; i += 1) {
            if (headers[i].nr === nr) {
                return headers[i].el;
            }
        }
        return findVentilDetailTarget(doc, nr);
    }

    function collectAdapterDocs(startDoc) {
        var docs = [];
        var seen = [];
        function addDoc(d) {
            if (!d || seen.indexOf(d) >= 0) {
                return;
            }
            seen.push(d);
            docs.push(d);
        }
        addDoc(startDoc);
        var w = startDoc && startDoc.defaultView;
        var i;
        for (i = 0; i < 16 && w; i += 1) {
            try {
                if (w.parent && w.parent !== w) {
                    w = w.parent;
                    addDoc(w.document);
                } else {
                    break;
                }
            } catch (e) {
                break;
            }
        }
        return docs;
    }

    function findVentilDetailTarget(doc, nr) {
        if (!doc) {
            return null;
        }
        var anchor = doc.getElementById('bw-ventil-section-' + nr) ||
            doc.querySelector('[data-bw-ventil-section="' + nr + '"]');
        if (anchor) {
            return anchor;
        }
        var root = doc.querySelector('.m.adapter-smart-watering, .adapter-smart-watering') || doc.body;
        var re = new RegExp('Ventil\\s+' + nr + '\\s+[–\\-]\\s+Bew', 'i');
        var reEn = new RegExp('Valve\\s+' + nr + '\\s+[–\\-]\\s+water', 'i');
        var els = root.querySelectorAll('h1,h2,h3,h4,h5,h6,.MuiTypography-root,label,span,div');
        var i;
        var text;
        for (i = 0; i < els.length; i++) {
            if (els[i].children.length > 4) {
                continue;
            }
            text = (els[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (text.length > 90) {
                continue;
            }
            if (re.test(text) || reEn.test(text)) {
                return els[i];
            }
        }
        return null;
    }

    function getVentilSectionItemCount(doc, nr) {
        var root = getAdapterRoot(doc);
        if (!root || !nr) {
            return 0;
        }
        tagVentilGrid2Siblings(doc);
        return root.querySelectorAll('[data-bw-ventil-section-item][data-bw-ventil-nr="' + nr + '"]').length;
    }

    function getVentilDetailScrollTarget(doc, nr) {
        var root = getAdapterRoot(doc);
        if (!root || !nr) {
            return null;
        }
        tagVentilGrid2Siblings(doc);
        return root.querySelector('[data-bw-ventil-visible="1"][data-bw-ventil-nr="' + nr + '"]') ||
            root.querySelector('[data-bw-ventil-section-item][data-bw-ventil-nr="' + nr + '"]');
    }

    function scrollToVentilDetailSection(doc, nr) {
        var target = getVentilDetailScrollTarget(doc, nr);
        if (!target) {
            var docs = collectAdapterDocs(doc);
            var i;
            for (i = 0; i < docs.length; i += 1) {
                target = getVentilDetailScrollTarget(docs[i], nr);
                if (target) {
                    doc = docs[i];
                    break;
                }
            }
        }
        if (!target) {
            return false;
        }
        var flash = target.closest('.MuiGrid-item, .MuiGrid2-root, [class*="MuiGrid"]') || target;
        try {
            flash.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e1) {
            flash.scrollIntoView(true);
        }
        flash.style.outline = '3px solid #40916c';
        flash.style.outlineOffset = '4px';
        window.setTimeout(function () {
            flash.style.outline = '';
            flash.style.outlineOffset = '';
        }, 2000);
        return true;
    }

    function openEditPopup(row) {
        openVentilConfigPanel(row);
    }

    function ensureEditButton(cell, row, rowIndex, table) {
        var tab2 = table && isTab2VentilTable(table);
        var wrap = cell.querySelector('[data-bw-edit-btn="1"]');
        if (tab2) {
            if (wrap) {
                wrap.setAttribute('data-bw-show', '0');
                wrap.style.setProperty('display', 'none', 'important');
                wrap.style.setProperty('visibility', 'hidden', 'important');
                wrap.style.setProperty('pointer-events', 'none', 'important');
                wrap.style.removeProperty('grid-column');
            }
            return null;
        }
        var btn;
        if (!wrap) {
            wrap = cell.ownerDocument.createElement('span');
            wrap.setAttribute('data-bw-edit-btn', '1');
            btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.className = 'bw-edit-btn bw-action-btn';
            setEditIcon(btn);
            wrap.appendChild(btn);
            cell.insertBefore(wrap, cell.firstChild);
        } else {
            btn = wrap.querySelector('.bw-edit-btn');
            if (btn) {
                setEditIcon(btn);
            }
        }
        if (btn) {
            btn.onclick = function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (tab2) {
                    return;
                }
                if (isTankTable(table)) {
                    openTankInlinePanel(row);
                    return;
                }
                if (isPumpTable(table)) {
                    openPumpInlinePanel(row);
                    return;
                }
                openVentilConfigPanel(row);
            };
        }
        wrap.setAttribute('data-bw-show', '1');
        wrap.setAttribute('data-bw-role', 'edit');
        wrap.setAttribute('data-bw-col', '1');
        wrap.style.setProperty('grid-column', '1', 'important');
        wrap.style.setProperty('grid-row', '1', 'important');
        wrap.style.setProperty('display', 'inline-flex', 'important');
        styleEditActionWrap(wrap, false);
        setTooltipOnWrap(wrap, roleTipsForTable(table).edit, 'top');
        return wrap;
    }

    function getActionCell(row) {
        var cells = row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td');
        return cells.length ? cells[cells.length - 1] : null;
    }

    function nodeRect(node) {
        return (node.closest('.MuiTooltip-root') || node).getBoundingClientRect();
    }




    function setObjectIdCellValue(cell, value) {
        if (!cell) {
            return;
        }
        var text = String(value == null ? '' : value);
        var inputs = cell.querySelectorAll('input, textarea, .MuiInputBase-input');
        var i;
        for (i = 0; i < inputs.length; i += 1) {
            var input = inputs[i];
            if (!input || input.type === 'checkbox' || input.type === 'radio') {
                continue;
            }
            setReactInputValue(input, text);
        }
    }

    function getObjectIdCell(row, table) {
        return getNameObjectIdCell(row, table) ||
            getCellByHeader(row, table, ['Objekt-ID (Füllstand)', 'Object ID (level)', 'Objekt-ID (Ausgang)', 'Object ID (output)', 'Objekt-ID', 'Wochentag?', 'Weekday?', 'Astrozeitschaltuhr', 'Astro time switch']);
    }

    function reapplyRowDataToDom(row, table, data, delays) {
        if (!row || !table || !data) {
            return;
        }
        writeRowDataToDom(row, table, data);
        (delays || [120, 350, 800]).forEach(function (ms) {
            window.setTimeout(function () {
                if (row.isConnected) {
                    writeRowDataToDom(row, table, data);
                }
            }, ms);
        });
    }

    function markActiveUserChange(row) {
        if (!row) {
            return;
        }
        row.setAttribute('data-bw-active-user', '1');
    }

    function clearActiveUserChanges(table) {
        if (!table) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            row.removeAttribute('data-bw-active-user');
        });
    }

    function setReactInputValue(input, value) {
        if (!input) {
            return;
        }
        var el = input.tagName === "INPUT" ? input : (input.querySelector("input") || input);
        try {
            var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
            if (desc && desc.set) {
                desc.set.call(el, value);
            } else {
                el.value = value;
            }
        } catch (e1) {
            el.value = value;
        }
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function mapHeaderColToBodyCol(table, headerCol) {
        if (!table || headerCol < 0) {
            return 0;
        }
        var headRow = table.querySelector(".MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr");
        if (!headRow) {
            return headerCol;
        }
        var headCells = headRow.querySelectorAll(".MuiTableCell-root, th, td");
        var sampleRow = getVentilDataRows(table)[0];
        if (!sampleRow) {
            return Math.max(0, headerCol - 1);
        }
        var rowCells = sampleRow.querySelectorAll(":scope > .MuiTableCell-root, :scope > td");
        if (!rowCells.length || rowCells.length >= headCells.length) {
            return headerCol;
        }
        return Math.max(0, headerCol - (headCells.length - rowCells.length));
    }

    function getNrCell(row, table) {
        var nrCol = getColumnIndexByHeader(table, ["Nr", "No.", "No"]);
        if (nrCol < 0) {
            nrCol = 0;
        } else {
            nrCol = mapHeaderColToBodyCol(table, nrCol);
        }
        var rowCells = row.querySelectorAll(":scope > .MuiTableCell-root, :scope > td");
        return rowCells[nrCol] || rowCells[0] || null;
    }

    function getVentilDataRows(table) {
        var tbody = table.querySelector(".MuiTableBody-root");
        if (!tbody) {
            return [];
        }
        var dataRows = [];
        tbody.querySelectorAll(":scope > .MuiTableRow-root, :scope > tr").forEach(function (row) {
            if (isDataRow(row)) {
                dataRows.push(row);
            }
        });
        return dataRows;
    }


    function ensureStableRowId(table, row) {
        if (row.getAttribute("data-bw-ventil-nr")) {
            return;
        }
        table._bwNextVentilId = (table._bwNextVentilId || 0) + 1;
        row.setAttribute("data-bw-ventil-nr", String(table._bwNextVentilId));
    }

    function setNrInputSilent(input, nr) {
        if (!input) {
            return;
        }
        var el = input.tagName === "INPUT" ? input : (input.querySelector("input") || input);
        el.setAttribute("data-bw-nr-auto", "1");
        el.readOnly = true;
        el.setAttribute("readonly", "readonly");
        el.setAttribute("tabindex", "-1");
        el.setAttribute("aria-readonly", "true");
        try {
            var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
            if (desc && desc.set) {
                desc.set.call(el, String(nr));
            } else {
                el.value = String(nr);
            }
        } catch (eSilent) {
            el.value = String(nr);
        }
        el._bwLockedNr = nr;
    }

    function lockNrCell(cell, nr, permanent) {
        if (!cell) {
            return;
        }
        var nrStr = String(nr);
        if (permanent) {
            cell.setAttribute("data-bw-nr-cell", "1");
            cell.setAttribute("data-bw-nr", nrStr);
            cell.setAttribute("data-bw-nr-permanent", "1");
            cell.querySelectorAll(".bw-nr-fixed, .bw-nr-display").forEach(function (sp) {
                sp.remove();
            });
            var input = cell.querySelector("input, .MuiInputBase-input");
            if (input) {
                setNrInputSilent(input, nr);
            }
            return;
        }
        cell.removeAttribute("data-bw-nr-permanent");
        cell.querySelectorAll(".bw-nr-fixed").forEach(function (sp) {
            sp.remove();
        });
        cell.setAttribute("data-bw-nr-cell", "1");
        cell.setAttribute("data-bw-nr", nrStr);
        cell.querySelectorAll(".bw-nr-display").forEach(function (sp) {
            sp.remove();
        });
        cell.querySelectorAll("[data-bw-clear-eraser=\"1\"], .MuiInputAdornment-root").forEach(function (btn) {
            btn.style.setProperty("display", "none", "important");
            btn.style.setProperty("pointer-events", "none", "important");
        });
        var input = cell.querySelector("input, .MuiInputBase-input");
        if (input) {
            setNrInputSilent(input, nr);
        }
    }

    function paintVentilNr(table) {
        var dataRows = getVentilDataRows(table);
        var tab2 = isTab2VentilTable(table);
        dataRows.forEach(function (row, idx) {
            var slot = schaltzeitSlotForRowIndex(idx);
            var nr = tab2 ? slot : idx + 1;
            row.setAttribute("data-bw-ventil-nr", String(nr));
            if (tab2) {
                row.setAttribute("data-bw-schaltzeit-slot", String(slot));
                row.setAttribute("data-bw-schaltzeit-dp", schaltzeitDpPathForRowIndex(idx));
            }
            if (idx === 0) {
                row.setAttribute("data-bw-hard-row", "1");
                row.setAttribute("data-bw-delete-ventil-nr", "1");
            }
            var cell = getNrCell(row, table);
            if (!cell) {
                return;
            }
            if (tab2) {
                cell.setAttribute("data-bw-schaltzeit-slot", String(slot));
                cell.setAttribute("data-bw-schaltzeit-dp", schaltzeitDpPathForRowIndex(idx));
                cell.setAttribute("title", schaltzeitDpPathForRowIndex(idx));
                lockNrCell(cell, String(slot), false);
                alignTab2NrCell(cell);
            } else if (idx === 0 && !isPumpTable(table)) {
                lockNrCell(cell, 1, true);
            } else {
                lockNrCell(cell, nr, false);
            }
            if (!tab2) {
                rememberRowVentilDeleteNr(row, table);
            }
        });
        table._bwNextVentilId = dataRows.length;
        if (tab2) {
            retryPendingSchaltzeitDpDeletes(table);
            applyTab2SharedColumnMarkers(table);
        }
    }

    function defaultVentilObjectId(nr) {
        return BW_ADAPTER_NS + '.valve' + nr;
    }

    function defaultVentilSprinkleName(nr) {
        return 'Ventil' + nr;
    }

    function defaultPumpSprinkleName(nr) {
        return 'Pumpe' + nr;
    }

    function isAutoVentilSprinkleName(name) {
        return /^Ventil\d+$/.test(String(name || '').trim());
    }

    function isAutoVentilObjectId(oid) {
        return /^smart-watering\.0\.valve\d+$/.test(String(oid || '').trim());
    }

    var PUMP_OID_HINT = 'Pumpenausgang wählen';

    var bwPumpNameCache = {};

    function pumpNameNr(row, table) {
        var doc = row && row.ownerDocument;
        return getVentilNrFromRow(row, table, doc ? getDataRowIndex(row, doc) : 0);
    }

    function applyPumpNameZeile(row, table, art, parallel) {
        if (!row || !table || !isPumpTable(table)) {
            return;
        }
        var modus = art === 'wartung' || art === 'reparatur';
        if (modus) {
            row.setAttribute('data-bw-wartung', '1');
            row.setAttribute('data-bw-wartung-art', art);
        } else {
            row.removeAttribute('data-bw-wartung');
            row.removeAttribute('data-bw-wartung-art');
        }
        var nameCell = getNameCell(row, table);
        if (nameCell) {
            var label = nameCell.querySelector('[data-bw-wartung-label="1"]');
            if (modus) {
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
        var edit = row.querySelector('[data-bw-edit-btn="1"]');
        if (edit) {
            if (modus) edit.setAttribute('data-bw-wartung-konfig', '1');
            else edit.removeAttribute('data-bw-wartung-konfig');
        }
        if (parallel) row.setAttribute('data-bw-parallel', '1');
        else row.removeAttribute('data-bw-parallel');
        if (!nameCell) return;
        var mark = nameCell.querySelector('[data-bw-parallel-mark="1"]');
        var pencil = nameCell.querySelector('[data-bw-name-pencil="1"]');
        if (parallel) {
            if (!mark) {
                mark = row.ownerDocument.createElement('span');
                mark.setAttribute('data-bw-parallel-mark', '1');
            }
            mark.innerHTML = PARALLEL_MARK_SVG;
            mark.setAttribute('title', 'Parallelbetrieb');
            mark.setAttribute('aria-label', 'Parallelbetrieb');
            if (pencil && pencil.parentNode) pencil.parentNode.insertBefore(mark, pencil);
            else if (mark.parentNode !== nameCell) nameCell.appendChild(mark);
        } else if (mark) {
            mark.remove();
            if (pencil) {
                pencil.style.setProperty('display', 'inline-flex', 'important');
                pencil.style.setProperty('width', ERASER_BTN_SIZE + 'px', 'important');
                pencil.style.setProperty('min-width', ERASER_BTN_SIZE + 'px', 'important');
                pencil.style.setProperty('margin', '0 0 0 4px', 'important');
            }
        }
    }

    function merkePumpName(nr, art, parallel) {
        if (!nr) return;
        bwPumpNameCache[nr] = { art: art || '', parallel: !!parallel };
    }

    function malePumpNameAusCache(row, table, nr) {
        var eintrag = bwPumpNameCache[nr] || { art: '', parallel: false };
        applyPumpNameZeile(row, table, eintrag.art, eintrag.parallel);
    }

    function pumpWahr(wert) {
        return wert === true || wert === 1 || wert === 'true' || wert === '1';
    }

    function ladePumpNamen(table) {
        if (!table || !isPumpTable(table)) return;
        var now = Date.now();
        if (table._bwPumpNameBusy || (now - (table._bwPumpNameAt || 0)) < 2000) return;
        table._bwPumpNameBusy = true;
        table._bwPumpNameAt = now;
        getAdminSocketAsync(parentDoc(), function (err, socket) {
            table._bwPumpNameBusy = false;
            if (err || !socket || !table.isConnected) return;
            var rows = getVentilDataRows(table);
            var left = rows.length;
            if (!left) return;
            var listen = {};
            rows.forEach(function (row) {
                var nr = pumpNameNr(row, table);
                if (!nr) {
                    left -= 1;
                    if (left <= 0) pumpNamenAnwenden(table, listen);
                    return;
                }
                var ids = ['Reparatur', 'Wartung', 'Parallel', 'ParallelPumpen'].map(function (key) {
                    return pumpFeldId(nr, key);
                });
                var werte = {};
                var offen = ids.length;
                ids.forEach(function (id) {
                    getStateViaAdmin(socket, id, function (gErr, state) {
                        var key = id.split('.').pop();
                        if (!gErr && state) werte[key] = state.val;
                        offen -= 1;
                        if (offen > 0) return;
                        var art = pumpWahr(werte.maintenance) ? 'wartung' : (pumpWahr(werte.repair) ? 'reparatur' : '');
                        var liste = parseParallelAuswahl(werte.parallelPumps);
                        listen[nr] = liste;
                        merkePumpName(nr, art, pumpWahr(werte.parallel) || liste.length > 0);
                        left -= 1;
                        if (left <= 0) pumpNamenAnwenden(table, listen);
                    });
                });
            });
        });
    }

    function pumpNamenAnwenden(table, listen) {
        if (!table || !table.isConnected) return;
        Object.keys(listen || {}).forEach(function (key) {
            var lead = parseInt(key, 10) || 0;
            (listen[lead] || []).forEach(function (partner) {
                var eintrag = bwPumpNameCache[partner] || { art: '', parallel: false };
                eintrag.parallel = true;
                bwPumpNameCache[partner] = eintrag;
            });
        });
        getVentilDataRows(table).forEach(function (row) {
            if (row.nextElementSibling && row.nextElementSibling.getAttribute('data-bw-pump-panel')) return;
            malePumpNameAusCache(row, table, pumpNameNr(row, table));
        });
    }

    function defaultTankSprinkleName(nr) {
        return 'Tank' + nr;
    }

    function isAutoTankSprinkleName(name) {
        return /^(Tank|Pumpe|Ventil)\d+$/.test(String(name || '').trim());
    }

    var TANK_OID_HINT = 'Füllstand';

    var TANK_FELD_KEYS = [
        'WasserArt', 'WasserUnten', 'WasserOben',
        'WasserVerzoegerung', 'WasserVerzoegerungAus', 'PumpeSteuern', 'Pumpen', 'PumpeAusgang', 'Invertieren',
        'PauseSchleife', 'BildMitPegel', 'DarstellungAktiv'
    ];

    // Die Panel-Schluessel bleiben fuer die Darstellung deutsch, die oeffentlichen
    // ioBroker-Datenpunkte werden ausschliesslich mit ihren englischen IDs gelesen.
    var TANK_FELD_IDS = {
        Name: 'name',
        AnzeigeOid: 'displayObjectId',
        Bild: 'image',
        BildMitPegel: 'imageWithLevel',
        DarstellungAktiv: 'displayActive',
        WasserAktiv: 'waterActive',
        WasserArt: 'waterType',
        WasserUnten: 'waterLower',
        WasserOben: 'waterUpper',
        WasserVergleich: 'waterComparison',
        WasserVerzoegerung: 'waterDelay',
        WasserVerzoegerungAus: 'waterDelayOff',
        PumpeSteuern: 'controlPump',
        Pumpen: 'pumps',
        PumpeAusgang: 'pumpOutput',
        Invertieren: 'inverted',
        PauseSchleife: 'pauseLoop'
    };

    function tankFeldId(nr, key) {
        return BW_ADAPTER_NS + '.waterTankControl.Tank' + nr + '.config.' + (TANK_FELD_IDS[key] || key);
    }

    function liesTankWerte(socket, nr, done) {
        var keys = ['active', 'Name', 'AnzeigeOid', 'Bild'].concat(TANK_FELD_KEYS);
        var left = keys.length;
        var values = {};
        keys.forEach(function (key) {
            getStateViaAdmin(socket, tankFeldId(nr, key), function (err, state) {
                if (!err && state && state.val != null) values[key] = state.val;
                left -= 1;
                if (left <= 0) done(null, values);
            });
        });
    }

    var TANK_OBJ_FELDER = [
        { key: 'active', type: 'boolean', def: false, name: 'Tank aktiv' },
        { key: 'name', type: 'string', def: '', name: 'Name' },
        { key: 'displayObjectId', type: 'string', def: '', name: 'Objekt-ID des Füllstands' },
        { key: 'image', type: 'string', def: '', name: 'Bild in der Vis' },
        { key: 'imageWithLevel', type: 'boolean', def: false, name: 'Wasserpegel über dem Bild' },
        { key: 'displayActive', type: 'boolean', def: false, name: 'Darstellung aktiv' },
        { key: 'waterActive', type: 'boolean', def: false, name: 'Schwellen nutzen' },
        { key: 'waterType', type: 'string', def: 'tank', name: 'Quelle' },
        { key: 'waterLower', type: 'number', def: 20, name: 'Unterer Wert' },
        { key: 'waterUpper', type: 'number', def: 90, name: 'Oberer Wert' },
        { key: 'waterComparison', type: 'boolean', def: false, name: 'Schwelle invertieren' },
        { key: 'waterDelay', type: 'number', def: 0, name: 'Verzögerung Ein' },
        { key: 'waterDelayOff', type: 'number', def: 0, name: 'Verzögerung Aus' },
        { key: 'controlPump', type: 'boolean', def: false, name: 'Pumpe steuern' },
        { key: 'pumps', type: 'string', def: '', name: 'Gebundene Pumpen' },
        { key: 'pumpOutput', type: 'string', def: '', name: 'Pumpenausgang' },
        { key: 'inverted', type: 'boolean', def: false, name: 'Ein/Aus invertieren' },
        { key: 'pauseLoop', type: 'boolean', def: true, name: 'Schleife pausieren, bis die Befüllung stoppt' }
    ];
    var bwTankObjReady = {};

    function tankObjektCommon(feld) {
        var common = {
            name: feld.name,
            type: feld.type,
            role: feld.type === 'boolean' ? 'switch' : (feld.type === 'number' ? 'value' : 'text'),
            read: true,
            write: true,
            def: feld.def
        };
        if (feld.type === 'number') {
            common.min = 0;
            common.max = 100000;
        }
        return common;
    }

    function ensureTankObjectsViaAdmin(socket, nr, done) {
        var n = parseInt(nr, 10);
        if (!socket || !Number.isFinite(n) || n < 1) {
            if (done) done(new Error('Ungültige Tank-Nr'));
            return;
        }
        if (bwTankObjReady[n]) {
            if (done) done(null);
            return;
        }
        var basis = BW_ADAPTER_NS + '.waterTankControl';
        var tank = basis + '.Tank' + n;
        var konfig = tank + '.config';
        var anzeigen = tank + '.displays';
        var standardLeer = '/vis-2.0/smart-watering/vis-bilder/tank-leer.png';
        var standardVoll = '/vis-2.0/smart-watering/vis-bilder/tank-voll.png';
        adminEnsureChannel(socket, basis, 'Wassertank', function (errBasis) {
            if (errBasis) {
                if (done) done(errBasis);
                return;
            }
            adminEnsureChannel(socket, tank, 'Tank ' + n, function (errTank) {
                if (errTank) {
                    if (done) done(errTank);
                    return;
                }
                adminEnsureChannel(socket, konfig, 'Konfig', function (errKonfig) {
                    if (errKonfig) {
                        if (done) done(errKonfig);
                        return;
                    }
                    adminEnsureChannel(socket, anzeigen, 'Anzeigen', function (errAnzeige) {
                        if (errAnzeige) {
                            if (done) done(errAnzeige);
                            return;
                        }
                        var bundle = TANK_OBJ_FELDER.map(function (feld) {
                            return {
                                id: konfig + '.' + feld.key,
                                val: feld.def,
                                common: tankObjektCommon(feld)
                            };
                        });
                        bundle.push({
                            id: anzeigen + '.level',
                            val: 0,
                            common: {
                                name: 'Tank ' + n + ' Füllstand',
                                type: 'number',
                                role: 'value.level',
                                read: true,
                                write: false,
                                def: 0,
                                unit: '%',
                                min: 0,
                                max: 100
                            }
                        });
                        bundle.push({
                            id: anzeigen + '.imageEmpty',
                            val: standardLeer,
                            common: {
                                name: 'Tank ' + n + ' Bild leer',
                                type: 'string',
                                role: 'text.url',
                                read: true,
                                write: false,
                                def: standardLeer
                            }
                        });
                        bundle.push({
                            id: anzeigen + '.imageFull',
                            val: standardVoll,
                            common: {
                                name: 'Tank ' + n + ' Bild voll',
                                type: 'string',
                                role: 'text.url',
                                read: true,
                                write: false,
                                def: standardVoll
                            }
                        });
                        bundle.push({
                            id: anzeigen + '.imageClip',
                            val: 100,
                            common: {
                                name: 'Tank ' + n + ' Bildschnitt',
                                type: 'number',
                                role: 'value',
                                read: true,
                                write: false,
                                def: 100,
                                unit: '%',
                                min: 0,
                                max: 100
                            }
                        });
                        var idx = 0;
                        function nextState() {
                            if (idx >= bundle.length) {
                                bwTankObjReady[n] = true;
                                if (done) done(null);
                                return;
                            }
                            var def = bundle[idx];
                            idx += 1;
                            getObjectViaAdmin(socket, def.id, function (getErr, existing) {
                                if (existing && existing.type === 'state') {
                                    if (String(def.id).endsWith('.config.displayActive')) {
                                        var common = Object.assign({}, existing.common || {}, { def: false });
                                        setObjectViaAdmin(socket, def.id, {
                                            type: 'state',
                                            common: common,
                                            native: existing.native || {},
                                            acl: existing.acl
                                        }, function () {
                                            setStateViaAdmin(socket, def.id, false, function () {
                                                nextState();
                                            });
                                        });
                                        return;
                                    }
                                    nextState();
                                    return;
                                }
                                setObjectViaAdmin(socket, def.id, {
                                    type: 'state',
                                    common: def.common,
                                    native: {}
                                }, function (setErr) {
                                    if (setErr) {
                                        if (done) done(setErr);
                                        return;
                                    }
                                    setStateViaAdmin(socket, def.id, def.val, function () {
                                        nextState();
                                    });
                                });
                            });
                        }
                        nextState();
                    });
                });
            });
        });
    }

    function schreibeTankWerte(socket, nr, werte, done) {
        ensureTankObjectsViaAdmin(socket, nr, function (ensureErr) {
            if (ensureErr) {
                done(ensureErr);
                return;
            }
            var keys = Object.keys(werte);
            var i = 0;
            function next(err) {
                if (err) {
                    done(err);
                    return;
                }
                if (i >= keys.length) {
                    done(null);
                    return;
                }
                var key = keys[i];
                i += 1;
                setStateViaAdmin(socket, tankFeldId(nr, key), werte[key], next);
            }
            next(null);
        });
    }

    function tankPanelHtml(nr, name) {
        return '<div class="bw-vip-header bw-vip-header-inline">' +
            '<h3 class="bw-vip-title">Tank ' + nr + (name ? ' – ' + name : '') + '</h3>' +
            '</div>' +
            '<div class="bw-vip-inline-with-live">' +
            '<div class="bw-vip-inline-settings">' +
            '<div class="bw-tank-gruppen">' +
            '<section class="bw-vip-card">' +
            '<h4 class="bw-vip-card-title">Pumpe</h4>' +
            '<p class="bw-vip-card-note">Der Pegel schaltet die hier gewählten Pumpen. Ausgang und Invertieren stehen in der Pumpensteuerung.</p>' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-tank="PumpeSteuern"><span>Pumpe steuern</span></label>' +
            '</div>' +
            '<div class="bw-vip-parallel-pick" data-bw-tank-pumpen-pick="1" data-bw-tank-for="pumpe">' +
            '<div class="bw-vip-parallel-pick-title">Pumpen aus der Pumpensteuerung</div>' +
            '<div class="bw-vip-parallel-list" data-bw-tank-pumpen-list="1"></div>' +
            '</div>' +
            '<input type="hidden" data-bw-tank="Pumpen" value="">' +
            '</section>' +
            '<section class="bw-vip-card">' +
            '<h4 class="bw-vip-card-title">Pegelsteuerung</h4>' +
            '<p class="bw-vip-card-note" data-bw-tank-note="1">Unterer Wert schaltet die Pumpe ein, oberer Wert schaltet sie aus. Die Werte bleiben gespeichert.</p>' +
            '<div class="bw-vip-fields bw-tank-felder bw-tank-pegel">' +
            '<div class="bw-vip-field bw-tank-quelle"><span class="bw-vip-col-head">Quelle</span>' +
            '<select class="bw-vip-input" data-bw-tank="WasserArt">' +
            '<option value="tank">Wert</option>' +
            '<option value="analog">Schalter</option>' +
            '</select></div>' +
            '<div class="bw-vip-field bw-pump-klein" data-bw-tank-for="tank"><span class="bw-vip-col-head">Unterer Wert</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-tank="WasserUnten" step="0.1" value="20"></div>' +
            '<div class="bw-vip-field bw-pump-klein" data-bw-tank-for="tank"><span class="bw-vip-col-head">Oberer Wert</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-tank="WasserOben" step="0.1" value="90"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Verzögerung Ein</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-tank="WasserVerzoegerung" min="0" step="1" value="0"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Verzögerung Aus</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-tank="WasserVerzoegerungAus" min="0" step="1" value="0"></div>' +
            '</div></section>' +
            '<section class="bw-vip-card">' +
            '<h4 class="bw-vip-card-title">Darstellung</h4>' +
            '<p class="bw-vip-card-note">Aktiv legt die Auswahl einzeln in den Vis-Editor. Danach geht der Haken aus, und es kann etwas anderes gewählt werden.</p>' +
            '<label class="bw-vip-wartung-point bw-tank-darstellung-haken"><input type="checkbox" data-bw-tank="DarstellungAktiv"><span>aktiv</span></label>' +
            '<div data-bw-tank-darstellung="1" hidden>' +
            '<div class="bw-vip-fields bw-tank-felder">' +
            '<div class="bw-vip-field bw-tank-bild"><span class="bw-vip-col-head">Bild</span>' +
            '<div class="bw-vip-oid-wrap">' +
            '<select class="bw-vip-input" data-bw-tank-bild-wahl="1">' +
            '<option value="">Standard</option>' +
            '<option value="eigen">Eigenes Bild</option>' +
            '<option value="wasserstand">Wasserstand</option>' +
            '<option value="pegelanzeige">Pegelanzeige</option>' +
            '</select>' +
            '<img class="bw-tank-bild-mini" data-bw-tank-bild-mini="1" alt="">' +
            '<span class="bw-tank-bild-suche" data-bw-tank-bild-datei-feld="1" hidden>' +
            '<input class="bw-vip-oid" type="text" data-bw-tank-bild-anzeige="1" placeholder="Dateiname">' +
            '<button type="button" class="bw-vip-picker" data-bw-tank-bild-pick="1" title="Bilddatei wählen">…</button>' +
            '</span>' +
            '</div></div>' +
            '<input type="hidden" data-bw-tank="Bild" value="">' +
            '</div></div></section>' +
            '</div></div>' +
            '<aside class="bw-vip-live-aside" data-bw-vip-live-panel="1" aria-label="Aktueller Wasserpegel">' +
            '<div class="bw-vip-col-head bw-vip-live-head">Aktuell&nbsp;<span class="bw-vip-subgroup-meta">(live)</span></div>' +
            '<div class="bw-vip-live-list">' +
            '<div data-bw-tank-live-group="pegel">' +
            '<div class="bw-tank-group-title">Pegel</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="fuell"><span class="bw-vip-live-label">Füllstand</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="bild"><span class="bw-vip-live-label">Bild</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="quelle"><span class="bw-vip-live-label">Quelle</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="unten"><span class="bw-vip-live-label">Unterer Wert</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="oben"><span class="bw-vip-live-label">Oberer Wert</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="verzoegerung-ein"><span class="bw-vip-live-label">Verzögerung Ein</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="verzoegerung-aus"><span class="bw-vip-live-label">Verzögerung Aus</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-tank-live-group="pumpe">' +
            '<div class="bw-tank-group-title">Pumpe</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="pumpen"><span class="bw-vip-live-label">Pumpen</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="zustand"><span class="bw-vip-live-label">Zustand</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div></div></aside>' +
            '</div>' +
            '<div class="bw-vip-actions bw-vip-actions-inline-vergleich">' +
            '<span class="bw-stil-umfang" data-bw-tank-status="1"></span>' +
            '<button type="button" class="bw-vip-apply bw-vip-close" data-bw-tank-save="1">Übernehmen</button>' +
            '</div>';
    }

    function tankZahl(panel, key, ersatz) {
        var el = panel.querySelector('[data-bw-tank="' + key + '"]');
        if (!el || el.value === '') return ersatz;
        var n = Number(String(el.value).replace(',', '.'));
        return Number.isFinite(n) ? n : ersatz;
    }

    function zeigeTankArt(panel) {
        if (!panel) return;
        var sel = panel.querySelector('[data-bw-tank="WasserArt"]');
        var art = sel && sel.value === 'analog' ? 'analog' : 'tank';
        var pumpe = !!(panel.querySelector('[data-bw-tank="PumpeSteuern"]') || {}).checked;
        panel.querySelectorAll('[data-bw-tank-for]').forEach(function (el) {
            var liste = el.getAttribute('data-bw-tank-for').split(/\s+/);
            var sichtbar = liste.indexOf(art) >= 0 || (pumpe && liste.indexOf('pumpe') >= 0);
            el.hidden = !sichtbar;
        });
        var pumpenPick = panel.querySelector('[data-bw-tank-pumpen-pick="1"]');
        if (pumpenPick) {
            if (pumpe) pumpenPick.setAttribute('data-bw-open', '1');
            else pumpenPick.removeAttribute('data-bw-open');
        }
        var pumpenHost = panel.querySelector('[data-bw-tank-pumpen-list="1"]');
        if (pumpe && pumpenHost && !pumpenHost.querySelector('input')) zeichneTankPumpenWahl(panel);
        var note = panel.querySelector('[data-bw-tank-note="1"]');
        if (note) {
            if (art === 'analog') {
                note.textContent = 'Der Schalter schaltet die Pumpe. Verzögerung in Sekunden.';
            } else {
                note.textContent = 'Unterer Wert schaltet die Pumpe ein, oberer Wert schaltet sie aus. Die Werte bleiben gespeichert.';
            }
        }
        zeigeTankBild(panel);
        zeigeTankDarstellung(panel);
    }

    function tankDarstellungAn(panel) {
        var el = panel && panel.querySelector('[data-bw-tank="DarstellungAktiv"]');
        return !!(el && el.checked);
    }

    function zeigeTankDarstellung(panel) {
        if (!panel) return;
        var block = panel.querySelector('[data-bw-tank-darstellung="1"]');
        if (block) block.hidden = !tankDarstellungAn(panel);
    }

    function tankBildDateiname(roh) {
        var name = String(roh || '').trim().split(/[?#]/)[0].split(/[/\\]/).pop();
        if (!name || name === '.' || name === '..' || name.indexOf('..') >= 0) return '';
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) return '';
        return name;
    }

    function tankBildIstDatei(name) {
        return /\.(png|gif|jpe?g|webp|svg)$/i.test(name || '');
    }

    function tankBildArt(roh) {
        var text = String(roh || '').trim();
        if (text.indexOf('/0_userdata.0/') === 0 && tankBildIstDatei(text)) {
            return { art: 'eigen', name: text.split('/').pop(), pfad: text };
        }
        var name = tankBildDateiname(text);
        if (!name || name === 'tank-leer.png' || name === 'tank-leer') return { art: '', name: '' };
        if (name === 'tank-3d' || name === 'tank-3d.png') return { art: 'tank-3d', name: '' };
        if (!tankBildIstDatei(name)) return { art: '', name: '' };
        return { art: 'eigen', name: name, pfad: TANK_BILD_ORDNER + name };
    }

    function tankBildLabel(roh) {
        var art = tankBildArt(roh);
        if (art.art === 'eigen') return art.name;
        return 'Standard';
    }

    function tankMitPegel(panel) {
        var el = panel && panel.querySelector('[data-bw-tank="BildMitPegel"]');
        if (!el) return true;
        if (el.type === 'checkbox') return !!el.checked;
        return el.value !== '0' && el.value !== 'false';
    }

    function zeigeTankBild(panel) {
        if (!panel) return;
        var roh = liesTankBild(panel);
        var art = tankBildArt(roh);
        var eigen = art.art === 'eigen';
        var wahl = panel.querySelector('[data-bw-tank-bild-wahl="1"]');
        var anzeige = panel.querySelector('[data-bw-tank-bild-anzeige="1"]');
        var suche = panel.querySelector('[data-bw-tank-bild-datei-feld="1"]');
        var wert = wahl ? wahl.value : '';
        var sonder = wert === 'wasserstand' || wert === 'pegelanzeige';
        if (wahl && wahl.ownerDocument.activeElement !== wahl && !sonder && (eigen || wert !== 'eigen')) wahl.value = eigen ? 'eigen' : '';
        var zeigeEigen = !!(wahl && wahl.value === 'eigen');
        if (suche) suche.hidden = !zeigeEigen;
        if (anzeige && anzeige.ownerDocument.activeElement !== anzeige) anzeige.value = eigen ? art.name : '';
        zeigeTankBildMini(panel, sonder ? null : (zeigeEigen && eigen ? art : { art: '', name: '' }));
    }

    function tankBildMiniDatei(art) {
        if (!art) return '';
        if (art.art === 'tank-3d') return 'tank-3d-050.png';
        if (art.art === 'eigen' && art.pfad) return art.pfad;
        if (art.art === 'eigen' && art.name) return art.name;
        if (!art.art) return 'tank-leer.png';
        return '';
    }

    function tankBildVisDatei(art) {
        if (art && art.pfad && tankBildIstDatei(art.pfad)) return art.pfad;
        if (art && art.art === 'eigen' && tankBildIstDatei(art.name || '')) return art.name;
        return '';
    }

    function zeigeTankBildMini(panel, art) {
        var mini = panel.querySelector('[data-bw-tank-bild-mini="1"]');
        if (!mini) return;
        var datei = tankBildMiniDatei(art);
        if (!datei) {
            mini.hidden = true;
            mini.removeAttribute('src');
            return;
        }
        var src = datei.charAt(0) === '/'
            ? '/files' + datei.split('/').map(function (teil, idx) { return idx ? encodeURIComponent(teil) : teil; }).join('/')
            : '/files/vis-2.0/smart-watering/vis-bilder/' + encodeURIComponent(datei);
        if (mini.getAttribute('src') !== src) mini.src = src;
        mini.hidden = false;
        mini.title = datei;
        mini.alt = datei;
    }

    function tankBildWertAusText(text) {
        var name = tankBildDateiname(text);
        if (!name || name === 'tank-leer.png' || name === 'tank-leer') return '';
        if (name === 'tank-3d' || name === 'tank-3d.png') return '';
        return name;
    }

    function visTextEntschluesseln(text) {
        var roh = String(text || '').replace(/^\uFEFF/, '').trim();
        if (!roh) return '';
        if (roh.charAt(0) === '{' || roh.charAt(0) === '[') return roh;
        try {
            var dec = decodeURIComponent(roh);
            if (dec.charAt(0) === '{' || dec.charAt(0) === '[') return dec;
        } catch (eUri) {}
        try {
            var bin = atob(roh.replace(/\s/g, ''));
            var aus = bin;
            try { aus = decodeURIComponent(bin); } catch (ePct) {}
            if (aus.charAt(0) === '{' || aus.charAt(0) === '[') return aus;
        } catch (eB64) {}
        return roh;
    }

    function visDateiText(data) {
        if (data == null) return '';
        if (typeof data === 'string') return visTextEntschluesseln(data);
        if (data.file != null) return visDateiText(data.file);
        if (typeof TextDecoder !== 'undefined') {
            try { return visTextEntschluesseln(new TextDecoder('utf-8').decode(data)); } catch (eDec) {}
        }
        return '';
    }

    function visRohSocket(socket) {
        if (!socket) return null;
        if (typeof socket.emit === 'function') return socket;
        if (socket._socket && typeof socket._socket.emit === 'function') return socket._socket;
        if (socket.socket && typeof socket.socket.emit === 'function') return socket.socket;
        return null;
    }

    function visWidgetZahl(text) {
        try {
            var projekt = JSON.parse(text);
            var seite = projekt['Bewässerung_fertig'];
            return seite && seite.widgets ? Object.keys(seite.widgets).length : 0;
        } catch (eZahl) {
            return 0;
        }
    }

    function visDateiLesen(socket, done) {
        var id = 'vis-2.0';
        var pfad = 'smart-watering/vis-views.json';
        function ueberPromise(fertig) {
            if (!socket || typeof socket.readFile !== 'function') {
                fertig('', '');
                return;
            }
            try {
                var gelesen = socket.readFile(id, pfad);
                if (!gelesen || typeof gelesen.then !== 'function') {
                    fertig('', '');
                    return;
                }
                gelesen.then(function (data) { fertig('', visDateiText(data)); }).catch(function () { fertig('', ''); });
            } catch (eRead) {
                fertig('', '');
            }
        }
        function ueberSocket(fertig) {
            var roh = visRohSocket(socket);
            if (!roh) {
                fertig('', '');
                return;
            }
            roh.emit('readFile', id, pfad, function (err, data) {
                fertig(err ? String(err) : '', err ? '' : visDateiText(data));
            });
        }
        function ueberWeb(fertig) {
            var url = location.protocol + '//' + location.hostname + ':8082/vis-2.0/smart-watering/vis-views.json?t=' + Date.now();
            try {
                fetch(url, { cache: 'no-store' }).then(function (res) {
                    return res.ok ? res.text() : '';
                }).then(function (text) { fertig(visTextEntschluesseln(text || '')); }).catch(function () { fertig(''); });
            } catch (eWeb) {
                fertig('');
            }
        }
        ueberPromise(function (errA, textA) {
            ueberSocket(function (errB, textB) {
                ueberWeb(function (textC) {
                    var best = textA;
                    if (visWidgetZahl(textB) > visWidgetZahl(best)) best = textB;
                    if (visWidgetZahl(textC) > visWidgetZahl(best)) best = textC;
                    if (best) {
                        done(null, best);
                        return;
                    }
                    done(errA || errB || 'Vis-Datei nicht lesbar');
                });
            });
        });
    }

    function visDateiSchreiben(socket, text, done) {
        var id = 'vis-2.0';
        var pfad = 'smart-watering/vis-views.json';
        var payload = text;
        if (typeof TextEncoder !== 'undefined') {
            try { payload = new TextEncoder().encode(text); } catch (eEnc) {}
        }
        if (socket && typeof socket.writeFile64 === 'function') {
            try {
                var geschrieben = socket.writeFile64(id, pfad, payload);
                if (geschrieben && typeof geschrieben.then === 'function') {
                    geschrieben.then(function () { done(null); }).catch(function (err) {
                        done(err && err.message ? err.message : String(err));
                    });
                    return;
                }
            } catch (eWrite) {}
        }
        var roh = visRohSocket(socket);
        if (roh) {
            roh.emit('writeFile', id, pfad, payload, function (err) {
                done(err ? String(err) : null);
            });
            return;
        }
        done('Vis-Datei nicht schreibbar');
    }

    function tankPegelOid(nr) {
        return 'smart-watering.0.waterTankControl.Tank' + nr + '.displays.level';
    }

    function tankFuellOid(nr, oid) {
        oid = String(oid || '').trim();
        if (oid && oid !== 'nothing_selected') return oid;
        return tankPegelOid(nr);
    }

    function tankPegelStil(bildStil, z) {
        var left = parseFloat(bildStil && bildStil.left);
        var top = parseFloat(bildStil && bildStil.top);
        var width = parseFloat(bildStil && bildStil.width);
        var height = parseFloat(bildStil && bildStil.height);
        if (!isFinite(left)) left = 500;
        if (!isFinite(top)) top = 180;
        if (!isFinite(width)) width = 260;
        if (!isFinite(height)) height = 300;
        var pw = 110;
        var ph = 42;
        return {
            left: Math.round(left + width + 64) + 'px',
            top: Math.round(top) + 'px',
            width: pw + 'px',
            height: ph + 'px',
            'line-height': ph + 'px',
            'font-weight': 'bolder',
            'font-size': '28px',
            color: '#1a1405',
            'text-align': 'center',
            'z-index': '22',
            background: 'rgba(255,255,255,0.92)',
            'border-radius': '8px',
            bindings: []
        };
    }

    function tankPegelWidget(nr, stil, oid) {
        return {
            tpl: 'tplValueFloat',
            widgetSet: 'basic',
            data: {
                oid: tankFuellOid(nr, oid),
                g_fixed: false,
                g_css_font_text: true,
                g_css_background: false,
                g_css_shadow_padding: false,
                g_css_border: false,
                g_gestures: false,
                g_signals: false,
                g_last_change: false,
                is_comma: false,
                factor: '1',
                name: 'Tank ' + nr + ' Pegelanzeige',
                html_append_singular: '%',
                html_append_plural: '%',
                digits: '0',
                html_prepend: '',
                bwTankPegel: String(nr),
                locked: false,
                bindings: []
            },
            style: stil
        };
    }

    function setzeTankPegelWidget(widgets, nr, bildStil, hoechstes, oid, mitPegel) {
        var treffer = '';
        Object.keys(widgets).forEach(function (id) {
            var widget = widgets[id] || {};
            if (widget.data && String(widget.data.bwTankPegel) === String(nr)) treffer = id;
        });
        if (!mitPegel) {
            if (treffer) delete widgets[treffer];
            return;
        }
        var stil = tankPegelStil(bildStil, Math.max(hoechstes, 520));
        if (treffer) {
            var ziel = widgets[treffer];
            ziel.tpl = 'tplValueFloat';
            ziel.widgetSet = 'basic';
            ziel.data = ziel.data || {};
            ziel.data.oid = tankFuellOid(nr, oid || ziel.data.oid);
            ziel.data.name = 'Tank ' + nr + ' Pegelanzeige';
            ziel.data.bwTankPegel = String(nr);
            ziel.data.html_append_singular = '%';
            ziel.data.html_append_plural = '%';
            ziel.data.digits = '0';
            ziel.data.factor = '1';
            ziel.data.locked = false;
            if (!ziel.style) ziel.style = stil;
            ziel.style['z-index'] = '22';
            return;
        }
        var nummer = 3000;
        Object.keys(widgets).forEach(function (id) {
            var n = parseInt(String(id).replace(/\D/g, ''), 10);
            if (n > nummer) nummer = n;
        });
        widgets['w' + String(nummer + 1).padStart(6, '0')] = tankPegelWidget(nr, stil, oid);
    }

    function tankBildDaten(nr, datei, mitPegel, bisher, behalteQuelle) {
        var src = behalteQuelle && bisher && bisher.src_0
            ? bisher.src_0
            : (String(datei || '').charAt(0) === '/' ? datei : '/vis-2.0/smart-watering/vis-bilder/' + datei);
        var count = 1;
        var daten = {
            oid: 'nothing_selected',
            count: count,
            stretch: bisher && bisher.stretch != null ? bisher.stretch : true,
            refreshInterval: 0,
            'g_common': true,
            name: 'Tank ' + nr,
            bwTankBild: String(nr),
            locked: false,
            bindings: []
        };
        var i;
        for (i = 0; i < count; i += 1) {
            daten['g_images-' + i] = true;
            if (i === 0) daten.src_0 = src;
            else if (bisher && bisher['src_' + i]) daten['src_' + i] = bisher['src_' + i];
        }
        if (mitPegel && bisher) {
            for (i = 1; i < 10; i += 1) {
                if (bisher['src_' + i]) daten['src_' + i] = bisher['src_' + i];
            }
        }
        return daten;
    }

    function tankBildWidget(nr, datei, stil, mitPegel) {
        stil.background = 'transparent';
        stil['background-color'] = 'transparent';
        return {
            tpl: 'tplStatefulImage8',
            widgetSet: 'basic',
            data: tankBildDaten(nr, datei, mitPegel),
            style: stil
        };
    }

    function tankWasserStil(bildStil, z) {
        var left = parseFloat(bildStil && bildStil.left);
        var top = parseFloat(bildStil && bildStil.top);
        var width = parseFloat(bildStil && bildStil.width);
        var height = parseFloat(bildStil && bildStil.height);
        if (!isFinite(left)) left = 500;
        if (!isFinite(top)) top = 180;
        if (!isFinite(width)) width = 260;
        if (!isFinite(height)) height = 300;
        return {
            left: Math.round(left + width + 16) + 'px',
            top: Math.round(top) + 'px',
            width: '72px',
            height: Math.max(120, Math.round(height || 220)) + 'px',
            'z-index': '21',
            background: 'transparent',
            'background-color': 'transparent',
            bindings: []
        };
    }

    function tankWasserWidget(nr, stil, oid) {
        return {
            tpl: 'tplValueFloatBar',
            widgetSet: 'basic',
            data: {
                oid: tankFuellOid(nr, oid),
                min: 0,
                max: 100,
                orientation: 'vertical',
                color: '#4c9bae',
                reverse: true,
                mui: false,
                border: '0px solid transparent',
                name: 'Tank ' + nr + ' Wasserstand',
                bwTankWasser: String(nr),
                locked: false,
                bindings: []
            },
            style: stil
        };
    }

    function setzeTankWasserWidget(widgets, nr, bildStil, hoechstes, mitPegel, oid) {
        var treffer = '';
        Object.keys(widgets).forEach(function (id) {
            var widget = widgets[id] || {};
            if (widget.data && String(widget.data.bwTankWasser) === String(nr)) treffer = id;
        });
        if (!mitPegel) {
            if (treffer) delete widgets[treffer];
            return;
        }
        var stil = tankWasserStil(bildStil, Math.max(hoechstes, 510));
        if (treffer) {
            var ziel = widgets[treffer];
            var farbe = (ziel.data && ziel.data.color) || '#4c9bae';
            var bisherOid = ziel.data && ziel.data.oid;
            ziel.tpl = 'tplValueFloatBar';
            ziel.widgetSet = 'basic';
            ziel.data = tankWasserWidget(nr, stil, oid || bisherOid).data;
            ziel.data.color = farbe;
            if (!ziel.style) ziel.style = stil;
            else {
                var breite = parseFloat(ziel.style.width);
                if (!isFinite(breite) || breite < 72) ziel.style.width = '72px';
            }
            ziel.style['z-index'] = '21';
            return;
        }
        var nummer = 3000;
        Object.keys(widgets).forEach(function (id) {
            var n = parseInt(String(id).replace(/\D/g, ''), 10);
            if (n > nummer) nummer = n;
        });
        widgets['w' + String(nummer + 1).padStart(6, '0')] = tankWasserWidget(nr, stil, oid);
    }

    function legeTankBildInVis(socket, nr, datei, modus, fuellOid, done, behalteQuelle) {
        if (typeof fuellOid === 'function') {
            done = fuellOid;
            fuellOid = '';
        }
        if (modus !== 'wasserstand' && modus !== 'pegelanzeige') modus = 'bild';
        if (!socket || (modus === 'bild' && !datei)) {
            if (done) done(null);
            return;
        }
        visDateiLesen(socket, function (leseErr, text) {
            if (leseErr || !text) {
                if (done) done(leseErr || 'Vis-Ansicht fehlt');
                return;
            }
            var projekt;
            try { projekt = JSON.parse(text); } catch (eJson) {
                if (done) done('Vis-Ansicht unlesbar');
                return;
            }
            var seite = projekt['Bewässerung_fertig'];
            if (!seite || !seite.widgets || !Object.keys(seite.widgets).length) {
                if (done) done('Seite Bewässerung_fertig fehlt');
                return;
            }
            var widgets = seite.widgets;
            var treffer = '';
            var hoechstes = 200;
            Object.keys(widgets).forEach(function (id) {
                var widget = widgets[id] || {};
                var z = parseInt((widget.style && widget.style['z-index']) || '0', 10);
                if (z > hoechstes) hoechstes = z;
                if (widget.data && String(widget.data.bwTankBild) === String(nr)) treffer = id;
            });
            var ziel = treffer ? widgets[treffer] : null;
            if (modus === 'bild' && ziel) {
                var bisherStil = ziel.style || {};
                var bisherDaten = ziel.data || {};
                ziel.tpl = 'tplStatefulImage8';
                ziel.widgetSet = 'basic';
                ziel.data = tankBildDaten(nr, datei, false, bisherDaten, behalteQuelle);
                ziel.style = bisherStil;
                ziel.style['z-index'] = '20';
                if (!ziel.style.width) ziel.style.width = '260px';
                if (!ziel.style.height) ziel.style.height = '300px';
                ziel.style.background = 'transparent';
                ziel.style['background-color'] = 'transparent';
            } else if (modus === 'bild') {
                var nummer = 3000;
                Object.keys(widgets).forEach(function (id) {
                    var n = parseInt(String(id).replace(/\D/g, ''), 10);
                    if (n > nummer) nummer = n;
                });
                var breite = 180;
                var hoehe = 240;
                widgets['w' + String(nummer + 1).padStart(6, '0')] = tankBildWidget(nr, datei, {
                    left: (24 + (Number(nr) - 1) * (breite + 20)) + 'px',
                    top: (800 - hoehe - 16) + 'px',
                    width: breite + 'px',
                    height: hoehe + 'px',
                    'z-index': '20',
                    background: 'transparent',
                    bindings: []
                }, false);
            }
            var bildWidget = null;
            Object.keys(widgets).forEach(function (id) {
                var widget = widgets[id] || {};
                if (widget.data && String(widget.data.bwTankBild) === String(nr)) bildWidget = widget;
            });
            var bildStil = bildWidget && bildWidget.style;
            if (modus === 'wasserstand') {
                setzeTankWasserWidget(widgets, nr, bildStil, hoechstes + 10, true, fuellOid);
            } else if (modus === 'pegelanzeige') {
                setzeTankPegelWidget(widgets, nr, bildStil, hoechstes + 20, fuellOid, true);
            }
            visDateiSchreiben(socket, JSON.stringify(projekt), done);
        });
    }

    function merkeTankBildFuerVis(panel, art, erzwingen, done) {
        if (typeof art === 'boolean') {
            done = erzwingen;
            erzwingen = art;
            art = null;
        }
        if (typeof erzwingen === 'function') {
            done = erzwingen;
            erzwingen = false;
        }
        if (!panel || !panel._bwTankSocket || !panel._bwTankBereit) {
            if (done) done(null);
            return;
        }
        var wahl = tankBildWahl(panel);
        var modus = wahl === 'wasserstand' || wahl === 'pegelanzeige' ? wahl : 'bild';
        var eigeneDatei = tankBildVisDatei(art || tankBildArt(liesTankBild(panel)));
        var standard = modus === 'bild' && wahl !== 'eigen';
        var datei = modus === 'bild' ? (standard ? 'tank-leer.png' : (eigeneDatei || tankDarstellungDatei(panel, !!erzwingen))) : modus;
        var behalteQuelle = false;
        var fuell = tankZeilenOid(panel);
        var lauf = datei + '|' + modus + '|' + fuell;
        if ((modus === 'bild' && !datei) || (!erzwingen && panel._bwTankVisLaeuft === lauf)) {
            if (done) done(null);
            return;
        }
        if (!erzwingen && panel._bwTankVisBild === datei && panel._bwTankVisModus === modus && panel._bwTankVisOid === fuell) {
            if (done) done(null);
            return;
        }
        panel._bwTankVisGen = (panel._bwTankVisGen || 0) + 1;
        var gen = panel._bwTankVisGen;
        panel._bwTankVisLaeuft = lauf;
        legeTankBildInVis(panel._bwTankSocket, panel._bwTankNr, datei, modus, fuell, function (err) {
            if (panel._bwTankVisGen !== gen) {
                if (done) done(null);
                return;
            }
            panel._bwTankVisLaeuft = '';
            if (!err) {
                panel._bwTankVisBild = datei;
                panel._bwTankVisModus = modus;
                panel._bwTankVisOid = fuell;
            }
            var status = panel.querySelector('[data-bw-tank-status="1"]');
            if (status) {
                status.textContent = err
                    ? ('Vis: ' + err)
                    : (modus === 'wasserstand' ? 'Wasserstand in der Vis' : (modus === 'pegelanzeige' ? 'Pegelanzeige in der Vis' : ('Bild in der Vis: ' + datei)));
            }
            if (done) done(err || null);
        }, behalteQuelle);
    }

    function setzeTankBild(panel, roh) {
        var art = tankBildArt(roh);
        if (art.art === 'tank-3d') art = { art: '', name: '' };
        var el = panel.querySelector('[data-bw-tank="Bild"]');
        if (el) el.value = art.art === 'eigen' ? (art.pfad && art.pfad.indexOf('/0_userdata.0/') === 0 ? art.pfad : art.name) : '';
        var anzeige = panel.querySelector('[data-bw-tank-bild-anzeige="1"]');
        if (anzeige) anzeige.value = art.art === 'eigen' ? art.name : '';
        zeigeTankBild(panel);
    }

    function liesTankBild(panel) {
        var el = panel.querySelector('[data-bw-tank="Bild"]');
        return el ? String(el.value || '').trim() : '';
    }

    function tankBildWahl(panel) {
        var wahl = panel && panel.querySelector('[data-bw-tank-bild-wahl="1"]');
        return wahl ? wahl.value : '';
    }

    function tankBildText(panel) {
        var wert = tankBildWahl(panel);
        if (wert === 'wasserstand') return 'Wasserstand';
        if (wert === 'pegelanzeige') return 'Pegelanzeige';
        return tankBildLabel(liesTankBild(panel));
    }

    function syncTankBildFeld(panel) {
        var wahl = panel.querySelector('[data-bw-tank-bild-wahl="1"]');
        var el = panel.querySelector('[data-bw-tank="Bild"]');
        var anzeige = panel.querySelector('[data-bw-tank-bild-anzeige="1"]');
        if (!el || !wahl) return;
        if (wahl.value === 'wasserstand' || wahl.value === 'pegelanzeige') return;
        if (wahl.value !== 'eigen') {
            el.value = '';
            return;
        }
        if (anzeige) {
            var text = String(anzeige.value || '').trim();
            var gespeichert = String(el.value || '');
            if (text.indexOf('/') >= 0) el.value = tankBildWertAusText(text) || gespeichert;
            else if (gespeichert.split('/').pop() === tankBildDateiname(text) && gespeichert.charAt(0) === '/') el.value = gespeichert;
            else el.value = tankBildWertAusText(text);
        }
    }

    function tankDarstellungDatei(panel, erzwingen) {
        var eigen = tankBildVisDatei(tankBildArt(liesTankBild(panel)));
        if (eigen) return eigen;
        var wahl = panel.querySelector('[data-bw-tank-bild-wahl="1"]');
        if (wahl && wahl.value === 'eigen') return '';
        return erzwingen ? 'tank-leer.png' : '';
    }

    var bwTankDateiDialog = null;
    var TANK_BILD_ORDNER = '/vis-2.0/smart-watering/vis-bilder/';

    function ladeTankDateiDialog(panel, done) {
        if (bwTankDateiDialog) {
            done(null, bwTankDateiDialog);
            return;
        }
        var topWin = getTopWin(panel && panel.ownerDocument);
        var fed = topWin && topWin.__FEDERATION__;
        var share = fed && fed.__SHARE__ && fed.__SHARE__.iobroker_admin && fed.__SHARE__.iobroker_admin.default;
        if (!share) {
            done('Dateiauswahl nicht verfügbar');
            return;
        }
        function take(name) {
            var entry = share[name];
            if (!entry) {
                return Promise.reject(new Error(name));
            }
            var ver = Object.keys(entry)[0];
            var slot = entry[ver];
            return Promise.resolve(slot.get ? slot.get() : slot.lib).then(function (mod) {
                if (typeof mod === 'function') {
                    mod = mod();
                }
                return mod;
            });
        }
        Promise.all([take('react'), take('react-dom/client'), take('@iobroker/gui-components')]).then(function (mods) {
            var React = mods[0];
            var ReactDOM = mods[1];
            var gui = mods[2];
            if (!React || typeof React.createElement !== 'function' || !ReactDOM || typeof ReactDOM.createRoot !== 'function' || !gui || !gui.SelectFile) {
                done('Dateiauswahl nicht verfügbar');
                return;
            }
            bwTankDateiDialog = {
                React: React,
                createRoot: ReactDOM.createRoot,
                SelectFile: gui.SelectFile
            };
            done(null, bwTankDateiDialog);
        }).catch(function (err) {
            done(err && err.message ? err.message : String(err));
        });
    }

    function leseAdminTheme(doc) {
        var start = doc && doc.querySelector ? doc.querySelector('button') : null;
        if (!start) {
            return null;
        }
        var key = '';
        var keys = Object.keys(start);
        var i;
        for (i = 0; i < keys.length; i += 1) {
            if (keys[i].indexOf('reactFiber') >= 0) {
                key = keys[i];
                break;
            }
        }
        var fiber = key ? start[key] : null;
        var n = 0;
        while (fiber && n < 80) {
            var ctx = fiber.dependencies && fiber.dependencies.firstContext;
            while (ctx) {
                if (ctx.memoizedValue && ctx.memoizedValue.palette) {
                    return ctx.memoizedValue;
                }
                ctx = ctx.next;
            }
            fiber = fiber.return;
            n += 1;
        }
        return null;
    }

    function tankBildAuswahlPfad(roh) {
        var text = String(roh || '').trim();
        if (text.indexOf('/0_userdata.0/') === 0) return text;
        var name = tankBildDateiname(text);
        if (!name) return '';
        return TANK_BILD_ORDNER + name;
    }

    function tankBildAusOrdner(norm) {
        var text = String(norm || '').trim();
        if (text && text.charAt(0) !== '/') text = '/' + text;
        if (!tankBildIstDatei(text)) return '';
        if (text.indexOf('/0_userdata.0/') === 0 || text.indexOf(TANK_BILD_ORDNER) === 0) return text;
        return '';
    }

    function tankDateiBytes(data) {
        if (data == null) return null;
        if (typeof Uint8Array !== 'undefined' && data instanceof Uint8Array) return data;
        if (data.file != null) return tankDateiBytes(data.file);
        if (typeof data === 'string') {
            var bytes = new Uint8Array(data.length);
            var i;
            for (i = 0; i < data.length; i += 1) bytes[i] = data.charCodeAt(i) & 255;
            return bytes;
        }
        if (data.buffer && data.byteLength != null) {
            try { return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength); } catch (eBuf) {}
        }
        return null;
    }

    function uebernimmTankBildDatei(socket, pfad, done) {
        var name = tankBildDateiname(pfad);
        if (!name || pfad.indexOf('/0_userdata.0/') !== 0) {
            done(null, name);
            return;
        }
        if (!socket || typeof socket.readFile !== 'function' || typeof socket.writeFile64 !== 'function') {
            done('Bild aus Benutzerdaten nicht lesbar');
            return;
        }
        var rel = pfad.slice('/0_userdata.0/'.length);
        var lesen = socket.readFile('0_userdata.0', rel);
        function fertig(err, data) {
            var bytes = tankDateiBytes(data);
            if (err || !bytes || !bytes.length) {
                done(err || 'Bild aus Benutzerdaten nicht lesbar');
                return;
            }
            var schreiben = socket.writeFile64('vis-2.0', 'smart-watering/vis-bilder/' + name, bytes);
            if (schreiben && typeof schreiben.then === 'function') {
                schreiben.then(function () { done(null, name); }).catch(function (e) {
                    done(e && e.message ? e.message : String(e));
                });
                return;
            }
            done(null, name);
        }
        if (lesen && typeof lesen.then === 'function') {
            lesen.then(function (data) { fertig(null, data); }).catch(function (e) {
                fertig(e && e.message ? e.message : String(e));
            });
            return;
        }
        fertig('Bild aus Benutzerdaten nicht lesbar');
    }

    function openTankBildDialog(panel, fertig) {
        var gemeldet = false;
        function ende(ok) {
            if (gemeldet) return;
            gemeldet = true;
            if (typeof fertig === 'function') fertig(!!ok);
        }
        var pickerDoc = resolvePickerDocument(panel.ownerDocument);
        if (!pickerDoc || !pickerDoc.body) {
            ende(false);
            return;
        }
        if (pickerDoc.getElementById('bw-tank-bild-file')) {
            ende(false);
            return;
        }
        var status = panel.querySelector('[data-bw-tank-status="1"]');
        ladeTankDateiDialog(panel, function (err, api) {
            if (!panel.isConnected) {
                ende(false);
                return;
            }
            if (err || !api) {
                if (status) {
                    status.textContent = err || 'Dateiauswahl nicht verfügbar';
                }
                ende(false);
                return;
            }
            var socket = panel._bwTankSocket || findAdminSocket(panel.ownerDocument);
            if (!socket) {
                if (status) {
                    status.textContent = 'Keine Admin-Verbindung';
                }
                ende(false);
                return;
            }
            var host = pickerDoc.createElement('div');
            host.id = 'bw-tank-bild-file';
            pickerDoc.body.appendChild(host);
            var root = api.createRoot(host);
            var theme = leseAdminTheme(pickerDoc);
            var geschlossen = false;
            var uebernommen = false;
            function schliesse() {
                if (geschlossen) {
                    return;
                }
                geschlossen = true;
                try {
                    root.unmount();
                } catch (eUn) {}
                if (host.parentNode) {
                    host.parentNode.removeChild(host);
                }
            }
            root.render(api.React.createElement(api.SelectFile, {
                socket: socket,
                imagePrefix: '/files/',
                selected: tankBildAuswahlPfad(liesTankBild(panel)) || TANK_BILD_ORDNER,
                zIndex: 300000,
                theme: theme || undefined,
                themeType: theme && theme.palette ? theme.palette.mode : undefined,
                allowUpload: true,
                allowCreateFolder: true,
                allowDelete: true,
                onOk: function (val) {
                    var roh = Array.isArray(val) ? val[0] : val;
                    var norm = String(roh || '').trim();
                    if (norm && norm.charAt(0) !== '/') {
                        norm = '/' + norm;
                    }
                    var pfad = tankBildAusOrdner(norm);
                    if (!pfad) {
                        if (status) {
                            status.textContent = 'Bitte eine Bilddatei aus Benutzerdaten oder vis-bilder wählen';
                        }
                        return;
                    }
                    uebernimmTankBildDatei(socket, pfad, function (kopierErr, name) {
                        if (kopierErr || !name) {
                            if (status) status.textContent = kopierErr || 'Bild nicht übernommen';
                            return;
                        }
                        setzeTankBild(panel, name);
                        aktualisiereTankAktuell(panel);
                        planeTankSpeichern(panel);
                        uebernommen = true;
                    });
                },
                onClose: function () {
                    schliesse();
                    ende(uebernommen);
                }
            }));
        });
    }

    function tankSchalterAn(val) {
        if (val === true || val === 1 || val === '1' || val === 'true' || val === 'on' || val === 'Ein') return true;
        if (val === false || val === 0 || val === '0' || val === 'false' || val === 'off' || val === 'Aus') return false;
        return null;
    }

    function tankSollEin(stand, unten, oben, ausgangAn, invert) {
        if (!Number.isFinite(stand)) return null;
        if (stand <= unten) return true;
        if (stand >= oben) return false;
        if (ausgangAn == null) return null;
        return invert ? !ausgangAn : !!ausgangAn;
    }

    function tankGewaehltePumpen(panel) {
        var nums = parseParallelAuswahl((panel.querySelector('[data-bw-tank="Pumpen"]') || {}).value);
        var liste = panel._bwTankPumpenListe || [];
        var gesetzt = {};
        nums.forEach(function (n) { gesetzt[n] = true; });
        return liste.filter(function (k) { return !!gesetzt[k.nr]; });
    }

    function ladeTankPumpenListe(panel, done) {
        var socket = panel && panel._bwTankSocket;
        if (!socket) {
            done([]);
            return;
        }
        if (panel._bwTankPumpenListe) {
            done(panel._bwTankPumpenListe);
            return;
        }
        loadAdapterNative(socket, function (err, native) {
            var events = (!err && native && native.pumpEvents) || [];
            var liste = [];
            var left = events.length;
            if (!left) {
                panel._bwTankPumpenListe = liste;
                done(liste);
                return;
            }
            events.forEach(function (zeile, idx) {
                var nr = idx + 1;
                var eintrag = {
                    nr: nr,
                    name: String((zeile && zeile.sprinkleName) || '').trim() || ('Pumpe' + nr),
                    ausgang: String((zeile && zeile.name) || '').trim(),
                    invertieren: false
                };
                liste.push(eintrag);
                var offen = 3;
                function fertig() {
                    offen -= 1;
                    if (offen > 0) return;
                    left -= 1;
                    if (left <= 0) {
                        panel._bwTankPumpenListe = liste;
                        done(liste);
                    }
                }
                getStateViaAdmin(socket, pumpFeldId(nr, 'Name'), function (nameErr, nameState) {
                    if (!nameErr && nameState && String(nameState.val || '').trim()) eintrag.name = String(nameState.val).trim();
                    fertig();
                });
                getStateViaAdmin(socket, pumpFeldId(nr, 'Ausgang'), function (ausErr, ausState) {
                    if (!ausErr && ausState && String(ausState.val || '').trim()) eintrag.ausgang = String(ausState.val).trim();
                    fertig();
                });
                getStateViaAdmin(socket, pumpFeldId(nr, 'Invertieren'), function (invErr, invState) {
                    eintrag.invertieren = !invErr && invState && (invState.val === true || invState.val === 'true' || invState.val === 1);
                    fertig();
                });
            });
        });
    }

    function zeichneTankPumpenWahl(panel) {
        var host = panel.querySelector('[data-bw-tank-pumpen-list="1"]');
        if (!host) return;
        var gewaehlt = {};
        parseParallelAuswahl((panel.querySelector('[data-bw-tank="Pumpen"]') || {}).value).forEach(function (n) {
            gewaehlt[n] = true;
        });
        ladeTankPumpenListe(panel, function (liste) {
            if (!host.isConnected) return;
            host.innerHTML = '';
            if (!liste.length) {
                host.textContent = 'Keine Pumpen in der Pumpensteuerung.';
                return;
            }
            liste.forEach(function (k) {
                var label = panel.ownerDocument.createElement('label');
                label.className = 'bw-vip-parallel-item';
                var input = panel.ownerDocument.createElement('input');
                input.type = 'checkbox';
                input.checked = !!gewaehlt[k.nr];
                input.setAttribute('data-bw-tank-pumpe-nr', String(k.nr));
                var span = panel.ownerDocument.createElement('span');
                var kurz = k.ausgang ? (k.ausgang.split('.').pop() || k.ausgang) : 'ohne Ausgang';
                span.textContent = k.name + ' · ' + kurz;
                label.appendChild(input);
                label.appendChild(span);
                host.appendChild(label);
            });
            if (liste.length) aktualisiereTankAktuell(panel);
        });
    }

    function merkeTankPumpenWahl(panel) {
        var host = panel.querySelector('[data-bw-tank-pumpen-list="1"]');
        var feld = panel.querySelector('[data-bw-tank="Pumpen"]');
        if (!host || !feld) return;
        var nums = [];
        host.querySelectorAll('input[data-bw-tank-pumpe-nr]').forEach(function (inp) {
            if (!inp.checked) return;
            var n = parseInt(inp.getAttribute('data-bw-tank-pumpe-nr'), 10) || 0;
            if (n > 0) nums.push(n);
        });
        feld.value = formatParallelAuswahl(nums);
    }

    function zeigeTankZustand(panel) {
        var el = panel.querySelector('[data-bw-live-key="zustand"] [data-bw-live-val]');
        var row = panel.querySelector('[data-bw-live-key="zustand"]');
        if (!el || !row) return;
        var pumpeAn = !!(panel.querySelector('[data-bw-tank="PumpeSteuern"]') || {}).checked;
        var gewaehlt = tankGewaehltePumpen(panel);
        var ausgang = gewaehlt.length ? String(gewaehlt[0].ausgang || '').trim() : '';
        row.hidden = !pumpeAn;
        el.classList.remove('bw-live-on', 'bw-live-off');
        if (!pumpeAn || !gewaehlt.length) {
            el.textContent = '—';
            return;
        }
        var analog = (panel.querySelector('[data-bw-tank="WasserArt"]') || {}).value === 'analog';
        var invert = !!gewaehlt[0].invertieren;
        var soll = analog
            ? panel._bwTankSchalter
            : tankSollEin(panel._bwTankStand, tankZahl(panel, 'WasserUnten', 20), tankZahl(panel, 'WasserOben', 90), ausgang ? panel._bwTankAusgangAn : null, invert);
        if (soll == null) {
            el.textContent = '—';
            return;
        }
        el.textContent = soll ? 'Ein' : 'Aus';
        el.classList.add(soll ? 'bw-live-on' : 'bw-live-off');
    }

    function tankLiveZeile(panel, key, text, sichtbar) {
        var row = panel.querySelector('[data-bw-live-key="' + key + '"]');
        if (!row) return;
        row.hidden = !sichtbar;
        var el = row.querySelector('[data-bw-live-val]');
        if (el && text != null) el.textContent = text;
    }

    function tankZeilenOid(panel) {
        var row = panel && panel._bwTankRow;
        var table = panel && panel._bwTankTable;
        var live = '';
        if (row && table) {
            var cell = getObjectIdCell(row, table);
            live = cell ? String(getObjectIdCellValue(cell) || '').trim() : '';
        }
        if (live) {
            panel._bwTankZeilenOid = live;
            return live;
        }
        return String(panel && panel._bwTankZeilenOid || '').trim();
    }

    function aktualisiereTankAktuell(panel) {
        if (!panel) return;
        zeigeTankArt(panel);
        var analog = (panel.querySelector('[data-bw-tank="WasserArt"]') || {}).value === 'analog';
        var oid = tankZeilenOid(panel);
        var teile = oid ? oid.split('.') : [];
        var pumpeAn = !!(panel.querySelector('[data-bw-tank="PumpeSteuern"]') || {}).checked;
        var gewaehlt = tankGewaehltePumpen(panel);
        var ausgang = gewaehlt.length ? String(gewaehlt[0].ausgang || '').trim() : '';
        var pumpenText = gewaehlt.length
            ? gewaehlt.map(function (k) { return k.name; }).join(', ')
            : '—';
        tankLiveZeile(panel, 'quelle', analog ? 'Schalter' : 'Wert', true);
        tankLiveZeile(panel, 'bild', tankBildText(panel), tankDarstellungAn(panel));
        tankLiveZeile(panel, 'unten', String(tankZahl(panel, 'WasserUnten', 20)), !analog);
        tankLiveZeile(panel, 'oben', String(tankZahl(panel, 'WasserOben', 90)), !analog);
        tankLiveZeile(panel, 'verzoegerung-ein', String(tankZahl(panel, 'WasserVerzoegerung', 0)) + ' s', true);
        tankLiveZeile(panel, 'verzoegerung-aus', String(tankZahl(panel, 'WasserVerzoegerungAus', 0)) + ' s', true);
        var pumpeGruppe = panel.querySelector('[data-bw-tank-live-group="pumpe"]');
        if (pumpeGruppe) pumpeGruppe.hidden = !pumpeAn;
        tankLiveZeile(panel, 'pumpen', pumpenText, pumpeAn);
        if (panel._bwTankStandOid !== oid) {
            panel._bwTankStandOid = oid;
            panel._bwTankStand = NaN;
            panel._bwTankSchalter = null;
        }
        if (panel._bwTankAusgangOid !== ausgang) {
            panel._bwTankAusgangOid = ausgang;
            panel._bwTankAusgangAn = null;
        }
        zeigeTankZustand(panel);
        var ziel = panel.querySelector('[data-bw-live-key="fuell"] [data-bw-live-val]');
        if (ziel) {
            if (!oid || !panel._bwTankSocket) ziel.textContent = teile.length ? teile[teile.length - 1] : '—';
            else {
                getStateViaAdmin(panel._bwTankSocket, oid, function (err, state) {
                    if (!ziel.isConnected) return;
                    var jetzt = tankZeilenOid(panel);
                    if (jetzt !== oid) return;
                    if (err || !state || state.val == null || state.val === '') {
                        panel._bwTankStand = NaN;
                        panel._bwTankSchalter = null;
                        ziel.textContent = '—';
                    } else {
                        panel._bwTankStand = Number(String(state.val).replace(',', '.'));
                        panel._bwTankSchalter = tankSchalterAn(state.val);
                        ziel.textContent = String(state.val);
                    }
                    zeigeTankZustand(panel);
                });
            }
        }
        if (pumpeAn && ausgang && panel._bwTankSocket) {
            getStateViaAdmin(panel._bwTankSocket, ausgang, function (err, state) {
                if (!panel.isConnected) return;
                var aktuell = tankGewaehltePumpen(panel);
                var jetzt = aktuell.length ? String(aktuell[0].ausgang || '').trim() : '';
                if (jetzt !== ausgang) return;
                panel._bwTankAusgangAn = (!err && state) ? tankSchalterAn(state.val) : null;
                zeigeTankZustand(panel);
            });
        }
    }

    function fuelleTankPanel(panel, werte, tabellenOid) {
        var oid = String(tabellenOid || '').trim() || String((werte && werte.displayOid) || '').trim();
        var row = panel && panel._bwTankRow;
        var table = panel && panel._bwTankTable;
        var cell = row && table ? getObjectIdCell(row, table) : null;
        if (cell && oid && !String(tabellenOid || '').trim()) setObjectIdCellValue(cell, oid);
        setzeTankBild(panel, werte && werte.image);
        TANK_FELD_KEYS.forEach(function (key) {
            var el = panel.querySelector('[data-bw-tank="' + key + '"]');
            if (!el || !werte || werte[key] == null || werte[key] === '') return;
            if (key === 'BildMitPegel') {
                if (el.type === 'checkbox') el.checked = false;
                else el.value = '0';
                return;
            }
            if (el.type === 'checkbox') el.checked = werte[key] === true || werte[key] === 'true' || werte[key] === 1 || werte[key] === '1';
            else el.value = String(werte[key]);
        });
        zeigeTankArt(panel);
        aktualisiereTankAktuell(panel);
    }

    function sammleTankWerte(panel, row, table) {
        var oid = tankZeilenOid(panel);
        var nameCell = row ? getNameCell(row, table) : null;
        var nameInput = nameCell ? nameCell.querySelector('input, textarea, .MuiInputBase-input') : null;
        var werte = {
            active: row ? pumpRowAktiv(row, table) : false,
            name: nameInput ? String(nameInput.value || '').trim() : '',
            displayObjectId: oid || String(panel && panel._bwTankZeilenOid || '').trim(),
            image: liesTankBild(panel)
        };
        TANK_FELD_KEYS.forEach(function (key) {
            var el = panel.querySelector('[data-bw-tank="' + key + '"]');
            if (!el) return;
            if (key === 'BildMitPegel') {
                werte[key] = el.type === 'checkbox' ? !!el.checked : (el.value !== '0' && el.value !== 'false');
                return;
            }
            if (el.type === 'checkbox') werte[key] = !!el.checked;
            else if (el.type === 'number') werte[key] = el.value === '' ? 0 : Number(el.value);
            else werte[key] = el.value;
        });
        return werte;
    }

    function planeTankSpeichern(panel) {
        if (!panel || !panel._bwTankSocket || !panel._bwTankBereit) return;
        if (panel._bwTankSaveTimer) clearTimeout(panel._bwTankSaveTimer);
        panel._bwTankSaveTimer = setTimeout(function () {
            panel._bwTankSaveTimer = null;
            if (!panel.isConnected || !panel._bwTankSocket) return;
            var werte = sammleTankWerte(panel, panel._bwTankRow, panel._bwTankTable);
            schreibeTankWerte(panel._bwTankSocket, panel._bwTankNr, werte, function () {});
        }, 400);
    }

    function openTankInlinePanel(row) {
        if (!row) return;
        var doc = parentDoc() || row.ownerDocument;
        var table = row.closest('.MuiTable-root') || findVentilTable(doc);
        if (!table || !isTankTable(table)) return;
        var nr = getVentilNrFromRow(row, table, getDataRowIndex(row, doc));
        var existing = getInlinePanelRow(row);
        if (existing && bwOpenInlinePanelRow === row) {
            closeInlinePanelRow(existing, row);
            return;
        }
        closeAllInlinePanels(table);
        var name = pumpRowText(row, table, ['Name']).replace(/[&<>"]/g, '');
        var colSpan = countVentilTableColumns(table);
        var tr = doc.createElement('tr');
        tr.className = 'MuiTableRow-root bw-ventil-inline-panel-row';
        tr.setAttribute('data-bw-inline-panel', '1');
        tr.setAttribute('data-bw-tank-panel', String(nr));
        var td = doc.createElement('td');
        td.className = 'MuiTableCell-root bw-ventil-inline-panel-cell';
        td.colSpan = colSpan;
        var panel = doc.createElement('div');
        panel.className = 'bw-ventil-inline-panel';
        panel.innerHTML = tankPanelHtml(nr, name);
        panel.addEventListener('input', function () {
            aktualisiereTankAktuell(panel);
            planeTankSpeichern(panel);
        });
        panel.addEventListener('change', function (ev) {
            if (ev && ev.target && ev.target.hasAttribute('data-bw-tank-pumpe-nr')) merkeTankPumpenWahl(panel);
            aktualisiereTankAktuell(panel);
            planeTankSpeichern(panel);
            var ziel = ev && ev.target;
            if (!ziel || !panel._bwTankBereit) return;
            var feld = ziel.getAttribute && ziel.getAttribute('data-bw-tank');
            if (ziel.hasAttribute('data-bw-tank-bild-wahl') || ziel.hasAttribute('data-bw-tank-bild-anzeige')) {
                syncTankBildFeld(panel);
            }
        });
        zeigeTankArt(panel);
        var bildPick = panel.querySelector('[data-bw-tank-bild-pick="1"]');
        var bildAnzeige = panel.querySelector('[data-bw-tank-bild-anzeige="1"]');
        if (bildPick) {
            bildPick.addEventListener('click', function (ev) {
                ev.preventDefault();
                openTankBildDialog(panel);
            });
        }
        if (bildAnzeige) {
            bildAnzeige.addEventListener('input', function () {
                var el = panel.querySelector('[data-bw-tank="Bild"]');
                if (el) el.value = tankBildWertAusText(bildAnzeige.value);
                zeigeTankBildMini(panel, tankBildArt(liesTankBild(panel)));
            });
            bildAnzeige.addEventListener('change', function () {
                zeigeTankBild(panel);
            });
        }
        var bildWahl = panel.querySelector('[data-bw-tank-bild-wahl="1"]');
        if (bildWahl) {
            bildWahl.addEventListener('change', function () {
                if (bildWahl.value === 'eigen') {
                    zeigeTankBild(panel);
                    return;
                }
                setzeTankBild(panel, '');
            });
        }
        td.appendChild(panel);
        tr.appendChild(td);
        row.insertAdjacentElement('afterend', tr);
        bwOpenInlinePanelRow = row;
        var editBtn = row.querySelector('[data-bw-edit-btn="1"] .bw-edit-btn');
        if (editBtn) editBtn.classList.add('bw-edit-btn-active');
        var oidCell = getObjectIdCell(row, table);
        var tabellenOid = oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : '';
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                var status = panel.querySelector('[data-bw-tank-status="1"]');
                if (status) status.textContent = 'Keine Admin-Verbindung';
                return;
            }
            panel._bwTankSocket = socket;
            panel._bwTankNr = nr;
            panel._bwTankRow = row;
            panel._bwTankTable = table;
            panel._bwTankZeilenOid = tabellenOid;
            panel._bwTankBereit = false;
            stopVentilLivePanel(panel);
            panel._bwLiveTimer = window.setInterval(function () {
                if (!panel.isConnected) {
                    stopVentilLivePanel(panel);
                    return;
                }
                aktualisiereTankAktuell(panel);
            }, 2500);
            function nachLesen() {
                liesTankWerte(socket, nr, function (leseErr, werte) {
                    var haken = panel.querySelector('[data-bw-tank="DarstellungAktiv"]');
                    var userAn = !!(panel._bwTankBereit && haken && haken.checked);
                    panel._bwTankBereit = false;
                    werte = werte || {};
                    werte.displayActive = !!userAn;
                    fuelleTankPanel(panel, werte, tabellenOid);
                    panel._bwTankBereit = true;
                    if (werte && tankBildArt(werte.image).art === 'tank-3d') planeTankSpeichern(panel);
                    if (leseErr) {
                        var status = panel.querySelector('[data-bw-tank-status="1"]');
                        if (status) status.textContent = String(leseErr);
                    }
                });
            }
            ensureTankObjectsViaAdmin(socket, nr, function (ensureErr) {
                if (ensureErr) {
                    var status = panel.querySelector('[data-bw-tank-status="1"]');
                    if (status) status.textContent = String(ensureErr);
                    return;
                }
                nachLesen();
                if (typeof socket.sendTo === 'function') {
                    try {
                        var ensured = socket.sendTo(BW_ADAPTER_NS, 'ensureTank', { nr: nr });
                        if (ensured && typeof ensured.then === 'function') ensured.then(nachLesen).catch(function () {});
                    } catch (eEnsure) {}
                }
            });
            panel.querySelectorAll('[data-bw-tank-pick]').forEach(function (pick) {
                pick.addEventListener('click', function (e) {
                    e.preventDefault();
                    var key = pick.getAttribute('data-bw-tank-pick');
                    var inp = panel.querySelector('[data-bw-tank="' + key + '"]');
                    openNativeRowObjectIdPicker(row, table, inp ? inp.value : '', function (chosen) {
                        if (inp) inp.value = chosen || '';
                        aktualisiereTankAktuell(panel);
                        planeTankSpeichern(panel);
                    });
                });
            });
            if (oidCell) {
                oidCell._bwTankPanel = panel;
                if (!oidCell._bwTankOidWatch) {
                    oidCell._bwTankOidWatch = true;
                    function beiZeilenOid() {
                        var offen = oidCell._bwTankPanel;
                        if (!offen || !offen.isConnected) return;
                        aktualisiereTankAktuell(offen);
                        planeTankSpeichern(offen);
                    }
                    oidCell.addEventListener('input', beiZeilenOid);
                    oidCell.addEventListener('change', beiZeilenOid);
                }
            }
            panel.querySelector('[data-bw-tank-save="1"]').addEventListener('click', function () {
                if (!panel._bwTankBereit) {
                    var wartestatus = panel.querySelector('[data-bw-tank-status="1"]');
                    if (wartestatus) wartestatus.textContent = 'Daten werden noch geladen';
                    return;
                }
                syncTankBildFeld(panel);
                var aktiv = panel.querySelector('[data-bw-tank="DarstellungAktiv"]');
                var werte = sammleTankWerte(panel, row, table);
                werte.imageWithLevel = false;
                werte.displayActive = false;
                var status = panel.querySelector('[data-bw-tank-status="1"]');
                if (status) status.textContent = 'speichert…';
                function nachVis(visErr) {
                    if (visErr) {
                        if (status) status.textContent = 'Vis: ' + visErr;
                        return;
                    }
                    if (aktiv) aktiv.checked = false;
                    zeigeTankDarstellung(panel);
                    schreibeTankWerte(socket, nr, werte, function (schreibErr) {
                        if (schreibErr) {
                            if (status) status.textContent = String(schreibErr);
                            return;
                        }
                        closeInlinePanelRow(tr, row);
                    });
                }
                if (!tankDarstellungAn(panel)) {
                    nachVis(null);
                    return;
                }
                if (tankBildWahl(panel) === 'eigen' && !tankBildVisDatei(tankBildArt(liesTankBild(panel)))) {
                    if (status) status.textContent = 'Bilddatei fehlt';
                    return;
                }
                merkeTankBildFuerVis(panel, null, true, nachVis);
            });
        });
    }

    function applyTankRows(table) {
        if (!table || !isTankTable(table)) return;
        getVentilDataRows(table).forEach(function (row, idx) {
            var nr = idx + 1;
            var nameCell = getNameCell(row, table);
            var nameInput = nameCell ? nameCell.querySelector('input, .MuiInputBase-input') : null;
            var nameVal = nameInput ? String(nameInput.value || '').trim() : '';
            if (nameInput && (!nameVal || isAutoTankSprinkleName(nameVal))) {
                var tankName = defaultTankSprinkleName(nr);
                if (nameVal !== tankName) setReactInputValue(nameInput, tankName);
            }
            var oidCell = getObjectIdCell(row, table);
            if (!oidCell) return;
            var oidVal = String(getObjectIdCellValue(oidCell) || '').trim();
            if (isAutoVentilObjectId(oidVal)) {
                setObjectIdCellValue(oidCell, '');
                oidVal = '';
            }
            oidCell.querySelectorAll('input, textarea').forEach(function (input) {
                if (input.type === 'checkbox' || input.type === 'radio') return;
                if (String(input.value || '').trim()) {
                    if (input.getAttribute('data-bw-oid-hint') === '1') {
                        input.removeAttribute('placeholder');
                        input.removeAttribute('data-bw-oid-hint');
                        input.style.removeProperty('color');
                        input.style.removeProperty('-webkit-text-fill-color');
                        input.style.removeProperty('font-style');
                    }
                    return;
                }
                if (input.getAttribute('placeholder') !== TANK_OID_HINT) {
                    input.setAttribute('placeholder', TANK_OID_HINT);
                    input.setAttribute('data-bw-oid-hint', '1');
                }
                input.style.setProperty('color', '#9e9e9e', 'important');
                input.style.setProperty('-webkit-text-fill-color', '#9e9e9e', 'important');
                input.style.setProperty('font-style', 'italic', 'important');
            });
        });
    }

    function applyPumpRows(table) {
        if (!table || !isPumpTable(table)) {
            return;
        }
        if (isTankTable(table)) {
            applyTankRows(table);
            return;
        }
        getVentilDataRows(table).forEach(function (row, idx) {
            var nr = idx + 1;
            var nameCell = getNameCell(row, table);
            var nameInput = nameCell ? nameCell.querySelector('input, .MuiInputBase-input') : null;
            var nameVal = nameInput ? String(nameInput.value || '').trim() : '';
            var oidCell = getObjectIdCell(row, table);
            var oidVal = oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : '';
            if (nameInput && isAutoVentilSprinkleName(nameVal) && (!oidVal || isAutoVentilObjectId(oidVal))) {
                var pumpName = defaultPumpSprinkleName(nr);
                if (nameVal !== pumpName) {
                    setReactInputValue(nameInput, pumpName);
                    nameInput._bwLastGoodName = pumpName;
                }
                nameVal = pumpName;
            }
            if (oidCell && isAutoVentilObjectId(oidVal) && (!nameVal || isAutoVentilSprinkleName(nameVal) || /^Pumpe\d+$/.test(nameVal))) {
                setObjectIdCellValue(oidCell, '');
                oidVal = '';
            }
            if (!oidCell) {
                return;
            }
            oidCell.querySelectorAll('input, textarea').forEach(function (input) {
                if (input.type === 'checkbox' || input.type === 'radio') {
                    return;
                }
                if (String(input.value || '').trim()) {
                    if (input.getAttribute('data-bw-oid-hint') === '1') {
                        input.removeAttribute('placeholder');
                        input.removeAttribute('data-bw-oid-hint');
                        input.style.removeProperty('color');
                        input.style.removeProperty('-webkit-text-fill-color');
                        input.style.removeProperty('font-style');
                    }
                    return;
                }
                if (input.getAttribute('placeholder') !== PUMP_OID_HINT) {
                    input.setAttribute('placeholder', PUMP_OID_HINT);
                    input.setAttribute('data-bw-oid-hint', '1');
                }
                input.style.setProperty('color', '#9e9e9e', 'important');
                input.style.setProperty('-webkit-text-fill-color', '#9e9e9e', 'important');
                input.style.setProperty('font-style', 'italic', 'important');
            });
            if (!oidCell._bwPumpOidWatch) {
                oidCell._bwPumpOidWatch = true;
                function beiPumpAusgang() {
                    syncPumpAktivMitAusgang(row, table);
                }
                oidCell.addEventListener('input', beiPumpAusgang);
                oidCell.addEventListener('change', beiPumpAusgang);
            }
            syncPumpAktivMitAusgang(row, table);
        });
        ladePumpNamen(table);
    }

