    function refreshVentilLivePanel(panel, socket, nr) {
        var livePanel = panel && panel.querySelector('[data-bw-vip-live-panel="1"]');
        if (!livePanel || !socket || !nr) {
            return;
        }
        var idx = 0;
        function next() {
            if (!livePanel.isConnected || idx >= BW_VENTIL_LIVE_ROWS.length) {
                aktualisiereLiveLagen(panel);
                return;
            }
            var row = BW_VENTIL_LIVE_ROWS[idx];
            idx += 1;
            var valEl = livePanel.querySelector('[data-bw-live-key="' + row.key + '"] [data-bw-live-val]');
            refreshVentilLiveRow(panel, socket, nr, row, valEl, function () {
                window.setTimeout(next, 50);
            });
        }
        next();
    }

    function lesePanelZahl(panel, path) {
        var wrap = panel.querySelector('[data-bw-vip-path="' + path + '"] input');
        if (!wrap) {
            return null;
        }
        var n = parseFloat(String(wrap.value).replace(',', '.'));
        return Number.isNaN(n) ? null : n;
    }

    function lesePanelCheck(panel, path) {
        var cb = panel.querySelector('[data-bw-vip-path="' + path + '"] input[type=checkbox]');
        return !!(cb && cb.checked);
    }

    function leseVergleichObenAusPanel(panel, path) {
        var cb = panel.querySelector('[data-bw-vip-path="' + (path || 'threshold.comparison') + '"] input[type=checkbox]');
        if (!cb) {
            return true;
        }
        return !cb.checked;
    }

    function leseLiveZahl(panel, key) {
        var el = panel.querySelector('[data-bw-live-key="' + key + '"] [data-bw-live-val]');
        if (!el) {
            return null;
        }
        var m = String(el.textContent || '').match(/-?\d+(?:[.,]\d+)?/);
        if (!m) {
            return null;
        }
        var n = parseFloat(m[0].replace(',', '.'));
        return Number.isNaN(n) ? null : n;
    }

    function textSchwelleLage(gesperrt) {
        return gesperrt ? 'Gesperrt' : 'Frei';
    }

    function analogEinAusText(text) {
        var t = String(text || '').trim().toLowerCase();
        if (!t || t === '—' || t === '–' || t === '-' || t === 'ausstehend') {
            return null;
        }
        if (t === '1' || t === 'true' || t === 'ein' || t === 'on' || t === 'an') {
            return true;
        }
        if (t === '0' || t === 'false' || t === 'aus' || t === 'off') {
            return false;
        }
        var n = parseFloat(t.replace(',', '.'));
        if (Number.isNaN(n)) {
            return null;
        }
        return n !== 0;
    }

    function zeigeAktuellNachAktiv(panel) {
        if (!panel) {
            return;
        }
        var wartung = panel.querySelector('[data-bw-vip-wartung="1"]');
        var inWartung = panel.querySelector('[data-bw-vip-inwartung="1"]');
        var pruefung = panel.querySelector('[data-bw-vip-pruefung="1"]');
        var sicher = panel.querySelector('[data-bw-vip-sicherheit="1"]');
        var parallel = panel.querySelector('[data-bw-vip-parallel="1"]');
        var sicherAn = sicher ? !!sicher.checked : lesePanelCheck(panel, 'threshold.waterActive');
        var immer = ['wasser-sensor', 'feucht-sensor', 'temp-sensor', 'gesamtzeit'];
        var gruppen = [
            { keys: immer, an: true },
            { keys: ['wasser-lage', 'wasser-zeit'], an: sicherAn },
            { keys: ['feucht-lage'], an: lesePanelCheck(panel, 'threshold.humidityActive') },
            { keys: ['temp-lage'], an: lesePanelCheck(panel, 'threshold.temperatureActive') },
            { keys: ['reparatur'], an: !!(wartung && wartung.checked) },
            { keys: ['wartung'], an: !!(inWartung && inWartung.checked) },
            { keys: ['pruefung'], an: !!(pruefung && pruefung.checked) },
            { keys: ['parallel'], an: !!(parallel && parallel.checked) }
        ];
        panel.querySelectorAll('[data-bw-wetter-key]').forEach(function (card) {
            var name = card.getAttribute('data-bw-wetter-key');
            var an = !!((card.querySelector('[data-bw-wetter="aktiv"]') || {}).checked);
            gruppen.push({ keys: ['wetter-' + name, 'wetter-' + name + '-lage'], an: an });
        });
        gruppen.forEach(function (gruppe) {
            gruppe.keys.forEach(function (key) {
                var row = panel.querySelector('[data-bw-live-key="' + key + '"]');
                if (!row) {
                    return;
                }
                row.hidden = !gruppe.an;
            });
        });
        var aside = panel.querySelector('[data-bw-vip-live-panel="1"]');
        if (aside) {
            aside.hidden = false;
        }
    }

    function ventilNrAusPanel(panel) {
        var panelRow = panel.closest('tr[data-bw-inline-panel="1"]');
        var dataRow = panelRow && panelRow.previousElementSibling;
        var table = dataRow && dataRow.closest('.MuiTable-root');
        if (dataRow && table) {
            var ausZeile = resolveVentilNrForRow(dataRow, table);
            if (ausZeile) {
                return ausZeile;
            }
        }
        var title = panel.querySelector('.bw-vip-title');
        var treffer = title && String(title.textContent || '').match(/Ventil\s+(\d+)/);
        return treffer ? (parseInt(treffer[1], 10) || 0) : 0;
    }

    function parallelKurztext(panel) {
        var nr = ventilNrAusPanel(panel);
        var nums = [];
        var host = panel.querySelector('[data-bw-vip-parallel-list="1"]');
        var ausListe = !!(host && host.querySelector('input[data-bw-vip-parallel-nr]'));
        if (ausListe) {
            host.querySelectorAll('input[data-bw-vip-parallel-nr]').forEach(function (inp) {
                if (!inp.checked) {
                    return;
                }
                var n = parseInt(inp.getAttribute('data-bw-vip-parallel-nr'), 10) || 0;
                if (n > 0) {
                    nums.push(n);
                }
            });
        } else {
            var belegt = parallelBelegtDurch();
            var lead = belegt[nr] && belegt[nr] !== nr ? belegt[nr] : nr;
            nums = (bwParallelAuswahlCache[lead] || []).slice();
            if (lead) {
                nums.push(lead);
            }
        }
        if (nr) {
            nums.push(nr);
        }
        nums = parseParallelAuswahl(nums.join(','));
        if (!nums.length) {
            return '';
        }
        return nums.map(function (n) {
            return 'Nr.' + n;
        }).join(';');
    }

    function gesamtzeitText(panel) {
        var dauer = lesePanelZahl(panel, 'config.wateringDuration');
        var mal = lesePanelZahl(panel, 'config.repetitions');
        if (dauer == null || mal == null) {
            return '—';
        }
        var summe = dauer * mal;
        var text = Math.abs(summe - Math.round(summe)) < 0.05
            ? String(Math.round(summe))
            : String(Math.round(summe * 10) / 10);
        return text + ' min';
    }

    function aktualisiereLiveLagen(panel) {
        if (!panel) {
            return;
        }
        function setze(key, text) {
            var el = panel.querySelector('[data-bw-live-key="' + key + '"] [data-bw-live-val]');
            if (!el) {
                return;
            }
            el.textContent = text;
            el.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
            if (text === 'Gesperrt') {
                el.classList.add('bw-live-alarm');
            } else if (text === 'Frei') {
                el.classList.add('bw-live-on');
            }
        }
        function richtungsLage(aktiv, wert, unten, oben, vergleichOben) {
            if (!aktiv) {
                return 'aus';
            }
            if (wert == null) {
                return '—';
            }
            if (vergleichOben) {
                if (oben == null) {
                    return '—';
                }
                return textSchwelleLage(wert > oben);
            }
            if (unten == null) {
                return '—';
            }
            return textSchwelleLage(wert >= unten);
        }
        setze('feucht-lage', richtungsLage(
            lesePanelCheck(panel, 'threshold.humidityActive'),
            leseLiveZahl(panel, 'feucht-sensor'),
            lesePanelZahl(panel, 'threshold.humidityLower'),
            lesePanelZahl(panel, 'threshold.humidityValue'),
            leseVergleichObenAusPanel(panel, 'threshold.humidityComparison')
        ));
        setze('temp-lage', richtungsLage(
            lesePanelCheck(panel, 'threshold.temperatureActive'),
            leseLiveZahl(panel, 'temp-sensor'),
            lesePanelZahl(panel, 'threshold.temperatureLower'),
            lesePanelZahl(panel, 'threshold.temperatureValue'),
            leseVergleichObenAusPanel(panel, 'threshold.temperatureComparison')
        ));
        var sicherBox = panel.querySelector('[data-bw-vip-sicherheit="1"]');
        var wasserAktiv = sicherBox ? !!sicherBox.checked : lesePanelCheck(panel, 'threshold.waterActive');
        var wasserSel = panel.querySelector('[data-bw-vip-path="config.waterType"] select');
        var wasserArt = wasserSel && wasserSel.value === 'analog' ? 'analog' : 'tank';
        var zustandSel = panel.querySelector('[data-bw-vip-path="config.waterState"] select');
        var einSperrt = !zustandSel || String(zustandSel.value || 'ein') !== 'aus';
        var wasserText = 'aus';
        if (wasserAktiv && wasserArt === 'analog') {
            var roh = panel.querySelector('[data-bw-live-key="wasser-sensor"] [data-bw-live-val]');
            var ein = analogEinAusText(roh ? roh.textContent : '');
            wasserText = ein === null ? '—' : textSchwelleLage(einSperrt ? !!ein : !ein);
        } else if (wasserAktiv) {
            var pegelWert = leseLiveZahl(panel, 'wasser-sensor');
            var pegelUnten = lesePanelZahl(panel, 'threshold.waterLower');
            var pegelOben = lesePanelZahl(panel, 'threshold.waterUpper');
            var pegelObenAktiv = leseVergleichObenAusPanel(panel, 'threshold.waterComparison');
            var pegelGrenze = pegelObenAktiv ? pegelOben : pegelUnten;
            wasserText = pegelWert == null || pegelGrenze == null ? '—' : textSchwelleLage(pegelWert < pegelGrenze);
        }
        panel.querySelectorAll('[data-bw-wetter-key]').forEach(function (card) {
            var name = card.getAttribute('data-bw-wetter-key');
            var an = !!((card.querySelector('[data-bw-wetter="aktiv"]') || {}).checked);
            var grenze = parseFloat(String((card.querySelector('[data-bw-wetter="wert"]') || {}).value || '').replace(',', '.'));
            var invert = !!((card.querySelector('[data-bw-wetter="invert"]') || {}).checked);
            var live = leseLiveZahl(panel, 'wetter-' + name);
            var text = 'aus';
            if (an) {
                if (live == null || Number.isNaN(grenze)) {
                    text = 'Gesperrt';
                } else if (invert) {
                    text = textSchwelleLage(live < grenze);
                } else {
                    text = textSchwelleLage(live > grenze);
                }
            }
            setze('wetter-' + name + '-lage', text);
        });
        setze('wasser-lage', wasserText);
        var zeitSek = lesePanelZahl(panel, 'threshold.waterTime');
        var einSek = lesePanelZahl(panel, 'threshold.waterDelay');
        var ausSek = lesePanelZahl(panel, 'threshold.waterDelayOff');
        var spuelAn = !!((panel.querySelector('[data-bw-vip-pruefung="1"]') || {}).checked);
        var zeitText = 'aus';
        if (wasserAktiv) {
            zeitText = (zeitSek == null ? '—' : String(zeitSek)) + ' s';
        }
        if (spuelAn) {
            zeitText = (zeitText === 'aus' ? '' : zeitText + ' · ') +
                (einSek == null ? '—' : String(einSek)) + '/' + (ausSek == null ? '—' : String(ausSek)) + ' s';
        }
        setze('wasser-zeit', zeitText);
        setze('gesamtzeit', gesamtzeitText(panel));
        setze('reparatur', (panel.querySelector('[data-bw-vip-wartung="1"]') || {}).checked ? 'Ein' : '');
        setze('wartung', (panel.querySelector('[data-bw-vip-inwartung="1"]') || {}).checked ? 'Ein' : '');
        setze('pruefung', spuelAn ? 'Ein' : '');
        var parallelAn = !!((panel.querySelector('[data-bw-vip-parallel="1"]') || {}).checked);
        var parallelText = parallelAn ? parallelKurztext(panel) : '';
        setze('parallel', parallelText);
        var reparaturEl = panel.querySelector('[data-bw-live-key="reparatur"] [data-bw-live-val]');
        var wartungEl = panel.querySelector('[data-bw-live-key="wartung"] [data-bw-live-val]');
        var pruefungEl = panel.querySelector('[data-bw-live-key="pruefung"] [data-bw-live-val]');
        var parallelEl = panel.querySelector('[data-bw-live-key="parallel"] [data-bw-live-val]');
        if (reparaturEl && reparaturEl.textContent === 'Ein') {
            reparaturEl.classList.add('bw-live-on');
        }
        if (wartungEl && wartungEl.textContent === 'Ein') {
            wartungEl.classList.add('bw-live-on');
        }
        if (pruefungEl && pruefungEl.textContent === 'Ein') {
            pruefungEl.classList.add('bw-live-on');
        }
        if (parallelEl && parallelText) {
            parallelEl.classList.add('bw-live-on');
        }
        zeigeAktuellNachAktiv(panel);
        syncTab1FarbeAusLive(panel);
    }

    function syncTab1FarbeAusLive(panel) {
        if (!panel) {
            return;
        }
        var panelRow = panel.closest('tr[data-bw-inline-panel="1"]');
        var dataRow = panelRow && panelRow.previousElementSibling;
        if (!dataRow) {
            return;
        }
        var table = dataRow.closest('.MuiTable-root');
        if (!isTab1VentilTable(table)) {
            return;
        }
        function text(key) {
            var el = panel.querySelector('[data-bw-live-key="' + key + '"] [data-bw-live-val]');
            return el ? String(el.textContent || '').trim() : '—';
        }
        var farbe = farbeAusLageTexten([
            text('feucht-lage'),
            text('temp-lage'),
            text('wasser-lage')
        ]);
        var nr = resolveVentilNrForRow(dataRow, table);
        bwSchwelleFarbeCache[nr] = farbe;
        dataRow.setAttribute('data-bw-schwelle-farbe', farbe);
        var edit = dataRow.querySelector('[data-bw-edit-btn="1"]');
        if (edit) {
            syncPressableVisual(edit);
        }
    }

    function stopVentilLivePanel(panel) {
        if (!panel) {
            return;
        }
        if (panel._bwLiveTimer) {
            window.clearInterval(panel._bwLiveTimer);
            panel._bwLiveTimer = null;
        }
    }

    function wireVentilLivePanel(panel, socket, nr) {
        stopVentilLivePanel(panel);
        if (!panel || !panel.querySelector('[data-bw-vip-live-panel="1"]')) {
            return;
        }
        refreshVentilLivePanel(panel, socket, nr);
        panel._bwLiveTimer = window.setInterval(function () {
            if (!panel.isConnected) {
                stopVentilLivePanel(panel);
                return;
            }
            refreshVentilLivePanel(panel, socket, nr);
        }, 2500);
    }

    function bindAlleVentile(panel, socket, nr) {
        var box = panel && panel.querySelector('[data-bw-vip-alle="1"]');
        if (!box || !socket || box.getAttribute('data-bw-alle-wired') === '1') {
            return;
        }
        box.setAttribute('data-bw-alle-wired', '1');
        var basis = BW_ADAPTER_NS + '.control.preset.';
        function sichereVorgabe(rel, pfad) {
            getStateViaAdmin(socket, basis + rel, function (err, st) {
                var n = !err && st ? parseInt(st.val, 10) : 0;
                if (n >= 1) {
                    return;
                }
                var lokal = lesePanelZahl(panel, pfad);
                if (lokal == null || lokal < 1) {
                    return;
                }
                setStateViaAdmin(socket, basis + rel, lokal, function () {});
            });
        }
        getStateViaAdmin(socket, basis + 'AlleAktiv', function (err, st) {
            if (!box.isConnected) {
                return;
            }
            box.checked = !err && st && (st.val === true || st.val === 'true');
        });
        box.addEventListener('change', function () {
            var ein = !!box.checked;
            setStateViaAdmin(socket, basis + 'AlleAktiv', ein, function () {});
            if (!ein) {
                return;
            }
            sichereVorgabe('Bewaesserungsdauer', 'config.wateringDuration');
            sichereVorgabe('Wiederholungen', 'config.repetitions');
        });
    }

    function populateInlineVentilPanel(panel, hostDoc, socket, nr, row, table) {
        var statusEl = panel.querySelector('.bw-vip-apply-status');
        clearVentilPanelHosts(panel, true);
        loadVentilConfigValues(socket, nr, function (err, values, errors) {
            clearVentilPanelHosts(panel, false);
            if (statusEl) {
                if (errors && errors.length) {
                    statusEl.textContent = errors.join(' ');
                    statusEl.classList.remove('bw-apply-ok');
                } else {
                    statusEl.textContent = '';
                }
            }
            renderVentilFieldsInto(panel.ownerDocument, hostDoc, socket, nr, values, panel, row, table);
            bindWartungControl(panel, hostDoc, socket, nr, row, table);
            bindParallelControl(panel, hostDoc, socket, nr, row, table);
            bindAlleVentile(panel, socket, nr);
            wireVentilLivePanel(panel, socket, nr);
            panel.querySelectorAll('.bw-vip-apply, .bw-vip-picker').forEach(function (btn) {
                ensurePressable3D(btn);
            });
        });
    }

    function closeVentilConfigModal(doc) {
        collectAdapterDocs(doc).forEach(function (d) {
            var el = d.getElementById('bw-ventil-config-backdrop');
            if (el) {
                el.remove();
            }
        });
    }

    function showVentilConfigModal(hostDoc, socket, nr) {
        var modalDoc = resolvePickerDocument(hostDoc);
        closeVentilConfigModal(hostDoc);
        if (!modalDoc || !modalDoc.body || !socket || !nr) {
            return;
        }
        var backdrop = modalDoc.createElement('div');
        backdrop.id = 'bw-ventil-config-backdrop';
        backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:300000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
        var dialog = modalDoc.createElement('div');
        dialog.style.cssText = 'background:#fff;border:' + BTN_BORDER + '!important;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.28);width:min(560px,96vw);max-height:88vh;display:flex;flex-direction:column;overflow:hidden';
        dialog.innerHTML =
            '<div style="padding:14px 18px;background:#2d6a4f;color:#fff;font-weight:600;font-size:16px">Ventil ' + nr + ' – Bewässerung &amp; Schwellen</div>' +
            '<div id="bw-ventil-config-body" style="flex:1 1 auto;overflow:auto;padding:16px 18px"><div style="color:#666;font-size:14px">Lade Datenpunkte…</div></div>' +
            '<div style="padding:12px 18px;border-top:1px solid #e0e0e0;display:flex;gap:10px;justify-content:flex-end">' +
            '<button type="button" id="bw-ventil-config-close" style="padding:8px 16px;border:none;border:' + BTN_BORDER + '!important;border-radius:4px;background:#2d6a4f;color:#fff;cursor:pointer">Schließen</button>' +
            '</div>';
        backdrop.appendChild(dialog);
        modalDoc.body.appendChild(backdrop);
        dialog.querySelector('#bw-ventil-config-close').addEventListener('click', function () {
            closeVentilConfigModal(hostDoc);
        });
        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) {
                closeVentilConfigModal(hostDoc);
            }
        });

        var body = dialog.querySelector('#bw-ventil-config-body');

        loadVentilConfigValues(socket, nr, function (err, values, errors) {
            body.innerHTML = '';
            if (errors.length) {
                var errBox = modalDoc.createElement('div');
                errBox.style.cssText = 'color:#b00020;font-size:13px;margin-bottom:12px';
                errBox.textContent = errors.join(' ');
                body.appendChild(errBox);
            }
            var panel = modalDoc.createElement('div');
            panel.className = 'bw-ventil-inline-panel';
            panel.style.cssText = 'max-width:none;margin:0;border:none;box-shadow:none;background:transparent';
            panel.innerHTML = ventilPanelShellHtml(nr, false);
            body.appendChild(panel);
            renderVentilFieldsInto(modalDoc, hostDoc, socket, nr, values, panel);
            bindWartungControl(panel, hostDoc, socket, nr, null, null);
            bindParallelControl(panel, hostDoc, socket, nr, null, null);
            bindAlleVentile(panel, socket, nr);
        });
    }

    var PUMP_SZENARIO_KEYS = [
        'Art', 'TankAktiv', 'TankVergleich', 'TankSensor', 'TankSchwelleUnten', 'TankSchwelleOben',
        'SchalterAktiv', 'SchalterSensor', 'FlussAktiv', 'FlussSensor', 'FlussMindest',
        'TimerAktiv', 'EinschaltAktiv', 'EinschaltMinuten', 'EinschaltSekunden',
        'AusschaltAktiv', 'AusschaltMinuten', 'AusschaltSekunden',
        'TankPauseSchleife', 'BeiSchleife', 'BeiWartung', 'ErholSekunden',
        'NachtruheAktiv', 'NachtruheVon', 'NachtruheBis', 'Invertieren',
        'Reparatur', 'Wartung',
        'Parallel', 'ParallelPumpen', 'Ventilgesteuert', 'Ventile',
        'Sicherheit', 'SicherheitVerzoegerung', 'SicherheitVerzoegerungAus'
    ];

    function pumpVergleichOben(val) {
        var s = String(val == null ? 'oben' : val).trim().toLowerCase();
        return !(s === 'unter' || s === 'unten' || s === 'untere' || s === '0' || s === 'false');
    }

    // Sichtbare Panel-Felder bleiben deutsch; ausschließlich diese IDs werden gelesen und geschrieben.
    var PUMP_FELD_IDS = {
        'Aktiv': 'active',
        'Art': 'type',
        'Name': 'name',
        'Ausgang': 'output',
        'TankAktiv': 'tankActive',
        'TankVergleich': 'tankComparison',
        'TankSensor': 'tankSensor',
        'TankSchwelle': 'tankThreshold',
        'TankSchwelleUnten': 'tankLowerThreshold',
        'TankSchwelleOben': 'tankUpperThreshold',
        'SchalterAktiv': 'switchActive',
        'SchalterSensor': 'switchSensor',
        'FlussAktiv': 'flowActive',
        'FlussSensor': 'flowSensor',
        'FlussMindest': 'minimumFlow',
        'TimerAktiv': 'timerActive',
        'TimerMinuten': 'timerMinutes',
        'TimerSekunden': 'timerSeconds',
        'EinschaltAktiv': 'switchOnDelayActive',
        'EinschaltMinuten': 'switchOnDelayMinutes',
        'EinschaltSekunden': 'switchOnDelaySeconds',
        'AusschaltAktiv': 'switchOffDelayActive',
        'AusschaltMinuten': 'switchOffDelayMinutes',
        'AusschaltSekunden': 'switchOffDelaySeconds',
        'TankPauseSchleife': 'pauseLoopForTank',
        'BeiSchleife': 'onLoop',
        'BeiWartung': 'onMaintenance',
        'ErholSekunden': 'recoverySeconds',
        'NachtruheAktiv': 'nightQuietActive',
        'NachtruheVon': 'nightQuietFrom',
        'NachtruheBis': 'nightQuietUntil',
        'Invertieren': 'inverted',
        'Reparatur': 'repair',
        'Wartung': 'maintenance',
        'Parallel': 'parallel',
        'ParallelPumpen': 'parallelPumps',
        'Ventilgesteuert': 'valveControlled',
        'Ventile': 'valves',
        'Sicherheit': 'safety',
        'SicherheitSensor': 'safetySensor',
        'SicherheitVerzoegerung': 'safetyOnDelay',
        'SicherheitVerzoegerungAus': 'safetyOffDelay',
        'Druckschalter': 'pressureSwitch'
    };

    function pumpFeldId(nr, key) {
        return BW_ADAPTER_NS + '.pumps.pump' + nr + '.config.' + (PUMP_FELD_IDS[key] || key);
    }

    function pumpStatusId(nr) {
        return BW_ADAPTER_NS + '.pumps.pump' + nr + '.displays.status';
    }

    function pumpRowText(row, table, headers) {
        var cell = getCellByHeader(row, table, headers);
        if (!cell) return '';
        var input = cell.querySelector('input, textarea');
        if (input && input.type !== 'checkbox' && input.type !== 'radio') {
            return String(input.value || '').trim();
        }
        return String(cell.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function pumpRowAktiv(row, table) {
        var cell = getCellByHeader(row, table, ['Aktiv', 'Active']);
        if (!cell) return false;
        var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
        if (toggle) return toggle.getAttribute('data-bw-active') === '1';
        var cb = cell.querySelector('input[type="checkbox"]');
        return !!(cb && cb.checked);
    }

    var bwPumpParallelListen = {};

    function pumpParallelKandidaten(table, eigeneNr, eigeneRow) {
        var liste = [];
        var gesehen = {};
        if (!table) return liste;
        getVentilDataRows(table).forEach(function (zeile, idx) {
            if (eigeneRow && zeile === eigeneRow) return;
            var n = getVentilNrFromRow(zeile, table, idx);
            if (!n || n === eigeneNr || gesehen[n]) return;
            gesehen[n] = true;
            var name = pumpRowText(zeile, table, ['Name']);
            liste.push({ nr: n, name: name || ('Pumpe ' + n) });
        });
        return liste;
    }

    function pumpParallelBelegt() {
        var map = {};
        Object.keys(bwPumpParallelListen).forEach(function (key) {
            var lead = parseInt(key, 10) || 0;
            var eintrag = bwPumpParallelListen[key];
            if (!lead || !eintrag || !eintrag.liste || !eintrag.liste.length) return;
            if (!map[lead]) map[lead] = lead;
            eintrag.liste.forEach(function (n) {
                if (!map[n]) map[n] = lead;
            });
        });
        return map;
    }

    function ladePumpParallelListen(socket, table, done) {
        var rows = table ? getVentilDataRows(table) : [];
        var left = rows.length;
        if (!left) {
            done();
            return;
        }
        rows.forEach(function (zeile, idx) {
            var n = getVentilNrFromRow(zeile, table, idx);
            if (!n) {
                left -= 1;
                if (left <= 0) done();
                return;
            }
            var got = {};
            var inner = 2;
            ['Parallel', 'ParallelPumpen'].forEach(function (key) {
                getStateViaAdmin(socket, pumpFeldId(n, key), function (err, state) {
                    if (!err && state && state.val != null) got[key] = state.val;
                    inner -= 1;
                    if (inner > 0) return;
                    bwPumpParallelListen[n] = {
                        an: got.parallel === true || got.parallel === 'true',
                        liste: parseParallelAuswahl(got.parallelPumps)
                    };
                    left -= 1;
                    if (left <= 0) done();
                });
            });
        });
    }

    function renderPumpParallel(panel, table, nr, row, zustand) {
        var box = panel.querySelector('[data-bw-pump-parallel="1"]');
        var pick = panel.querySelector('[data-bw-pump-parallel-pick="1"]');
        var host = panel.querySelector('[data-bw-pump-parallel-list="1"]');
        if (!box || !pick || !host) return;
        var folgen = zustand.followerLead > 0;
        var offen = folgen || !!zustand.offen;
        box.checked = offen;
        box.disabled = false;
        if (!offen) {
            pick.removeAttribute('data-bw-open');
            pick.style.setProperty('display', 'none', 'important');
            host.innerHTML = '';
            return;
        }
        pick.setAttribute('data-bw-open', '1');
        pick.style.setProperty('display', 'block', 'important');
        host.innerHTML = '';
        var alle = pumpParallelKandidaten(table, nr, row);
        var belegt = pumpParallelBelegt();
        function punkt(k, checked, disabled) {
            var label = panel.ownerDocument.createElement('label');
            label.className = 'bw-vip-parallel-item';
            var input = panel.ownerDocument.createElement('input');
            input.type = 'checkbox';
            input.checked = !!checked;
            input.disabled = !!disabled;
            input.setAttribute('data-bw-pump-parallel-nr', String(k.nr));
            var span = panel.ownerDocument.createElement('span');
            span.textContent = k.name;
            label.appendChild(input);
            label.appendChild(span);
            host.appendChild(label);
        }
        if (folgen) {
            var leadNr = zustand.followerLead;
            var gruppe = {};
            gruppe[leadNr] = true;
            ((bwPumpParallelListen[leadNr] && bwPumpParallelListen[leadNr].liste) || []).forEach(function (n) {
                if (n !== nr) gruppe[n] = true;
            });
            var zeigen = alle.filter(function (k) { return !!gruppe[k.nr]; });
            if (!zeigen.length) {
                host.textContent = 'Parallel operation is active.';
                return;
            }
            zeigen.forEach(function (k) { punkt(k, true, true); });
            return;
        }
        var gesetzt = {};
        (zustand.wahl || []).forEach(function (n) { gesetzt[n] = true; });
        var kandidaten = alle.filter(function (k) {
            var owner = belegt[k.nr];
            return !owner || owner === nr;
        });
        if (!alle.length) {
            host.textContent = 'Keine weiteren Pumpen in der Tabelle.';
            return;
        }
        if (!kandidaten.length) {
            host.textContent = 'Keine weiteren freien Pumpen.';
            return;
        }
        kandidaten.forEach(function (k) { punkt(k, !!gesetzt[k.nr], false); });
    }

    function renderPumpVentile(panel, kandidaten, wahl, offen) {
        var box = panel.querySelector('[data-bw-pump="Ventilgesteuert"]');
        var pick = panel.querySelector('[data-bw-pump-ventile-pick="1"]');
        var host = panel.querySelector('[data-bw-pump-ventile-list="1"]');
        if (!pick || !host) return;
        if (box) box.checked = !!offen;
        if (!offen) {
            pick.removeAttribute('data-bw-open');
            pick.style.setProperty('display', 'none', 'important');
            host.innerHTML = '';
            return;
        }
        pick.setAttribute('data-bw-open', '1');
        pick.style.setProperty('display', 'block', 'important');
        host.innerHTML = '';
        if (!kandidaten.length) {
            host.textContent = 'Keine Ventile in der Ventilauswahl.';
            return;
        }
        var gesetzt = {};
        (wahl || []).forEach(function (n) { gesetzt[n] = true; });
        kandidaten.forEach(function (k) {
            var label = panel.ownerDocument.createElement('label');
            label.className = 'bw-vip-parallel-item';
            var input = panel.ownerDocument.createElement('input');
            input.type = 'checkbox';
            input.checked = !!gesetzt[k.nr];
            input.setAttribute('data-bw-pump-ventil-nr', String(k.nr));
            var span = panel.ownerDocument.createElement('span');
            span.textContent = k.name;
            label.appendChild(input);
            label.appendChild(span);
            host.appendChild(label);
        });
    }

    function schreibePumpParallelFremd(socket, nr, nums, ursprungLead, austritt, done) {
        var ziele = {};
        if (austritt && ursprungLead && ursprungLead !== nr) {
            var altLead = ((bwPumpParallelListen[ursprungLead] && bwPumpParallelListen[ursprungLead].liste) || []).filter(function (n) {
                return n !== nr;
            });
            ziele[ursprungLead] = { parallel: altLead.length > 0, parallelPumps: altLead.join(',') };
        }
        var altEigene = (bwPumpParallelListen[nr] && bwPumpParallelListen[nr].liste) || [];
        altEigene.forEach(function (n) {
            if (nums.indexOf(n) < 0) ziele[n] = { parallel: false, parallelPumps: '' };
        });
        Object.keys(bwPumpParallelListen).forEach(function (key) {
            var lead = parseInt(key, 10) || 0;
            if (!lead || lead === nr || ziele[lead]) return;
            var alt = (bwPumpParallelListen[lead].liste || []).slice();
            var neu = alt.filter(function (n) { return n !== nr && nums.indexOf(n) < 0; });
            if (nums.indexOf(lead) >= 0) {
                ziele[lead] = { parallel: true, parallelPumps: '' };
                return;
            }
            if (neu.join(',') !== alt.join(',')) {
                ziele[lead] = { parallel: neu.length > 0, parallelPumps: neu.join(',') };
            }
        });
        nums.forEach(function (n) {
            ziele[n] = { parallel: true, parallelPumps: '' };
        });
        var keys = Object.keys(ziele);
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
            var lead = parseInt(keys[i], 10);
            var werte = ziele[keys[i]];
            i += 1;
            bwPumpParallelListen[lead] = {
                an: !!werte.parallel,
                liste: parseParallelAuswahl(werte.parallelPumps)
            };
            schreibePumpWerte(socket, lead, werte, next);
        }
        next(null);
    }

    function pumpPanelHtml(nr, name) {
        return '<div class="bw-vip-header bw-vip-header-inline">' +
            '<h3 class="bw-vip-title">Pumpe ' + nr + (name ? ' – ' + name : '') + '</h3>' +
            '</div>' +
            '<div class="bw-vip-inline-with-live">' +
            '<div class="bw-vip-inline-settings">' +
            '<div class="bw-pump-szenario">' +
            '<div class="bw-vip-mode-points">' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-pump="Reparatur">' +
            '<span>Reparatur</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-pump="Wartung">' +
            '<span>Wartung</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-pump-parallel="1">' +
            '<span>Parallelbetrieb</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-pump="Ventilgesteuert">' +
            '<span>Ventilgesteuert</span>' +
            '</label>' +
            '<label class="bw-vip-wartung-point">' +
            '<input type="checkbox" data-bw-pump="Sicherheit">' +
            '<span>Sicherheit</span>' +
            '</label></div>' +
            '<div class="bw-vip-parallel-pick" data-bw-pump-parallel-pick="1">' +
            '<div class="bw-vip-parallel-pick-title">Pumpen für den Parallelbetrieb</div>' +
            '<div class="bw-vip-parallel-list" data-bw-pump-parallel-list="1"></div>' +
            '</div>' +
            '<div class="bw-vip-parallel-pick" data-bw-pump-ventile-pick="1">' +
            '<div class="bw-vip-parallel-pick-title">Ventile für die Pumpe</div>' +
            '<div class="bw-vip-parallel-list" data-bw-pump-ventile-list="1"></div>' +
            '</div>' +
            '<div data-bw-pump-zusatz="1" hidden>' +
            '<div class="bw-pump-paar">' +
            '<section class="bw-vip-card bw-pump-spalte bw-pump-schwellen">' +
            '<h4 class="bw-vip-card-title">Schwellen</h4>' +
            '<p class="bw-vip-card-note" data-bw-pump-schwelle-note="1">Obere Schwelle schaltet ein und aus. Schwelle invertieren nutzt die untere Schwelle.</p>' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="TankAktiv"><span>Schwellen nutzen</span></label>' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="TankVergleich"><span>Schwelle invertieren</span></label>' +
            '</div>' +
            '<div class="bw-vip-fields">' +
            '<div class="bw-vip-field"><span class="bw-vip-col-head">Sensor</span>' +
            '<div class="bw-vip-oid-wrap">' +
            '<input class="bw-vip-oid" type="text" data-bw-pump="TankSensor" placeholder="Füllstand oder Endschalter">' +
            '<button type="button" class="bw-vip-picker" data-bw-pump-pick="TankSensor">…</button>' +
            '</div></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Untere Schwelle</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="TankSchwelleUnten" step="0.1" value="20"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Obere Schwelle</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="TankSchwelleOben" step="0.1" value="90"></div>' +
            '</div></section>' +
            '<section class="bw-vip-card bw-pump-spalte bw-pump-analog">' +
            '<h4 class="bw-vip-card-title">Analoger Schalter</h4>' +
            '<p class="bw-vip-card-note">Trockenlauf-Kontakt: Ein gibt frei, Aus sperrt. Ein/Aus-Dauer in Sekunden.</p>' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="SchalterAktiv"><span>Analogen Schalter nutzen</span></label>' +
            '</div>' +
            '<div class="bw-vip-fields">' +
            '<div class="bw-vip-field"><span class="bw-vip-col-head">Trockenlauf-Kontakt</span>' +
            '<div class="bw-vip-oid-wrap">' +
            '<input class="bw-vip-oid" type="text" data-bw-pump="SchalterSensor" placeholder="Trockenlauf-Kontakt">' +
            '<button type="button" class="bw-vip-picker" data-bw-pump-pick="SchalterSensor">…</button>' +
            '</div></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Ein/Aus-Dauer&nbsp;<span class="bw-vip-subgroup-meta">(Ein Sek.)</span></span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="SicherheitVerzoegerung" min="0" step="1" value="3"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Ein/Aus-Dauer&nbsp;<span class="bw-vip-subgroup-meta">(Aus Sek.)</span></span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="SicherheitVerzoegerungAus" min="0" step="1" value="3"></div>' +
            '</div></section></div>' +
            '<div class="bw-pump-paar bw-pump-paar-gleich">' +
            '<section class="bw-vip-card bw-pump-spalte">' +
            '<h4 class="bw-vip-card-title">Durchflussmesser</h4>' +
            '<p class="bw-vip-card-note">Liegt der Durchfluss unter dem Mindestwert, stoppt die Pumpe.</p>' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="FlussAktiv"><span>Durchflussmesser nutzen</span></label>' +
            '</div>' +
            '<div class="bw-vip-fields">' +
            '<div class="bw-vip-field"><span class="bw-vip-col-head">Durchflussmesser</span>' +
            '<div class="bw-vip-oid-wrap">' +
            '<input class="bw-vip-oid" type="text" data-bw-pump="FlussSensor" placeholder="Durchfluss">' +
            '<button type="button" class="bw-vip-picker" data-bw-pump-pick="FlussSensor">…</button>' +
            '</div></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Mindestfluss</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="FlussMindest" min="0" step="0.1" value="1"></div>' +
            '</div></section>' +
            '<section class="bw-vip-card bw-pump-spalte">' +
            '<h4 class="bw-vip-card-title">Timer</h4>' +
            '<p class="bw-vip-card-note">Der Ventilausgang verzögert den Pumpenausgang.</p>' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="TimerAktiv"><span>Timer nutzen</span></label>' +
            '</div>' +
            '<div class="bw-pump-timer-paar">' +
            '<div class="bw-pump-timer-spalte">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="EinschaltAktiv"><span>Einschaltverzögerung</span></label>' +
            '<div class="bw-vip-fields">' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Minuten</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="EinschaltMinuten" min="0" step="1" value="10"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Sekunden</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="EinschaltSekunden" min="0" max="59" step="1" value="0"></div>' +
            '</div></div>' +
            '<div class="bw-pump-timer-spalte">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="AusschaltAktiv"><span>Ausschaltverzögerung</span></label>' +
            '<div class="bw-vip-fields">' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Minuten</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="AusschaltMinuten" min="0" step="1" value="10"></div>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Sekunden</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="AusschaltSekunden" min="0" max="59" step="1" value="0"></div>' +
            '</div></div></div></section></div></div>' +
            '<section class="bw-vip-card bw-pump-rest">' +
            '<div class="bw-vip-checks">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="TankPauseSchleife" checked><span>Schleife pausieren, bis die Befüllung stoppt</span></label>' +
            '</div>' +
            '<div class="bw-vip-checks" data-bw-pump-for="brunnen" hidden>' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="BeiSchleife" checked><span>Bei Schleife</span></label>' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="BeiWartung" checked><span>Bei Wartung</span></label>' +
            '</div>' +
            '<div class="bw-vip-fields" data-bw-pump-for="brunnen" hidden>' +
            '<div class="bw-vip-field bw-pump-klein"><span class="bw-vip-col-head">Erholpause</span>' +
            '<input class="bw-vip-input bw-vip-input-num" type="number" data-bw-pump="ErholSekunden" min="0" step="1" value="30"></div>' +
            '</div>' +
            '<div class="bw-vip-checks bw-pump-nacht-kopf">' +
            '<label class="bw-vip-wartung-point" data-bw-tooltip="Nur diese Pumpe. Die Nachtruhe in der Zeiteinstellung gilt für alle Pumpen und hat Vorrang."><input type="checkbox" data-bw-pump="NachtruheAktiv"><span>Nachtruhe, Pumpe bleibt aus</span></label>' +
            '</div>' +
            '<div class="bw-vip-fields bw-pump-nacht-zeiten">' +
            '<div class="bw-vip-field bw-pump-zeit"><span class="bw-vip-col-head">von</span><input class="bw-vip-input" type="time" data-bw-pump="NachtruheVon" value="22:00"></div>' +
            '<div class="bw-vip-field bw-pump-zeit"><span class="bw-vip-col-head">bis</span><input class="bw-vip-input" type="time" data-bw-pump="NachtruheBis" value="06:00"></div>' +
            '</div>' +
            '<div class="bw-vip-checks bw-pump-nacht-invert">' +
            '<label class="bw-vip-wartung-point"><input type="checkbox" data-bw-pump="Invertieren"><span>Ein/Aus invertieren</span></label>' +
            '</div></section>' +
            '</div></div>' +
            '<aside class="bw-vip-live-aside" data-bw-vip-live-panel="1" aria-label="Aktuelle Pumpeneinstellungen">' +
            '<div class="bw-vip-col-head bw-vip-live-head">Aktuell&nbsp;<span class="bw-vip-subgroup-meta">(live)</span></div>' +
            '<div class="bw-vip-live-list">' +
            '<div data-bw-pump-live-group="ausgang">' +
            '<div class="bw-tank-group-title">Ausgang</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="ausgang"><span class="bw-vip-live-label">Ausgang</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="ausgang-status"><span class="bw-vip-live-label">Ausgangsstatus</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="status"><span class="bw-vip-live-label">Status</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="schwellen">' +
            '<div class="bw-tank-group-title">Schwellen</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="sensor"><span class="bw-vip-live-label">Sensor</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="unten"><span class="bw-vip-live-label">Untere Schwelle</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="oben"><span class="bw-vip-live-label">Obere Schwelle</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="schalter">' +
            '<div class="bw-tank-group-title">Schalter</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="schalter"><span class="bw-vip-live-label">Schalter</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="fluss">' +
            '<div class="bw-tank-group-title">Durchfluss</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="durchfluss"><span class="bw-vip-live-label">Durchfluss</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="mindest"><span class="bw-vip-live-label">Mindestfluss</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="zeit">' +
            '<div class="bw-tank-group-title">Zeit</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="einschalt"><span class="bw-vip-live-label">Einschaltverzögerung</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="ausschalt"><span class="bw-vip-live-label">Ausschaltverzögerung</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="pause"><span class="bw-vip-live-label">Schleife</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="nacht"><span class="bw-vip-live-label">Nachtruhe</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="betrieb">' +
            '<div class="bw-tank-group-title">Betrieb</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="invert"><span class="bw-vip-live-label">Invertieren</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="reparatur"><span class="bw-vip-live-label">Reparatur</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="wartung"><span class="bw-vip-live-label">Wartung</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="parallel"><span class="bw-vip-live-label">Parallelbetrieb</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="ventile"><span class="bw-vip-live-label">Ventilgesteuert</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="sicherheit">' +
            '<div class="bw-tank-group-title">Sicherheit</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="sicherheit"><span class="bw-vip-live-label">Sicherheit</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="trockenlauf"><span class="bw-vip-live-label">Trockenlauf-Kontakt</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="sicherheit-dauer"><span class="bw-vip-live-label">Ein/Aus-Dauer</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div>' +
            '<div data-bw-pump-live-group="zusatz">' +
            '<div class="bw-tank-group-title">Zusatz</div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="erhol"><span class="bw-vip-live-label">Erholpause</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="bei-schleife"><span class="bw-vip-live-label">Bei Schleife</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '<div class="bw-vip-live-row" data-bw-live-key="bei-wartung"><span class="bw-vip-live-label">Bei Wartung</span><span class="bw-vip-live-val" data-bw-live-val="1">—</span></div>' +
            '</div></div></aside>' +
            '</div>' +
            '<div class="bw-vip-actions bw-vip-actions-inline-vergleich">' +
            '<span class="bw-stil-umfang" data-bw-pump-status="1"></span>' +
            '<button type="button" class="bw-vip-apply bw-vip-close" data-bw-pump-save="1">Übernehmen</button>' +
            '</div>';
    }

    function pumpLiveZahl(panel, key) {
        var el = panel.querySelector('[data-bw-pump="' + key + '"]');
        if (!el || el.value === '') return null;
        var n = Number(String(el.value).replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    }

    function pumpLiveKurz(n) {
        if (n == null) return '—';
        return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
    }

    function pumpLiveOid(panel, key) {
        var el = panel.querySelector('[data-bw-pump="' + key + '"]');
        var wert = el && String(el.value || '').trim();
        if (!wert) return '—';
        var teile = wert.split('.');
        return teile[teile.length - 1] || wert;
    }

    function pumpParallelKurztext(panel) {
        var title = panel.querySelector('.bw-vip-title');
        var treffer = title && String(title.textContent || '').match(/Pumpe\s+(\d+)/);
        var nr = treffer ? (parseInt(treffer[1], 10) || 0) : 0;
        var nums = [];
        var host = panel.querySelector('[data-bw-pump-parallel-list="1"]');
        if (host) {
            host.querySelectorAll('input[data-bw-pump-parallel-nr]').forEach(function (inp) {
                if (!inp.checked) return;
                var n = parseInt(inp.getAttribute('data-bw-pump-parallel-nr'), 10) || 0;
                if (n > 0) nums.push(n);
            });
        }
        if (nr) nums.push(nr);
        var gesehen = {};
        nums = nums.filter(function (n) {
            if (gesehen[n]) return false;
            gesehen[n] = true;
            return true;
        }).sort(function (a, b) { return a - b; });
        if (!nums.length) return '';
        return nums.map(function (n) { return 'Nr.' + n; }).join(';');
    }

    function aktualisierePumpAktuell(panel) {
        if (!panel || !panel.querySelector('[data-bw-pump-save="1"]')) return;
        var aside = panel.querySelector('[data-bw-vip-live-panel="1"]');
        if (aside) aside.setAttribute('data-bw-pump-live', '1');
        function setze(key, text, sichtbar) {
            var row = panel.querySelector('[data-bw-live-key="' + key + '"]');
            if (!row) return;
            var wert = String(text == null ? '' : text).trim();
            var immer = key === 'ausgang-status';
            var leer = !wert || wert === '—' || wert === '-' || wert.toLowerCase() === 'aus';
            row.hidden = immer ? false : (!sichtbar || leer);
            var el = row.querySelector('[data-bw-live-val]');
            if (!el) return;
            el.textContent = wert || '—';
            el.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
            if (wert === 'Ein') el.classList.add('bw-live-on');
            else if (wert === 'Aus') el.classList.add('bw-live-off');
        }
        function an(key) {
            var el = panel.querySelector('[data-bw-pump="' + key + '"]');
            return !!(el && el.checked);
        }
        function verzText(aktivKey, minKey, sekKey) {
            if (!an('TimerAktiv') || !an(aktivKey)) return 'aus';
            var minuten = pumpLiveZahl(panel, minKey);
            var sekunden = pumpLiveZahl(panel, sekKey);
            return pumpLiveKurz(minuten == null ? 0 : minuten) + ' min ' + pumpLiveKurz(sekunden == null ? 0 : sekunden) + ' s';
        }
        var statusEl = panel.querySelector('[data-bw-pump-status="1"]');
        var status = statusEl ? String(statusEl.textContent || '').trim() : '';
        var von = panel.querySelector('[data-bw-pump="NachtruheVon"]');
        var bis = panel.querySelector('[data-bw-pump="NachtruheBis"]');
        function einAus(key) {
            return an(key) ? 'Ein' : 'aus';
        }
        var ausgangId = pumpZeilenAusgang(panel);
        var schwellenAn = an('TankAktiv');
        var schalterAn = an('SchalterAktiv');
        var flussAn = an('FlussAktiv');
        var brunnen = panel.querySelector('[data-bw-pump-for="brunnen"]');
        var brunnenAn = !!(brunnen && !brunnen.hidden);
        setze('ausgang', ausgangId ? (ausgangId.split('.').pop() || ausgangId) : '', !!ausgangId);
        setze('ausgang-status', '—', true);
        setze('sensor', '', false);
        setze('unten', pumpLiveKurz(pumpLiveZahl(panel, 'TankSchwelleUnten')), schwellenAn);
        setze('oben', pumpLiveKurz(pumpLiveZahl(panel, 'TankSchwelleOben')), schwellenAn);
        setze('schalter', '', false);
        setze('durchfluss', '', false);
        setze('mindest', pumpLiveKurz(pumpLiveZahl(panel, 'FlussMindest')), flussAn);
        setze('einschalt', verzText('EinschaltAktiv', 'EinschaltMinuten', 'EinschaltSekunden'), an('TimerAktiv') && an('EinschaltAktiv'));
        setze('ausschalt', verzText('AusschaltAktiv', 'AusschaltMinuten', 'AusschaltSekunden'), an('TimerAktiv') && an('AusschaltAktiv'));
        setze('pause', einAus('TankPauseSchleife'), schwellenAn);
        setze('nacht', an('NachtruheAktiv') ? (((von && von.value) || '22:00') + '–' + ((bis && bis.value) || '06:00')) : 'aus', an('NachtruheAktiv'));
        setze('invert', einAus('Invertieren'), an('Invertieren'));
        setze('reparatur', einAus('Reparatur'), an('Reparatur'));
        setze('wartung', einAus('Wartung'), an('Wartung'));
        var parallel = !!(panel.querySelector('[data-bw-pump-parallel="1"]') || {}).checked;
        setze('parallel', parallel ? (pumpParallelKurztext(panel) || 'Ein') : 'aus', parallel);
        var ventilAn = !!(panel.querySelector('[data-bw-pump="Ventilgesteuert"]') || {}).checked;
        var ventilZeile = panel.closest('tr[data-bw-pump-panel]');
        var ventilPumpNr = ventilZeile ? (parseInt(ventilZeile.getAttribute('data-bw-pump-panel'), 10) || 0) : 0;
        var ventilNums = [];
        panel.querySelectorAll('[data-bw-pump-ventil-nr]').forEach(function (inp) {
            if (!inp.checked) return;
            var n = parseInt(inp.getAttribute('data-bw-pump-ventil-nr'), 10) || 0;
            if (n > 0) ventilNums.push(n);
        });
        var ventilText = 'aus';
        if (ventilAn) ventilText = ventilNums.length ? ventilNums.map(function (n) { return 'Nr.' + n; }).join(';') : 'Ein';
        else if (ventilPumpNr === 1) ventilText = 'alle Ventile';
        setze('ventile', ventilText, ventilAn || ventilPumpNr === 1);
        var sicherAn = an('Sicherheit');
        var sicherSensor = panel.querySelector('[data-bw-pump="SchalterSensor"]');
        var sicherOid = sicherSensor ? String(sicherSensor.value || '').trim() : '';
        var einSek = pumpLiveZahl(panel, 'SicherheitVerzoegerung');
        var ausSek = pumpLiveZahl(panel, 'SicherheitVerzoegerungAus');
        setze('sicherheit', einAus('Sicherheit'), sicherAn);
        setze('trockenlauf', sicherOid ? (sicherOid.split('.').pop() || sicherOid) : '—', sicherAn && an('SchalterAktiv'));
        setze('sicherheit-dauer', sicherAn
            ? ((einSek == null ? '—' : String(einSek)) + '/' + (ausSek == null ? '—' : String(ausSek)) + ' s')
            : 'aus', sicherAn);
        setze('erhol', pumpLiveKurz(pumpLiveZahl(panel, 'ErholSekunden')) + ' s', brunnenAn);
        setze('bei-schleife', einAus('BeiSchleife'), brunnenAn && an('BeiSchleife'));
        setze('bei-wartung', einAus('BeiWartung'), brunnenAn && an('BeiWartung'));
        var statusAktiv = status && status !== 'Bereit' && status !== 'nicht aktiv' && status !== '—';
        setze('status', statusAktiv ? status : 'aus', !!statusAktiv);
        panel.querySelectorAll('[data-bw-pump-live-group]').forEach(function (group) {
            var offen = false;
            group.querySelectorAll('.bw-vip-live-row').forEach(function (row) {
                if (!row.hidden) offen = true;
            });
            group.hidden = !offen;
        });
        var panelRow = panel.closest('tr[data-bw-inline-panel="1"]');
        var dataRow = panelRow && panelRow.previousElementSibling;
        var table = dataRow && dataRow.closest('.MuiTable-root');
        var modus = an('Wartung') ? 'wartung' : (an('Reparatur') ? 'reparatur' : '');
        var parallelAn = !!((panel.querySelector('[data-bw-pump-parallel="1"]') || {}).checked);
        applyPumpNameZeile(dataRow, table, modus, parallelAn);
        lesePumpMesswerte(panel);
    }

    function pumpMessText(val) {
        if (val == null || val === '') return '';
        if (typeof val === 'boolean') return val ? 'Ein' : 'Aus';
        var text = String(val).trim();
        if (text === 'true' || text === 'false') return text === 'true' ? 'Ein' : 'Aus';
        var n = Number(text.replace(',', '.'));
        if (text !== '' && Number.isFinite(n)) {
            return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
        }
        return text;
    }

    function pumpZeilenAusgang(panel) {
        var panelRow = panel && panel.closest('tr[data-bw-inline-panel]');
        var dataRow = panelRow && panelRow.previousElementSibling;
        var table = dataRow && dataRow.closest('.MuiTable-root');
        if (!dataRow || !table) return '';
        var cell = getObjectIdCell(dataRow, table);
        return cell ? String(getObjectIdCellValue(cell) || '').trim() : '';
    }

    function pumpAusgangText(val) {
        if (val === true || val === 1 || val === '1' || val === 'true' || val === 'on') return 'Ein';
        if (val === false || val === 0 || val === '0' || val === 'false' || val === 'off') return 'Aus';
        var text = pumpMessText(val);
        if (text === '1') return 'Ein';
        if (text === '0') return 'Aus';
        return text || '—';
    }

    function lesePumpMesswerte(panel) {
        var socket = panel && panel._bwPumpSocket;
        if (!socket) return;
        function zeile(key, text, sichtbar) {
            var row = panel.querySelector('[data-bw-live-key="' + key + '"]');
            if (!row) return;
            var wert = String(text == null ? '' : text).trim();
            var immer = key === 'ausgang-status';
            var leer = !wert || wert === '—' || wert === '-' || wert.toLowerCase() === 'aus';
            row.hidden = immer ? false : (!sichtbar || leer);
            var el = row.querySelector('[data-bw-live-val]');
            if (!el) return;
            el.textContent = wert || '—';
            el.classList.remove('bw-live-on', 'bw-live-off', 'bw-live-alarm');
            if (wert === 'Ein') el.classList.add('bw-live-on');
            else if (wert === 'Aus') el.classList.add('bw-live-off');
        }
        function gruppen() {
            panel.querySelectorAll('[data-bw-pump-live-group]').forEach(function (group) {
                var offen = false;
                group.querySelectorAll('.bw-vip-live-row').forEach(function (row) {
                    if (!row.hidden) offen = true;
                });
                group.hidden = !offen;
            });
        }
        var ausgang = pumpZeilenAusgang(panel);
        zeile('ausgang', ausgang ? (ausgang.split('.').pop() || ausgang) : '', !!ausgang);
        if (!ausgang) {
            zeile('ausgang-status', '—', true);
            gruppen();
        } else {
            getStateViaAdmin(socket, ausgang, function (err, state) {
                if (!panel.isConnected) return;
                if (pumpZeilenAusgang(panel) !== ausgang) return;
                var text = (!err && state && state.val != null && state.val !== '') ? pumpAusgangText(state.val) : '—';
                zeile('ausgang-status', text, true);
                gruppen();
            });
        }
        [
            { key: 'sensor', feld: 'TankSensor', aktiv: 'TankAktiv' },
            { key: 'schalter', feld: 'SchalterSensor', aktiv: 'SchalterAktiv' },
            { key: 'durchfluss', feld: 'FlussSensor', aktiv: 'FlussAktiv' }
        ].forEach(function (zeileDef) {
            var schalter = panel.querySelector('[data-bw-pump="' + zeileDef.aktiv + '"]');
            var inp = panel.querySelector('[data-bw-pump="' + zeileDef.feld + '"]');
            var oid = inp && String(inp.value || '').trim();
            var aktiv = !!(schalter && schalter.checked) && !!oid;
            if (!aktiv) {
                zeile(zeileDef.key, '', false);
                gruppen();
                return;
            }
            getStateViaAdmin(socket, oid, function (err, state) {
                if (!panel.isConnected) return;
                var jetzt = panel.querySelector('[data-bw-pump="' + zeileDef.feld + '"]');
                var noch = panel.querySelector('[data-bw-pump="' + zeileDef.aktiv + '"]');
                if (!jetzt || String(jetzt.value || '').trim() !== oid || !(noch && noch.checked)) return;
                var wert = (!err && state && state.val != null && state.val !== '') ? pumpMessText(state.val) : '';
                zeile(zeileDef.key, wert, !!wert);
                gruppen();
            });
        });
        gruppen();
    }

    function stateInhalt(state) {
        if (state == null || state === '') return undefined;
        if (typeof state === 'object' && Object.prototype.hasOwnProperty.call(state, 'val')) return state.val;
        return state;
    }

    function liesPumpWerte(socket, nr, done) {
        var ids = PUMP_SZENARIO_KEYS.map(function (key) {
            return { key: key, id: pumpFeldId(nr, key) };
        });
        ids.push({ key: 'status', id: pumpStatusId(nr) });
        var left = ids.length;
        var values = {};
        if (!left) {
            done(null, values);
            return;
        }
        ids.forEach(function (eintrag) {
            getStateViaAdmin(socket, eintrag.id, function (err, state) {
                var wert = stateInhalt(state);
                if (!err && wert !== undefined) values[eintrag.key] = wert;
                left -= 1;
                if (left <= 0) done(null, values);
            });
        });
    }

    function schreibePumpWerte(socket, nr, werte, done) {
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
            setStateViaAdmin(socket, pumpFeldId(nr, key), werte[key], next);
        }
        next(null);
    }

    function pumpZusatzHatInhalt(panel) {
        function an(key) {
            var el = panel.querySelector('[data-bw-pump="' + key + '"]');
            return !!(el && el.checked);
        }
        return an('TankAktiv') || an('SchalterAktiv') || an('FlussAktiv') || an('TimerAktiv') || an('EinschaltAktiv') || an('AusschaltAktiv');
    }

    function zeigePumpZusatz(panel) {
        if (!panel) return;
        var box = panel.querySelector('[data-bw-pump="Sicherheit"]');
        var block = panel.querySelector('[data-bw-pump-zusatz="1"]');
        if (!box || !block) return;
        if (pumpZusatzHatInhalt(panel)) box.checked = true;
        var sichtbar = !!box.checked;
        block.hidden = !sichtbar;
        if (sichtbar) {
            block.style.removeProperty('display');
            block.removeAttribute('hidden');
        } else {
            block.style.setProperty('display', 'none', 'important');
        }
    }

    function zeigePumpArt(panel) {
        if (!panel) return;
        var schwelleNote = panel.querySelector('[data-bw-pump-schwelle-note="1"]');
        var invert = panel.querySelector('[data-bw-pump="TankVergleich"]');
        var untere = !!(invert && invert.checked);
        var grenzeSatz = untere
            ? 'Untere Schwelle schaltet ein und aus.'
            : 'Obere Schwelle schaltet ein und aus.';
        if (schwelleNote) schwelleNote.textContent = grenzeSatz + ' Schwelle invertieren nutzt die untere Schwelle.';
        zeigePumpZusatz(panel);
        aktualisierePumpAktuell(panel);
    }

    function fuellePumpPanel(panel, werte) {
        var art = werte && werte.type ? String(werte.type) : '';
        if (art) {
            panel.querySelectorAll('[data-bw-pump-art]').forEach(function (radio) {
                radio.checked = radio.value === art;
            });
        }
        PUMP_SZENARIO_KEYS.forEach(function (key) {
            var el = panel.querySelector('[data-bw-pump="' + key + '"]');
            if (!el || werte[key] == null) return;
            if (key === 'TankVergleich') {
                el.checked = !pumpVergleichOben(werte[key]);
                return;
            }
            if (el.type === 'checkbox') el.checked = pumpWahr(werte[key]);
            else el.value = String(werte[key]);
        });
        var status = panel.querySelector('[data-bw-pump-status="1"]');
        if (status) status.textContent = werte.status ? String(werte.status) : '';
        var titel = panel.querySelector('.bw-vip-title');
        var nrTreffer = titel && String(titel.textContent || '').match(/Pumpe\s+(\d+)/);
        var nameNr = nrTreffer ? (parseInt(nrTreffer[1], 10) || 0) : 0;
        var nameArt = pumpWahr(werte && werte.maintenance) ? 'wartung' : (pumpWahr(werte && werte.repair) ? 'reparatur' : '');
        merkePumpName(nameNr, nameArt, pumpWahr(werte && werte.parallel) || String((werte && werte.parallelPumps) || '').trim() !== '');
        zeigePumpArt(panel);
    }

    function openPumpInlinePanel(row) {
        if (!row) return;
        var doc = parentDoc() || row.ownerDocument;
        var table = row.closest('.MuiTable-root') || findVentilTable(doc);
        if (!table || !isPumpTable(table)) return;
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
        tr.setAttribute('data-bw-pump-panel', String(nr));
        var td = doc.createElement('td');
        td.className = 'MuiTableCell-root bw-ventil-inline-panel-cell';
        td.colSpan = colSpan;
        var panel = doc.createElement('div');
        panel.className = 'bw-ventil-inline-panel';
            panel.innerHTML = pumpPanelHtml(nr, name);
            var artSel = panel.querySelector('[data-bw-pump="Art"]');
            if (artSel) artSel.addEventListener('change', function () { zeigePumpArt(panel); });
            ['Reparatur', 'Wartung'].forEach(function (key) {
                var box = panel.querySelector('[data-bw-pump="' + key + '"]');
                if (!box) return;
                box.addEventListener('change', function () {
                    if (!box.checked) return;
                    var andere = key === 'Reparatur' ? 'Wartung' : 'Reparatur';
                    var andereBox = panel.querySelector('[data-bw-pump="' + andere + '"]');
                    if (andereBox) andereBox.checked = false;
                });
            });
            var sicherBox = panel.querySelector('[data-bw-pump="Sicherheit"]');
            if (sicherBox) {
                sicherBox.addEventListener('change', function () {
                    if (sicherBox.checked) return;
                    ['TankAktiv', 'SchalterAktiv', 'FlussAktiv', 'TimerAktiv', 'EinschaltAktiv', 'AusschaltAktiv'].forEach(function (key) {
                        var el = panel.querySelector('[data-bw-pump="' + key + '"]');
                        if (el) el.checked = false;
                    });
                });
            }
            panel.addEventListener('input', function () { zeigePumpArt(panel); });
            panel.addEventListener('change', function (ev) {
                var ziel = ev && ev.target;
                var pumpKey = ziel && ziel.getAttribute('data-bw-pump');
                if (pumpKey === 'EinschaltAktiv' || pumpKey === 'AusschaltAktiv') {
                    if (ziel.checked) {
                        var timerMaster = panel.querySelector('[data-bw-pump="TimerAktiv"]');
                        if (timerMaster) timerMaster.checked = true;
                    }
                } else if (pumpKey === 'TimerAktiv' && !ziel.checked) {
                    ['EinschaltAktiv', 'AusschaltAktiv'].forEach(function (name) {
                        var box = panel.querySelector('[data-bw-pump="' + name + '"]');
                        if (box) box.checked = false;
                    });
                }
                zeigePumpArt(panel);
                if (!ziel || !panel._bwPumpSocket) return;
                if (pumpKey === 'Invertieren') {
                    setStateViaAdmin(panel._bwPumpSocket, pumpFeldId(nr, 'Invertieren'), !!ziel.checked, function (schreibErr) {
                        var status = panel.querySelector('[data-bw-pump-status="1"]');
                        if (status && schreibErr) status.textContent = String(schreibErr);
                    });
                    return;
                }
                if (pumpKey !== 'TankVergleich') return;
                setStateViaAdmin(panel._bwPumpSocket, pumpFeldId(nr, 'TankVergleich'), ziel.checked ? 'unter' : 'oben', function (schreibErr) {
                    var status = panel.querySelector('[data-bw-pump-status="1"]');
                    if (status && schreibErr) status.textContent = String(schreibErr);
                });
            });
            zeigePumpArt(panel);
        td.appendChild(panel);
        tr.appendChild(td);
        row.insertAdjacentElement('afterend', tr);
        bwOpenInlinePanelRow = row;
        var editBtn = row.querySelector('[data-bw-edit-btn="1"] .bw-edit-btn');
        if (editBtn) editBtn.classList.add('bw-edit-btn-active');
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                var status = panel.querySelector('[data-bw-pump-status="1"]');
                if (status) status.textContent = 'Keine Admin-Verbindung';
                return;
            }
            panel._bwPumpSocket = socket;
            stopVentilLivePanel(panel);
            panel._bwLiveTimer = window.setInterval(function () {
                if (!panel.isConnected) {
                    stopVentilLivePanel(panel);
                    return;
                }
                lesePumpMesswerte(panel);
            }, 2500);
            var pumpParallel = { wahl: [], followerLead: 0, ursprungLead: 0, austritt: false, offen: false, benutzer: false };
            function pumpParallelNeuZeichnen() {
                renderPumpParallel(panel, table, nr, row, {
                    wahl: pumpParallel.wahl,
                    followerLead: pumpParallel.followerLead,
                    offen: pumpParallel.offen
                });
                aktualisierePumpAktuell(panel);
                if (!pumpParallel.benutzer) {
                    var gespeichert = bwPumpNameCache[nr] || { art: '', parallel: false };
                    gespeichert.parallel = !!pumpParallel.offen;
                    bwPumpNameCache[nr] = gespeichert;
                }
            }
            var parallelBox = panel.querySelector('[data-bw-pump-parallel="1"]');
            var parallelHost = panel.querySelector('[data-bw-pump-parallel-list="1"]');
            if (parallelBox) {
                parallelBox.addEventListener('change', function () {
                    pumpParallel.benutzer = true;
                    if (pumpParallel.followerLead && !parallelBox.checked) {
                        pumpParallel.austritt = true;
                        pumpParallel.followerLead = 0;
                        pumpParallel.offen = false;
                        pumpParallel.wahl = [];
                        pumpParallelNeuZeichnen();
                        return;
                    }
                    pumpParallel.austritt = false;
                    pumpParallel.offen = !!parallelBox.checked;
                    if (!parallelBox.checked) pumpParallel.wahl = [];
                    pumpParallelNeuZeichnen();
                });
            }
            var pumpVentile = { wahl: [], offen: false, kandidaten: null, benutzer: false };
            function pumpVentileZeichnen() {
                renderPumpVentile(panel, pumpVentile.kandidaten || [], pumpVentile.wahl, pumpVentile.offen);
                aktualisierePumpAktuell(panel);
            }
            function ladeVentilKandidaten(done) {
                if (pumpVentile.kandidaten) {
                    done();
                    return;
                }
                loadAdapterNative(socket, function (ladErr, native) {
                    var events = (!ladErr && native && native.events) || [];
                    pumpVentile.kandidaten = [];
                    var i;
                    for (i = 0; i < events.length; i += 1) {
                        var zeile = events[i] || {};
                        var ventilName = String(zeile.sprinkleName || '').trim();
                        pumpVentile.kandidaten.push({ nr: i + 1, name: ventilName || ('Ventil' + (i + 1)) });
                    }
                    done();
                });
            }
            var ventilBox = panel.querySelector('[data-bw-pump="Ventilgesteuert"]');
            var ventilHost = panel.querySelector('[data-bw-pump-ventile-list="1"]');
            pumpVentile.zug = 0;
            pumpVentile.hydriere = false;
            pumpVentile.bereit = false;
            function schreibePumpVentileJetzt() {
                if (pumpVentile.hydriere || !pumpVentile.bereit) return;
                setStateViaAdmin(socket, pumpFeldId(nr, 'Ventilgesteuert'), !!pumpVentile.offen, function () {});
                setStateViaAdmin(socket, pumpFeldId(nr, 'Ventile'), pumpVentile.offen ? pumpVentile.wahl.join(',') : '', function () {});
                aktualisierePumpAktuell(panel);
            }
            if (ventilBox) {
                ventilBox.addEventListener('change', function () {
                    if (pumpVentile.hydriere || !pumpVentile.bereit) return;
                    pumpVentile.benutzer = true;
                    pumpVentile.offen = !!ventilBox.checked;
                    if (!ventilBox.checked) pumpVentile.wahl = [];
                    ladeVentilKandidaten(function () {
                        if (pumpVentile.hydriere) return;
                        pumpVentileZeichnen();
                        schreibePumpVentileJetzt();
                    });
                });
            }
            if (ventilHost) {
                ventilHost.addEventListener('change', function (ev) {
                    if (pumpVentile.hydriere || !pumpVentile.bereit) return;
                    pumpVentile.benutzer = true;
                    var ziel = ev.target;
                    if (!ziel || ziel.getAttribute('data-bw-pump-ventil-nr') == null) return;
                    var nums = [];
                    ventilHost.querySelectorAll('input[data-bw-pump-ventil-nr]').forEach(function (inp) {
                        if (!inp.checked) return;
                        var gewaehlt = parseInt(inp.getAttribute('data-bw-pump-ventil-nr'), 10) || 0;
                        if (gewaehlt > 0) nums.push(gewaehlt);
                    });
                    pumpVentile.wahl = nums;
                    pumpVentile.offen = true;
                    pumpVentile.hydriere = true;
                    if (ventilBox) ventilBox.checked = true;
                    pumpVentile.hydriere = false;
                    schreibePumpVentileJetzt();
                });
            }
            function pumpVentileAusWerten(werte) {
                var zug = (pumpVentile.zug += 1);
                function male(rohOffen, rohWahl) {
                    if (!panel.isConnected || pumpVentile.zug !== zug || pumpVentile.benutzer) return;
                    pumpVentile.offen = pumpWahr(rohOffen);
                    pumpVentile.wahl = parseParallelAuswahl(rohWahl);
                    ladeVentilKandidaten(function () {
                        if (!panel.isConnected || pumpVentile.zug !== zug || pumpVentile.benutzer) return;
                        pumpVentile.hydriere = true;
                        try {
                            pumpVentileZeichnen();
                        } finally {
                            pumpVentile.hydriere = false;
                            pumpVentile.bereit = true;
                        }
                    });
                }
                getStateViaAdmin(socket, pumpFeldId(nr, 'Ventile'), function (vErr, vState) {
                    getStateViaAdmin(socket, pumpFeldId(nr, 'Ventilgesteuert'), function (gErr, gState) {
                        var wahl = stateInhalt(vState);
                        var offen = stateInhalt(gState);
                        if (vErr || wahl === undefined) wahl = werte && werte.valves;
                        if (gErr || offen === undefined) offen = werte && werte.valveControlled;
                        male(offen, wahl);
                    });
                });
            }
            if (parallelHost) {
                parallelHost.addEventListener('change', function (ev) {
                    pumpParallel.benutzer = true;
                    var ziel = ev.target;
                    if (!ziel || ziel.getAttribute('data-bw-pump-parallel-nr') == null || pumpParallel.followerLead) return;
                    var nums = [];
                    parallelHost.querySelectorAll('input[data-bw-pump-parallel-nr]').forEach(function (inp) {
                        if (!inp.checked || inp.disabled) return;
                        var gewaehlt = parseInt(inp.getAttribute('data-bw-pump-parallel-nr'), 10) || 0;
                        if (gewaehlt > 0 && gewaehlt !== nr) nums.push(gewaehlt);
                    });
                    pumpParallel.wahl = nums;
                    pumpParallel.offen = nums.length > 0;
                    pumpParallelNeuZeichnen();
                });
            }
            function pumpParallelAusWerten(werte) {
                if (pumpParallel.benutzer) return;
                ladePumpParallelListen(socket, table, function () {
                    if (!panel.isConnected) return;
                    var eintrag = bwPumpParallelListen[nr] || { liste: [] };
                    if (werte && werte.parallelPumps != null) {
                        eintrag = {
                            an: werte.parallel === true || werte.parallel === 'true',
                            liste: parseParallelAuswahl(werte.parallelPumps)
                        };
                        bwPumpParallelListen[nr] = eintrag;
                    }
                    var belegt = pumpParallelBelegt();
                    if (belegt[nr] && belegt[nr] !== nr) {
                        pumpParallel.followerLead = belegt[nr];
                        pumpParallel.ursprungLead = belegt[nr];
                        pumpParallel.austritt = false;
                        pumpParallel.wahl = [];
                        pumpParallel.offen = true;
                    } else {
                        pumpParallel.followerLead = 0;
                        pumpParallel.ursprungLead = 0;
                        pumpParallel.wahl = (eintrag.liste || []).slice();
                        pumpParallel.offen = pumpParallel.wahl.length > 0;
                    }
                    pumpParallelNeuZeichnen();
                });
            }
            var nachLesen = function () {
                liesPumpWerte(socket, nr, function (leseErr, werte) {
                    fuellePumpPanel(panel, werte || {});
                    pumpParallelAusWerten(werte || {});
                    pumpVentileAusWerten(werte || {});
                    if (leseErr) {
                        var status = panel.querySelector('[data-bw-pump-status="1"]');
                        if (status && !status.textContent) status.textContent = String(leseErr);
                    }
                });
            };
            nachLesen();
            if (typeof socket.sendTo === 'function') {
                try {
                    var ensured = socket.sendTo(BW_ADAPTER_NS, 'ensurePumpe', { nr: nr });
                    if (ensured && typeof ensured.then === 'function') {
                        ensured.then(nachLesen).catch(nachLesen);
                    }
                } catch (eEnsure) {}
            }
            panel.querySelectorAll('[data-bw-pump-pick]').forEach(function (pick) {
                pick.addEventListener('click', function (e) {
                    e.preventDefault();
                    var key = pick.getAttribute('data-bw-pump-pick');
                    var inp = panel.querySelector('[data-bw-pump="' + key + '"]');
                    openNativeRowObjectIdPicker(row, table, inp ? inp.value : '', function (chosen) {
                        if (inp) inp.value = chosen || '';
                        zeigePumpArt(panel);
                    });
                });
            });
            panel.querySelector('[data-bw-pump-save="1"]').addEventListener('click', function () {
                var oidCell = getObjectIdCell(row, table);
                var werte = {
                    active: pumpRowAktiv(row, table),
                    output: oidCell ? String(getObjectIdCellValue(oidCell) || '').trim() : ''
                };
                PUMP_SZENARIO_KEYS.forEach(function (key) {
                    var el = panel.querySelector('[data-bw-pump="' + key + '"]');
                    if (!el) return;
                    if (key === 'TankVergleich') werte[key] = el.checked ? 'unter' : 'oben';
                    else if (el.type === 'checkbox') werte[key] = !!el.checked;
                    else if (el.type === 'number') werte[key] = el.value === '' ? 0 : Number(el.value);
                    else werte[key] = el.value;
                });
                if (pumpParallel.austritt) {
                    werte.parallel = false;
                    werte.parallelPumps = '';
                } else if (!pumpParallel.followerLead) {
                    werte.parallel = pumpParallel.wahl.length > 0;
                    werte.parallelPumps = pumpParallel.wahl.join(',');
                }
                var ventilInputs = panel.querySelectorAll('input[data-bw-pump-ventil-nr]');
                var ventilWahl = [];
                if (ventilInputs.length) {
                    ventilInputs.forEach(function (inp) {
                        if (!inp.checked) return;
                        var gewaehlt = parseInt(inp.getAttribute('data-bw-pump-ventil-nr'), 10) || 0;
                        if (gewaehlt > 0) ventilWahl.push(gewaehlt);
                    });
                } else {
                    ventilWahl = pumpVentile.wahl.slice();
                }
                var ventilOffen = !!(panel.querySelector('[data-bw-pump="Ventilgesteuert"]') || {}).checked;
                pumpVentile.offen = ventilOffen;
                pumpVentile.wahl = ventilOffen ? ventilWahl : [];
                werte.valveControlled = ventilOffen;
                werte.valves = ventilOffen ? pumpVentile.wahl.join(',') : '';
                var status = panel.querySelector('[data-bw-pump-status="1"]');
                if (status) status.textContent = 'speichert…';
                schreibePumpWerte(socket, nr, werte, function (saveErr) {
                    if (saveErr) {
                        if (status) status.textContent = String(saveErr);
                        return;
                    }
                    var nameArt = pumpWahr(werte.maintenance) ? 'wartung' : (pumpWahr(werte.repair) ? 'reparatur' : '');
                    merkePumpName(nr, nameArt, !!((panel.querySelector('[data-bw-pump-parallel="1"]') || {}).checked));
                    var nums = (!pumpParallel.austritt && !pumpParallel.followerLead) ? pumpParallel.wahl.slice() : [];
                    var austritt = pumpParallel.austritt;
                    var ursprung = pumpParallel.ursprungLead;
                    if (!austritt && pumpParallel.followerLead) {
                        closeInlinePanelRow(tr, row);
                        return;
                    }
                    schreibePumpParallelFremd(socket, nr, nums, ursprung, austritt, function (fremdErr) {
                        if (fremdErr) {
                            if (status) status.textContent = String(fremdErr);
                            return;
                        }
                        bwPumpParallelListen[nr] = { an: nums.length > 0, liste: nums.slice() };
                        closeInlinePanelRow(tr, row);
                    });
                });
            });
        });
    }

    function openVentilConfigPanel(row) {
        openVentilInlinePanel(row);
    }

    function openVentilInlinePanel(row) {
        if (!row) {
            return;
        }
        var doc = parentDoc() || row.ownerDocument;
        var table = row.closest('.MuiTable-root') || findVentilTable(doc);
        if (!table) {
            return;
        }
        var ri = getDataRowIndex(row, doc);
        var nr = getVentilNrFromRow(row, table, ri);
        var existing = getInlinePanelRow(row);
        if (existing && bwOpenInlinePanelRow === row) {
            closeInlinePanelRow(existing, row);
            return;
        }
        closeAllInlinePanels(table);
        closeVentilConfigModal(doc);
        var top = getTopWin(doc);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket) {
                (top || window).alert('Ventil-Konfiguration nicht möglich – ' + (err || 'keine Admin-Verbindung'));
                return;
            }
            var colSpan = countVentilTableColumns(table);
            var tr = doc.createElement('tr');
            tr.className = 'MuiTableRow-root bw-ventil-inline-panel-row';
            tr.setAttribute('data-bw-inline-panel', '1');
            tr.setAttribute('data-bw-ventil-nr', String(nr));
            tr.style.cssText = 'background:' + BW_INLINE_BG + '!important;background-color:' + BW_INLINE_BG + '!important';
            var td = doc.createElement('td');
            td.className = 'MuiTableCell-root bw-ventil-inline-panel-cell';
            td.colSpan = colSpan;
            td.style.cssText = 'background:' + BW_INLINE_BG + '!important;background-color:' + BW_INLINE_BG + '!important;border-top:2px solid #b7e4c7;border-bottom:2px solid #b7e4c7;border-left:none;border-right:none;padding:4px 14px 14px';
            var panel = doc.createElement('div');
            panel.className = 'bw-ventil-inline-panel';
            panel.setAttribute('data-bw-ventil-panel', String(nr));
            panel.setAttribute('data-bw-panel-ver', BW_CSS_VER);
            panel.style.cssText = 'background:' + BW_INLINE_BG + ';background-color:' + BW_INLINE_BG + ';border:none;box-shadow:none;border:' + BTN_BORDER + '!important;border-radius:0;max-width:none;margin:0;padding:0';
            panel.innerHTML = ventilPanelShellHtml(nr, true);
            td.appendChild(panel);
            tr.appendChild(td);
            row.insertAdjacentElement('afterend', tr);
            bwOpenInlinePanelRow = row;
            var editBtn = row.querySelector('[data-bw-edit-btn="1"] .bw-edit-btn');
            if (editBtn) {
                editBtn.classList.add('bw-edit-btn-active');
            }
            panel.querySelector('.bw-vip-close').addEventListener('click', function (e) {
                e.preventDefault();
                closeInlinePanelRow(tr, row);
            });
            populateInlineVentilPanel(panel, doc, socket, nr, row, table);
            bindWetterSchwellePanel(panel, doc, socket);
            try {
                tr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (eScroll) {
                tr.scrollIntoView(true);
            }
        });
    }

    function registerVentilConfigApi(doc) {
        var top = getTopWin(doc);
        var openByNr = function (nr) {
            var table = findVentilTable(doc);
            if (!table || !nr) {
                return;
            }
            var rows = getVentilDataRows(table);
            var row = rows[nr - 1] || null;
            if (!row) {
                rows.some(function (r) {
                    if (getVentilNrFromRow(r, table, null) === nr) {
                        row = r;
                        return true;
                    }
                    return false;
                });
            }
            if (row) {
                openVentilConfigPanel(row);
            }
        };
        if (top) {
            top.bwOpenVentilConfig = openByNr;
        }
        try {
            window.bwOpenVentilConfig = openByNr;
        } catch (e) {}
    }

