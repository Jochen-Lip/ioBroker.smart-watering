    function findSchleifeAktivInput(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return null;
        }
        var direct = root.querySelector('input[type="checkbox"][name="schleifeAktiv"], input[type="checkbox"][id="schleifeAktiv"], input[type="checkbox"][id*="schleifeAktiv"]');
        if (direct && !direct.closest('.MuiTable-root')) {
            return direct;
        }
        var inputs = root.querySelectorAll('input[type="checkbox"]');
        var i;
        for (i = 0; i < inputs.length; i += 1) {
            var inp = inputs[i];
            if (inp.closest('.MuiTable-root')) {
                continue;
            }
            var key = ((inp.getAttribute('name') || '') + ' ' + (inp.id || '')).toLowerCase();
            if (key.indexOf('schleifeaktiv') >= 0) {
                return inp;
            }
            if (isZeitMasterLabel(zeitMasterLabelText(inp))) {
                return inp;
            }
        }
        return null;
    }

    function findNativeToggleRoot(input) {
        if (!input) {
            return null;
        }
        return input.closest('.MuiCheckbox-root, .MuiSwitch-root');
    }

    function isTab2ZeiteinstellungActive(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return false;
        }
        return !!root.querySelector('.MuiTable-root[data-bw-tab2-events-table="1"]') && !!findSchleifeAktivInput(doc);
    }

    function readTab2ZeitChecked(input, nativeRoot) {
        if (input) {
            return !!input.checked;
        }
        if (nativeRoot && nativeRoot.classList.contains('MuiSwitch-root')) {
            return !!nativeRoot.querySelector('.MuiSwitch-switchBase.Mui-checked');
        }
        return !!(nativeRoot && nativeRoot.classList.contains('Mui-checked'));
    }

    function syncTab2ZeitToggle(btn, checked) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-active', checked ? '1' : '0');
        btn.setAttribute('aria-pressed', checked ? 'true' : 'false');
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('role', 'switch');
        setTooltip(btn, checked ? FIELD_TIPS.zeitOn : FIELD_TIPS.zeitOff);
        syncActiveKnobPosition(btn, checked);
        syncPressableVisual(btn);
        var zeitRow = btn.closest('[data-bw-tab2-zeit-row="1"]');
        if (zeitRow) {
            zeitRow.setAttribute('data-bw-zeit-on', checked ? '1' : '0');
            var zeitLabel = zeitRow.querySelector('.MuiFormControlLabel-label');
            if (zeitLabel) {
                zeitLabel.style.setProperty('color', checked ? ZEIT_MASTER_TEXT_ON : ZEIT_MASTER_TEXT_OFF, 'important');
                zeitLabel.style.setProperty('font-weight', '700', 'important');
            }
        }
        syncTab2ZeitMasterDim(btn.ownerDocument, checked);
    }

    function syncTab2ZeitMasterDim(doc, on) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return;
        }
        root.querySelectorAll('[data-bw-zeit-dim="1"]').forEach(function (el) {
            el.removeAttribute('data-bw-zeit-dim');
            el.style.removeProperty('filter');
            el.style.removeProperty('opacity');
        });
        if (on) {
            return;
        }
        var row = root.querySelector('[data-bw-tab2-zeit-row="1"]');
        var table = root.querySelector('.MuiTable-root[data-bw-tab2-events-table="1"]');
        if (!row || !table || row.contains(table)) {
            return;
        }
        var node = row;
        while (node && node.parentElement && node !== root) {
            var parent = node.parentElement;
            var past = false;
            var targets = [];
            var i;
            for (i = 0; i < parent.children.length; i += 1) {
                var child = parent.children[i];
                if (child === node || child.contains(row)) {
                    past = true;
                    continue;
                }
                if (past) {
                    if (child.getAttribute && child.getAttribute('data-bw-saison-row') === '1') {
                        continue;
                    }
                    targets.push(child);
                }
            }
            var hitsTable = false;
            for (i = 0; i < targets.length; i += 1) {
                if (targets[i] === table || targets[i].contains(table)) {
                    hitsTable = true;
                    break;
                }
            }
            if (hitsTable) {
                targets.forEach(function (el) {
                    if (el.contains(row)) {
                        return;
                    }
                    el.setAttribute('data-bw-zeit-dim', '1');
                    el.style.setProperty('filter', 'grayscale(1)', 'important');
                    el.style.setProperty('opacity', '0.68', 'important');
                });
                return;
            }
            node = parent;
        }
    }

    function liveTab2ZeitParts(doc) {
        var input = findSchleifeAktivInput(doc);
        return {
            input: input,
            nativeRoot: findNativeToggleRoot(input)
        };
    }

    function syncGemeinsamenZeitmodus(doc, next) {
        var wert = !!next;
        bwZeitsteuerungLive = wert;
        bwVentilModeFromDp = true;
        bwVentilModeHoldUntil = Date.now() + 120000;
        storeVentilModus(wert);
        markVentilModusFormDirty(doc, wert);
        var modeInput = findVentilModeInput(doc);
        if (modeInput) {
            var modeRoot = findNativeToggleRoot(modeInput);
            setNativeActiveChecked(modeRoot || modeInput.parentElement, modeRoot, modeInput, wert, true);
        }
        var schleifeInput = findSchleifeAktivInput(doc);
        if (schleifeInput) {
            var schleifeRoot = findNativeToggleRoot(schleifeInput);
            setNativeActiveChecked(schleifeRoot || schleifeInput.parentElement, schleifeRoot, schleifeInput, wert, true);
        }
        var ventilBtn = doc && doc.querySelector('[data-bw-ventil-mode-toggle="1"]');
        if (ventilBtn) {
            syncVentilModeToggle(ventilBtn, wert);
        }
        var zeitBtn = doc && doc.querySelector('[data-bw-tab2-zeit-toggle="1"]');
        if (zeitBtn) {
            syncTab2ZeitToggle(zeitBtn, wert);
        }
        if (doc && doc.documentElement) {
            doc.documentElement.setAttribute('data-bw-ventil-mode-applied', '1');
        }
        commitVentilMode(doc, wert);
    }

    function toggleTab2ZeitSwitch(doc, btn) {
        if (!btn) {
            return false;
        }
        var next = btn.getAttribute('data-bw-active') !== '1';
        syncGemeinsamenZeitmodus(doc, next);
        return next;
    }

    function applyTab2ZeitsteuerungSwitch(doc) {
        if (!isTab2ZeiteinstellungActive(doc)) {
            return;
        }
        var input = findSchleifeAktivInput(doc);
        if (!input) {
            return;
        }
        var nativeRoot = findNativeToggleRoot(input);
        if (!nativeRoot) {
            return;
        }
        var formLabel = input.closest('.MuiFormControlLabel-root');
        var row = input.closest('.MuiGrid-item, .MuiGrid2-root, .MuiFormControl-root') || formLabel;
        if (!row) {
            return;
        }
        row.setAttribute('data-bw-tab2-zeit-row', '1');
        row.style.setProperty('overflow', 'visible', 'important');
        row.style.setProperty('flex-direction', 'row', 'important');
        row.style.setProperty('flex-wrap', 'nowrap', 'important');
        row.style.setProperty('justify-content', 'flex-start', 'important');
        row.style.setProperty('align-items', 'center', 'important');
        row.style.setProperty('width', '100%', 'important');
        row.style.setProperty('padding-left', '0', 'important');
        if (formLabel) {
            formLabel.style.setProperty('margin-left', '0', 'important');
            formLabel.style.setProperty('margin-right', '0', 'important');
            formLabel.style.setProperty('justify-content', 'flex-start', 'important');
            formLabel.style.setProperty('overflow', 'visible', 'important');
            var labelNode = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
            if (labelNode) {
                labelNode.style.setProperty('order', '2', 'important');
            }
        }
        hideNativeActiveCheckbox(nativeRoot);

        var switchHost = row.querySelector('[data-bw-tab2-zeit-switch-host="1"]');
        if (!switchHost) {
            switchHost = doc.createElement('span');
            switchHost.setAttribute('data-bw-tab2-zeit-switch-host', '1');
            if (formLabel) {
                var labelEl = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
                if (labelEl) {
                    formLabel.insertBefore(switchHost, labelEl);
                } else {
                    formLabel.insertBefore(switchHost, nativeRoot || formLabel.firstChild);
                }
            } else {
                row.insertBefore(switchHost, row.firstChild);
            }
        } else if (formLabel) {
            var labelAfter = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
            if (labelAfter && switchHost.parentElement === formLabel && switchHost.nextSibling !== labelAfter) {
                formLabel.insertBefore(switchHost, labelAfter);
            }
        }
        switchHost.style.setProperty('order', '1', 'important');

        var btn = switchHost.querySelector('[data-bw-tab2-zeit-toggle="1"]');
        if (btn) {
            btn.setAttribute('data-bw-toggle-kind', 'zeit-master');
        }
        if (!btn || btn.getAttribute('data-bw-tab2-zeit-click-wired') !== '1525') {
            if (btn && btn.parentNode) {
                var neuBtn = btn.cloneNode(true);
                btn.parentNode.replaceChild(neuBtn, btn);
                btn = neuBtn;
            }
            if (!btn) {
                btn = doc.createElement('button');
                btn.type = 'button';
                btn.setAttribute('data-bw-tab2-zeit-toggle', '1');
                btn.setAttribute('data-bw-active-toggle', '1');
                btn.setAttribute('data-bw-toggle-kind', 'zeit-master');
                ensureActiveKnob(btn);
                switchHost.appendChild(btn);
            }
            btn.setAttribute('data-bw-tab2-zeit-click-wired', '1525');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                toggleTab2ZeitSwitch(doc, btn);
            }, true);
        }

        if (!input.hasAttribute('data-bw-tab2-zeit-listener')) {
            input.setAttribute('data-bw-tab2-zeit-listener', '1');
            input.addEventListener('change', function () {
                var soll = ventilModusWahl();
                if (soll !== null || (bwZeitsteuerungLive !== null && (Date.now() < bwVentilModeHoldUntil || bwVentilModeFromDp))) {
                    syncTab2ZeitToggle(btn, soll !== null ? !!soll : bwZeitsteuerungLive);
                    return;
                }
                syncTab2ZeitToggle(btn, readTab2ZeitChecked(input, nativeRoot));
            });
        }

        styleActiveToggle(btn);
        var showZeit = readTab2ZeitChecked(input, nativeRoot);
        var sollZeit = ventilModusWahl();
        if (sollZeit !== null) {
            bwZeitsteuerungLive = !!sollZeit;
            bwVentilModeFromDp = true;
            showZeit = !!sollZeit;
            setNativeActiveChecked(nativeRoot || input.parentElement, nativeRoot, input, showZeit, true);
        } else if (bwZeitsteuerungLive !== null && (Date.now() < bwVentilModeHoldUntil || bwVentilModeFromDp)) {
            showZeit = bwZeitsteuerungLive;
        }
        syncTab2ZeitToggle(btn, showZeit);
        wireActionPressAnimation(btn);
        applyTab2Saison(doc, row);
        applyTab2Nachtruhe(doc, row);
        refreshTab2Zeitmodus(doc);
    }

    var bwTab2ZeitLoaded = false;

    function refreshTab2Zeitmodus(doc) {
        if (bwTab2ZeitLoaded || !doc || !doc.querySelector('[data-bw-tab2-zeit-toggle="1"]')) {
            return;
        }
        if (ventilModusWahl() !== null) {
            return;
        }
        bwTab2ZeitLoaded = true;
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                bwTab2ZeitLoaded = false;
                return;
            }
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.loopControl.active', function (e2, state) {
                if (e2 || !state || !Object.prototype.hasOwnProperty.call(state, 'val')) {
                    bwTab2ZeitLoaded = false;
                    return;
                }
                if (ventilModusWahl() !== null || Date.now() < bwVentilModeHoldUntil) {
                    return;
                }
                bwZeitsteuerungLive = ausgangIstAn(state.val);
                bwVentilModeFromDp = true;
                var liveBtn = doc.querySelector('[data-bw-tab2-zeit-toggle="1"]');
                if (liveBtn) {
                    syncTab2ZeitToggle(liveBtn, bwZeitsteuerungLive);
                }
                var liveInput = findSchleifeAktivInput(doc);
                if (liveInput) {
                    var liveRoot = findNativeToggleRoot(liveInput);
                    setNativeActiveChecked(liveRoot || liveInput.parentElement, liveRoot, liveInput, bwZeitsteuerungLive, true);
                }
            });
        });
    }

    var SAISON_DEFAULTS = { sommerVon: '31.03', sommerBis: '31.10', winterVon: '01.11', winterBis: '28.02' };

    function saisonNormalize(val, fallback) {
        var m = String(val || '').trim().match(/^(\d{1,2})\.(\d{1,2})$/);
        if (!m) {
            return fallback;
        }
        var tag = parseInt(m[1], 10);
        var monat = parseInt(m[2], 10);
        if (monat < 1 || monat > 12 || tag < 1 || tag > 31) {
            return fallback;
        }
        return (tag < 10 ? '0' : '') + tag + '.' + (monat < 10 ? '0' : '') + monat;
    }

    function saisonCode(ttmm) {
        var m = String(ttmm || '').match(/^(\d{2})\.(\d{2})$/);
        if (!m) {
            return null;
        }
        return parseInt(m[2], 10) * 100 + parseInt(m[1], 10);
    }

    function saisonEnthaelt(now, von, bis) {
        var a = saisonCode(von);
        var b = saisonCode(bis);
        if (a == null || b == null) {
            return false;
        }
        var heute = (now.getMonth() + 1) * 100 + now.getDate();
        if (a <= b) {
            return heute >= a && heute <= b;
        }
        return heute >= a || heute <= b;
    }

    function saisonRestBis(now, winterBis) {
        var code = saisonCode(winterBis);
        if (code == null) {
            return winterBis;
        }
        var monat = Math.floor(code / 100);
        var tag = code % 100;
        var jahr = now.getFullYear();
        var heute = (now.getMonth() + 1) * 100 + now.getDate();
        if (code < heute) {
            jahr += 1;
        }
        return (tag < 10 ? '0' : '') + tag + '.' + (monat < 10 ? '0' : '') + monat + '.' + jahr;
    }

    function saisonFieldInput(doc, attr) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return null;
        }
        var inputs = root.querySelectorAll('input');
        var i;
        var needle = String(attr || '').toLowerCase();
        for (i = 0; i < inputs.length; i += 1) {
            var key = ((inputs[i].id || '') + ' ' + (inputs[i].name || '')).toLowerCase();
            if (key.indexOf(needle) >= 0) {
                return inputs[i];
            }
        }
        var labels = {
            saisonsommervon: 'Sommer von',
            saisonsommerbis: 'Sommer bis',
            saisonwintervon: 'Winter von',
            saisonwinterbis: 'Winter bis'
        };
        var want = labels[needle];
        if (!want) {
            return null;
        }
        var nodes = root.querySelectorAll('label, span, p, div');
        for (i = 0; i < nodes.length; i += 1) {
            var el = nodes[i];
            if (el.children && el.children.length > 3) {
                continue;
            }
            var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (text !== want) {
                continue;
            }
            var box = el.closest('.MuiFormControl-root, .MuiGrid-item, .MuiGrid2-root') || el.parentElement;
            var input = box && box.querySelector('input:not([type="checkbox"])');
            if (input) {
                return input;
            }
        }
        return null;
    }

    function readSaisonWerte(doc) {
        function read(attr, fallback) {
            var input = saisonFieldInput(doc, attr);
            return saisonNormalize(input && input.value, fallback);
        }
        return {
            sommerVon: read('saisonsommervon', SAISON_DEFAULTS.sommerVon),
            sommerBis: read('saisonsommerbis', SAISON_DEFAULTS.sommerBis),
            winterVon: read('saisonwintervon', SAISON_DEFAULTS.winterVon),
            winterBis: read('saisonwinterbis', SAISON_DEFAULTS.winterBis)
        };
    }

    function saisonAnzeige(werte, now) {
        var sommer = saisonEnthaelt(now, werte.sommerVon, werte.sommerBis);
        if (sommer) {
            return { on: true, text: 'Sommer ' + werte.sommerVon + '–' + werte.sommerBis };
        }
        return {
            on: false,
            text: 'Winter ' + werte.winterVon + '–' + werte.winterBis + ' · restlich bis ' + saisonRestBis(now, werte.winterBis)
        };
    }

    function hideSaisonNativeFields(doc) {
        ['saisonsommervon', 'saisonsommerbis', 'saisonwintervon', 'saisonwinterbis'].forEach(function (attr) {
            var input = saisonFieldInput(doc, attr);
            if (!input) {
                return;
            }
            var row = input.closest('.MuiGrid-item, .MuiGrid2-root');
            if (row && !row.querySelector('[data-bw-tab2-zeit-row="1"]')) {
                row.style.setProperty('display', 'none', 'important');
            }
        });
    }

    function writeSaisonWerte(doc, werte) {
        var map = {
            saisonSommerVon: werte.sommerVon,
            saisonSommerBis: werte.sommerBis,
            saisonWinterVon: werte.winterVon,
            saisonWinterBis: werte.winterBis
        };
        Object.keys(map).forEach(function (attr) {
            var input = saisonFieldInput(doc, attr);
            if (!input) {
                return;
            }
            setReactInputValue(input, map[attr]);
            commitJsonConfigAttr(input, attr, map[attr]);
        });
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                return;
            }
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.season.summerFrom', werte.sommerVon, function () {});
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.season.summerUntil', werte.sommerBis, function () {});
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.season.winterFrom', werte.winterVon, function () {});
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.season.winterUntil', werte.winterBis, function () {});
        });
    }

    var bwPause = { aktiv: false, von: '', bis: '', loaded: false, loading: false, at: 0 };

    function pauseParse(val) {
        var m = String(val || '').trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
        if (!m) {
            return null;
        }
        var tag = parseInt(m[1], 10);
        var monat = parseInt(m[2], 10);
        var jahr = parseInt(m[3], 10);
        var d = new Date(jahr, monat - 1, tag);
        if (d.getFullYear() !== jahr || d.getMonth() !== monat - 1 || d.getDate() !== tag) {
            return null;
        }
        d.setHours(0, 0, 0, 0);
        return d;
    }

    function pauseFormat(d) {
        var tag = d.getDate();
        var monat = d.getMonth() + 1;
        return (tag < 10 ? '0' : '') + tag + '.' + (monat < 10 ? '0' : '') + monat + '.' + d.getFullYear();
    }

    function pauseHeute() {
        var n = new Date();
        n.setHours(0, 0, 0, 0);
        return n;
    }

    function pauseDefaultBis(von) {
        var bis = new Date(von.getFullYear(), 1, 28);
        if (bis < von) {
            bis = new Date(von.getFullYear() + 1, 1, 28);
        }
        return bis;
    }

    function pauseMonatCode(val) {
        var m = String(val || '').trim().match(/^(\d{1,2})\.(\d{1,2})/);
        if (!m) {
            return null;
        }
        var tag = parseInt(m[1], 10);
        var monat = parseInt(m[2], 10);
        if (tag < 1 || tag > 31 || monat < 1 || monat > 12) {
            return null;
        }
        return monat * 100 + tag;
    }

    function pauseKurzAnzeige(val) {
        var m = String(val || '').trim().match(/^(\d{1,2})\.(\d{1,2})/);
        if (!m) {
            return '';
        }
        var tag = m[1].length < 2 ? '0' + m[1] : m[1];
        var monat = m[2].length < 2 ? '0' + m[2] : m[2];
        return tag + '.' + monat;
    }

    function pauseZeitraumGueltig() {
        return pauseMonatCode(bwPause.von) != null && pauseMonatCode(bwPause.bis) != null;
    }

    function pauseAnzeige() {
        var von = pauseKurzAnzeige(bwPause.von);
        var bis = pauseKurzAnzeige(bwPause.bis);
        var text = 'von–bis wählen';
        if (von && bis) {
            text = von + '–' + bis;
        }
        return { on: !!bwPause.aktiv, text: text };
    }

    function loadPause(doc, done) {
        if (bwPause.loading) {
            if (done) {
                done();
            }
            return;
        }
        bwPause.loading = true;
        bwPause.at = Date.now();
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                bwPause.loading = false;
                if (done) {
                    done();
                }
                return;
            }
            var left = 3;
            function fin() {
                left -= 1;
                if (left > 0) {
                    return;
                }
                bwPause.loaded = true;
                bwPause.loading = false;
                if (done) {
                    done();
                }
            }
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.active', function (e, state) {
                if (!e && state && Object.prototype.hasOwnProperty.call(state, 'val')) {
                    bwPause.aktiv = state.val === true || state.val === 1 || String(state.val).toLowerCase() === 'true';
                }
                fin();
            });
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.from', function (e, state) {
                if (!e && state && state.val) {
                    bwPause.von = String(state.val);
                }
                fin();
            });
            getStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.to', function (e, state) {
                if (!e && state && state.val) {
                    bwPause.bis = String(state.val);
                }
                fin();
            });
        });
    }

    function writePause(doc, werte, done) {
        if (werte.von) {
            bwPause.von = werte.von;
        }
        if (werte.bis) {
            bwPause.bis = werte.bis;
        }
        if (typeof werte.aktiv === 'boolean') {
            bwPause.aktiv = werte.aktiv;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || 'keine Verbindung');
                }
                return;
            }
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.from', bwPause.von || '', function () {
                setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.to', bwPause.bis || '', function () {
                    setStateViaAdmin(socket, BW_ADAPTER_NS + '.control.pause.active', !!bwPause.aktiv, function () {
                        if (done) {
                            done(null);
                        }
                    });
                });
            });
        });
    }

    function openPauseDialog(doc, zeitRow, danachEin) {
        var alt = doc.querySelector('[data-bw-saison-dialog="1"]');
        if (alt) {
            alt.remove();
        }
        var heute = pauseHeute();
        var vonDat = pauseParse(bwPause.von) || heute;
        var bisDat = pauseParse(bwPause.bis) || pauseDefaultBis(vonDat);
        if (bisDat < vonDat) {
            bisDat = pauseDefaultBis(vonDat);
        }
        var werte = { von: pauseFormat(vonDat), bis: pauseFormat(bisDat) };
        var overlay = doc.createElement('div');
        overlay.setAttribute('data-bw-saison-dialog', '1');
        var panel = doc.createElement('div');
        panel.setAttribute('data-bw-saison-panel', '1');
        panel.innerHTML = '<h3>Winterpause</h3>' +
            '<p>Im festgelegten Zeitraum wird nicht bewässert. Danach läuft die Zeitschaltung wieder so, wie sie oben eingerichtet ist.</p>';
        var felder = [['von', 'Von'], ['bis', 'Bis']];
        var inputs = {};
        var fokus = 'von';
        var calHost = doc.createElement('div');
        calHost.setAttribute('data-bw-saison-cal', '1');
        function paintCal() {
            calHost.innerHTML = '';
            var current = pauseParse(inputs[fokus].value) || (fokus === 'von' ? vonDat : bisDat);
            var monat = current.getMonth() + 1;
            var jahr = current.getFullYear();
            var yearRow = doc.createElement('div');
            yearRow.style.display = 'flex';
            yearRow.style.gap = '6px';
            yearRow.style.alignItems = 'center';
            yearRow.style.width = '100%';
            yearRow.style.marginBottom = '6px';
            [['−', -1], [String(jahr), 0], ['+', 1]].forEach(function (pair) {
                var b = doc.createElement('button');
                b.type = 'button';
                b.textContent = pair[0];
                if (pair[1] === 0) {
                    b.style.fontWeight = '700';
                }
                b.addEventListener('click', function () {
                    if (!pair[1]) {
                        return;
                    }
                    var next = new Date(jahr, monat - 1, Math.min(current.getDate(), 28));
                    next.setFullYear(jahr + pair[1]);
                    inputs[fokus].value = pauseFormat(next);
                    paintCal();
                });
                yearRow.appendChild(b);
            });
            calHost.appendChild(yearRow);
            var names = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
            names.forEach(function (name, idx) {
                var b = doc.createElement('button');
                b.type = 'button';
                b.textContent = name;
                if (idx + 1 === monat) {
                    b.style.background = '#1565c0';
                    b.style.color = '#fff';
                }
                b.addEventListener('click', function () {
                    var tag = current.getDate();
                    var probe = new Date(jahr, idx + 1, 0).getDate();
                    inputs[fokus].value = pauseFormat(new Date(jahr, idx, Math.min(tag, probe)));
                    paintCal();
                });
                calHost.appendChild(b);
            });
            var tage = new Date(jahr, monat, 0).getDate();
            var t;
            for (t = 1; t <= tage; t += 1) {
                var day = doc.createElement('button');
                day.type = 'button';
                day.textContent = String(t);
                if (t === current.getDate()) {
                    day.style.background = '#1565c0';
                    day.style.color = '#fff';
                }
                day.addEventListener('click', function (ev) {
                    var n = parseInt(ev.currentTarget.textContent, 10);
                    inputs[fokus].value = pauseFormat(new Date(jahr, monat - 1, n));
                    paintCal();
                });
                calHost.appendChild(day);
            }
        }
        felder.forEach(function (pair) {
            var wrap = doc.createElement('label');
            wrap.setAttribute('data-bw-saison-field', '1');
            var title = doc.createElement('span');
            title.textContent = pair[1];
            var input = doc.createElement('input');
            input.value = werte[pair[0]];
            input.addEventListener('focus', function () {
                fokus = pair[0];
                paintCal();
            });
            inputs[pair[0]] = input;
            wrap.appendChild(title);
            wrap.appendChild(input);
            panel.appendChild(wrap);
        });
        panel.appendChild(calHost);
        paintCal();
        var actions = doc.createElement('div');
        actions.setAttribute('data-bw-saison-actions', '1');
        var cancel = doc.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Abbrechen';
        cancel.addEventListener('click', function () {
            overlay.remove();
        });
        var ok = doc.createElement('button');
        ok.type = 'button';
        ok.textContent = 'Übernehmen';
        ok.style.background = '#1565c0';
        ok.style.color = '#fff';
        ok.style.border = 'none';
        ok.style.borderRadius = '8px';
        ok.style.padding = '6px 12px';
        ok.addEventListener('click', function () {
            var von = pauseParse(inputs.von.value);
            var bis = pauseParse(inputs.bis.value);
            if (!von || !bis || bis < von) {
                return;
            }
            writePause(doc, {
                von: pauseFormat(von),
                bis: pauseFormat(bis),
                aktiv: danachEin ? true : !!bwPause.aktiv
            }, function () {
                overlay.remove();
                applyTab2Saison(doc, zeitRow);
            });
        });
        actions.appendChild(cancel);
        actions.appendChild(ok);
        panel.appendChild(actions);
        overlay.appendChild(panel);
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) {
                overlay.remove();
            }
        });
        doc.body.appendChild(overlay);
    }

    function applyTab2Saison(doc, zeitRow) {
        if (!isTab2ZeiteinstellungActive(doc) || !zeitRow || !zeitRow.parentElement) {
            return;
        }
        hideSaisonNativeFields(doc);
        var row = zeitRow.querySelector('[data-bw-saison-row="1"]');
        if (!row && zeitRow.parentElement) {
            row = zeitRow.parentElement.querySelector('[data-bw-saison-row="1"]');
        }
        if (!row) {
            row = doc.createElement('div');
            row.setAttribute('data-bw-saison-row', '1');
        }
        if (row.parentElement !== zeitRow) {
            zeitRow.appendChild(row);
        }
        var btn = row.querySelector('[data-bw-saison-toggle="1"]');
        if (!btn) {
            btn = doc.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-saison-toggle', '1');
            btn.setAttribute('data-bw-active-toggle', '1');
            ensureActiveKnob(btn);
            row.appendChild(btn);
        }
        if (btn.getAttribute('data-bw-pause-click') !== '1527') {
            if (btn.getAttribute('data-bw-pause-click') === '1' && btn.parentNode) {
                var neuPause = btn.cloneNode(true);
                btn.parentNode.replaceChild(neuPause, btn);
                btn = neuPause;
            }
            btn.setAttribute('data-bw-pause-click', '1527');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var next = btn.getAttribute('data-bw-active') !== '1';
                if (!next) {
                    bwPause.aktiv = false;
                    writePause(doc, { aktiv: false }, function () {
                        applyTab2Saison(doc, zeitRow);
                    });
                    return;
                }
                if (!pauseZeitraumGueltig()) {
                    openPauseDialog(doc, zeitRow, true);
                    return;
                }
                bwPause.aktiv = true;
                writePause(doc, { aktiv: true }, function () {
                    applyTab2Saison(doc, zeitRow);
                });
            }, true);
        }
        var name = row.querySelector('[data-bw-saison-name="1"]');
        if (!name) {
            name = doc.createElement('span');
            name.setAttribute('data-bw-saison-name', '1');
            row.appendChild(name);
        }
        name.textContent = 'Winterpause';
        var zeit = row.querySelector('[data-bw-saison-zeit="1"]');
        if (!zeit) {
            zeit = doc.createElement('span');
            zeit.setAttribute('data-bw-saison-zeit', '1');
            row.appendChild(zeit);
        }
        var open = row.querySelector('[data-bw-saison-open="1"]');
        if (!open || open.getAttribute('data-bw-pause-open') !== '1') {
            if (open) {
                open.remove();
            }
            open = doc.createElement('button');
            open.type = 'button';
            open.setAttribute('data-bw-saison-open', '1');
            open.setAttribute('data-bw-pause-open', '1');
            open.textContent = 'Zeitraum';
            open.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openPauseDialog(doc, zeitRow, false);
            });
            row.appendChild(open);
        }
        var ansicht = pauseAnzeige();
        styleActiveToggle(btn);
        syncActiveKnobPosition(btn, ansicht.on);
        btn.setAttribute('data-bw-active', ansicht.on ? '1' : '0');
        btn.style.setProperty('background', ansicht.on ? '#c62828' : BW_SWITCH_OFF, 'important');
        btn.style.setProperty('background-color', ansicht.on ? '#c62828' : BW_SWITCH_OFF, 'important');
        btn.setAttribute('aria-checked', ansicht.on ? 'true' : 'false');
        setTooltip(btn, ansicht.on ? 'Winterpause ausschalten' : 'Winterpause einschalten');
        name.style.setProperty('color', ansicht.on ? '#c62828' : '#616161', 'important');
        zeit.textContent = ansicht.text;
        if (!bwPause.loading && (!bwPause.loaded || Date.now() - bwPause.at > 8000)) {
            loadPause(doc, function () {
                if (zeitRow.isConnected) {
                    applyTab2Saison(doc, zeitRow);
                }
            });
        }
        applyTab2Nachtruhe(doc, zeitRow);
    }

    var bwNacht = { aktiv: false, von: '22:00', bis: '06:00', loading: false, loaded: false, at: 0 };
    var BW_NACHT_AKTIV = '.gardenPumpControl.config.nightQuietActive';
    var BW_NACHT_VON = '.gardenPumpControl.config.nightQuietFrom';
    var BW_NACHT_BIS = '.gardenPumpControl.config.nightQuietUntil';

    function nachtruheNorm(raw, fallback) {
        var m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
        if (!m) {
            return fallback || '22:00';
        }
        var h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
        var min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
        return (h < 10 ? '0' : '') + h + ':' + (min < 10 ? '0' : '') + min;
    }

    function loadNacht(doc, done) {
        if (bwNacht.loading) {
            if (done) {
                done();
            }
            return;
        }
        bwNacht.loading = true;
        bwNacht.at = Date.now();
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                bwNacht.loading = false;
                if (done) {
                    done();
                }
                return;
            }
            var left = 3;
            function fin() {
                left -= 1;
                if (left > 0) {
                    return;
                }
                bwNacht.loaded = true;
                bwNacht.loading = false;
                if (done) {
                    done();
                }
            }
            getStateViaAdmin(socket, BW_ADAPTER_NS + BW_NACHT_AKTIV, function (e, state) {
                if (!e && state && Object.prototype.hasOwnProperty.call(state, 'val')) {
                    bwNacht.aktiv = state.val === true || state.val === 1 || String(state.val).toLowerCase() === 'true';
                }
                fin();
            });
            getStateViaAdmin(socket, BW_ADAPTER_NS + BW_NACHT_VON, function (e, state) {
                if (!e && state && state.val) {
                    bwNacht.von = nachtruheNorm(state.val, '22:00');
                }
                fin();
            });
            getStateViaAdmin(socket, BW_ADAPTER_NS + BW_NACHT_BIS, function (e, state) {
                if (!e && state && state.val) {
                    bwNacht.bis = nachtruheNorm(state.val, '06:00');
                }
                fin();
            });
        });
    }

    function writeNacht(doc, werte, done) {
        if (werte.von) {
            bwNacht.von = nachtruheNorm(werte.von, bwNacht.von);
        }
        if (werte.bis) {
            bwNacht.bis = nachtruheNorm(werte.bis, bwNacht.bis);
        }
        if (typeof werte.aktiv === 'boolean') {
            bwNacht.aktiv = werte.aktiv;
        }
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                if (done) {
                    done(err || 'keine Verbindung');
                }
                return;
            }
            function setMany(ids, val, next) {
                var i = 0;
                function step(e) {
                    if (e || i >= ids.length) {
                        next(e || null);
                        return;
                    }
                    setStateViaAdmin(socket, ids[i], val, function (err2) {
                        i += 1;
                        step(err2);
                    });
                }
                step(null);
            }
            setMany([BW_ADAPTER_NS + BW_NACHT_VON], bwNacht.von || '22:00', function () {
                setMany([BW_ADAPTER_NS + BW_NACHT_BIS], bwNacht.bis || '06:00', function () {
                    setMany([BW_ADAPTER_NS + BW_NACHT_AKTIV], !!bwNacht.aktiv, function () {
                        if (done) {
                            done(null);
                        }
                    });
                });
            });
        });
    }

    function applyTab2Nachtruhe(doc, zeitRow) {
        if (!isTab2ZeiteinstellungActive(doc) || !zeitRow || !zeitRow.parentElement) {
            return;
        }
        var row = zeitRow.querySelector('[data-bw-nacht-row="1"]');
        if (!row && zeitRow.parentElement) {
            row = zeitRow.parentElement.querySelector('[data-bw-nacht-row="1"]');
        }
        if (!row) {
            row = doc.createElement('div');
            row.setAttribute('data-bw-nacht-row', '1');
        }
        if (row.parentElement !== zeitRow) {
            zeitRow.appendChild(row);
        }
        var btn = row.querySelector('[data-bw-nacht-toggle="1"]');
        if (!btn) {
            btn = doc.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-nacht-toggle', '1');
            btn.setAttribute('data-bw-active-toggle', '1');
            ensureActiveKnob(btn);
            row.appendChild(btn);
        }
        if (btn.getAttribute('data-bw-nacht-click') !== '1') {
            btn.setAttribute('data-bw-nacht-click', '1');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var next = btn.getAttribute('data-bw-active') !== '1';
                writeNacht(doc, { aktiv: next }, function () {
                    applyTab2Nachtruhe(doc, zeitRow);
                });
            }, true);
        }
        var name = row.querySelector('[data-bw-nacht-name="1"]');
        if (!name) {
            name = doc.createElement('span');
            name.setAttribute('data-bw-nacht-name', '1');
            row.appendChild(name);
        }
        name.textContent = 'Nachtruhe, alle Pumpen';
        setTooltip(name, 'Eigene Zeit für alle Pumpen. Liegt über der Nachtruhe der einzelnen Pumpe in der Pumpensteuerung.');
        function nachtZeitKnopf(attr, key, fallback) {
            var feld = row.querySelector('[data-bw-nacht-' + attr + '="1"]');
            if (!feld || feld.tagName !== 'BUTTON') {
                var neu = doc.createElement('button');
                neu.type = 'button';
                neu.setAttribute('data-bw-nacht-' + attr, '1');
                if (feld && feld.parentNode) {
                    feld.parentNode.replaceChild(neu, feld);
                } else {
                    row.appendChild(neu);
                }
                feld = neu;
            }
            if (feld.getAttribute('data-bw-nacht-pick') !== '1') {
                feld.setAttribute('data-bw-nacht-pick', '1');
                feld.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    var start = feld.getAttribute('data-bw-nacht-wert') || fallback;
                    showTab2AnalogClockModal(doc, start, function (value, action) {
                        if (action !== 'ok' || !String(value || '').trim().match(/^(\d{1,2}):(\d{2})/)) {
                            return;
                        }
                        var werte = {};
                        werte[key] = nachtruheNorm(value, fallback);
                        writeNacht(doc, werte, function () {
                            applyTab2Nachtruhe(doc, zeitRow);
                        });
                    }, true);
                });
            }
            var gezeigt = nachtruheNorm(key === 'von' ? bwNacht.von : bwNacht.bis, fallback);
            feld.textContent = gezeigt;
            feld.setAttribute('data-bw-nacht-wert', gezeigt);
            setTooltip(feld, 'Zeit wählen');
        }
        nachtZeitKnopf('von', 'von', '22:00');
        nachtZeitKnopf('bis', 'bis', '06:00');
        var zeitAlt = row.querySelector('[data-bw-nacht-zeit="1"]');
        if (zeitAlt) {
            zeitAlt.remove();
        }
        styleActiveToggle(btn);
        syncActiveKnobPosition(btn, !!bwNacht.aktiv);
        btn.setAttribute('data-bw-active', bwNacht.aktiv ? '1' : '0');
        btn.style.setProperty('background', bwNacht.aktiv ? '#1565c0' : BW_SWITCH_OFF, 'important');
        btn.style.setProperty('background-color', bwNacht.aktiv ? '#1565c0' : BW_SWITCH_OFF, 'important');
        btn.setAttribute('aria-checked', bwNacht.aktiv ? 'true' : 'false');
        setTooltip(btn, bwNacht.aktiv ? 'Nachtruhe für alle Pumpen ausschalten' : 'Nachtruhe für alle Pumpen einschalten');
        name.style.setProperty('color', bwNacht.aktiv ? '#1565c0' : '#616161', 'important');
        if (!bwNacht.loading && (!bwNacht.loaded || Date.now() - bwNacht.at > 8000)) {
            loadNacht(doc, function () {
                if (zeitRow.isConnected) {
                    applyTab2Nachtruhe(doc, zeitRow);
                }
            });
        }
    }

    function isPumpMasterLabel(text) {
        var label = String(text || '').replace(/\s+/g, ' ').trim();
        return label === 'Pumpensteuerung' || label === 'Pump control' || label === 'Manual/Auto';
    }

    function findPumpModeInput(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return null;
        }
        var labels = root.querySelectorAll('.MuiFormControlLabel-root');
        var i;
        for (i = 0; i < labels.length; i += 1) {
            if (labels[i].closest('.MuiTable-root')) {
                continue;
            }
            var labelNode = labels[i].querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
            var labelText = labelNode ? labelNode.textContent : labels[i].textContent;
            if (!isPumpMasterLabel(labelText)) {
                continue;
            }
            var fromLabel = labels[i].querySelector('input[type="checkbox"]');
            if (fromLabel) {
                return fromLabel;
            }
        }
        var inputs = root.querySelectorAll('input[type="checkbox"]');
        for (i = 0; i < inputs.length; i += 1) {
            var inp = inputs[i];
            if (inp.closest('.MuiTable-root')) {
                continue;
            }
            var key = ((inp.getAttribute('name') || '') + ' ' + (inp.id || '')).toLowerCase();
            if (key.indexOf('pumpmodus') >= 0) {
                return inp;
            }
        }
        return null;
    }

    function syncPumpMasterDim(doc, on) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return;
        }
        root.querySelectorAll('[data-bw-pump-dim="1"]').forEach(function (el) {
            el.removeAttribute('data-bw-pump-dim');
            el.style.removeProperty('filter');
            el.style.removeProperty('opacity');
        });
        if (on) {
            return;
        }
        var row = root.querySelector('[data-bw-pump-mode-row="1"]');
        var table = null;
        var tables = root.querySelectorAll('.MuiTable-root[data-bw-pump-table="1"]');
        var ti;
        for (ti = 0; ti < tables.length; ti += 1) {
            if (isPurePumpTable(tables[ti])) {
                table = tables[ti];
                break;
            }
        }
        if (!row || !table || row.contains(table)) {
            return;
        }
        var node = row;
        while (node && node.parentElement && node !== root) {
            var parent = node.parentElement;
            var past = false;
            var targets = [];
            var i;
            for (i = 0; i < parent.children.length; i += 1) {
                var child = parent.children[i];
                if (child === node || child.contains(row)) {
                    past = true;
                    continue;
                }
                if (past) {
                    targets.push(child);
                }
            }
            var hitsTable = false;
            for (i = 0; i < targets.length; i += 1) {
                if (targets[i] === table || targets[i].contains(table)) {
                    hitsTable = true;
                    break;
                }
            }
            if (hitsTable) {
                targets.forEach(function (el) {
                    if (el.contains(row)) {
                        return;
                    }
                    el.setAttribute('data-bw-pump-dim', '1');
                    el.style.setProperty('filter', 'grayscale(1)', 'important');
                    el.style.setProperty('opacity', '0.68', 'important');
                });
                return;
            }
            node = parent;
        }
    }

    function syncPumpModeToggle(btn, checked) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-active', checked ? '1' : '0');
        btn.setAttribute('aria-pressed', checked ? 'true' : 'false');
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('role', 'switch');
        setTooltip(btn, checked
            ? 'Pumpensteuerung ist an – alle Pumpen ein'
            : 'Pumpensteuerung ist aus – alle Pumpen aus, nur Ventile ohne Pumpe');
        syncActiveKnobPosition(btn, checked);
        syncPressableVisual(btn);
        var row = btn.closest('[data-bw-pump-mode-row="1"]');
        if (row) {
            row.setAttribute('data-bw-pump-on', checked ? '1' : '0');
            var label = row.querySelector('.MuiFormControlLabel-label');
            if (label) {
                label.style.setProperty('color', checked ? ZEIT_MASTER_TEXT_ON : ZEIT_MASTER_TEXT_OFF, 'important');
                label.style.setProperty('font-weight', '700', 'important');
            }
        }
        syncPumpMasterDim(btn.ownerDocument, checked);
        if (tipAnchor === btn) {
            var tipText = btn.getAttribute('data-bw-tooltip');
            if (tipText) {
                showTipLayer(btn.ownerDocument, btn, tipText);
            }
        }
    }

    function schalteAllePumpen(doc, an) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return;
        }
        var tables = root.querySelectorAll('.MuiTable-root[data-bw-pump-table="1"]');
        var i;
        var r;
        for (i = 0; i < tables.length; i += 1) {
            var table = tables[i];
            if (!isPurePumpTable(table)) {
                continue;
            }
            var rows = getVentilDataRows(table);
            for (r = 0; r < rows.length; r += 1) {
                var row = rows[r];
                var cell = getActiveCell(row);
                if (!cell) {
                    continue;
                }
                var input = cell.querySelector('input[type="checkbox"]');
                var jetzt = readActiveChecked(cell);
                if (input && jetzt !== !!an) {
                    input.click();
                } else {
                    pushPumpActiveState(row, table, !!an);
                    var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
                    if (toggle) {
                        syncActiveToggle(toggle, !!an);
                    }
                }
            }
        }
    }

    function togglePumpModeSwitch(doc, input, nativeRoot, btn) {
        if (!input || !btn) {
            return;
        }
        var next = !readTab2ZeitChecked(input, nativeRoot);
        syncPumpModeToggle(btn, next);
        var target = nativeRoot || input;
        target.click();
        window.setTimeout(function () {
            var ist = readTab2ZeitChecked(input, nativeRoot);
            syncPumpModeToggle(btn, ist);
            schalteAllePumpen(doc, ist);
        }, 40);
    }

    function applyPumpModeSwitch(doc) {
        var input = findPumpModeInput(doc);
        if (!input) {
            return;
        }
        var nativeRoot = findNativeToggleRoot(input);
        if (!nativeRoot) {
            return;
        }
        var formLabel = input.closest('.MuiFormControlLabel-root');
        var row = input.closest('.MuiGrid-item, .MuiGrid2-root, .MuiFormControl-root') || formLabel;
        if (!row) {
            return;
        }
        row.setAttribute('data-bw-pump-mode-row', '1');
        row.style.setProperty('overflow', 'visible', 'important');
        row.style.setProperty('flex-direction', 'row', 'important');
        row.style.setProperty('justify-content', 'flex-start', 'important');
        row.style.setProperty('align-items', 'center', 'important');
        row.style.setProperty('padding-left', '0', 'important');
        if (formLabel) {
            formLabel.style.setProperty('margin-left', '0', 'important');
            formLabel.style.setProperty('margin-right', '0', 'important');
            formLabel.style.setProperty('justify-content', 'flex-start', 'important');
            var labelNode = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
            if (labelNode) {
                labelNode.style.setProperty('order', '2', 'important');
            }
        }
        hideNativeActiveCheckbox(nativeRoot);
        var switchHost = row.querySelector('[data-bw-pump-mode-host="1"]');
        if (!switchHost) {
            switchHost = doc.createElement('span');
            switchHost.setAttribute('data-bw-pump-mode-host', '1');
            if (formLabel) {
                var labelEl = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
                if (labelEl) {
                    formLabel.insertBefore(switchHost, labelEl);
                } else {
                    formLabel.insertBefore(switchHost, nativeRoot);
                }
            } else {
                row.insertBefore(switchHost, row.firstChild);
            }
        }
        switchHost.style.setProperty('order', '1', 'important');
        var btn = switchHost.querySelector('[data-bw-pump-mode-toggle="1"]');
        if (btn && btn.getAttribute('data-bw-pump-bind') !== String(BW_LAYOUT_VER)) {
            btn.remove();
            btn = null;
        }
        if (!btn) {
            btn = doc.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-pump-mode-toggle', '1');
            btn.setAttribute('data-bw-pump-bind', String(BW_LAYOUT_VER));
            btn.setAttribute('data-bw-active-toggle', '1');
            btn.setAttribute('data-bw-toggle-kind', 'zeit-master');
            ensureActiveKnob(btn);
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                togglePumpModeSwitch(doc, input, nativeRoot, btn);
            }, true);
            switchHost.appendChild(btn);
        }
        if (!input.hasAttribute('data-bw-pump-mode-listener')) {
            input.setAttribute('data-bw-pump-mode-listener', '1');
            input.addEventListener('change', function () {
                syncPumpModeToggle(btn, readTab2ZeitChecked(input, nativeRoot));
            });
        }
        styleActiveToggle(btn);
        var masterAn = readTab2ZeitChecked(input, nativeRoot);
        syncPumpModeToggle(btn, masterAn);
        if (doc.documentElement && doc.documentElement.getAttribute('data-bw-pump-aligned') !== '1') {
            doc.documentElement.setAttribute('data-bw-pump-aligned', '1');
            if (!masterAn) {
                schalteAllePumpen(doc, false);
            }
        }
        wireActionPressAnimation(btn);
    }

    function findVentilModeInput(doc) {
        var root = getAdapterRoot(doc);
        if (!root) {
            return null;
        }
        var inputs = root.querySelectorAll('input[type="checkbox"]');
        var i;
        for (i = 0; i < inputs.length; i += 1) {
            var inp = inputs[i];
            if (inp.closest('.MuiTable-root')) {
                continue;
            }
            var key = ((inp.getAttribute('name') || '') + ' ' + (inp.id || '')).toLowerCase();
            if (key.indexOf('ventilmodus') >= 0) {
                return inp;
            }
            var modusText = zeitMasterLabelText(inp);
            if (modusText === 'Manuell/Zeitsteuerung' || modusText === 'Manual / Time control' || modusText === 'Manuall/Zeitsteuerung') {
                return inp;
            }
        }
        return null;
    }

    function syncVentilModeToggle(btn, checked) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-active', checked ? '1' : '0');
        btn.setAttribute('aria-pressed', checked ? 'true' : 'false');
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('role', 'switch');
        setTooltip(btn, checked ? 'Zeitsteuerung ist aktiv – klicken für Manuell' : 'Manuell ist aktiv – klicken für Zeitsteuerung');
        syncActiveKnobPosition(btn, checked);
        syncPressableVisual(btn);
        var row = btn.closest('[data-bw-ventil-mode-row="1"]');
        if (row) {
            var label = row.querySelector('.MuiFormControlLabel-label');
            if (label) {
                label.style.setProperty('color', checked ? ZEIT_MASTER_TEXT_ON : ZEIT_MASTER_TEXT_OFF, 'important');
                label.style.setProperty('font-weight', '700', 'important');
            }
        }
    }

    function reactFiberOf(node) {
        if (!node) {
            return null;
        }
        var keys = Object.keys(node);
        var i;
        for (i = 0; i < keys.length; i += 1) {
            if (keys[i].indexOf('__reactFiber') === 0) {
                return node[keys[i]];
            }
        }
        return null;
    }

    function commitJsonConfigAttr(input, attr, value) {
        var fiber = reactFiberOf(input);
        var wrote = false;
        var n = 0;
        while (fiber && n < 50) {
            var props = fiber.memoizedProps;
            if (props && typeof props.onChange === 'function') {
                if (!props.attr || props.attr === attr) {
                    props.onChange(attr, value);
                    wrote = true;
                    if (!props.attr) {
                        break;
                    }
                }
            }
            fiber = fiber.return;
            n += 1;
        }
        return wrote;
    }

    function findJsonConfigSaveOwner(doc) {
        var configDoc = getSmartWateringConfigDoc(doc);
        if (!configDoc) {
            return null;
        }
        var starts = [];
        var saveBtn = configDoc.querySelector('button[aria-label="Save"], button[aria-label="Speichern"], button[aria-label="Save and close"]');
        if (saveBtn) {
            starts.push(saveBtn);
        }
        var modeInput = findVentilModeInput(configDoc);
        if (modeInput) {
            starts.push(modeInput);
        }
        var si;
        for (si = 0; si < starts.length; si += 1) {
            var fiber = getReactFiberHost(starts[si]) || reactFiberOf(starts[si]);
            var n = 0;
            while (fiber && n < 80) {
                var node = fiber.stateNode;
                if (node && node.state && node.state.data && typeof node.onSave === 'function' && typeof node.setState === 'function') {
                    return node;
                }
                fiber = fiber.return;
                n += 1;
            }
        }
        return null;
    }

    var bwVentilModusSoll = null;
    var bwVentilModusPushed = null;
    var bwVentilModusGespeichertBis = 0;
    var BW_VENTIL_MODUS_STORE = 'bwTab1VentilModus';

    function readStoredVentilModus() {
        try {
            var raw = sessionStorage.getItem(BW_VENTIL_MODUS_STORE);
            if (!raw) {
                return null;
            }
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.v !== 'boolean' || Date.now() - parsed.t > 120000) {
                sessionStorage.removeItem(BW_VENTIL_MODUS_STORE);
                return null;
            }
            return parsed.v;
        } catch (eStore) {
            return null;
        }
    }

    function storeVentilModus(wert) {
        bwVentilModusSoll = !!wert;
        try {
            sessionStorage.setItem(BW_VENTIL_MODUS_STORE, JSON.stringify({ v: !!wert, t: Date.now() }));
        } catch (eStore) {}
    }

    function ventilModusWahl() {
        if (bwVentilModusSoll !== null) {
            return bwVentilModusSoll;
        }
        var stored = readStoredVentilModus();
        if (stored !== null) {
            bwVentilModusSoll = stored;
        }
        return bwVentilModusSoll;
    }

    function copyConfigData(data) {
        var nextData = {};
        var key;
        if (!data) {
            return nextData;
        }
        for (key in data) {
            if (Object.prototype.hasOwnProperty.call(data, key)) {
                nextData[key] = data[key];
            }
        }
        return nextData;
    }

    function wrapVentilModusSave(owner) {
        if (!owner || owner._bwModusSaveWrapped || typeof owner.onSave !== 'function') {
            return;
        }
        owner._bwModusSaveWrapped = true;
        var origSave = owner.onSave;
        var origGet = typeof owner.getInstanceObject === 'function' ? owner.getInstanceObject : null;
        if (origGet) {
            owner.getInstanceObject = function () {
                var self = this;
                var pending = origGet.apply(self, arguments);
                if (!pending || typeof pending.then !== 'function') {
                    return pending;
                }
                return pending.then(function (obj) {
                    var soll = ventilModusWahl();
                    if (soll !== null && self.state && self.state.data) {
                        self.state.data.ventilModus = !!soll;
                        self.state.data.schleifeAktiv = !!soll;
                    }
                    return obj;
                });
            };
        }
        owner.onSave = function (doSave, andClose) {
            var self = this;
            var soll = ventilModusWahl();
            if (doSave && soll !== null && self.state && self.state.data) {
                self.state.data.ventilModus = !!soll;
                self.state.data.schleifeAktiv = !!soll;
                storeVentilModus(soll);
            }
            var ret = origSave.apply(self, arguments);
            if (!doSave || soll === null) {
                return ret;
            }
            var finish = function () {
                if (self.state && self.state.data) {
                    self.state.data.ventilModus = !!soll;
                    self.state.data.schleifeAktiv = !!soll;
                }
                self._bwModusBaseline = { ventilModus: !!soll, schleifeAktiv: !!soll };
                bwZeitsteuerungLive = !!soll;
                bwVentilModeFromDp = true;
                bwVentilModeHoldUntil = Date.now() + 20000;
                bwVentilModusPushed = null;
                bwVentilModusGespeichertBis = Date.now() + 2500;
                storeVentilModus(soll);
                var liveDoc = getSmartWateringConfigDoc(document);
                if (liveDoc) {
                    syncGespeichertenVentilModus(liveDoc);
                }
            };
            if (ret && typeof ret.then === 'function') {
                return ret.then(function (value) {
                    finish();
                    return value;
                }, function (err) {
                    finish();
                    throw err;
                });
            }
            finish();
            return ret;
        };
    }

    function syncGespeichertenVentilModus(doc) {
        var soll = ventilModusWahl();
        var owner = findJsonConfigSaveOwner(doc);
        wrapVentilModusSave(owner);
        if (soll === null) {
            return;
        }
        bwZeitsteuerungLive = !!soll;
        bwVentilModeFromDp = true;
        if (Date.now() + 20000 > bwVentilModeHoldUntil) {
            bwVentilModeHoldUntil = Date.now() + 20000;
        }
        if (owner && owner.state && owner.state.data && !!owner.state.data.ventilModus !== !!soll) {
            var nextData = copyConfigData(owner.state.data);
            nextData.ventilModus = !!soll;
            nextData.schleifeAktiv = !!soll;
            var changed = Date.now() < bwVentilModusGespeichertBis ? false : owner.state.changed === true;
            if (Date.now() >= bwVentilModusGespeichertBis && owner._bwModusBaseline) {
                changed = changed || owner._bwModusBaseline.ventilModus !== !!soll;
            }
            owner.setState({ data: nextData, changed: changed });
        }
        var input = findVentilModeInput(doc);
        if (input) {
            var nativeRoot = findNativeToggleRoot(input);
            setNativeActiveChecked(nativeRoot || input.parentElement, nativeRoot, input, !!soll, true);
        }
        var btn = doc.querySelector('[data-bw-ventil-mode-toggle="1"]');
        if (btn) {
            syncVentilModeToggle(btn, !!soll);
        }
        if (bwVentilModusPushed !== !!soll) {
            bwVentilModusPushed = !!soll;
            commitVentilMode(doc, !!soll);
        }
    }

    function markVentilModusFormDirty(doc, next) {
        var owner = findJsonConfigSaveOwner(doc);
        var wert = !!next;
        storeVentilModus(wert);
        if (!owner || !owner.state || !owner.state.data) {
            return false;
        }
        wrapVentilModusSave(owner);
        if (!owner._bwModusBaseline) {
            owner._bwModusBaseline = {
                ventilModus: !!owner.state.data.ventilModus,
                schleifeAktiv: !!owner.state.data.schleifeAktiv
            };
        }
        owner.state.data.ventilModus = wert;
        owner.state.data.schleifeAktiv = wert;
        var nextData = copyConfigData(owner.state.data);
        nextData.ventilModus = wert;
        nextData.schleifeAktiv = wert;
        var changed = owner.state.changed === true || owner._bwModusBaseline.ventilModus !== wert;
        owner.setState({ data: nextData, changed: changed });
        return true;
    }

    function toggleVentilModeSwitch(input, nativeRoot, btn) {
        if (!btn) {
            return;
        }
        var next = btn.getAttribute('data-bw-active') !== '1';
        syncGemeinsamenZeitmodus(btn.ownerDocument || (input && input.ownerDocument), next);
    }

    function applyVentilModeSwitch(doc) {
        var input = findVentilModeInput(doc);
        if (!input) {
            return;
        }
        var nativeRoot = findNativeToggleRoot(input);
        if (!nativeRoot) {
            return;
        }
        var formLabel = input.closest('.MuiFormControlLabel-root');
        var row = input.closest('.MuiGrid-item, .MuiGrid2-root, .MuiFormControl-root') || formLabel;
        if (!row) {
            return;
        }
        row.setAttribute('data-bw-ventil-mode-row', '1');
        row.style.setProperty('overflow', 'visible', 'important');
        row.style.setProperty('flex-direction', 'row', 'important');
        row.style.setProperty('justify-content', 'flex-start', 'important');
        row.style.setProperty('align-items', 'center', 'important');
        row.style.setProperty('padding-left', '0', 'important');
        if (formLabel) {
            formLabel.style.setProperty('margin-left', '0', 'important');
            formLabel.style.setProperty('margin-right', '0', 'important');
            formLabel.style.setProperty('justify-content', 'flex-start', 'important');
            var labelNode = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
            if (labelNode) {
                labelNode.style.setProperty('order', '2', 'important');
            }
        }
        hideNativeActiveCheckbox(nativeRoot);
        var switchHost = row.querySelector('[data-bw-ventil-mode-host="1"]');
        if (!switchHost) {
            switchHost = doc.createElement('span');
            switchHost.setAttribute('data-bw-ventil-mode-host', '1');
            if (formLabel) {
                var labelEl = formLabel.querySelector('.MuiFormControlLabel-label, .MuiTypography-root');
                if (labelEl) {
                    formLabel.insertBefore(switchHost, labelEl);
                } else {
                    formLabel.insertBefore(switchHost, nativeRoot);
                }
            } else {
                row.insertBefore(switchHost, row.firstChild);
            }
        }
        switchHost.style.setProperty('order', '1', 'important');
        var btn = switchHost.querySelector('[data-bw-ventil-mode-toggle="1"]');
        if (!btn || btn.getAttribute('data-bw-ventil-mode-click-wired') !== '1525') {
            if (btn && btn.parentNode) {
                var neuMode = btn.cloneNode(true);
                btn.parentNode.replaceChild(neuMode, btn);
                btn = neuMode;
            }
            if (!btn) {
                btn = doc.createElement('button');
                btn.type = 'button';
                btn.setAttribute('data-bw-ventil-mode-toggle', '1');
                btn.setAttribute('data-bw-active-toggle', '1');
                btn.setAttribute('data-bw-toggle-kind', 'zeit-master');
                ensureActiveKnob(btn);
                switchHost.appendChild(btn);
            }
            btn.setAttribute('data-bw-ventil-mode-click-wired', '1525');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                var liveDoc = btn.ownerDocument;
                var liveInput = findVentilModeInput(liveDoc) || input;
                var liveRoot = findNativeToggleRoot(liveInput) || nativeRoot;
                toggleVentilModeSwitch(liveInput, liveRoot, btn);
            }, true);
        }
        if (!input.hasAttribute('data-bw-ventil-mode-listener')) {
            input.setAttribute('data-bw-ventil-mode-listener', '1');
            input.addEventListener('change', function () {
                if (bwZeitsteuerungLive !== null && (Date.now() < bwVentilModeHoldUntil || bwVentilModeFromDp)) {
                    syncVentilModeToggle(btn, bwZeitsteuerungLive);
                    return;
                }
                syncVentilModeToggle(btn, readTab2ZeitChecked(input, nativeRoot));
            });
        }
        styleActiveToggle(btn);
        var showZeit = readTab2ZeitChecked(input, nativeRoot);
        var soll = ventilModusWahl();
        if (soll !== null) {
            bwZeitsteuerungLive = !!soll;
            bwVentilModeFromDp = true;
        }
        if (bwZeitsteuerungLive !== null && (Date.now() < bwVentilModeHoldUntil || bwVentilModeFromDp)) {
            showZeit = bwZeitsteuerungLive;
        }
        syncVentilModeToggle(btn, showZeit);
        wireActionPressAnimation(btn);
        applyTab1AusgangLock(doc);
        refreshTab1VentilMode(doc);
        syncGespeichertenVentilModus(doc);
    }

    var bwVentilModeFromDp = false;
    var bwVentilModeLoaded = false;

