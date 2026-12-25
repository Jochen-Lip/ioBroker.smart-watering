    function isTab2VentilTable(table) {
        return !!(table && table.getAttribute('data-bw-tab2-events-table') === '1');
    }

    function nearestSectionTitle(table) {
        var node = table;
        var guard = 0;
        while (node && node !== node.ownerDocument.body && guard < 10) {
            var prev = node.previousElementSibling;
            while (prev) {
                var heading = null;
                if (prev.matches && prev.matches('h1, h2, h3, h4, h5, h6, .MuiTypography-h4')) {
                    heading = prev;
                } else if (prev.querySelector) {
                    heading = prev.querySelector('h1, h2, h3, h4, h5, h6, .MuiTypography-h4');
                }
                if (heading) {
                    return (heading.textContent || '').replace(/\s+/g, ' ').trim();
                }
                prev = prev.previousElementSibling;
            }
            node = node.parentElement;
            guard += 1;
        }
        return '';
    }

    function isTankTable(table) {
        if (!table) {
            return false;
        }
        if (table.getAttribute('data-bw-tank-table') === '1') {
            return true;
        }
        var title = nearestSectionTitle(table);
        return title === 'Wassertank' || title === 'Water tank';
    }

    function isPumpTable(table) {
        if (!table) {
            return false;
        }
        if (table.getAttribute('data-bw-pump-table') === '1') {
            return true;
        }
        var title = nearestSectionTitle(table);
        return title === 'Pumpensteuerung' || title === 'Pump control';
    }

    function isPurePumpTable(table) {
        return !!(table && isPumpTable(table) && !isTankTable(table));
    }

    function isTab1VentilTable(table) {
        return !!(table && table.getAttribute('data-bw-events-table') === '1' && !isTab2VentilTable(table) && !isPumpTable(table) && !isTankTable(table));
    }

    function isVentilLikeTable(table) {
        return isTab1VentilTable(table) || isTab2VentilTable(table);
    }

    function actionColsForTable(table) {
        return isTab2VentilTable(table) ? TAB2_ACTION_COLS : ACTION_COLS;
    }

    function actionWidthForTable(table) {
        return isTab2VentilTable(table) ? TAB2_ACTION_WIDTH : ACTION_WIDTH;
    }

    function actionColForTable(table, col) {
        return isTab2VentilTable(table) ? col - 1 : col;
    }

    function tagAdminTable(table) {
        if (!table) {
            return;
        }
        table.setAttribute('data-bw-admin-table', '1');
        table.removeAttribute('data-bw-events-table');
        table.removeAttribute('data-bw-tab2-events-table');
        table.removeAttribute('data-bw-services-table');
        table.removeAttribute('data-bw-pump-table');
        table.removeAttribute('data-bw-tank-table');
        if (isTankTable(table)) {
            table.setAttribute('data-bw-tank-table', '1');
            table.setAttribute('data-bw-pump-table', '1');
            table.setAttribute('data-bw-events-table', '1');
            return;
        }
        if (isPumpTable(table)) {
            table.setAttribute('data-bw-pump-table', '1');
            table.setAttribute('data-bw-events-table', '1');
            return;
        }
        if (isVentilTable(table)) {
            if (tableTabPanelHasSchleifeAktiv(table)) {
                table.setAttribute('data-bw-tab2-events-table', '1');
            }
            table.setAttribute('data-bw-events-table', '1');
        } else if (isServicesTable(table)) {
            table.setAttribute('data-bw-services-table', '1');
        }
    }

    function applyAdapterPanelLayout(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return;
        }
        root.querySelectorAll('.MuiGrid-item').forEach(function (item) {
            if (item.getAttribute('data-bw-info-banner') === '1' || item.getAttribute('data-bw-section-header') === '1') {
                return;
            }
            var h = item.querySelector(':scope > .MuiTypography-h4, :scope > .MuiTypography-h5, :scope > .MuiTypography-h6');
            if (h && !item.querySelector('.MuiTable-root, input, textarea, .MuiSwitch-root, .MuiCheckbox-root, select')) {
                item.setAttribute('data-bw-section-header', '1');
                return;
            }
            if (item.querySelector('.MuiTable-root, input, textarea, .MuiSwitch-root, .MuiCheckbox-root, select, .MuiFormControl-root .MuiInputBase-root')) {
                return;
            }
            var typo = item.querySelector('.MuiTypography-root');
            if (typo && (typo.textContent || '').trim().length >= 12) {
                item.setAttribute('data-bw-info-banner', '1');
            }
        });
    }

    function applyServicesTableRows(table) {
        if (!table) {
            return;
        }
        var dataRows = [];
        table.querySelectorAll('.MuiTableBody-root .MuiTableRow-root, .MuiTableBody-root tr').forEach(function (row) {
            if (isDataRow(row)) {
                dataRows.push(row);
            }
        });
        dataRows.forEach(function (row, idx) {
            var pos = idx === 0 ? 'first' : idx === dataRows.length - 1 ? 'last' : 'mid';
            row.setAttribute('data-bw-row', pos);
        });
    }

    function findAllAdminTables(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return [];
        }
        return Array.prototype.slice.call(root.querySelectorAll('.MuiTable-root'));
    }

    function isVentilTable(table) {
        if (!table || isPumpTable(table) || isTankTable(table)) {
            return false;
        }
        var head = table.querySelector('.MuiTableHead-root');
        var text = head ? head.textContent : '';
        return text.indexOf('Nr') >= 0 && (text.indexOf('Name') >= 0 || text.indexOf('Zeit') >= 0 || text.indexOf('Time') >= 0 || text.indexOf('Nächste Zeitschalt') >= 0 || text.indexOf('Next switch') >= 0);
    }



    function disableAllAddButtons(doc) {
        var addSelectors = [
            '.MuiTableHead-root .MuiIconButton-colorPrimary',
            '.MuiTableHead-root svg[data-testid="AddIcon"]',
            '.MuiTableHead-root svg[data-testid="AddCircleOutlineIcon"]',
            '.MuiTableHead-root svg[data-testid="AddCircleIcon"]'
        ];
        addSelectors.forEach(function (sel) {
            doc.querySelectorAll(sel).forEach(function (node) {
                var btn = node.closest ? node.closest('.MuiIconButton-root, .MuiButton-root, button') : null;
                if (!btn) {
                    btn = node;
                }
                if (!btn || btn.getAttribute('data-bw-add-removed') === '1') {
                    return;
                }
                if (btn.closest('[data-bw-floating-add="1"]') || btn.getAttribute('data-bw-role') === 'add') {
                    return;
                }
                var wrap = wrapNode(btn);
                if (wrap && (wrap.getAttribute('data-bw-floating-add') === '1' || wrap.getAttribute('data-bw-role') === 'add')) {
                    return;
                }
                btn.setAttribute('data-bw-add-removed', '1');
                btn.setAttribute('disabled', 'disabled');
                btn.setAttribute('aria-hidden', 'true');
                btn.style.setProperty('display', 'none', 'important');
                btn.style.setProperty('visibility', 'hidden', 'important');
                btn.style.setProperty('pointer-events', 'none', 'important');
                btn.style.setProperty('width', '0', 'important');
                btn.style.setProperty('height', '0', 'important');
            });
        });
    }

    function hideBottomAddRows(doc) {
        doc.querySelectorAll('.MuiTableBody-root').forEach(function (tbody) {
            tbody.querySelectorAll(':scope > .MuiTableRow-root, :scope > tr').forEach(function (row) {
                if (isAddRow(row)) {
                    row.classList.add('bw-hide-bottom-add');
                    row.style.setProperty('display', 'none', 'important');
                }
            });
        });
    }


    function hideTopLeftAddButton(table) {
        if (!table) {
            return;
        }
        var head = table.querySelector('.MuiTableHead-root');
        if (!head) {
            return;
        }
        var firstCell = head.querySelector('.MuiTableRow-root > .MuiTableCell-root:first-child, tr > th:first-child, tr > .MuiTableCell-root:first-child');
        if (!firstCell) {
            return;
        }
        firstCell.querySelectorAll('.MuiIconButton-root, .MuiButton-root, button, span > .MuiIconButton-root').forEach(function (btn) {
            var svg = btn.querySelector ? btn.querySelector('svg[data-testid]') : null;
            var tid = svg ? svg.getAttribute('data-testid') : '';
            var isAdd = tid === 'AddIcon' || tid === 'AddCircleOutlineIcon' || tid === 'AddCircleIcon' || btn.classList.contains('MuiIconButton-colorPrimary');
            if (!isAdd && !btn.querySelector('svg') && (btn.textContent || '').trim() === '+') {
                isAdd = true;
            }
            if (!isAdd) {
                return;
            }
            table._bwNativeAddBtn = btn;
            btn.setAttribute('data-bw-top-add-removed', '1');
            btn.setAttribute('disabled', 'disabled');
            btn.style.setProperty('display', 'none', 'important');
            btn.style.setProperty('visibility', 'hidden', 'important');
            btn.style.setProperty('pointer-events', 'none', 'important');
            var wrap = btn.closest('.MuiTooltip-root, span') || btn;
            if (wrap && wrap !== btn && wrap.tagName === 'SPAN') {
                wrap.style.setProperty('display', 'none', 'important');
            }
        });
    }

    function hideHeaderTrash(table) {
        var head = table.querySelector('.MuiTableHead-root');
        if (!head) {
            return;
        }
        head.querySelectorAll('.MuiIconButton-root[disabled], button[disabled]').forEach(function (btn) {
            var wrap = btn.closest('.MuiTooltip-root') || btn;
            wrap.style.setProperty('display', 'none', 'important');
        });
    }

    function getTopWin(doc) {
        var win = parentWin(doc);
        try {
            while (win.parent && win.parent !== win) {
                win = win.parent;
            }
        } catch (e) {}
        return win;
    }

    function findAdminSocket(doc) {
        var seen = [];
        var wins = [];
        function addWin(win) {
            if (!win || seen.indexOf(win) >= 0) {
                return;
            }
            seen.push(win);
            wins.push(win);
        }
        function pickSocket(obj) {
            if (!obj) {
                return null;
            }
            if (typeof obj.sendTo === 'function' && typeof obj.setState === 'function') {
                return obj;
            }
            if (typeof obj.getState === 'function' && typeof obj.setState === 'function') {
                return obj;
            }
            if (typeof obj.emit === 'function' && typeof obj.getObjectViewSystem === 'function') {
                return obj;
            }
            return null;
        }
        try {
            addWin(getTopWin(doc));
            addWin(parentWin(doc));
            addWin(window);
            if (doc && doc.defaultView) {
                addWin(doc.defaultView);
            }
            var w = doc ? parentWin(doc) : window;
            var i;
            for (i = 0; i < 16 && w; i += 1) {
                addWin(w);
                if (!w.parent || w.parent === w) {
                    break;
                }
                w = w.parent;
            }
        } catch (e) {}
        var j;
        var fallback = null;
        for (j = 0; j < wins.length; j += 1) {
            try {
                var candidate = wins[j];
                var found = pickSocket(candidate.socket) ||
                    (candidate.main && pickSocket(candidate.main.socket)) ||
                    (candidate.app && pickSocket(candidate.app.socket));
                if (found) {
                    if (typeof found.writeFile64 === 'function' || typeof found.readFile === 'function') {
                        return found;
                    }
                    if (!fallback) {
                        fallback = found;
                    }
                }
            } catch (e2) {}
        }
        var reactDocs = [];
        function addDoc(reactDoc) {
            if (reactDoc && reactDocs.indexOf(reactDoc) < 0) {
                reactDocs.push(reactDoc);
            }
        }
        addDoc(doc);
        for (j = 0; j < wins.length; j += 1) {
            try {
                addDoc(wins[j].document);
            } catch (eDoc) {}
        }
        var di;
        for (di = 0; di < reactDocs.length; di += 1) {
            var reactSock = findSocketFromReact(reactDocs[di]);
            if (reactSock) {
                return reactSock;
            }
        }
        return fallback;
    }

    function findSocketFromReact(doc) {
        var rootEl = doc && doc.getElementById ? doc.getElementById('root') : null;
        if (!rootEl) {
            return null;
        }
        var fiberKey = null;
        var rootKeys = Object.keys(rootEl);
        var ki;
        for (ki = 0; ki < rootKeys.length; ki += 1) {
            if (rootKeys[ki].indexOf('__reactContainer') === 0 || rootKeys[ki].indexOf('__reactFiber') === 0) {
                fiberKey = rootKeys[ki];
                break;
            }
        }
        if (!fiberKey || !rootEl[fiberKey]) {
            return null;
        }
        var stack = [rootEl[fiberKey]];
        var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
        var n = 0;
        while (stack.length && n < 12000) {
            var fiber = stack.pop();
            n += 1;
            if (!fiber || (seen && seen.has(fiber))) {
                continue;
            }
            if (seen) {
                seen.add(fiber);
            }
            var props = fiber.memoizedProps || fiber.pendingProps;
            if (props && props.socket && typeof props.socket.getState === 'function' && typeof props.socket.setState === 'function') {
                return props.socket;
            }
            if (fiber.child) {
                stack.push(fiber.child);
            }
            if (fiber.sibling) {
                stack.push(fiber.sibling);
            }
        }
        return null;
    }

    var bwOwnSocketPromise = null;

    function readIoBrokerAccessToken() {
        var wins = [];
        try {
            wins.push(window);
            if (window.parent && window.parent !== window) {
                wins.push(window.parent);
            }
            if (window.top && window.top !== window) {
                wins.push(window.top);
            }
        } catch (e) {}
        var wi;
        var si;
        for (wi = 0; wi < wins.length; wi += 1) {
            if (!wins[wi]) {
                continue;
            }
            for (si = 0; si < 2; si += 1) {
                var storage = si === 0 ? wins[wi].sessionStorage : wins[wi].localStorage;
                if (!storage) {
                    continue;
                }
                var raw;
                try {
                    raw = storage.getItem('iob_tokens');
                } catch (e2) {
                    continue;
                }
                if (!raw) {
                    continue;
                }
                var parts = raw.split(';');
                if (parts.length < 3 || !parts[2]) {
                    continue;
                }
                var accessExp = new Date(parts[3] || parts[1]);
                if (!isNaN(accessExp.getTime()) && accessExp.getTime() < Date.now()) {
                    continue;
                }
                return parts[2];
            }
        }
        return '';
    }

    function resolveSocketPath() {
        var wins = [window];
        try {
            if (window.parent && window.parent !== window) {
                wins.push(window.parent);
            }
            if (window.top && window.top !== window) {
                wins.push(window.top);
            }
        } catch (e) {}
        var i;
        for (i = 0; i < wins.length; i += 1) {
            try {
                var pathname = wins[i].location && wins[i].location.pathname;
                if (!pathname || pathname.indexOf('/admin') !== 0) {
                    continue;
                }
                var segs = pathname.split('/').filter(Boolean);
                var base = segs.length ? '/' + segs[0] : '/admin';
                return base.charAt(base.length - 1) === '/' ? base + 'socket.io' : base + '/socket.io';
            } catch (e2) {}
        }
        return '/socket.io';
    }

    function buildSocketIoOptions() {
        var opts = {
            transports: ['polling', 'websocket'],
            upgrade: true,
            reconnection: false,
            timeout: 20000,
            path: resolveSocketPath(),
            query: { ws: 'true' }
        };
        var token = readIoBrokerAccessToken();
        if (token) {
            opts.token = token;
            opts.query.token = token;
        }
        return opts;
    }

    function isConfigIframe() {
        try {
            return window.self !== window.top;
        } catch (e) {
            return true;
        }
    }

    function resolveSocketUrl() {
        var wins = [window];
        try {
            if (window.parent && window.parent !== window) {
                wins.push(window.parent);
            }
            if (window.top && window.top !== window) {
                wins.push(window.top);
            }
        } catch (e) {}
        var i;
        for (i = 0; i < wins.length; i += 1) {
            try {
                var url = wins[i].socketUrl;
                if (url) {
                    if (url.indexOf(':') === 0) {
                        return window.location.protocol + '//' + window.location.hostname + url;
                    }
                    if (url.indexOf('http://') !== 0 && url.indexOf('https://') !== 0) {
                        return window.location.protocol + '//' + window.location.host + (url.indexOf('/') === 0 ? url : '/' + url);
                    }
                    return url;
                }
            } catch (e2) {}
        }
        return window.location.origin;
    }

    function wrapRawSocket(raw) {
        return {
            setState: function (stateId, val, ack) {
                return new Promise(function (resolve, reject) {
                    raw.emit('setState', stateId, val, ack !== false, function (err) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve();
                    });
                });
            },
            getState: function (stateId) {
                return new Promise(function (resolve, reject) {
                    raw.emit('getState', stateId, function (err, state) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve(state);
                    });
                });
            },
            getObject: function (objectId) {
                return new Promise(function (resolve, reject) {
                    raw.emit('getObject', objectId, function (err, obj) {
                        if (typeof err === 'object' && err && err._id && obj === undefined) {
                            resolve(err);
                            return;
                        }
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve(obj);
                    });
                });
            },
            setObject: function (objectId, obj) {
                return new Promise(function (resolve, reject) {
                    raw.emit('setObject', objectId, obj, function (err) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve();
                    });
                });
            },
            sendTo: function (instance, command, data) {
                return new Promise(function (resolve, reject) {
                    raw.emit('sendTo', instance, command, data, function (result) {
                        resolve(result);
                    });
                });
            },
            readFile: function (adapter, fileName) {
                return new Promise(function (resolve, reject) {
                    raw.emit('readFile', adapter, fileName, function (err, file, mime) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve({ file: file, mimeType: mime });
                    });
                });
            },
            writeFile64: function (adapter, fileName, data) {
                return new Promise(function (resolve, reject) {
                    raw.emit('writeFile', adapter, fileName, data, function (err) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve();
                    });
                });
            },
            _socket: raw,
            delObject: function (objectId, options) {
                var opts = options || { children: true };
                return new Promise(function (resolve, reject) {
                    raw.emit('delObject', objectId, opts, function (err) {
                        if (err) {
                            reject(new Error(String(err)));
                            return;
                        }
                        resolve();
                    });
                });
            },
            getObjectViewSystem: function (type, start, end) {
                return new Promise(function (resolve, reject) {
                    raw.emit('getObjectView', 'system', type, { startkey: start, endkey: end }, function (a, b) {
                        var result = b !== undefined && b !== null ? b : a;
                        if (typeof result === 'string') {
                            reject(new Error(result));
                            return;
                        }
                        resolve(result);
                    });
                });
            },
            emit: function (event, a, b, c) {
                raw.emit(event, a, b, c);
            }
        };
    }

    function getIoConnectFn() {
        var wins = [window];
        try {
            if (window.parent && window.parent !== window) {
                wins.push(window.parent);
            }
            if (window.top && window.top !== window) {
                wins.push(window.top);
            }
        } catch (e) {}
        var i;
        var lib;
        for (i = 0; i < wins.length; i += 1) {
            if (!wins[i]) {
                continue;
            }
            try {
                lib = wins[i].io || wins[i].iob;
            } catch (e2) {
                continue;
            }
            if (lib && typeof lib.connect === 'function') {
                return lib.connect.bind(lib);
            }
            if (typeof lib === 'function') {
                return lib;
            }
        }
        return null;
    }

    function resolveSocketScriptUrls() {
        var seen = {};
        var urls = [];
        function add(url) {
            if (!url || seen[url]) {
                return;
            }
            seen[url] = true;
            urls.push(url);
        }
        var basePath = resolveSocketPath();
        if (basePath) {
            add(basePath.replace(/\/$/, '') + '/socket.io.js');
        }
        add('/admin/socket.io/socket.io.js');
        add('/socket.io/socket.io.js');
        return urls;
    }

    function pollIoConnect(done, fail) {
        var attempts = 0;
        (function tick() {
            var connectFn = getIoConnectFn();
            if (connectFn) {
                done(connectFn);
                return;
            }
            attempts += 1;
            if (attempts >= 50) {
                fail('socket.io nicht geladen');
                return;
            }
            window.setTimeout(tick, 100);
        })();
    }

    function ensureSocketIoScript(done, fail) {
        if (getIoConnectFn()) {
            done(getIoConnectFn());
            return;
        }
        var urls = resolveSocketScriptUrls();
        var idx = 0;
        function tryNextUrl() {
            if (getIoConnectFn()) {
                done(getIoConnectFn());
                return;
            }
            if (idx >= urls.length) {
                pollIoConnect(done, fail);
                return;
            }
            var url = urls[idx];
            idx += 1;
            var doc = document;
            try {
                if (window.top && window.top.document && window.top.document.head) {
                    doc = window.top.document;
                }
            } catch (e) {}
            var script = doc.createElement('script');
            script.setAttribute('data-bw-socket-io', '1');
            script.src = url;
            script.onload = function () {
                pollIoConnect(done, fail);
            };
            script.onerror = function () {
                tryNextUrl();
            };
            doc.head.appendChild(script);
        }
        tryNextUrl();
    }

    function loadSocketIoLibrary(done, fail) {
        var connectFn = getIoConnectFn();
        if (connectFn) {
            done(connectFn);
            return;
        }
        var regWins = [];
        try {
            regWins.push(window.top);
            regWins.push(window.parent);
            regWins.push(window);
        } catch (e) {}
        var ri;
        for (ri = 0; ri < regWins.length; ri += 1) {
            if (regWins[ri] && typeof regWins[ri].registerSocketOnLoad === 'function') {
                regWins[ri].registerSocketOnLoad(function () {
                    var fn = getIoConnectFn();
                    if (fn) {
                        done(fn);
                    } else {
                        pollIoConnect(done, fail);
                    }
                });
                return;
            }
        }
        ensureSocketIoScript(done, fail);
    }

    function ensureOwnAdminSocket() {
        if (bwOwnSocketPromise) {
            return bwOwnSocketPromise;
        }
        bwOwnSocketPromise = new Promise(function (resolve, reject) {
            function failPromise(msg) {
                bwOwnSocketPromise = null;
                reject(msg);
            }
            loadSocketIoLibrary(function (connectFn) {
                var raw = connectFn(resolveSocketUrl(), buildSocketIoOptions());
                var failed = false;
                var connectTimer = null;
                function fail(msg) {
                    if (failed) {
                        return;
                    }
                    failed = true;
                    bwOwnSocketPromise = null;
                    if (connectTimer) {
                        window.clearTimeout(connectTimer);
                        connectTimer = null;
                    }
                    try {
                        raw.disconnect();
                    } catch (e) {}
                    reject(msg);
                }
                raw.on('connect_error', function (err) {
                    fail(adminErrMsg(err) || 'Socket-Verbindung fehlgeschlagen');
                });
                raw.on('connect', function () {
                    raw.emit('authenticate', function (ok) {
                        if (!ok) {
                            fail('Socket-Authentifizierung fehlgeschlagen');
                            return;
                        }
                        if (connectTimer) {
                            window.clearTimeout(connectTimer);
                            connectTimer = null;
                        }
                        resolve(wrapRawSocket(raw));
                    });
                });
                connectTimer = window.setTimeout(function () {
                    fail('Socket-Verbindung Zeitüberschreitung');
                }, 20000);
            }, failPromise);
        });
        return bwOwnSocketPromise;
    }

    function getAdminSocketAsync(doc, done) {
        var sync = findAdminSocket(doc);
        if (sync && (typeof sync.sendTo === 'function' || typeof sync.getState === 'function' ||
            typeof sync.setState === 'function' || typeof sync.emit === 'function')) {
            done(null, sync);
            return;
        }
        ensureOwnAdminSocket().then(function (own) {
            done(null, own);
        }).catch(function (err) {
            if (sync) {
                done(null, sync);
                return;
            }
            done(adminErrMsg(err) || String(err), null);
        });
    }

