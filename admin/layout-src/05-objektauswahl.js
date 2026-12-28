    function adminDelObject(socket, objectId, options) {
        if (!socket || !objectId) {
            return Promise.reject(new Error('delObject: fehlende Parameter'));
        }
        var opts = options || { children: true };
        if (typeof socket.delObject === 'function') {
            try {
                var direct = socket.delObject(objectId, opts);
                if (direct && typeof direct.then === 'function') {
                    return direct;
                }
                if (direct !== undefined) {
                    return Promise.resolve(direct);
                }
            } catch (eDirect) {
                // emit-Fallback unten
            }
        }
        if (typeof socket.emit === 'function') {
            return new Promise(function (resolve, reject) {
                socket.emit('delObject', objectId, opts, function (err) {
                    if (err) {
                        reject(new Error(String(err)));
                        return;
                    }
                    resolve();
                });
            });
        }
        return Promise.reject(new Error('delObject nicht verfügbar'));
    }


    function extractObjectViewIds(result) {
        var ids = [];
        if (!result) {
            return ids;
        }
        if (Array.isArray(result.rows)) {
            result.rows.forEach(function (row) {
                if (row && row.id) {
                    ids.push(row.id);
                }
            });
            return ids;
        }
        if (typeof result === 'object') {
            Object.keys(result).forEach(function (key) {
                if (key && key.indexOf('.') >= 0) {
                    ids.push(key);
                }
            });
        }
        return ids;
    }

    function queryObjectIds(socket, search, callback) {
        if (!socket) {
            callback([]);
            return;
        }
        var q = String(search || '').trim();
        var start = q || '0_userdata.0.';
        var end = q ? q + '\uFFFF' : 'z\uFFFF';

        function finish(result) {
            callback(extractObjectViewIds(result).slice(0, 120));
        }

        function emitFallback() {
            if (typeof socket.emit !== 'function') {
                callback([]);
                return;
            }
            socket.emit('getObjectView', 'system', 'state', { startkey: start, endkey: end }, function (a, b) {
                var result = b !== undefined && b !== null ? b : a;
                finish(result);
            });
        }

        try {
            if (typeof socket.getObjectViewSystem === 'function') {
                var p1 = socket.getObjectViewSystem('state', start, end);
                if (p1 && typeof p1.then === 'function') {
                    p1.then(finish).catch(emitFallback);
                    return;
                }
            }
            if (typeof socket.getObjectView === 'function') {
                var p2 = socket.getObjectView(start, end, 'state');
                if (p2 && typeof p2.then === 'function') {
                    p2.then(finish).catch(emitFallback);
                    return;
                }
            }
        } catch (e) {
            emitFallback();
            return;
        }
        emitFallback();
    }

    function resolvePickerDocument(hostDoc) {
        var doc = hostDoc || parentDoc();
        if (doc && doc.body) {
            return doc;
        }
        try {
            var topWin = getTopWin(doc && doc.defaultView ? doc.defaultView : window);
            if (topWin && topWin.document && topWin.document.body) {
                return topWin.document;
            }
        } catch (e) {}
        return doc;
    }


    function isObjectPickerOpen(hostDoc) {
        var docs = [];
        if (hostDoc) {
            docs.push(hostDoc);
        }
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (pickerDoc && docs.indexOf(pickerDoc) < 0) {
            docs.push(pickerDoc);
        }
        for (var i = 0; i < docs.length; i += 1) {
            if (docs[i] && docs[i].getElementById('bw-oid-picker-backdrop')) {
                return true;
            }
        }
        return false;
    }


    function closeObjectIdPickerModal(hostDoc) {
        var docs = [];
        if (hostDoc) {
            docs.push(hostDoc);
        }
        var pickerDoc = resolvePickerDocument(hostDoc);
        if (pickerDoc && docs.indexOf(pickerDoc) < 0) {
            docs.push(pickerDoc);
        }
        docs.forEach(function (doc) {
            var backdrop = doc.getElementById('bw-oid-picker-backdrop');
            if (backdrop) {
                backdrop.remove();
            }
        });
    }

    function showObjectIdPickerModal(hostDoc, socket, selected, title, callback) {
        var pickerDoc = resolvePickerDocument(hostDoc);
        closeObjectIdPickerModal(hostDoc);
        if (!pickerDoc || !pickerDoc.body) {
                return;
        }
        var backdrop = pickerDoc.createElement('div');
        backdrop.id = 'bw-oid-picker-backdrop';
        backdrop.setAttribute('data-bw-oid-picker', '1');
        backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:300000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
        var dialog = pickerDoc.createElement('div');
        dialog.style.cssText = 'background:#fff;border:' + BTN_BORDER + '!important;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.28);width:min(640px,96vw);max-height:82vh;display:flex;flex-direction:column;overflow:hidden';
        dialog.innerHTML =
            '<div style="padding:14px 18px;background:#2d6a4f;color:#fff;font-weight:600;font-size:16px">' + escapeHtml(title || 'Objekt-ID wählen') + '</div>' +
            '<div style="padding:12px 18px;border-bottom:1px solid #e0e0e0">' +
            '<input id="bw-oid-search" type="text" placeholder="Suchen (z.B. shelly, mqtt, hm-rpc…)" style="width:100%;box-sizing:border-box;padding:8px 10px;font-size:14px;border:1px solid #ccc;border-radius:4px">' +
            '</div>' +
            '<div id="bw-oid-list" style="flex:1 1 auto;overflow:auto;padding:8px 0;min-height:220px;max-height:52vh"></div>' +
            '<div style="padding:12px 18px;border-top:1px solid #e0e0e0;display:flex;gap:10px;justify-content:flex-end">' +
            '<button type="button" id="bw-oid-cancel" style="padding:8px 16px;border:none;border:' + BTN_BORDER + '!important;border-radius:4px;background:#e0e0e0;cursor:pointer">Abbrechen</button>' +
            '<button type="button" id="bw-oid-ok" style="padding:8px 16px;border:none;border:' + BTN_BORDER + '!important;border-radius:4px;background:#2d6a4f;color:#fff;cursor:pointer">Übernehmen</button>' +
            '</div>';
        backdrop.appendChild(dialog);
        pickerDoc.body.appendChild(backdrop);

        var searchInput = dialog.querySelector('#bw-oid-search');
        var listEl = dialog.querySelector('#bw-oid-list');
        var picked = String(selected || '');
        var searchTimer = null;

        function renderList(ids) {
            listEl.innerHTML = '';
            if (!ids.length) {
                listEl.innerHTML = '<div style="padding:12px 18px;color:#777;font-size:13px">Keine Treffer – Suchbegriff eingeben (z.B. shelly, hm-rpc, mqtt) oder Objekt-ID manuell eintragen.</div>';
                return;
            }
            ids.forEach(function (id) {
                var item = pickerDoc.createElement('button');
                item.type = 'button';
                item.textContent = id;
                item.style.cssText = 'display:block;width:100%;text-align:left;padding:8px 18px;border:none;background:' +
                    (id === picked ? '#e8f5e9' : 'transparent') + ';cursor:pointer;font-size:13px;font-family:monospace';
                item.addEventListener('click', function () {
                    picked = id;
                    renderList(ids);
                });
                item.addEventListener('dblclick', function () {
                    picked = id;
                    if (typeof callback === 'function') {
                        callback(picked);
                    }
                    closeObjectIdPickerModal(hostDoc);
                });
                listEl.appendChild(item);
            });
        }

        function runSearch() {
            queryObjectIds(socket, searchInput.value, renderList);
        }

        searchInput.value = picked;
        searchInput.addEventListener('input', function () {
            if (searchTimer) {
                clearTimeout(searchTimer);
            }
            searchTimer = setTimeout(runSearch, 280);
        });
        searchInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (picked) {
                    if (typeof callback === 'function') {
                        callback(picked);
                    }
                    closeObjectIdPickerModal(hostDoc);
                    return;
                }
                runSearch();
            }
        });

        dialog.querySelector('#bw-oid-cancel').addEventListener('click', function () {
            closeObjectIdPickerModal(hostDoc);
        });
        dialog.querySelector('#bw-oid-ok').addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var manual = String(searchInput.value || '').trim();
            var val = picked || manual;
            if (typeof callback === 'function') {
                callback(val);
            }
            closeObjectIdPickerModal(hostDoc);
        });
        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) {
                closeObjectIdPickerModal(hostDoc);
            }
        });

        runSearch();
        setTimeout(function () {
            searchInput.focus();
            searchInput.select();
        }, 50);
    }


    function adminErrMsg(err) {
        if (!err) {
            return '';
        }
        if (typeof err === 'string') {
            return err;
        }
        if (err.message) {
            return err.message;
        }
        return String(err);
    }

    function isTimeoutError(err) {
        if (!err) {
            return false;
        }
        return String(err).toLowerCase().indexOf('timeout') >= 0;
    }

    function alertVentilErr(hostDoc, err) {
        if (isTimeoutError(err)) {
            try {
                console.warn('smart-watering Admin: Zeitüberschreitung – Seite neu laden oder kurz warten.');
            } catch (eLog) {}
            return;
        }
        var top = getTopWin(hostDoc);
        (top || window).alert('Fehler: ' + (err || 'Unbekannt'));
    }

    function setStateViaAdmin(socket, stateId, val, done) {
        if (!socket) {
            done('Keine Admin-Verbindung');
            return;
        }
        var finished = false;
        var watchdog = window.setTimeout(function () {
            if (finished) {
                return;
            }
            finished = true;
            done('timeout');
        }, 15000);
        function finish(err) {
            if (finished) {
                return;
            }
            finished = true;
            window.clearTimeout(watchdog);
            done(err || null);
        }
        if (typeof socket.setState === 'function') {
            try {
                var p = socket.setState(stateId, val, false);
                if (p && typeof p.then === 'function') {
                    p.then(function () {
                        finish(null);
                    }).catch(function (err) {
                        finish(adminErrMsg(err) || 'setState failed');
                    });
                    return;
                }
                finish(null);
                return;
            } catch (e) {
                finish(adminErrMsg(e) || 'setState failed');
                return;
            }
        }
        if (typeof socket.emit === 'function') {
            socket.emit('setState', stateId, val, false, function (err) {
                finish(err ? adminErrMsg(err) : null);
            });
            return;
        }
        finish('setState nicht verfügbar');
    }


    function getObjectViaAdmin(socket, objectId, done) {
        if (typeof socket.getObject === 'function') {
            try {
                var p = socket.getObject(objectId);
                if (p && typeof p.then === 'function') {
                    p.then(function (obj) {
                        done(null, obj);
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
            socket.emit('getObject', objectId, function (err, obj) {
                if (typeof err === 'object' && err && err._id && obj === undefined) {
                    done(null, err);
                    return;
                }
                done(err ? adminErrMsg(err) : null, obj);
            });
            return;
        }
        done('getObject nicht verfügbar', null);
    }

    function setObjectViaAdmin(socket, objectId, obj, done) {
        if (typeof socket.setObject === 'function') {
            try {
                var p = socket.setObject(objectId, obj);
                if (p && typeof p.then === 'function') {
                    p.then(function () {
                        done(null);
                    }).catch(function (err) {
                        done(adminErrMsg(err) || 'setObject failed');
                    });
                    return;
                }
            } catch (e) {
                done(adminErrMsg(e) || 'setObject failed');
                return;
            }
        }
        if (typeof socket.emit === 'function') {
            socket.emit('setObject', objectId, obj, function (err) {
                done(err ? adminErrMsg(err) : null);
            });
            return;
        }
        done('setObject nicht verfügbar');
    }


    function registerObjectIdPicker(doc) {
        var top = getTopWin(doc);
        var pickFn = function (selected, title, callback) {
            var hostDoc = parentDoc() || (top && top.document);
            if (!hostDoc) {
                (top || window).alert('Objektauswahl nicht möglich – kein Admin-Dokument.');
                return;
            }
            getAdminSocketAsync(doc, function (err, socket) {
                if (err || !socket) {
                    (top || window).alert('Objektauswahl nicht möglich – ' + (err || 'keine Admin-Verbindung'));
                    return;
                }
                showObjectIdPickerModal(hostDoc, socket, selected, title, callback);
            });
        };
        if (top) {
            top.bwOpenObjectIdPicker = pickFn;
        }
        try {
            window.bwOpenObjectIdPicker = pickFn;
        } catch (e) {}
    }

    function getCellInput(cell) {
        if (!cell) {
            return null;
        }
        return cell.querySelector('input[type="text"], textarea, input:not([type="checkbox"]):not([type="radio"])');
    }

    function getObjectIdCellValue(cell) {
        if (!cell) {
            return '';
        }
        var inputs = cell.querySelectorAll('input[type="text"], textarea, .MuiInputBase-input, input:not([type="checkbox"]):not([type="radio"])');
        var i;
        for (i = 0; i < inputs.length; i += 1) {
            var v = String(inputs[i].value || inputs[i].getAttribute('value') || '').trim();
            if (v) {
                return v;
            }
        }
        return '';
    }

    function getTableInputValue(cell) {
        return getObjectIdCellValue(cell);
    }

    function looksLikeObjectId(text) {
        var t = String(text || '').trim();
        if (!t || t.indexOf(' ') >= 0) {
            return false;
        }
        return t.indexOf('.') > 0 || /^[a-z0-9_-]+$/i.test(t);
    }

    function parsePickedIdFromDialogText(text) {
        var t = String(text || '').replace(/\s+/g, ' ').trim();
        if (!t) {
            return '';
        }
        var bracket = t.match(/\[([^\]]+)\]\s*$/);
        if (bracket && bracket[1]) {
            return bracket[1].trim();
        }
        if (looksLikeObjectId(t)) {
            return t;
        }
        return '';
    }

    function readPickedIdFromNativeDialog(dlg, lastTreeId) {
        if (!dlg) {
            return lastTreeId || '';
        }
        var selectors = [
            '.fancytree-active .fancytree-title',
            '.fancytree-focused .fancytree-title',
            '.fancytree-selected .fancytree-title',
            'tr.fancytree-active .fancytree-title',
            'tr.fancytree-focused .fancytree-title'
        ];
        var i;
        for (i = 0; i < selectors.length; i += 1) {
            var node = dlg.querySelector(selectors[i]);
            if (node) {
                var fromTree = parsePickedIdFromDialogText(node.textContent);
                if (fromTree) {
                    return fromTree;
                }
            }
        }
        var spans = dlg.querySelectorAll('span[style*="font-weight"], span[style*="italic"], span[style*="bold"]');
        for (i = spans.length - 1; i >= 0; i -= 1) {
            var fromSpan = parsePickedIdFromDialogText(spans[i].textContent);
            if (fromSpan) {
                return fromSpan;
            }
        }
        var inputs = dlg.querySelectorAll('input[type="text"], .MuiInputBase-input');
        for (i = 0; i < inputs.length; i += 1) {
            var fromInp = parsePickedIdFromDialogText(inputs[i].value);
            if (fromInp) {
                return fromInp;
            }
        }
        return lastTreeId || '';
    }

    function findNativeSelectIdDialog(docs) {
        var di;
        for (di = 0; di < docs.length; di += 1) {
            var doc = docs[di];
            if (!doc) {
                continue;
            }
            var byTitle = doc.querySelector('#ar_dialog_selectid_title');
            if (byTitle) {
                var dlgByTitle = byTitle.closest('.MuiDialog-root, [role="dialog"]');
                if (dlgByTitle) {
                    return dlgByTitle;
                }
            }
            var dialogs = doc.querySelectorAll('.MuiDialog-root, [role="dialog"]');
            var i;
            for (i = 0; i < dialogs.length; i += 1) {
                var dlg = dialogs[i];
                if (dlg.id === 'bw-oid-picker-backdrop' || dlg.closest('#bw-oid-picker-backdrop')) {
                    continue;
                }
                if (dlg.querySelector('#ar_dialog_selectid_title, [id^="ar_dialog_selectid_ok"]')) {
                    return dlg;
                }
                var txt = (dlg.textContent || '').replace(/\s+/g, ' ').trim();
                if (dlg.querySelector('.fancytree-container, [class*="ObjectBrowser"], [class*="object-browser"]')) {
                    return dlg;
                }
                if (txt.indexOf('object ID') >= 0 || txt.indexOf('Objekt-ID') >= 0 || txt.indexOf('Objekt ID') >= 0) {
                    return dlg;
                }
                if ((txt.indexOf('Bitte') >= 0 || txt.indexOf('Please') >= 0) &&
                    (txt.indexOf('w\u00e4hl') >= 0 || txt.indexOf('select') >= 0)) {
                    return dlg;
                }
            }
        }
        return null;
    }

    function readPickedIdFromSelectIdDialog(dlg, lastTreeId) {
        if (!dlg) {
            return lastTreeId || '';
        }
        var title = dlg.querySelector('#ar_dialog_selectid_title');
        if (title) {
            var spans = title.querySelectorAll('span');
            var i;
            for (i = spans.length - 1; i >= 0; i -= 1) {
                var raw = (spans[i].textContent || '').replace(/\s+/g, ' ').trim();
                if (!raw) {
                    continue;
                }
                if (raw.indexOf('Ausgew') >= 0 || raw.indexOf('Selected') >= 0 || raw.indexOf('items') >= 0) {
                    continue;
                }
                var fromSpan = parsePickedIdFromDialogText(raw);
                if (fromSpan) {
                    return fromSpan;
                }
            }
            var fromTitle = parsePickedIdFromDialogText(title.textContent);
            if (fromTitle) {
                return fromTitle;
            }
        }
        return readPickedIdFromNativeDialog(dlg, lastTreeId);
    }

    function beginNativeOidPickCapture(docs, session) {
        if (session.captureStarted) {
            return;
        }
        session.captureStarted = true;
        session.removeFns = [];

        function rememberTreeId(raw) {
            var treeId = parsePickedIdFromDialogText(raw);
            if (treeId && treeId !== session.originalName) {
                session.lastTreeId = treeId;
            }
        }

        function scheduleApply() {
            [0, 40, 120, 300, 600].forEach(function (delay) {
                window.setTimeout(function () {
                    if (!session.closed && !session.applied) {
                        var dlg = findNativeSelectIdDialog(docs);
                        var picked = readPickedIdFromSelectIdDialog(dlg, session.lastTreeId);
                        if (!picked && session.okPressed) {
                            picked = session.lastTreeId;
                        }
                        session.tryApply(picked);
                    }
                }, delay);
            });
        }

        function onDocEvent(e) {
            if (session.closed || session.applied) {
                return;
            }
            var target = e.target;
            if (!target || !target.closest) {
                return;
            }
            var cancelBtn = target.closest('[id^="ar_dialog_selectid_cancel"]');
            if (cancelBtn && e.type === 'click') {
                session.end(false);
                return;
            }
            var treeTitle = target.closest('.fancytree-title');
            if (treeTitle) {
                var treeDlg = treeTitle.closest('.MuiDialog-root');
                if (treeDlg && treeDlg.querySelector('#ar_dialog_selectid_title')) {
                    rememberTreeId(treeTitle.textContent);
                    if (e.type === 'dblclick') {
                        session.okPressed = true;
                        scheduleApply();
                    }
                }
            }
            var okBtn = target.closest('[id^="ar_dialog_selectid_ok"]');
            if (okBtn && !okBtn.disabled) {
                var okDlg = okBtn.closest('.MuiDialog-root');
                var prePick = readPickedIdFromSelectIdDialog(okDlg, session.lastTreeId);
                if (prePick) {
                    session.lastTreeId = prePick;
                }
                if (e.type === 'mousedown' || e.type === 'click') {
                    session.okPressed = true;
                }
                if (e.type === 'click') {
                    scheduleApply();
                }
            }
        }

        docs.forEach(function (doc) {
            ['mousedown', 'click', 'dblclick'].forEach(function (type) {
                doc.addEventListener(type, onDocEvent, true);
                session.removeFns.push(function () {
                    doc.removeEventListener(type, onDocEvent, true);
                });
            });
        });
    }

    function dispatchNativeClick(el) {
        if (!el) {
            return;
        }
        var view = el.ownerDocument && el.ownerDocument.defaultView ? el.ownerDocument.defaultView : window;
        try {
            if (typeof el.focus === 'function') {
                el.focus({ preventScroll: true });
            }
        } catch (eFocus) {}
        ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(function (type) {
            try {
                el.dispatchEvent(new MouseEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    view: view,
                    buttons: 1
                }));
            } catch (eEvt) {}
        });
        try {
            el.click();
        } catch (eClick) {}
    }

    function findObjectIdPickButton(cell) {
        if (!cell) {
            return null;
        }
        var wrap = cell.querySelector('[data-bw-dots-wrap="1"]');
        if (wrap) {
            var wrapBtn = wrap.querySelector('button, .MuiButton-root, .MuiIconButton-root');
            if (wrapBtn && !isTextClearButton(wrapBtn)) {
                return wrapBtn;
            }
        }
        var adornBtn = cell.querySelector('.MuiInputAdornment-root button, .MuiInputAdornment-root .MuiButton-root, .MuiInputAdornment-root .MuiIconButton-root');
        if (adornBtn && !isTextClearButton(adornBtn)) {
            return adornBtn;
        }
        var buttons = cell.querySelectorAll('button, .MuiButton-root, .MuiIconButton-root');
        var i;
        for (i = 0; i < buttons.length; i += 1) {
            var btn = buttons[i];
            if (isTextClearButton(btn) || btn.getAttribute('data-bw-clear-eraser') === '1') {
                continue;
            }
            if (btn.querySelector('[data-testid="MoreHorizIcon"]')) {
                return btn;
            }
            var label = (btn.textContent || '').trim();
            if (label === '...' || label === '\u2026' || label === '\u2026' || label === '\u22EF') {
                return btn;
            }
        }
        return null;
    }

    function getNameObjectIdCell(row, table) {
        if (!table || !row) {
            return null;
        }
        var headRow = table.querySelector('.MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr');
        var idx = -1;
        if (headRow) {
            var cells = headRow.querySelectorAll('.MuiTableCell-root, th, td');
            var i;
            for (i = 0; i < cells.length; i += 1) {
                var label = (cells[i].textContent || '').replace(/\s+/g, ' ').trim();
                if (label.indexOf('Objekt-ID') >= 0 || label.indexOf('Object ID') >= 0 ||
                    label.indexOf('Wochentag') >= 0 || label.indexOf('Weekday') >= 0) {
                    idx = i;
                    break;
                }
            }
            if (idx >= 0) {
                var rowCells = row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td');
                if (rowCells[idx] && findObjectIdPickButton(rowCells[idx])) {
                    return rowCells[idx];
                }
            }
        }
        var rowCellsAll = row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td');
        var j;
        for (j = rowCellsAll.length - 2; j >= 0; j -= 1) {
            if (findObjectIdPickButton(rowCellsAll[j])) {
                return rowCellsAll[j];
            }
        }
        return null;
    }

    function isNativeAdminSelectIdOpen(docs) {
        return !!findNativeSelectIdDialog(docs);
    }

    function collectPickerDocuments(hostDoc) {
        var docs = [];
        function add(doc) {
            if (doc && docs.indexOf(doc) < 0) {
                docs.push(doc);
            }
        }
        add(hostDoc);
        add(parentDoc());
        add(resolvePickerDocument(hostDoc));
        try {
            var top = getTopWin(hostDoc && hostDoc.defaultView ? hostDoc.defaultView : window);
            if (top && top.document) {
                add(top.document);
            }
        } catch (eTop) {}
        return docs;
    }

    function waitForNativeSelectIdDialog(docs, onOpen, onClose) {
        var sawDialog = false;
        var start = Date.now();
        var pollId = window.setInterval(function () {
            var open = isNativeAdminSelectIdOpen(docs);
            if (open && !sawDialog) {
                sawDialog = true;
                if (typeof onOpen === 'function') {
                    onOpen();
                }
            }
            if (sawDialog && !open) {
                window.clearInterval(pollId);
                if (typeof onClose === 'function') {
                    onClose(true);
                }
                return;
            }
            if (!sawDialog && Date.now() - start > 2500) {
                window.clearInterval(pollId);
                if (typeof onClose === 'function') {
                    onClose(false);
                }
            }
            if (Date.now() - start > 180000) {
                window.clearInterval(pollId);
                if (typeof onClose === 'function') {
                    onClose(sawDialog);
                }
            }
        }, 120);
        return function cancel() {
            window.clearInterval(pollId);
        };
    }

    function openNativeRowObjectIdPicker(row, table, currentValue, callback) {
        var cell = getNameObjectIdCell(row, table);
        if (!cell) {
            return false;
        }
        var nativeInput = getCellInput(cell);
        var pickBtn = findObjectIdPickButton(cell);
        if (!nativeInput || !pickBtn) {
            return false;
        }
        var pickerDocs = collectPickerDocuments(row.ownerDocument);
        var originalName = getObjectIdCellValue(cell);
        var startVal = currentValue != null ? String(currentValue).trim() : originalName;
        if (startVal !== originalName) {
            setReactInputValue(nativeInput, startVal);
        }

        var session = {
            closed: false,
            applied: false,
            okPressed: false,
            captureStarted: false,
            originalName: originalName,
            lastTreeId: startVal || '',
            callback: callback,
            cell: cell,
            nativeInput: nativeInput,
            removeFns: [],
            restoreTable: function () {
                if (getObjectIdCellValue(cell) !== originalName) {
                    setReactInputValue(nativeInput, originalName);
                }
            },
            tryApply: function (pickedId) {
                if (session.closed || session.applied) {
                    return;
                }
                if (!session.okPressed) {
                    return;
                }
                var t = String(pickedId || session.lastTreeId || '').trim();
                if (!t || t === originalName || !looksLikeObjectId(t)) {
                    return;
                }
                session.applied = true;
                session.restoreTable();
                if (typeof callback === 'function') {
                    callback(t);
                }
                session.end(true);
            },
            end: function (keepApplied) {
                if (session.closed) {
                    return;
                }
                session.closed = true;
                if (!keepApplied && !session.applied) {
                    session.restoreTable();
                }
                session.removeFns.forEach(function (fn) {
                    try {
                        fn();
                    } catch (eRm) {}
                });
                session.removeFns = [];
                try {
                    var top = getTopWin(row.ownerDocument);
                    if (top && top.__bwOidPickSession === session) {
                        top.__bwOidPickSession = null;
                    }
                } catch (eTop) {}
            }
        };

        try {
            var topWin = getTopWin(row.ownerDocument);
            if (topWin) {
                topWin.__bwOidPickSession = session;
            }
        } catch (eSet) {}

        beginNativeOidPickCapture(pickerDocs, session);

        var cancelWait = waitForNativeSelectIdDialog(pickerDocs, function () {
            beginNativeOidPickCapture(pickerDocs, session);
        }, function () {
            window.setTimeout(function () {
                if (!session.applied) {
                    session.end(false);
                }
            }, 700);
        });

        dispatchNativeClick(pickBtn);
        window.setTimeout(function () {
            if (!session.closed && !session.applied && !isNativeAdminSelectIdOpen(pickerDocs)) {
                var inner = cell.querySelector('[data-bw-dots-inner="1"]') || pickBtn;
                dispatchNativeClick(inner);
            }
        }, 160);
        window.setTimeout(function () {
            if (!session.closed) {
                beginNativeOidPickCapture(pickerDocs, session);
            }
        }, 300);
        return true;
    }

    function escapeHtml(text) {
        return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }


    function getDataRowIndex(row, doc) {
        var table = findVentilTable(doc);
        if (!table || !row) {
            return -1;
        }
        var tbody = table.querySelector('.MuiTableBody-root');
        if (!tbody) {
            return -1;
        }
        var dataRows = [];
        tbody.querySelectorAll(':scope > .MuiTableRow-root, :scope > tr').forEach(function (r) {
            if (isDataRow(r)) {
                dataRows.push(r);
            }
        });
        return dataRows.indexOf(row);
    }









    function isActiveToggle(el) {
        return !!(el && el.getAttribute('data-bw-active-toggle') === '1');
    }

    function isActiveToggleOn(el) {
        return isActiveToggle(el) && el.getAttribute('data-bw-active') === '1';
    }

    function isWochentagButtonWrap(el) {
        return !!(el && el.getAttribute('data-bw-wochentag-wrap') === '1');
    }

    function getPressablePalette(el, mode) {
        var schwelleFace = tab1EditSchwelleFace(el);
        if (schwelleFace) {
            if (mode === 'pressed') {
                return { face: schwelleFace.pressed, shadow: 'none', border: schwelleFace.border };
            }
            return { face: schwelleFace.face, shadow: 'none', border: schwelleFace.border };
        }
        if (isWochentagButtonWrap(el)) {
            var on = el.getAttribute('data-bw-active') === '1';
            if (on) {
                var tone = el.getAttribute('data-bw-wochentag-tone') || 'weekday';
                if (tone === 'ft') {
                    if (mode === 'pressed' || mode === 'hover') {
                        return { face: ACTIVE_WOCHENTAG_FT_HOVER, shadow: 'none', border: 'none' };
                    }
                    return { face: ACTIVE_WOCHENTAG_FT, shadow: 'none', border: 'none' };
                }
                if (tone === 'weekend') {
                    if (mode === 'pressed' || mode === 'hover') {
                        return { face: ACTIVE_WOCHENTAG_WEEKEND_HOVER, shadow: 'none', border: 'none' };
                    }
                    return { face: ACTIVE_WOCHENTAG_WEEKEND, shadow: 'none', border: 'none' };
                }
                if (mode === 'pressed' || mode === 'hover') {
                    return { face: ACTIVE_BLUE_HOVER, shadow: 'none', border: 'none' };
                }
                return { face: ACTIVE_BLUE, shadow: 'none', border: 'none' };
            }
            if (mode === 'pressed' || mode === 'hover') {
                return { face: WOCHENTAG_OFF_FACE_HOVER, shadow: 'none', border: WOCHENTAG_OFF_BORDER };
            }
            return { face: WOCHENTAG_OFF_FACE, shadow: 'none', border: WOCHENTAG_OFF_BORDER };
        }
        if (isActiveToggle(el) && el.getAttribute('data-bw-toggle-kind') === 'zeit-master') {
            var masterOn = isActiveToggleOn(el);
            if (masterOn) {
                return {
                    face: mode === 'normal' ? ZEIT_MASTER_ON : ZEIT_MASTER_ON_HOVER,
                    shadow: 'none',
                    border: 'none'
                };
            }
            if (mode === 'pressed') {
                return { face: BW_SWITCH_OFF_PRESSED, shadow: 'none', border: 'none' };
            }
            if (mode === 'hover') {
                return { face: BW_SWITCH_OFF_HOVER, shadow: 'none', border: 'none' };
            }
            return { face: BW_SWITCH_OFF, shadow: 'none', border: 'none' };
        }
        if (isActiveToggle(el) && el.getAttribute('data-bw-nachrichten-toggle') === '1') {
            if (isActiveToggleOn(el)) {
                return {
                    face: mode === 'normal' ? '#2e7d32' : '#1b5e20',
                    shadow: 'none',
                    border: 'none'
                };
            }
            if (mode === 'pressed') {
                return { face: BW_SWITCH_OFF_PRESSED, shadow: 'none', border: 'none' };
            }
            if (mode === 'hover') {
                return { face: BW_SWITCH_OFF_HOVER, shadow: 'none', border: 'none' };
            }
            return { face: BW_SWITCH_OFF, shadow: 'none', border: 'none' };
        }
        if (isActiveToggle(el) && el.getAttribute('data-bw-wartung-toggle') === '1') {
            if (isActiveToggleOn(el)) {
                return {
                    face: mode === 'normal' ? '#2e7d32' : '#1b5e20',
                    shadow: 'none',
                    border: 'none'
                };
            }
            if (mode === 'pressed') {
                return { face: BW_SWITCH_OFF_PRESSED, shadow: 'none', border: 'none' };
            }
            if (mode === 'hover') {
                return { face: BW_SWITCH_OFF_HOVER, shadow: 'none', border: 'none' };
            }
            return { face: BW_SWITCH_OFF, shadow: 'none', border: 'none' };
        }
        if (isActiveToggle(el) && el.getAttribute('data-bw-saison-toggle') === '1') {
            if (isActiveToggleOn(el)) {
                return {
                    face: mode === 'normal' ? '#c62828' : '#b71c1c',
                    shadow: 'none',
                    border: 'none'
                };
            }
            if (mode === 'pressed') {
                return { face: BW_SWITCH_OFF_PRESSED, shadow: 'none', border: 'none' };
            }
            if (mode === 'hover') {
                return { face: BW_SWITCH_OFF_HOVER, shadow: 'none', border: 'none' };
            }
            return { face: BW_SWITCH_OFF, shadow: 'none', border: 'none' };
        }
        if (isActiveToggle(el)) {
            var on = isActiveToggleOn(el);
            if (on) {
                if (mode === 'pressed') {
                    return { face: ACTIVE_BLUE_HOVER, shadow: 'none', border: 'none' };
                }
                if (mode === 'hover') {
                    return { face: ACTIVE_BLUE_HOVER, shadow: 'none', border: 'none' };
                }
                return { face: ACTIVE_BLUE, shadow: 'none', border: 'none' };
            }
            if (mode === 'pressed') {
                return { face: BW_SWITCH_OFF_PRESSED, shadow: 'none', border: 'none' };
            }
            if (mode === 'hover') {
                return { face: BW_SWITCH_OFF_HOVER, shadow: 'none', border: 'none' };
            }
            return { face: BW_SWITCH_OFF, shadow: 'none', border: 'none' };
        }
        if (mode === 'pressed') {
            return { face: BTN_FACE_ACTIVE, shadow: 'none', border: BTN_BORDER_ACTIVE };
        }
        if (mode === 'hover') {
            return { face: BTN_FACE_HOVER, shadow: 'none', border: BTN_BORDER_HOVER };
        }
        return { face: BTN_FACE, shadow: 'none', border: BTN_BORDER };
    }

