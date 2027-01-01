    function computeGreeting() {
        var hour = new Date().getHours();
        if (hour >= 5 && hour < 11) {
            return 'Good morning';
        }
        if (hour >= 11 && hour < 18) {
            return 'Good afternoon';
        }
        if (hour >= 18 && hour < 22) {
            return 'Good evening';
        }
        return 'Good night';
    }

    var METHOD_LABELS = {
        calculation: 'Evapotranspiration calculation',
        fixDay: 'Fixed weekdays'
    };

    function methodControlLabel(value) {
        return METHOD_LABELS[value] || value || '–';
    }

    function readRowData(row, rowIndex) {
        var cells = row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td');
        var data = {
            nr: rowIndex + 1,
            enabled: false,
            sprinkleName: '',
            name: '',
            wateringTime: null,
            methodControlSM: ''
        };
        if (cells[1]) {
            var toggle = cells[1].querySelector('[data-bw-active-toggle="1"]');
            if (toggle) {
                data.enabled = toggle.getAttribute('data-bw-active') === '1';
            } else {
                var cb = cells[1].querySelector('input[type="checkbox"]');
                if (cb) {
                    data.enabled = cb.checked;
                }
            }
        }
        if (cells[3]) {
            var nameInput = cells[3].querySelector('input');
            if (nameInput) {
                data.sprinkleName = String(nameInput.value || '').trim();
            }
        }
        if (cells[4]) {
            var oidInput = cells[4].querySelector('input');
            if (oidInput) {
                data.name = String(oidInput.value || '').trim();
            }
        }
        return data;
    }

    function tryFetchSavedRow(rowIndex, callback) {
        var win = window.parent;
        var i;
        try {
            for (i = 0; i < 6 && win; i += 1) {
                if (win.socket && typeof win.socket.emit === 'function') {
                    win.socket.emit('getObject', 'system.adapter.' + resolveBwAdapterInstanceId(), function (err, obj) {
                        if (!err && obj && obj.native && Array.isArray(obj.native.events) && obj.native.events[rowIndex]) {
                            callback(obj.native.events[rowIndex]);
                            return;
                        }
                        callback(null);
                    });
                    return;
                }
                win = win.parent;
            }
        } catch (e) {}
        callback(null);
    }

    function getStateViaAdmin(socket, stateId, done) {
        if (!socket) {
            done('No admin connection', null);
            return;
        }
        if (typeof socket.getState === 'function') {
            try {
                var p = socket.getState(stateId);
                if (p && typeof p.then === 'function') {
                    p.then(function (state) {
                        done(null, state);
                    }).catch(function (err) {
                        done(adminErrMsg(err) || 'getState failed', null);
                    });
                    return;
                }
            } catch (e) {
                done(adminErrMsg(e) || 'getState failed', null);
                return;
            }
        }
        if (typeof socket.emit === 'function') {
            socket.emit('getState', stateId, function (err, state) {
                done(err ? adminErrMsg(err) : null, state);
            });
            return;
        }
        done('getState unavailable', null);
    }

    function getInitialBwAdapterNamespace() {
        try {
            if (typeof instance !== 'undefined' && /^\d+$/.test(String(instance))) {
                return 'smart-watering.' + instance;
            }
        } catch (eInstance) {}
        return 'smart-watering.' + '0';
    }

    var BW_ADAPTER_NS = getInitialBwAdapterNamespace();

    function resolveBwAdapterInstanceId(doc) {
        var configDoc = getSmartWateringConfigDoc(doc || parentDoc());
        var comp = configDoc ? findAdminConfigPublishTarget(configDoc) : null;
        var inst = null;
        if (comp && comp.props) {
            inst = comp.props.instance || comp.props.adapterInstance || comp.props.name || null;
        }
        if (!inst || String(inst).indexOf('smart-watering') < 0) {
            var root = configDoc ? getAdapterRoot(configDoc) : null;
            var fiber = getReactFiberHost(root);
            var depth = 0;
            while (fiber && depth < 120) {
                var sn = fiber.stateNode;
                if (sn && sn.props) {
                    var cand = sn.props.instance || sn.props.adapterInstance || sn.props.name;
                    if (cand && String(cand).indexOf('smart-watering') >= 0) {
                        inst = cand;
                        break;
                    }
                }
                fiber = fiber.return;
                depth += 1;
            }
        }
        if (!inst || String(inst).indexOf('smart-watering') < 0) {
            try {
                var loc = (configDoc && configDoc.defaultView && configDoc.defaultView.location) ||
                    (window.top && window.top.location) || null;
                var hash = loc ? String(loc.hash || '') : '';
                var path = loc ? String(loc.pathname || '') : '';
                var hm = hash.match(/smart-watering\.(\d+)/i) ||
                    hash.match(/smart-watering\/(\d+)/i) ||
                    path.match(/smart-watering\.(\d+)/i) ||
                    path.match(/smart-watering\/(\d+)/i);
                if (hm) {
                    inst = 'smart-watering.' + hm[1];
                }
            } catch (eLoc) {}
        }
        if (!inst || String(inst).indexOf('smart-watering') < 0) {
            return BW_ADAPTER_NS;
        }
        return String(inst).trim();
    }
    var BW_VENTIL_FIELDS = [
        { path: 'config.wateringDuration', label: 'Watering duration', labelMeta: 'min', type: 'number', min: 1, max: 999, unit: 'min', group: 'water' },
        { path: 'config.repetitions', label: 'Repetitions', labelMeta: 'times', type: 'number', min: 1, max: 99, group: 'water' },
        { path: 'threshold.humidityActive', label: 'Use thresholds', type: 'checkbox', group: 'obj-feucht', hideLabel: true },
        { path: 'config.humiditySensor', label: '', type: 'oid', group: 'obj-feucht' },
        { path: 'threshold.humidityLower', label: 'Lower threshold', type: 'number', min: 0, max: 100, step: 0.1, group: 'obj-feucht', pair: true },
        { path: 'threshold.humidityValue', label: 'Upper threshold', type: 'number', min: 0, max: 100, step: 0.1, group: 'obj-feucht', pair: true },
        { path: 'threshold.humidityComparison', label: 'Invert threshold', type: 'vergleich', group: 'obj-feucht', def: true, hideLabel: true },
        { path: 'threshold.temperatureActive', label: 'Use thresholds', type: 'checkbox', group: 'obj-temp', hideLabel: true },
        { path: 'config.temperatureSensor', label: '', type: 'oid', group: 'obj-temp' },
        { path: 'threshold.temperatureLower', label: 'Lower threshold', type: 'number', min: 0, max: 100, step: 0.1, group: 'obj-temp', pair: true },
        { path: 'threshold.temperatureValue', label: 'Upper threshold', type: 'number', min: 0, max: 100, step: 0.1, group: 'obj-temp', pair: true },
        { path: 'threshold.temperatureComparison', label: 'Invert threshold', type: 'vergleich', group: 'obj-temp', def: true, hideLabel: true },
        { path: 'config.waterType', label: 'Type', type: 'wahl', group: 'obj-wasser', def: 'analog', options: [
            { value: 'analog', label: 'Switch' },
            { value: 'tank', label: 'Digital' }
        ] },
        { path: 'config.waterSensor', label: 'Contact', type: 'oid', group: 'obj-wasser' },
        { path: 'config.waterState', label: 'State', type: 'wahl', group: 'obj-wasser', def: 'ein', options: [
            { value: 'ein', label: 'On blocks' },
            { value: 'aus', label: 'Off blocks' }
        ] },
        { path: 'threshold.waterTime', label: 'Time', type: 'number', min: 0, step: 1, group: 'obj-wasser', def: 0 },
        { path: 'threshold.invertWaterTime', label: 'Invert time', type: 'checkbox', group: 'obj-wasser', hideLabel: true },
        { path: 'threshold.waterLower', label: 'Lower threshold', type: 'number', step: 0.1, group: 'obj-wasser', nur: 'tank', pair: true },
        { path: 'threshold.waterUpper', label: 'Upper threshold', type: 'number', step: 0.1, group: 'obj-wasser', nur: 'tank', pair: true },
        { path: 'threshold.waterComparison', label: 'Invert threshold', type: 'vergleich', group: 'obj-wasser', nur: 'tank', def: true, hideLabel: true },
        { path: 'threshold.waterDelay', label: 'On duration', type: 'number', min: 0, step: 1, group: 'obj-spuel', unit: 's', def: 3 },
        { path: 'threshold.waterDelayOff', label: 'Off duration', type: 'number', min: 0, step: 1, group: 'obj-spuel', unit: 's', def: 3 }
    ];

    var BW_VENTIL_GROUP_KEYS = ['water', 'obj-feucht', 'obj-temp', 'obj-wasser', 'obj-spuel'];

    var BW_VENTIL_LIVE_ROWS = [
        { key: 'wasser-sensor', sensorPath: 'config.waterSensor', label: 'Dry-run contact', meta: '', type: 'sensor', unit: '' },
        { key: 'wasser-lage', label: 'State', meta: 'On/Off', type: 'lage', quelle: 'wasser' },
        { key: 'wasser-zeit', label: 'Time / cycle', meta: 'sec.', type: 'zeit', quelle: 'wasser' },
        { key: 'feucht-sensor', sensorPath: 'config.humiditySensor', label: 'Humidity', meta: '', type: 'sensor', unit: '%' },
        { key: 'feucht-lage', label: 'Humidity', meta: 'Range', type: 'lage', quelle: 'feucht' },
        { key: 'temp-sensor', sensorPath: 'config.temperatureSensor', label: 'Temperature', meta: '', type: 'sensor', unit: '\u00B0C' },
        { key: 'temp-lage', label: 'Temperature', meta: 'Range', type: 'lage', quelle: 'temp' },
        { key: 'gesamtzeit', label: 'Total time', meta: '', type: 'gesamt' },
        { key: 'reparatur', label: 'Repair', meta: '', type: 'hinweis' },
        { key: 'wartung', label: 'Maintenance', meta: '', type: 'hinweis' },
        { key: 'pruefung', label: 'Flush mode', meta: '', type: 'hinweis' },
        { key: 'parallel', label: 'Parallel operation', meta: '', type: 'hinweis' },
        { key: 'wetter-Feuchte', label: 'Weather humidity', meta: '', type: 'wetter', mess: 'control.weatherData.measurements.humidity', unit: '%' },
        { key: 'wetter-Feuchte-lage', label: 'Weather humidity', meta: 'Threshold', type: 'wetter-lage' },
        { key: 'wetter-Temperatur', label: 'Weather temperature', meta: '', type: 'wetter', mess: 'control.weatherData.measurements.temperature', unit: '\u00B0C' },
        { key: 'wetter-Temperatur-lage', label: 'Weather temperature', meta: 'Threshold', type: 'wetter-lage' },
        { key: 'wetter-Regen heute', label: 'Weather rain today', meta: '', type: 'wetter', mess: 'control.weatherData.measurements.rainToday', unit: 'mm' },
        { key: 'wetter-Regen heute-lage', label: 'Weather rain today', meta: 'Threshold', type: 'wetter-lage' },
        { key: 'wetter-Regen morgen', label: 'Weather rain tomorrow', meta: '', type: 'wetter', mess: 'control.weatherData.measurements.rainTomorrow', unit: 'mm' },
        { key: 'wetter-Regen morgen-lage', label: 'Weather rain tomorrow', meta: 'Threshold', type: 'wetter-lage' }
    ];

    function bwVipLiveRowHtml(row) {
        return '<div class="bw-vip-live-row" data-bw-live-key="' + escapeHtml(row.key) + '">' +
            '<span class="bw-vip-live-label">' + escapeHtml(row.label) +
            (row.meta ? '&nbsp;<span class="bw-vip-subgroup-meta">(' + escapeHtml(row.meta) + ')</span>' : '') +
            '</span>' +
            '<span class="bw-vip-live-val" data-bw-live-val="1">—</span>' +
            '</div>';
    }

    function bwVipLiveAsideHtml() {
        return bwVipLiveAsideFromRows(BW_VENTIL_LIVE_ROWS, 'Current sensor and threshold values live');
    }

    function bwVipLiveAsideFromRows(rows, aria) {
        var html = '';
        var i;
        for (i = 0; i < rows.length; i += 1) {
            html += bwVipLiveRowHtml(rows[i]);
        }
        return '<aside class="bw-vip-live-aside" data-bw-vip-live-panel="1" aria-label="' + escapeHtml(aria || 'Current') + '">' +
            '<div class="bw-vip-col-head bw-vip-live-head">Current&nbsp;<span class="bw-vip-subgroup-meta">(live)</span></div>' +
            '<div class="bw-vip-live-list">' + html + '</div>' +
            '</aside>';
    }

    function bwVipInlineSyncHeadHtml(col, title, meta) {
        return '<div class="bw-vip-col-head bw-vip-inline-sync-head bw-vip-inline-sync-head-' + col + '">' +
            '<span class="bw-vip-threshold-head-line">' + escapeHtml(title) +
            (meta ? '&nbsp;<span class="bw-vip-subgroup-meta">(' + escapeHtml(meta) + ')</span>' : '') +
            '</span></div>';
    }

    function bwVipColHeadHtml(title, meta) {
        if (!meta) {
            return '<div class="bw-vip-col-head">' + escapeHtml(title) + '</div>';
        }
        return '<div class="bw-vip-col-head"><span class="bw-vip-threshold-head-line">' +
            escapeHtml(title) +
            '&nbsp;<span class="bw-vip-subgroup-meta">(' + escapeHtml(meta) + ')</span></span></div>';
    }

    function appendVipFieldHead(uiDoc, wrap, field) {
        if (!field.label) {
            return;
        }
        var head = uiDoc.createElement('div');
        var isThresholdHead = field.labelMeta &&
            (field.group === 'obj-feucht' || field.group === 'obj-temp' || field.group === 'obj-wasser');
        head.className = isThresholdHead ? 'bw-vip-col-head bw-vip-col-head-threshold' : 'bw-vip-col-head';
        if (field.labelMeta) {
            head.innerHTML =
                '<span class="bw-vip-threshold-head-line">' + escapeHtml(field.label) +
                '&nbsp;<span class="bw-vip-subgroup-meta">(' + escapeHtml(field.labelMeta) + ')</span></span>';
        } else {
            head.textContent = field.label;
        }
        wrap.appendChild(head);
    }

    var BW_WETTER_ZEILEN = [
        { titel: 'Humidity %', live: 'Humidity', mess: 'control.weatherData.measurements.humidity', unit: '%', aktiv: 'control.weatherData.threshold.humidityActive', wert: 'control.weatherData.threshold.humidityValue', vergleich: 'control.weatherData.threshold.humidityComparison', quell: 'control.weatherData.config.sourcePathHumidity', nativeAktiv: 'wetterSchwelleFeuchtAktiv', nativeWert: 'wetterSchwelleFeuchtWert', nativeVergleich: 'wetterSchwelleFeuchtVergleich', min: 0, max: 100, step: '0.1' },
        { titel: 'Temperature °C', live: 'Temperature', mess: 'control.weatherData.measurements.temperature', unit: '\u00B0C', aktiv: 'control.weatherData.threshold.temperatureActive', wert: 'control.weatherData.threshold.temperatureValue', vergleich: 'control.weatherData.threshold.temperatureComparison', quell: 'control.weatherData.config.sourcePathTemperature', nativeAktiv: 'wetterSchwelleTempAktiv', nativeWert: 'wetterSchwelleTempWert', nativeVergleich: 'wetterSchwelleTempVergleich', min: -20, max: 60, step: '0.1' },
        { titel: 'Rain today mm', live: 'Rain today', mess: 'control.weatherData.measurements.rainToday', unit: 'mm', aktiv: 'control.weatherData.threshold.rainTodayActive', wert: 'control.weatherData.threshold.rainTodayValue', vergleich: 'control.weatherData.threshold.rainTodayComparison', quell: 'control.weatherData.config.sourcePathRainToday', nativeAktiv: 'wetterSchwelleRegenHeuteAktiv', nativeWert: 'wetterSchwelleRegenHeuteWert', nativeVergleich: 'wetterSchwelleRegenHeuteVergleich', min: 0, max: 200, step: '0.1' },
        { titel: 'Rain tomorrow mm', live: 'Rain tomorrow', mess: 'control.weatherData.measurements.rainTomorrow', unit: 'mm', aktiv: 'control.weatherData.threshold.rainTomorrowActive', wert: 'control.weatherData.threshold.rainTomorrowValue', vergleich: 'control.weatherData.threshold.rainTomorrowComparison', quell: 'control.weatherData.config.sourcePathRainTomorrow', nativeAktiv: 'wetterSchwelleRegenMorgenAktiv', nativeWert: 'wetterSchwelleRegenMorgenWert', nativeVergleich: 'wetterSchwelleRegenMorgenVergleich', min: 0, max: 200, step: '0.1' }
    ];

    function bwWetterSchwelleHtml() {
        return '<div class="bw-wetter-punkt">' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-wetter-toggle="1">' +
            '<span>Weather threshold</span>' +
            '</label>' +
            '</div>' +
            '<div class="bw-wetter-block" data-bw-wetter-block="1">' +
            '<p class="bw-vip-card-note">Off means unrestricted. Watering also runs without these points. When enabled, the limit applies.</p>' +
            '<div class="bw-wetter-grid" data-bw-wetter-grid="1"></div>' +
            '</div>';
    }

    function bwWetterNativeInput(doc, key) {
        if (!doc || !key) {
            return null;
        }
        return doc.querySelector('#' + key + ', [name="' + key + '"], [id$="' + key + '"]');
    }

    function bwWetterSchreibeNative(doc, zeile, feld, wert) {
        var input = bwWetterNativeInput(doc, zeile[feld]);
        if (!input) {
            return;
        }
        if (input.type === 'checkbox') {
            if (input.checked !== !!wert) {
                input.click();
            }
            return;
        }
        var text = wert === true ? 'oben' : (wert === false ? 'unten' : String(wert));
        if (feld === 'nativeVergleich') {
            text = wert ? 'oben' : 'unten';
        }
        setReactInputValue(input, text);
    }

    function bwWetterKarte(doc, zeile) {
        var card = doc.createElement('section');
        card.className = 'bw-vip-card bw-wetter-card';
        card.setAttribute('data-bw-wetter-key', zeile.live);
        card.innerHTML =
            '<h4 class="bw-vip-card-title">' + escapeHtml(zeile.titel) + '</h4>' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-wetter="aktiv"><span>Use thresholds</span></label>' +
            '<div class="bw-vip-field bw-vip-field-oid"><div class="bw-vip-oid-wrap"><input class="bw-vip-input bw-vip-oid" type="text" data-bw-wetter="quell" placeholder="Select object ID" readonly><button type="button" class="bw-vip-picker" data-bw-wetter-pick="1" title="Select object ID">…</button></div></div>' +
            '<label class="bw-vip-field"><span class="bw-vip-col-head">Limit</span><input class="bw-vip-input" type="number" data-bw-wetter="wert" min="' + zeile.min + '" max="' + zeile.max + '" step="' + zeile.step + '"></label>' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-wetter="invert"><span>Invert threshold</span></label>';
        return card;
    }

    function bindWetterSchwellePanel(panel, doc, socket) {
        if (!panel || panel.getAttribute('data-bw-wetter-ready') === '1') {
            return;
        }
        var grid = panel.querySelector('[data-bw-wetter-grid="1"]');
        var block = panel.querySelector('[data-bw-wetter-block="1"]');
        var toggle = panel.querySelector('[data-bw-wetter-toggle="1"]');
        if (!grid || !block || !toggle) {
            return;
        }
        panel.setAttribute('data-bw-wetter-ready', '1');
        var uiDoc = panel.ownerDocument || doc;
        var karten = [];
        BW_WETTER_ZEILEN.forEach(function (zeile) {
            var card = bwWetterKarte(uiDoc, zeile);
            card._bwZeile = zeile;
            grid.appendChild(card);
            karten.push(card);
        });
        toggle.addEventListener('change', function () {
            if (toggle.checked) {
                block.setAttribute('data-bw-open', '1');
            } else {
                block.removeAttribute('data-bw-open');
            }
        });
        function schreibe(zeile, rel, wert) {
            setStateViaAdmin(socket, BW_ADAPTER_NS + '.' + zeile[rel], wert, function () {});
            if (rel === 'aktiv') {
                bwWetterSchreibeNative(doc, zeile, 'nativeAktiv', !!wert);
            } else if (rel === 'wert') {
                bwWetterSchreibeNative(doc, zeile, 'nativeWert', wert);
            } else if (rel === 'vergleich') {
                bwWetterSchreibeNative(doc, zeile, 'nativeVergleich', !!wert);
            }
        }
        karten.forEach(function (card) {
            var zeile = card._bwZeile;
            var aktiv = card.querySelector('[data-bw-wetter="aktiv"]');
            var quell = card.querySelector('[data-bw-wetter="quell"]');
            var pick = card.querySelector('[data-bw-wetter-pick="1"]');
            var wert = card.querySelector('[data-bw-wetter="wert"]');
            var invert = card.querySelector('[data-bw-wetter="invert"]');
            [['aktiv', aktiv], ['quell', quell], ['wert', wert], ['vergleich', invert]].forEach(function (pair) {
                getStateViaAdmin(socket, BW_ADAPTER_NS + '.' + zeile[pair[0]], function (err, state) {
                    if (!pair[1] || !state || !Object.prototype.hasOwnProperty.call(state, 'val')) {
                        return;
                    }
                    if (pair[0] === 'aktiv') {
                        pair[1].checked = state.val === true || state.val === 'true';
                    } else if (pair[0] === 'vergleich') {
                        pair[1].checked = !parseVergleichOben(state.val, true);
                    } else if (pair[0] === 'wert') {
                        pair[1].value = state.val;
                    } else {
                        var text = state.val == null ? '' : String(state.val);
                        pair[1].value = text === 'Keine Daten' ? '' : text;
                    }
                    aktualisiereLiveLagen(panel);
                });
            });
            function lageNeu() {
                aktualisiereLiveLagen(panel);
            }
            aktiv.addEventListener('change', function () { schreibe(zeile, 'aktiv', aktiv.checked); lageNeu(); });
            invert.addEventListener('change', function () { schreibe(zeile, 'vergleich', !invert.checked); lageNeu(); });
            wert.addEventListener('change', function () { schreibe(zeile, 'wert', parseFloat(wert.value)); lageNeu(); });
            function schreibeQuell(id) {
                quell.value = id || '';
                setStateViaAdmin(socket, BW_ADAPTER_NS + '.' + zeile.quell, String(quell.value || '').trim(), function () {});
            }
            function oeffneQuell() {
                var panelZeile = panel.closest('tr[data-bw-inline-panel="1"]');
                var datenZeile = panelZeile && panelZeile.previousElementSibling;
                var tabelle = datenZeile && datenZeile.closest('.MuiTable-root, table');
                if (datenZeile && tabelle && openNativeRowObjectIdPicker(datenZeile, tabelle, quell.value.trim(), schreibeQuell)) {
                    return;
                }
                getAdminSocketAsync(doc, function (err, sock) {
                    showObjectIdPickerModal(doc, sock || socket, quell.value.trim(), zeile.titel, schreibeQuell);
                });
            }
            if (pick) {
                pick.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    oeffneQuell();
                });
            }
            quell.addEventListener('click', function (e) {
                e.preventDefault();
                oeffneQuell();
            });
        });
    }

    function hideWetterFormBlock(doc) {
        if (!doc) {
            return;
        }
        var nodes = doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,span,div');
        var i;
        for (i = 0; i < nodes.length; i += 1) {
            var el = nodes[i];
            if ((el.textContent || '').trim() !== 'Wetter-Schwellen') {
                continue;
            }
            if (el.closest && el.closest('.bw-ventil-inline-panel, .bw-wetter-block')) {
                continue;
            }
            var item = el;
            var depth = 0;
            while (item && depth < 8) {
                var cls = item.className ? String(item.className) : '';
                if (cls.indexOf('MuiGrid-item') >= 0 || cls.indexOf('MuiGrid-grid') >= 0) {
                    break;
                }
                item = item.parentElement;
                depth += 1;
            }
            if (!item || !item.parentElement) {
                continue;
            }
            var sib = item;
            var guard = 0;
            while (sib && guard < 16) {
                var next = sib.nextElementSibling;
                sib.style.setProperty('display', 'none', 'important');
                sib.setAttribute('data-bw-wetter-form', '1');
                var txt = sib.textContent || '';
                sib = next;
                guard += 1;
                if (txt.indexOf('Regen morgen') >= 0 && txt.indexOf('Grenze') >= 0) {
                    break;
                }
            }
            break;
        }
    }

    function ventilPanelShellHtml(nr, withActions) {
        var html = '';
        if (withActions) {
            html +=
                '<div class="bw-vip-header bw-vip-header-inline">' +
                '<h3 class="bw-vip-title">Valve ' + nr + ' – Temperature and humidity</h3>' +
                '</div>';
        } else {
            html +=
                '<div class="bw-vip-header">' +
                '<h3 class="bw-vip-title">Valve ' + nr + ' – Watering &amp; thresholds</h3>' +
                '<p class="bw-vip-subtitle">Changes are written immediately to ' + BW_ADAPTER_NS + '.</p>' +
                '</div>';
        }
        html +=
            '<div class="bw-vip-mode-points">' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-vip-wartung="1">' +
            '<span>Repair</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-vip-inwartung="1">' +
            '<span>Maintenance</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-vip-parallel="1">' +
            '<span>Parallel operation</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-vip-sicherheit="1">' +
            '<span>Safety</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-vip-pruefung="1">' +
            '<span>Flush mode</span>' +
            '</label>' +
            '</div>' +
            '<div class="bw-vip-parallel-pick" data-bw-vip-parallel-pick="1">' +
            '<div class="bw-vip-parallel-pick-title">Valves for parallel operation</div>' +
            '<div class="bw-vip-parallel-list" data-bw-vip-parallel-list="1"></div>' +
            '</div>';
        if (withActions) {
            html +=
                '<div class="bw-vip-sicher-spuel-grid">' +
                '<section class="bw-vip-card bw-vip-card-trockenlauf" data-bw-vip-block="sicherheit" hidden>' +
                '<h4 class="bw-vip-card-title">Dry-run protection</h4>' +
                '<p class="bw-vip-card-note" data-bw-wasser-note="1">Switch: On blocks.</p>' +
                '<div data-bw-vip-group="obj-wasser" class="bw-vip-obj-stack bw-vip-trocken-stack"></div>' +
                '</section>' +
                '<section class="bw-vip-card bw-vip-card-spuel" data-bw-vip-block="spuel" hidden>' +
                '<h4 class="bw-vip-card-title">Flush mode, cycle</h4>' +
                '<p class="bw-vip-card-note">On duration open, off duration closed. In maintenance mode, it cycles while maintenance is active. In manual and automatic mode, it cycles while the valve is running.</p>' +
                '<div data-bw-vip-group="obj-spuel" class="bw-vip-obj-stack bw-vip-spuel-stack"></div>' +
                '</section>' +
                '</div>';
        }
        html +=
            '<div class="bw-vip-section bw-vip-modern"><div class="bw-vip-groups">' +
            (withActions ?
                '<div class="bw-vip-inline-with-live">' +
                '<div class="bw-vip-inline-settings">' +
                '<div class="bw-vip-main-grid">' +
                '<div class="bw-vip-main-rest">' +
                '<div class="bw-vip-bew-row">' +
                '<div class="bw-vip-card bw-vip-card-bew">' +
                '<label class="bw-vip-alle-punkt">' +
                '<span class="bw-vip-col-head">All valves</span>' +
                '<input type="checkbox" data-bw-vip-alle="1">' +
                '</label>' +
                '<div data-bw-vip-group="water" class="bw-vip-stack-water"></div>' +
                '</div>' +
                '</div>' +
                '<div class="bw-vip-sensor-grid">' +
                '<section class="bw-vip-card">' +
                '<h4 class="bw-vip-card-title">Humidity sensor %</h4>' +
                '<p class="bw-vip-card-note" data-bw-grenze-note="feucht">Upper threshold: values above the limit block the start. Ignored until watering ends.</p>' +
                '<div data-bw-vip-group="obj-feucht" class="bw-vip-obj-stack"></div>' +
                '</section>' +
                '<section class="bw-vip-card">' +
                '<h4 class="bw-vip-card-title">Temperature sensor °C</h4>' +
                '<p class="bw-vip-card-note" data-bw-grenze-note="temp">Upper threshold: values above the limit block the start. Ignored until watering ends.</p>' +
                '<div data-bw-vip-group="obj-temp" class="bw-vip-obj-stack"></div>' +
                '</section>' +
                '</div>' +
                bwWetterSchwelleHtml() +
                '</div>' +
                '</div>' +
                '</div>' +
                bwVipLiveAsideHtml() +
                '</div>' +
                '<div class="bw-vip-actions bw-vip-actions-inline-vergleich">' +
                '<span class="bw-vip-apply-status"></span>' +
                '<button type="button" class="bw-vip-apply bw-vip-close">Apply</button>' +
                '</div>' :
                '<div class="bw-vip-top-row">' +
                '<div class="bw-vip-group bw-vip-group-water">' +
                '<h4 class="bw-vip-group-title">Watering duration (min)</h4>' +
                '<div data-bw-vip-group="water" class="bw-vip-grid-2"></div>' +
                '</div>' +
                '<div class="bw-vip-group bw-vip-group-objects">' +
                '<h4 class="bw-vip-group-title">Objects</h4>' +
                '<p class="bw-vip-help bw-vip-schwelle-hint">For each measurement object: data point (object ID) and associated threshold.</p>' +
                '<div class="bw-vip-object-cols">' +
                '<div class="bw-vip-obj-card bw-vip-group bw-vip-group-feucht">' +
                '<h5 class="bw-vip-subgroup-title">Humidity sensor <span class="bw-vip-subgroup-meta">(object ID)</span></h5>' +
                '<div data-bw-vip-group="obj-feucht" class="bw-vip-obj-stack"></div>' +
                '</div>' +
                '<div class="bw-vip-obj-card bw-vip-group bw-vip-group-temp">' +
                '<h5 class="bw-vip-subgroup-title">Temperature sensor <span class="bw-vip-subgroup-meta">(object ID)</span></h5>' +
                '<div data-bw-vip-group="obj-temp" class="bw-vip-obj-stack"></div>' +
                '</div>' +
                '<div class="bw-vip-obj-card bw-vip-group bw-vip-group-wasser">' +
                '<h5 class="bw-vip-subgroup-title">Dry-run protection</h5>' +
                '<p class="bw-vip-card-note" data-bw-wasser-note="1">Switch: On blocks.</p>' +
                '<div data-bw-vip-group="obj-wasser" class="bw-vip-obj-stack"></div>' +
                '</div>' +
                '<div class="bw-vip-obj-card bw-vip-group bw-vip-group-spuel">' +
                '<h5 class="bw-vip-subgroup-title">Flush mode, cycle</h5>' +
                '<p class="bw-vip-card-note">On duration open, off duration closed.</p>' +
                '<div data-bw-vip-group="obj-spuel" class="bw-vip-obj-stack"></div>' +
                '</div>' +
                '</div>' +
                '</div>' +
                '</div>') +
            '</div></div>';
        return html;
    }

