    function roleTipsForTable(table) {
        if (isTankTable(table)) {
            return TANK_ROLE_TIPS;
        }
        if (isPumpTable(table)) {
            return PUMP_ROLE_TIPS;
        }
        return isTab2VentilTable(table) ? TAB2_ROLE_TIPS : ROLE_TIPS;
    }

    function fieldTipsForTable(table) {
        return isTab2VentilTable(table) ? TAB2_FIELD_TIPS : FIELD_TIPS;
    }

    function headerTipsForTable(table) {
        return isTab2VentilTable(table) ? TAB2_HEADER_TIPS : HEADER_TIPS;
    }

    var TIP_LAYER_ID = 'bw-tip-layer';
    var tipAnchor = null;

    function clearTooltip(el) {
        if (!el) {
            return;
        }
        el.removeAttribute('title');
        el.removeAttribute('data-bw-tooltip');
        el.removeAttribute('data-bw-tip-place');
        el.removeAttribute('aria-label');
    }

    function setTooltip(el, text, place) {
        if (!el || !text) {
            return;
        }
        el.removeAttribute('title');
        el.setAttribute('data-bw-tooltip', text);
        if (place) {
            el.setAttribute('data-bw-tip-place', place);
        } else {
            el.removeAttribute('data-bw-tip-place');
        }
    }

    function setTooltipOnWrap(wrap, text, place) {
        if (!wrap || !text) {
            return;
        }
        setTooltip(wrap, text, place || 'top');
        wrap.querySelectorAll('.MuiIconButton-root, button, .bw-action-btn, .MuiButton-root').forEach(clearTooltip);
    }

    function ensureTipLayer(doc) {
        var layer = doc.getElementById(TIP_LAYER_ID);
        if (!layer) {
            layer = doc.createElement('div');
            layer.id = TIP_LAYER_ID;
            doc.body.appendChild(layer);
        }
        return layer;
    }

    function hideTipLayer(doc) {
        var layer = doc.getElementById(TIP_LAYER_ID);
        if (layer) {
            layer.style.setProperty('display', 'none', 'important');
        }
        tipAnchor = null;
    }

    function showTipLayer(doc, anchor, text) {
        var layer = ensureTipLayer(doc);
        var win = parentWin(doc);
        var place = anchor.getAttribute('data-bw-tip-place') || 'top';
        layer.textContent = text;
        layer.setAttribute('data-place', place);
        layer.style.setProperty('display', 'block', 'important');
        layer.style.setProperty('visibility', 'hidden', 'important');
        var rect = anchor.getBoundingClientRect();
        var layerRect = layer.getBoundingClientRect();
        var top;
        var left;
        if (place === 'bottom') {
            top = rect.bottom + 8;
            left = rect.left;
        } else {
            top = rect.top - layerRect.height - 8;
            left = rect.left + (rect.width / 2) - (layerRect.width / 2);
        }
        var vw = win.innerWidth || doc.documentElement.clientWidth;
        var vh = win.innerHeight || doc.documentElement.clientHeight;
        left = Math.max(8, Math.min(left, vw - layerRect.width - 8));
        top = Math.max(8, Math.min(top, vh - layerRect.height - 8));
        layer.style.setProperty('left', Math.round(left) + 'px', 'important');
        layer.style.setProperty('top', Math.round(top) + 'px', 'important');
        layer.style.setProperty('visibility', 'visible', 'important');
        tipAnchor = anchor;
    }

    function findTipTarget(node) {
        while (node && node.nodeType === 1) {
            if (node.getAttribute && node.getAttribute('data-bw-tooltip')) {
                return node;
            }
            node = node.parentElement;
        }
        return null;
    }

    function ensureTooltipDelegation(doc) {
        if (!doc || !doc.body || doc.body.getAttribute('data-bw-tip-delegated') === '1') {
            return;
        }
        doc.body.setAttribute('data-bw-tip-delegated', '1');
        doc.body.addEventListener('mousemove', function (e) {
            var target = findTipTarget(e.target);
            if (!target) {
                hideTipLayer(doc);
                return;
            }
            var text = target.getAttribute('data-bw-tooltip');
            if (!text) {
                hideTipLayer(doc);
                return;
            }
            if (target !== tipAnchor) {
                showTipLayer(doc, target, text);
            }
        }, true);
        doc.body.addEventListener('mouseleave', function () {
            hideTipLayer(doc);
        }, true);
        var win = parentWin(doc);
        if (win) {
            win.addEventListener('scroll', function () {
                hideTipLayer(doc);
            }, true);
            win.addEventListener('resize', function () {
                hideTipLayer(doc);
            });
        }
    }

    function hideMuiTooltipPoppers(doc) {
        if (!doc) {
            return;
        }
        doc.querySelectorAll('.MuiTooltip-popper, .MuiTooltip-tooltip').forEach(function (pop) {
            pop.style.setProperty('display', 'none', 'important');
            pop.style.setProperty('visibility', 'hidden', 'important');
            pop.style.setProperty('opacity', '0', 'important');
            pop.style.setProperty('pointer-events', 'none', 'important');
        });
    }

    function applyVentilTableTooltips(table, doc) {
        hideMuiTooltipPoppers(doc);
        if (!table) {
            return;
        }
        tagAdminTable(table);
        var roleTips = roleTipsForTable(table);
        var fieldTips = fieldTipsForTable(table);
        var headerTips = headerTipsForTable(table);
        var tab2 = isTab2VentilTable(table);

        table.querySelectorAll('[data-bw-role][data-bw-show="1"]').forEach(function (wrap) {
            var role = wrap.getAttribute('data-bw-role');
            var row = wrap.closest('.MuiTableRow-root, tr');
            var tip = role === 'del' && row && isOnlyDataRowLeft(row, table)
                ? roleTips.delFirst
                : roleTips[role];
            if (tip) {
                setTooltipOnWrap(wrap, tip);
            }
        });

        table.querySelectorAll('[data-bw-edit-btn="1"][data-bw-show="1"]').forEach(function (wrap) {
            if (roleTips.edit) {
                setTooltipOnWrap(wrap, roleTips.edit, 'top');
            }
        });

        table.querySelectorAll('[data-bw-active-toggle="1"]').forEach(function (btn) {
            var on = btn.getAttribute('data-bw-active') === '1';
            if (btn.getAttribute('data-bw-toggle-kind') === 'astro-ein') {
                setTooltip(btn, on ? fieldTips.astroEinOn : fieldTips.astroEinOff);
                return;
            }
            setTooltip(btn, on ? fieldTips.activeOn : fieldTips.activeOff);
        });

        table.querySelectorAll('[data-bw-clear-eraser="1"]').forEach(function (btn) {
            setTooltip(btn, fieldTips.clear);
        });

        if (!tab2) {
            table.querySelectorAll('[data-bw-dots-wrap="1"]').forEach(function (wrap) {
                setTooltipOnWrap(wrap, fieldTips.dots);
            });
        }

        var seenClockAktivTip = false;
        table.querySelectorAll('.MuiTableHead-root .MuiTableCell-root, .MuiTableHead-root th').forEach(function (cell) {
            var label = (cell.textContent || '').replace(/\s+/g, ' ').trim();
            var tip = headerTips[label];
            if (tab2 && (label === 'Aktiv' || label === 'active' || label === 'Active')) {
                if (seenClockAktivTip) {
                    tip = headerTips['Ein'] || headerTips['On'] || tip;
                }
                seenClockAktivTip = true;
            }
            if (tip) {
                setTooltip(cell, tip, 'bottom');
            }
        });

        if (tab2) {
            applyTab2ZeitColumnTooltips(table, fieldTips);
            getVentilDataRows(table).forEach(function (row) {
                if (isAddRow(row)) {
                    return;
                }
                var wochentagCell = getWochentagCell(row, table);
                if (wochentagCell) {
                    var picker = wochentagCell.querySelector('[data-bw-wochentag-picker="1"]');
                    if (picker) {
                        setTooltip(picker, fieldTips.wochentag, 'bottom');
                        picker.querySelectorAll('[data-bw-wochentag-btn="1"]').forEach(function (dayBtn) {
                            var tip = dayBtn.getAttribute('data-bw-wochentag') === 'weekendHoliday'
                                ? fieldTips.wochentagFt
                                : fieldTips.wochentag;
                            setTooltip(dayBtn, tip, 'top');
                        });
                    } else {
                        var wtInput = wochentagCell.querySelector('input, textarea, .MuiInputBase-input');
                        if (wtInput) {
                            setTooltip(wtInput, fieldTips.wochentag, 'bottom');
                        }
                    }
                }
                var astroCellTip = getAstroCell(row, table);
                if (astroCellTip) {
                    var astroPanel = astroCellTip.querySelector('[data-bw-astro-panel="1"]');
                    if (astroPanel) {
                        var astroSummary = astroPanel.querySelector('[data-bw-astro-summary="1"]');
                        var astroSettingsBtn = astroPanel.querySelector('[data-bw-astro-settings-btn="1"]');
                        if (astroSummary) {
                            setTooltip(astroSummary, fieldTips.astroTyp, 'bottom');
                        }
                        if (astroSettingsBtn) {
                            setTooltip(astroSettingsBtn, fieldTips.astroSettings, 'top');
                        }
                    }
                }
            });
            return;
        }

        table.querySelectorAll('.MuiTableBody-root .MuiTableRow-root, .MuiTableBody-root tr').forEach(function (row) {
            if (isAddRow(row) || row.classList.contains('bw-hide-bottom-add')) {
                return;
            }
            row.querySelectorAll(':scope > .MuiTableCell-root, :scope > td').forEach(function (cell) {
                if (cell.querySelector('[data-bw-active-cell="1"]')) {
                    return;
                }
                var input = cell.querySelector('input:not([type="checkbox"]):not([type="hidden"]), textarea, .MuiInputBase-input');
                if (!input) {
                    return;
                }
                if (cell.querySelector('[data-bw-dots-wrap="1"]') || cell.querySelector('[data-bw-dots-inner="1"]')) {
                    setTooltip(input, fieldTips.objectId, 'bottom');
                    return;
                }
                if (cell.querySelector('[data-bw-clear-eraser="1"]')) {
                    setTooltip(input, fieldTips.name, 'bottom');
                }
            });
        });
    }

    function parentDoc() {
        var w = window;
        var fallback = null;
        for (var i = 0; i < 12 && w; i += 1) {
            try {
                var d = w.parent && w.parent.document;
                if (d && d.body) {
                    if (d.querySelector('.m.adapter-smart-watering, .adapter-smart-watering, .adapter-container, .MuiTable-root')) {
                        return d;
                    }
                    if (!fallback) {
                        fallback = d;
                    }
                }
            } catch (e) {}
            if (!w.parent || w.parent === w) {
                break;
            }
            w = w.parent;
        }
        try {
            if (window.top && window.top.document && window.top.document.body) {
                return window.top.document;
            }
        } catch (e2) {}
        return fallback;
    }

    /** Adapter-Config-Dokument (Tabs/Toolbar), auch in verschachtelten iframes. */
    function getSmartWateringConfigDoc(fallbackDoc) {
        var seen = {};
        function searchDoc(d) {
            if (!d || seen[d]) {
                return null;
            }
            seen[d] = true;
            if (d.querySelector) {
                if (d.querySelector('.m.adapter-smart-watering, .adapter-smart-watering')) {
                    return d;
                }
                if (d.querySelector('.MuiTabs-root[style*="gras-hintergrund"]')) {
                    return d;
                }
            }
            var frames;
            try {
                frames = d.querySelectorAll('iframe');
            } catch (eFrames) {
                frames = [];
            }
            var fi;
            for (fi = 0; fi < frames.length; fi += 1) {
                try {
                    var nested = searchDoc(frames[fi].contentDocument);
                    if (nested) {
                        return nested;
                    }
                } catch (eFrame) {}
            }
            return null;
        }
        var w = window;
        var wi;
        for (wi = 0; wi < 12 && w; wi += 1) {
            try {
                var hit = searchDoc(w.document);
                if (hit) {
                    return hit;
                }
            } catch (eWin) {}
            if (!w.parent || w.parent === w) {
                break;
            }
            w = w.parent;
        }
        try {
            var topHit = searchDoc(window.top.document);
            if (topHit) {
                return topHit;
            }
        } catch (eTop) {}
        return fallbackDoc || parentDoc() || document;
    }

    function ensureStyleLink(doc) {
        if (!doc) {
            return;
        }
        var link = doc.getElementById('smart-watering-tab-css');
        var href = '/adapter/smart-watering/tab-layout.css?v=' + BW_CSS_VER; var href2 = '/adapter/smart-watering/style_v202.css?v=202';
        if (!link) {
            link = doc.createElement('link');
            link.id = 'smart-watering-tab-css';
            link.rel = 'stylesheet';
            doc.head.appendChild(link);
        }
        if (link.getAttribute('href') !== href) {
            link.setAttribute('href', href);
        }
    }

    function parentWin(doc) {
        if (!doc) {
            return window.parent || window;
        }
        return doc.defaultView || window.parent;
    }

    function injectCss(doc) {
        var CSS = [
            '.MuiTable-root[data-bw-events-table="1"] .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root:first-child .MuiIconButton-root,.MuiTable-root[data-bw-events-table="1"] .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root:first-child .MuiIconButton-colorPrimary,.MuiTable-root[data-bw-events-table="1"] .MuiTableHead-root .MuiIconButton-colorPrimary{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;opacity:0!important;overflow:hidden!important}',
            '.MuiTabs-root[style*="gras-hintergrund"]{position:relative!important;min-height:96px!important;box-sizing:border-box!important;align-items:flex-end!important;background-position:center bottom!important;background-size:cover!important;background-repeat:no-repeat!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTabs-scroller{position:absolute!important;left:0!important;right:0!important;bottom:0!important;top:auto!important;height:auto!important;max-height:48px!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTabs-flexContainer{align-items:flex-end!important;height:100%!important;gap:2px!important;padding:0 8px 0!important;box-sizing:border-box!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root .MuiTab-iconWrapper,.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-icon,.MuiTabs-root[style*="gras-hintergrund"] svg.iconOwn{display:none!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root,.MuiTabs-root[style*="gras-hintergrund"] .MuiButtonBase-root.MuiTab-root{min-height:26px!important;padding:2px 16px 1px!important;margin:0!important;background:transparent!important;box-shadow:none!important;border-radius:0!important;color:#e0e0e0!important;text-shadow:0 1px 4px rgba(0,0,0,.85)!important;font-weight:700!important;text-transform:uppercase!important;letter-spacing:.03em!important;opacity:1!important;line-height:1.15!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root .MuiTab-label,.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root .MuiTab-wrapper{color:#e0e0e0!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root:hover{background:transparent!important;color:#f5f5f5!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root.Mui-selected,.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root.Mui-selected .MuiTab-label,.MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root.Mui-selected .MuiTab-wrapper{color:#ffffff!important;background:transparent!important;box-shadow:none!important;text-shadow:0 1px 4px rgba(0,0,0,.9)!important}',
            '.MuiTabs-root[style*="gras-hintergrund"] .MuiTabs-indicator{background-color:#1976d2!important;height:6px!important;bottom:0!important;border-radius:2px 2px 0 0!important}',
            '.adapter-smart-watering tr.bw-hide-bottom-add,.m.adapter-smart-watering tr.bw-hide-bottom-add{display:none!important}',
            '.adapter-smart-watering tr[data-bw-row]>.MuiTableCell-root:first-child .MuiIconButton-root,.m.adapter-smart-watering tr[data-bw-row]>.MuiTableCell-root:first-child .MuiIconButton-root,.adapter-smart-watering tr[data-bw-row]>td:first-child .MuiIconButton-root,.m.adapter-smart-watering tr[data-bw-row]>td:first-child .MuiIconButton-root{display:none!important;width:0!important;height:0!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiTableCell-root:last-child .MuiIconButton-root[disabled],.m.adapter-smart-watering .MuiTableHead-root .MuiTableCell-root:last-child .MuiIconButton-root[disabled],.adapter-smart-watering .MuiTableHead-root .MuiTableCell-root:last-child button[disabled],.m.adapter-smart-watering .MuiTableHead-root .MuiTableCell-root:last-child button[disabled]{display:none!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child,.m.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child{width:0!important;min-width:0!important;max-width:0!important;padding:0!important;overflow:hidden!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child .MuiIconButton-root,.m.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child .MuiIconButton-root,.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child .MuiButton-root,.m.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child .MuiButton-root,.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child button,.m.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:first-child button{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;opacity:0!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiIconButton-root:has(svg[data-testid="AddIcon"]),.m.adapter-smart-watering .MuiTableHead-root .MuiIconButton-root:has(svg[data-testid="AddIcon"]){display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;overflow:hidden!important;opacity:0!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:last-child,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child{width:' + ACTION_WIDTH + 'px!important;min-width:' + ACTION_WIDTH + 'px!important;max-width:' + ACTION_WIDTH + 'px!important;box-sizing:border-box!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child{display:grid!important;grid-template-columns:repeat(' + ACTION_COLS + ',' + BTN_SIZE + 'px)!important;grid-template-rows:' + BTN_SIZE + 'px!important;justify-content:end!important;align-items:center!important;gap:' + GAP + 'px!important;white-space:nowrap!important;padding-right:10px!important;padding-left:6px!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;justify-self:center!important;align-self:center!important;width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;box-shadow:none!important;overflow:visible!important;transition:transform .08s ease,background-color .12s ease,border-color .12s ease!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:hover{background:' + BTN_FACE_HOVER + '!important;background-color:' + BTN_FACE_HOVER + '!important;box-shadow:none!important;border:' + BTN_BORDER_HOVER + '!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:active,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:active,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:has(.MuiIconButton-root:active),.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:has(.MuiIconButton-root:active),.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:has(.bw-action-inner:active),.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role]:has(.bw-action-inner:active),.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role].bw-btn-pressed,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-role].bw-btn-pressed{background:' + BTN_FACE_ACTIVE + '!important;background-color:' + BTN_FACE_ACTIVE + '!important;box-shadow:none!important;border:' + BTN_BORDER_ACTIVE + '!important;transform:scale(0.92)!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="0"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="0"]{display:none!important;width:0!important;min-width:0!important;max-width:0!important;height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="1"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="1"]{grid-column:1!important;grid-row:1!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="2"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="2"]{grid-column:2!important;grid-row:1!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="3"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="3"]{grid-column:3!important;grid-row:1!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="4"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-col="4"]{grid-column:4!important;grid-row:1!important}',
            '.adapter-smart-watering [data-bw-edit-btn="1"],.m.adapter-smart-watering [data-bw-edit-btn="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;grid-column:1!important;grid-row:1!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;box-shadow:none!important;transition:transform .08s ease,background-color .12s ease,border-color .12s ease!important}',
            '.adapter-smart-watering [data-bw-edit-btn="1"]:hover,.m.adapter-smart-watering [data-bw-edit-btn="1"]:hover{background:' + BTN_FACE_HOVER + '!important;background-color:' + BTN_FACE_HOVER + '!important;box-shadow:none!important;border:' + BTN_BORDER_HOVER + '!important}',
            '.adapter-smart-watering [data-bw-edit-btn="1"]:active,.m.adapter-smart-watering [data-bw-edit-btn="1"]:active,.adapter-smart-watering [data-bw-edit-btn="1"]:has(.bw-edit-btn:active),.m.adapter-smart-watering [data-bw-edit-btn="1"]:has(.bw-edit-btn:active),.adapter-smart-watering [data-bw-edit-btn="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-edit-btn="1"].bw-btn-pressed{background:' + BTN_FACE_ACTIVE + '!important;background-color:' + BTN_FACE_ACTIVE + '!important;box-shadow:none!important;border:' + BTN_BORDER_ACTIVE + '!important;transform:scale(0.92)!important}',
            '.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-edit-btn="1"][data-bw-wartung-konfig="1"],.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-edit-btn="1"][data-bw-wartung-konfig="1"]{background:#ef6c00!important;background-color:#ef6c00!important;border:1px solid #e65100!important;pointer-events:auto!important;cursor:pointer!important}',
            '.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-edit-btn="1"][data-bw-wartung-konfig="1"]:hover,.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-edit-btn="1"][data-bw-wartung-konfig="1"]:hover{background:#e65100!important;background-color:#e65100!important}',
            '.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-active-toggle="1"],.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-active-toggle="1"],.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-dots-wrap="1"],.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-dots-wrap="1"],.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-name-pencil="1"],.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-name-pencil="1"],.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-role][data-bw-show="1"]:not([data-bw-edit-btn="1"]),.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-role][data-bw-show="1"]:not([data-bw-edit-btn="1"]){pointer-events:none!important;cursor:not-allowed!important}',
            '.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-object-id-cell="1"] input,.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-object-id-cell="1"] input,.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-object-id-cell="1"] textarea,.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-object-id-cell="1"] textarea{pointer-events:none!important}',
            '.bw-ventil-inline-panel .bw-vip-wartung-point{display:flex!important;align-items:center!important;gap:8px!important;margin:4px 0 8px!important;font-size:14px!important;font-weight:700!important;color:#424242!important;cursor:pointer!important}',
            '.bw-ventil-inline-panel .bw-vip-wartung-point input{margin:0!important;cursor:pointer!important}',
            '[data-bw-wartung-label="1"]{display:block!important;margin:2px 0 0!important;color:#ef6c00!important;font-size:12px!important;font-weight:700!important;letter-spacing:.04em!important;line-height:1.2!important}',
            'tr[data-bw-wartung-art="wartung"] [data-bw-wartung-label="1"],.adapter-smart-watering tr[data-bw-wartung-art="wartung"] [data-bw-wartung-label="1"],.m.adapter-smart-watering tr[data-bw-wartung-art="wartung"] [data-bw-wartung-label="1"]{color:#ffcc80!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario{display:block!important;width:100%!important;box-sizing:border-box!important;padding:4px 2px 0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-fields{display:flex!important;flex-wrap:wrap!important;gap:6px 10px!important;align-items:flex-end!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-field{display:flex!important;flex-direction:column!important;gap:2px!important;min-width:0!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-klein{min-width:0!important;width:auto!important;flex:0 0 auto!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-zeit{min-width:0!important;width:auto!important;flex:0 0 auto!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-zeit .bw-vip-input{box-sizing:border-box!important;width:132px!important;min-width:132px!important;max-width:132px!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important;text-align:center!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-nacht-kopf{margin:8px 0 0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-nacht-kopf .bw-vip-wartung-point{margin:0 0 2px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-nacht-zeiten{gap:4px 28px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-nacht-invert{margin-top:2px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-nacht-invert .bw-vip-wartung-point{margin:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario select.bw-vip-input{box-sizing:border-box!important;width:200px!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-checks{display:flex!important;flex-wrap:wrap!important;gap:8px 22px!important;margin-top:8px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-paar{display:grid!important;grid-template-columns:minmax(280px,0.82fr) minmax(520px,1.28fr)!important;gap:8px!important;align-items:stretch!important;margin-top:8px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-sicher{margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-sicher .bw-vip-wartung-point{margin:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-schwellen>.bw-vip-fields>.bw-pump-klein,.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-analog>.bw-vip-fields>.bw-pump-klein{flex:0 0 auto!important;min-width:max-content!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-schwellen>.bw-vip-fields>.bw-vip-field:not(.bw-pump-klein),.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-analog>.bw-vip-fields>.bw-vip-field:not(.bw-pump-klein){flex:1 1 0!important;min-width:0!important;max-width:none!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-schwellen .bw-vip-oid-wrap,.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-analog .bw-vip-oid-wrap{width:100%!important;max-width:100%!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-paar.bw-pump-paar-gleich{grid-template-columns:minmax(280px,1fr) minmax(420px,1.2fr)!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-timer-paar{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:8px 14px!important;align-items:start!important;margin-top:4px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-timer-spalte .bw-vip-wartung-point{margin:0 0 4px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-timer-spalte>.bw-vip-fields{flex-wrap:nowrap!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-rest{margin-top:8px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-spalte{min-width:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-spalte>.bw-vip-fields{flex-wrap:nowrap!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-spalte>.bw-vip-checks{margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario [data-bw-pump-section="1"]{display:block!important;width:100%!important;margin:0 0 4px!important;font-size:13px!important;font-weight:700!important;line-height:18px!important;color:#1b4332!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-pump-spalte-platz{height:18px!important;margin:0 0 4px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario [data-bw-pump-scope="1"]{flex:1 1 100%!important;min-width:100%!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-stil-zeile{display:flex!important;align-items:center!important;gap:12px!important;flex-wrap:wrap!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-stil-zeile select.bw-vip-input{width:220px!important;flex:0 0 auto!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-stil-umfang{font-size:13px!important;font-weight:400!important;color:#1b4332!important;flex:1 1 220px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-oid-wrap{display:flex!important;align-items:center!important;gap:6px!important;width:220px!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-oid{flex:1 1 auto!important;width:auto!important;min-width:0!important;max-width:none!important;border:none!important;border-bottom:1px solid #9e9e9e!important;border-radius:0!important;background:transparent!important;padding:0 2px!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario .bw-vip-actions{display:flex!important;justify-content:flex-end!important;align-items:center!important;gap:12px!important;margin-top:12px!important;padding:0!important;border:none!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario [data-bw-pump-status="1"]{margin-right:auto!important}',
            '.bw-ventil-inline-panel .bw-pump-szenario [data-bw-pump-for][hidden]{display:none!important}',
            '.bw-ventil-inline-panel [data-bw-tank-for][hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen{display:grid!important;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr) minmax(0,1fr)!important;gap:8px!important;align-items:stretch!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen>.bw-vip-card{min-width:0!important;height:100%!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-vip-checks{flex-direction:column!important;align-items:flex-start!important;gap:6px!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-felder{flex-direction:column!important;align-items:stretch!important;gap:8px!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-pegel{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px 12px!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-pegel>.bw-tank-quelle{grid-column:1 / -1!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-felder>.bw-vip-field{width:100%!important;max-width:100%!important;flex:1 1 auto!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-quelle,.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-bild,.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-vis,.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-oid{width:100%!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-quelle select.bw-vip-input,.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-vis select.bw-vip-input{width:100%!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-vip-oid-wrap{width:100%!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-vip-oid{flex:1 1 0!important;width:auto!important;min-width:0!important;max-width:none!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-bild .bw-vip-oid-wrap{flex-wrap:wrap!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-bild select.bw-vip-input{width:auto!important;flex:1 1 120px!important;min-width:0!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-bild-suche{flex:1 1 100%!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-bild-suche .bw-vip-oid{width:auto!important;min-width:0!important;flex:1 1 auto!important}',
            '.bw-ventil-inline-panel .bw-tank-felder{display:flex!important;flex-wrap:wrap!important;align-items:flex-end!important;gap:8px 16px!important}',
            '.bw-ventil-inline-panel .bw-tank-felder>.bw-vip-field{flex:0 0 auto!important;width:auto!important;min-width:0!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-tank-quelle{width:132px!important}',
            '.bw-ventil-inline-panel .bw-tank-quelle select.bw-vip-input{box-sizing:border-box!important;width:132px!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel .bw-tank-oid{flex:1 1 240px!important;min-width:200px!important;max-width:420px!important}',
            '.bw-ventil-inline-panel .bw-tank-oid .bw-vip-oid-wrap{display:flex!important;align-items:center!important;gap:6px!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-bild{width:auto!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-bild .bw-vip-oid-wrap{display:flex!important;align-items:center!important;gap:8px!important;width:auto!important}',
            '.bw-ventil-inline-panel .bw-tank-bild-suche{display:flex!important;align-items:center!important;gap:6px!important}',
            '.bw-ventil-inline-panel .bw-tank-bild-suche .bw-vip-oid{width:180px!important;min-width:140px!important}',
            '.bw-ventil-inline-panel .bw-tank-vis{width:210px!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-tank-vis select.bw-vip-input{box-sizing:border-box!important;width:210px!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel [data-bw-tank-bild-datei-feld][hidden],.bw-ventil-inline-panel [data-bw-tank-vis-wahl][hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-tank-bild select.bw-vip-input{box-sizing:border-box!important;width:168px!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel .bw-tank-bild-datei{flex:1 1 320px!important;min-width:260px!important;max-width:560px!important}',
            '.bw-ventil-inline-panel .bw-tank-bild-mini{box-sizing:border-box!important;width:52px!important;height:52px!important;flex:0 0 52px!important;object-fit:contain!important;border:1px solid #9e9e9e!important;border-radius:6px!important;background:#fff!important}',
            '.bw-ventil-inline-panel .bw-tank-bild-mini[hidden]{display:none!important}',
            'tr[data-bw-tank-panel] .bw-vip-checks{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:4px 16px!important;margin:0 0 8px!important}',
            'tr[data-bw-tank-panel] .bw-vip-checks .bw-vip-wartung-point{margin:0!important}',
            '.bw-ventil-inline-panel .bw-tank-group-title{margin:8px 0 2px!important;font-size:12px!important;font-weight:700!important;line-height:1.3!important;color:#1b4332!important}',
            '.bw-ventil-inline-panel [data-bw-tank-live-group][hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-mode-points{display:flex!important;flex-wrap:wrap!important;gap:18px!important;align-items:center!important}',
            '.bw-ventil-inline-panel .bw-wetter-punkt{margin:10px 0 0!important}',
            '.bw-ventil-inline-panel .bw-wetter-block{display:none!important;margin-top:8px!important}',
            '.bw-ventil-inline-panel .bw-wetter-block[data-bw-open="1"]{display:block!important}',
            '.bw-ventil-inline-panel .bw-alle-felder{display:flex!important;flex-wrap:wrap!important;gap:16px!important;margin-top:8px!important}',
            '.bw-ventil-inline-panel .bw-alle-felder .bw-vip-input{box-sizing:border-box!important;width:140px!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel .bw-wetter-grid{display:grid!important;grid-template-columns:1fr 1fr!important;gap:8px!important}',
            '.bw-ventil-inline-panel .bw-wetter-card .bw-vip-input{box-sizing:border-box!important;width:100%!important;max-width:220px!important;height:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;padding:0 8px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important}',
            '.bw-ventil-inline-panel .bw-vip-parallel-pick{display:none!important;margin:0 0 12px!important;padding:8px 10px!important;border:1px solid #90caf9!important;border-radius:8px!important;background:#e3f2fd!important;}',
            '.bw-ventil-inline-panel .bw-vip-parallel-pick[data-bw-open="1"]{display:block!important;}',
            '.bw-ventil-inline-panel .bw-vip-parallel-pick-title{font-size:13px!important;font-weight:700!important;color:#0d47a1!important;margin:0 0 6px!important;}',
            '.bw-ventil-inline-panel .bw-vip-parallel-list{display:flex!important;flex-wrap:wrap!important;gap:6px 14px!important;}',
            '.bw-ventil-inline-panel .bw-vip-parallel-item{display:flex!important;align-items:center!important;gap:6px!important;margin:0!important;font-size:14px!important;font-weight:700!important;color:#1565c0!important;cursor:pointer!important;}',
            '.bw-ventil-inline-panel .bw-vip-parallel-item input{margin:0!important;cursor:pointer!important;}',
            '.bw-ventil-inline-panel [data-bw-pump-live-group]{display:block!important;margin:0 0 8px!important}',
            '.bw-ventil-inline-panel [data-bw-pump-live-group][hidden]{display:none!important}',
            '.bw-ventil-inline-panel [data-bw-pump-live-group] .bw-tank-group-title{margin:0 0 2px!important}',
            '.bw-ventil-inline-panel [data-bw-pump-zusatz="1"][hidden]{display:none!important}',
            '.bw-ventil-inline-panel [data-bw-pump-zusatz-schalter="1"]:disabled{cursor:default!important}',
            '[data-bw-parallel-mark="1"] svg{display:block!important;width:30px!important;height:30px!important;}',
            '[data-bw-parallel-mark="1"]{display:inline-flex!important;position:static!important;transform:none!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;width:' + ERASER_BTN_SIZE + 'px!important;height:' + ERASER_BTN_SIZE + 'px!important;min-width:' + ERASER_BTN_SIZE + 'px!important;max-width:' + ERASER_BTN_SIZE + 'px!important;min-height:' + ERASER_BTN_SIZE + 'px!important;max-height:' + ERASER_BTN_SIZE + 'px!important;margin:0 0 0 4px!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;background-color:transparent!important;box-shadow:none!important;color:#9e9e9e!important;line-height:1!important;pointer-events:none!important;flex:0 0 ' + ERASER_BTN_SIZE + 'px!important;vertical-align:middle!important;}',
            '[data-bw-saison-row="1"]{display:flex!important;align-items:center!important;gap:12px!important;flex-wrap:nowrap!important;width:auto!important;max-width:100%!important;margin:0 0 0 auto!important;padding:0!important;flex:0 0 auto!important;}',
            '[data-bw-nacht-row="1"]{display:flex!important;align-items:center!important;gap:10px!important;flex-wrap:nowrap!important;width:auto!important;max-width:100%!important;margin:0 0 0 18px!important;padding:0!important;flex:0 0 auto!important;}',
            '[data-bw-nacht-toggle="1"]{cursor:pointer!important;}',
            '[data-bw-nacht-name="1"]{font-size:16px!important;font-weight:700!important;line-height:1.35!important;}',
            '[data-bw-nacht-von="1"],[data-bw-nacht-bis="1"]{box-sizing:border-box!important;width:88px!important;min-width:88px!important;height:34px!important;border:1px solid #90caf9!important;border-radius:6px!important;padding:0 8px!important;font-size:15px!important;font-weight:700!important;color:#1565c0!important;background:#fff!important;cursor:pointer!important;text-align:center!important;font-variant-numeric:tabular-nums!important;font-family:inherit!important;}',
            '[data-bw-nacht-zeit="1"]{display:none!important;}',
            '[data-bw-saison-toggle="1"]{cursor:pointer!important;}',
            '[data-bw-saison-name="1"]{font-weight:700!important;font-size:16px!important;color:#424242!important;}',
            '[data-bw-saison-zeit="1"]{font-size:14px!important;font-weight:700!important;color:#1565c0!important;}',
            '[data-bw-saison-open="1"]{border:1px solid #1565c0!important;background:#1565c0!important;color:#fff!important;border-radius:8px!important;padding:6px 12px!important;font-weight:700!important;cursor:pointer!important;}',
            '[data-bw-saison-dialog="1"]{position:fixed!important;inset:0!important;z-index:1400!important;background:rgba(0,0,0,.45)!important;display:flex!important;align-items:center!important;justify-content:center!important;}',
            '[data-bw-saison-panel="1"]{background:#fff!important;color:#212121!important;border-radius:12px!important;padding:16px 18px 14px!important;width:min(560px,92vw)!important;box-shadow:0 12px 40px rgba(0,0,0,.28)!important;}',
            '[data-bw-saison-panel="1"] h3{margin:0 0 8px!important;font-size:18px!important;}',
            '[data-bw-saison-panel="1"] p{margin:0 0 12px!important;font-size:13px!important;line-height:1.4!important;}',
            '[data-bw-saison-field="1"]{display:flex!important;align-items:center!important;gap:8px!important;margin:0 0 8px!important;}',
            '[data-bw-saison-field="1"] span{width:110px!important;font-weight:700!important;}',
            '[data-bw-saison-field="1"] input{width:88px!important;height:34px!important;border:1px solid #90a4ae!important;border-radius:8px!important;padding:0 8px!important;font-size:15px!important;}',
            '[data-bw-saison-cal="1"]{display:flex!important;flex-wrap:wrap!important;gap:4px!important;margin:0 0 10px 118px!important;}',
            '[data-bw-saison-cal="1"] button{min-width:28px!important;height:28px!important;border:1px solid #cfd8dc!important;border-radius:6px!important;background:#f5f5f5!important;cursor:pointer!important;}',
            '[data-bw-saison-actions="1"]{display:flex!important;justify-content:flex-end!important;gap:8px!important;margin-top:8px!important;}',
            '.adapter-smart-watering tr[data-bw-parallel="1"] [data-bw-name-pencil="1"],.m.adapter-smart-watering tr[data-bw-parallel="1"] [data-bw-name-pencil="1"]{display:none!important;visibility:hidden!important;width:0!important;min-width:0!important;max-width:0!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;pointer-events:none!important;}',
            '.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-wartung-lock="1"],.m.adapter-smart-watering tr[data-bw-wartung="1"] [data-bw-wartung-lock="1"]{pointer-events:none!important;cursor:not-allowed!important;opacity:.4!important;}',
            '.adapter-smart-watering [data-bw-active-toggle="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-active-toggle="1"].bw-btn-pressed,.adapter-smart-watering [data-bw-dots-wrap="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-dots-wrap="1"].bw-btn-pressed,.adapter-smart-watering [data-bw-floating-add="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-floating-add="1"].bw-btn-pressed,.adapter-smart-watering [data-bw-custom-clone="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-custom-clone="1"].bw-btn-pressed{transform:scale(0.92)!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"],.m.adapter-smart-watering [data-bw-active-toggle="1"],.adapter-smart-watering [data-bw-dots-wrap="1"],.m.adapter-smart-watering [data-bw-dots-wrap="1"],.adapter-smart-watering [data-bw-floating-add="1"],.m.adapter-smart-watering [data-bw-floating-add="1"],.adapter-smart-watering [data-bw-custom-clone="1"],.m.adapter-smart-watering [data-bw-custom-clone="1"]{transition:transform .08s ease,background-color .12s ease,border-color .12s ease!important}',
            '.adapter-smart-watering [data-bw-edit-btn="1"] .bw-edit-btn,.m.adapter-smart-watering [data-bw-edit-btn="1"] .bw-edit-btn{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;border:none!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;cursor:pointer!important;line-height:1!important}',
            '.adapter-smart-watering [data-bw-edit-btn="1"] .bw-edit-icon,.m.adapter-smart-watering [data-bw-edit-btn="1"] .bw-edit-icon,.adapter-smart-watering [data-bw-edit-btn="1"] .bw-action-icon,.m.adapter-smart-watering [data-bw-edit-btn="1"] .bw-action-icon{width:' + ICON_SIZE + 'px!important;height:' + ICON_SIZE + 'px!important;display:block!important;color:#000!important;fill:#000!important}',
            '.adapter-smart-watering [data-bw-role] svg,.m.adapter-smart-watering [data-bw-role] svg{color:#000!important;fill:#000!important;stroke:#000!important}',
            '.adapter-smart-watering [data-bw-role] svg path,.m.adapter-smart-watering [data-bw-role] svg path{fill:#000!important;stroke:#000!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-colorPrimary,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-colorPrimary,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-colorSecondary,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-colorSecondary',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"] .MuiIconButton-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"] .MuiIconButton-root,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"] .bw-action-btn.bw-action-inner,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>[data-bw-show="1"] .bw-action-btn.bw-action-inner{background:transparent!important;background-color:transparent!important;background-image:none!important;box-shadow:none!important;border:none!important;border-radius:0!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn:hover,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root:hover',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn .MuiSvgIcon-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn .MuiSvgIcon-root,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root .MuiSvgIcon-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root .MuiSvgIcon-root',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root svg path,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .MuiIconButton-root svg path,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn svg path,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child .bw-action-btn svg path{fill:#000!important;stroke:#000!important;stroke-width:1.2px!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>div:empty,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child>div:empty{display:none!important;width:0!important;height:0!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering [data-bw-role][data-bw-show="0"],.m.adapter-smart-watering [data-bw-role][data-bw-show="0"]{display:none!important;width:0!important;min-width:0!important;max-width:0!important;height:0!important;margin:0!important;padding:0!important;overflow:hidden!important}',
            '.adapter-smart-watering [data-bw-role][data-bw-disabled="1"],.m.adapter-smart-watering [data-bw-role][data-bw-disabled="1"]{pointer-events:none!important;cursor:default!important;background:#f5f5f5!important;background-color:#f5f5f5!important;box-shadow:none!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"] .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-disabled="1"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"] .MuiTableCell-root:last-child>[data-bw-show="1"][data-bw-disabled="1"]{background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;border:' + BTN_BORDER + '!important}',
            '.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] svg path,.m.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] svg path{fill:#cfcfcf!important;stroke:#cfcfcf!important}',
            '.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] img.bw-action-icon,.m.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] img.bw-action-icon,.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] img.bw-edit-icon,.m.adapter-smart-watering [data-bw-role][data-bw-disabled="1"] img.bw-edit-icon{opacity:.38!important}',
            '[data-bw-role="del"] .iob-ani-trash,.adapter-smart-watering [data-bw-role="del"] .iob-ani-trash,.m.adapter-smart-watering [data-bw-role="del"] .iob-ani-trash{position:absolute!important;width:0!important;height:0!important;margin:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important}',
            '.adapter-smart-watering [data-bw-dots-wrap="1"],.m.adapter-smart-watering [data-bw-dots-wrap="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;flex-shrink:0!important;margin:0 0 0 4px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;box-shadow:' + BTN_SHADOW + '!important;overflow:visible!important;align-self:center!important}',
            '.adapter-smart-watering [data-bw-dots-wrap="1"]:hover,.m.adapter-smart-watering [data-bw-dots-wrap="1"]:hover{background:' + BTN_FACE_HOVER + '!important;background-color:' + BTN_FACE_HOVER + '!important;box-shadow:none!important;border:' + BTN_BORDER_HOVER + '!important}',
            '.adapter-smart-watering [data-bw-dots-wrap="1"] .MuiButton-root,.m.adapter-smart-watering [data-bw-dots-wrap="1"] .MuiButton-root,.adapter-smart-watering [data-bw-dots-wrap="1"] .bw-dots-btn,.m.adapter-smart-watering [data-bw-dots-wrap="1"] .bw-dots-btn{width:100%!important;height:100%!important;min-width:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:none!important;border-radius:0!important;background:transparent!important;background-color:transparent!important;background-image:none!important;box-shadow:none!important;color:#000!important;font-size:18px!important;font-weight:700!important;line-height:1!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;text-transform:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"]{background:' + BW_TAB1_DOTS_BG + '!important;background-color:' + BW_TAB1_DOTS_BG + '!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"]:hover,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"]:hover{background:' + BW_TAB1_DOTS_BG_HOVER + '!important;background-color:' + BW_TAB1_DOTS_BG_HOVER + '!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"].bw-btn-pressed,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"].bw-btn-pressed{background:' + BW_TAB1_DOTS_BG_HOVER + '!important;background-color:' + BW_TAB1_DOTS_BG_HOVER + '!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .MuiButton-root,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .MuiButton-root,.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .bw-dots-btn,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .bw-dots-btn{color:' + BW_TAB1_DOTS_TEXT + '!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .MuiSvgIcon-root,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] .MuiSvgIcon-root,.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] svg,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-dots-wrap="1"] svg{color:' + BW_TAB1_DOTS_TEXT + '!important;fill:' + BW_TAB1_DOTS_TEXT + '!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4) .MuiButton-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4) .MuiButton-root,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(6) .MuiButton-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(6) .MuiButton-root{width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;max-width:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;margin:0 0 0 4px!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;background-image:none!important;box-shadow:' + BTN_SHADOW + '!important;color:#000!important;font-size:18px!important;font-weight:700!important;line-height:1!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;box-sizing:border-box!important;overflow:visible!important;text-transform:none!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4) .MuiButton-root:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4) .MuiButton-root:hover,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(6) .MuiButton-root:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(6) .MuiButton-root:hover{background:' + BTN_FACE_HOVER + '!important;background-color:' + BTN_FACE_HOVER + '!important;box-shadow:none!important;border:' + BTN_BORDER_HOVER + '!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:not(:last-child) .MuiButton-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:not(:last-child) .MuiButton-root{width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;max-width:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;margin:0 0 0 4px!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;background-color:' + BTN_FACE + '!important;background-image:none!important;box-shadow:' + BTN_SHADOW + '!important;color:#000!important;font-size:18px!important;font-weight:700!important;line-height:1!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;box-sizing:border-box!important;overflow:visible!important;text-transform:none!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:not(:last-child) .MuiButton-root:hover,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:not(:last-child) .MuiButton-root:hover{background:' + BTN_FACE_HOVER + '!important;background-color:' + BTN_FACE_HOVER + '!important;box-shadow:none!important;border:' + BTN_BORDER_HOVER + '!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiCheckbox-root[data-bw-hidden-native="1"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiCheckbox-root[data-bw-hidden-native="1"]{display:none!important;position:absolute!important;width:0!important;height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(2),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(2),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(3),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(3),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(4),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(5),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root:nth-child(5){vertical-align:middle!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"],.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"]{display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;vertical-align:middle!important;padding-top:0!important;padding-bottom:0!important;width:56px!important;min-width:56px!important;max-width:56px!important;box-sizing:border-box!important}',
            '.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiFormControlLabel-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiFormControlLabel-root,.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiFormGroup-root,.m.adapter-smart-watering .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"] .MuiFormGroup-root{margin:0!important;padding:0!important;display:contents!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"],.m.adapter-smart-watering [data-bw-active-toggle="1"]{width:' + BW_SWITCH_W + 'px!important;height:' + BW_SWITCH_H + 'px!important;min-width:' + BW_SWITCH_W + 'px!important;min-height:' + BW_SWITCH_H + 'px!important;max-width:' + BW_SWITCH_W + 'px!important;padding:0!important;margin:0 auto!important;vertical-align:middle!important;border:none!important;border-radius:' + (BW_SWITCH_H / 2) + 'px!important;background:' + BW_SWITCH_OFF + '!important;background-color:' + BW_SWITCH_OFF + '!important;background-image:none!important;box-shadow:none!important;color:transparent!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;cursor:pointer!important;box-sizing:border-box!important;overflow:hidden!important;line-height:1!important;font-family:inherit!important;position:relative!important;transition:transform .08s ease,background-color .2s ease!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"]:hover,.m.adapter-smart-watering [data-bw-active-toggle="1"]:hover{background:' + BW_SWITCH_OFF_HOVER + '!important;background-color:' + BW_SWITCH_OFF_HOVER + '!important;box-shadow:none!important;border:none!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"],.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"]{background:' + ACTIVE_BLUE + '!important;background-color:' + ACTIVE_BLUE + '!important;box-shadow:none!important;border:none!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"]:hover,.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"]:hover{background:' + ACTIVE_BLUE_HOVER + '!important;background-color:' + ACTIVE_BLUE_HOVER + '!important;box-shadow:none!important;border:none!important}',
            '.adapter-smart-watering [data-bw-saison-toggle="1"][data-bw-active="1"],.m.adapter-smart-watering [data-bw-saison-toggle="1"][data-bw-active="1"],[data-bw-saison-toggle="1"][data-bw-active="1"]{background:#c62828!important;background-color:#c62828!important;}',
            '.adapter-smart-watering [data-bw-saison-toggle="1"][data-bw-active="1"]:hover,.m.adapter-smart-watering [data-bw-saison-toggle="1"][data-bw-active="1"]:hover,[data-bw-saison-toggle="1"][data-bw-active="1"]:hover{background:#b71c1c!important;background-color:#b71c1c!important;}',
            '.adapter-smart-watering [data-bw-active-toggle="1"] .bw-active-knob,.m.adapter-smart-watering [data-bw-active-toggle="1"] .bw-active-knob{position:absolute!important;top:' + BW_SWITCH_PAD + 'px!important;left:' + BW_SWITCH_PAD + 'px!important;width:' + BW_SWITCH_KNOB + 'px!important;height:' + BW_SWITCH_KNOB + 'px!important;border-radius:50%!important;background:#ffffff!important;background-color:#ffffff!important;box-shadow:0 1px 3px rgba(0,0,0,.28)!important;pointer-events:none!important;transition:left .2s ease,right .2s ease!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"] .bw-active-knob,.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="1"] .bw-active-knob{left:auto!important;right:' + BW_SWITCH_PAD + 'px!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="0"] .bw-active-knob,.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-active="0"] .bw-active-knob{left:' + BW_SWITCH_PAD + 'px!important;right:auto!important}',
            '.adapter-smart-watering [data-bw-tab2-zeit-row="1"],.m.adapter-smart-watering [data-bw-tab2-zeit-row="1"],[data-bw-tab2-zeit-row="1"]{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;margin:8px 0 16px!important;overflow:visible!important;padding-left:0!important;box-sizing:border-box!important}',
            '.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-root,.m.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-root,[data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-root{display:inline-flex!important;align-items:center!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:12px!important;margin:0!important;padding:0!important;overflow:visible!important}',
            '.adapter-smart-watering [data-bw-tab2-zeit-switch-host="1"],.m.adapter-smart-watering [data-bw-tab2-zeit-switch-host="1"],[data-bw-tab2-zeit-switch-host="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 0 auto!important;order:1!important;position:relative!important;z-index:2!important;overflow:visible!important;margin:0!important}',
            '.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-label,.m.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-label,[data-bw-tab2-zeit-row="1"] .MuiFormControlLabel-label{font-size:16px!important;font-weight:700!important;color:' + ZEIT_MASTER_TEXT_OFF + '!important;line-height:1.35!important;order:2!important;position:relative!important;z-index:1!important;margin:0!important}',
            '[data-bw-tab2-zeit-row="1"][data-bw-zeit-on="1"] .MuiFormControlLabel-label{color:' + ZEIT_MASTER_TEXT_ON + '!important}',
            '[data-bw-tab2-zeit-row="1"][data-bw-zeit-on="0"] .MuiFormControlLabel-label{color:' + ZEIT_MASTER_TEXT_OFF + '!important}',
            '[data-bw-zeit-dim="1"]{filter:grayscale(1)!important;opacity:.68!important}',
            '[data-bw-zeit-dim="1"],[data-bw-zeit-dim="1"] *{pointer-events:auto!important}',
            '[data-bw-pump-mode-row="1"]{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;margin:8px 0 16px!important;overflow:visible!important}',
            '[data-bw-pump-mode-row="1"] .MuiFormControlLabel-root{display:inline-flex!important;align-items:center!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:12px!important;margin:0!important}',
            '[data-bw-pump-mode-host="1"]{display:inline-flex!important;align-items:center!important;order:1!important;position:relative!important;z-index:2!important}',
            '[data-bw-pump-mode-row="1"] .MuiFormControlLabel-label{font-size:16px!important;font-weight:700!important;line-height:1.35!important;color:' + ZEIT_MASTER_TEXT_OFF + '!important;order:2!important;margin:0!important}',
            '[data-bw-pump-mode-row="1"][data-bw-pump-on="1"] .MuiFormControlLabel-label{color:' + ZEIT_MASTER_TEXT_ON + '!important}',
            '[data-bw-pump-mode-row="1"][data-bw-pump-on="0"] .MuiFormControlLabel-label{color:' + ZEIT_MASTER_TEXT_OFF + '!important}',
            '[data-bw-pump-dim="1"]{filter:grayscale(1)!important;opacity:.68!important}',
            '[data-bw-pump-dim="1"],[data-bw-pump-dim="1"] *{pointer-events:none!important}',
            '.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiCheckbox-root[data-bw-hidden-native="1"],.m.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiCheckbox-root[data-bw-hidden-native="1"],.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiSwitch-root[data-bw-hidden-native="1"],.m.adapter-smart-watering [data-bw-tab2-zeit-row="1"] .MuiSwitch-root[data-bw-hidden-native="1"]{display:none!important;position:absolute!important;width:0!important;height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering [data-bw-active-toggle="1"] .bw-active-mark,.m.adapter-smart-watering [data-bw-active-toggle="1"] .bw-active-mark{display:none!important}',
            '.adapter-smart-watering [data-bw-clear-eraser="1"],.m.adapter-smart-watering [data-bw-clear-eraser="1"]{font-size:0!important;line-height:0!important;color:transparent!important;width:' + ERASER_BTN_SIZE + 'px!important;height:' + ERASER_BTN_SIZE + 'px!important;min-width:' + ERASER_BTN_SIZE + 'px!important;max-width:' + ERASER_BTN_SIZE + 'px!important;min-height:' + ERASER_BTN_SIZE + 'px!important;margin:0 0 0 4px!important;padding:0!important;border:none!important;border-radius:4px!important;background:transparent!important;background-color:transparent!important;box-shadow:none!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;cursor:pointer!important;transition:opacity .12s ease!important}',
            '.adapter-smart-watering [data-bw-clear-eraser="1"]:hover,.m.adapter-smart-watering [data-bw-clear-eraser="1"]:hover{background:transparent!important;box-shadow:none!important}',
            '.adapter-smart-watering [data-bw-clear-eraser="1"]:active,.m.adapter-smart-watering [data-bw-clear-eraser="1"]:active,.adapter-smart-watering [data-bw-clear-eraser="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-clear-eraser="1"].bw-btn-pressed{transform:scale(0.88)!important;opacity:0.72!important;background:transparent!important;box-shadow:none!important}',
            '.adapter-smart-watering [data-bw-clear-eraser="1"] .MuiSvgIcon-root,.m.adapter-smart-watering [data-bw-clear-eraser="1"] .MuiSvgIcon-root,.adapter-smart-watering [data-bw-clear-eraser="1"] svg,.m.adapter-smart-watering [data-bw-clear-eraser="1"] svg{display:none!important;visibility:hidden!important}',
            '.adapter-smart-watering [data-bw-clear-eraser="1"] img.bw-eraser-icon,.m.adapter-smart-watering [data-bw-clear-eraser="1"] img.bw-eraser-icon{width:' + ERASER_ICON_SIZE + 'px!important;height:' + ERASER_ICON_SIZE + 'px!important;display:block!important;object-fit:contain!important;pointer-events:none!important;opacity:0.92!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child{position:relative!important;font-size:0!important;line-height:0!important;color:transparent!important;text-align:center!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *{display:none!important;visibility:hidden!important;height:0!important;max-height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;margin:0!important;padding:0!important;border:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before{content:"1"!important;display:flex!important;align-items:center!important;justify-content:center!important;position:absolute!important;left:0!important;right:0!important;top:0!important;bottom:0!important;font-size:' + BW_TAB1_INPUT_FS + '!important;line-height:1.2!important;font-weight:700!important;color:#e8eef5!important;visibility:visible!important;opacity:1!important;z-index:2!important;pointer-events:none!important;user-select:none!important;-webkit-user-select:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after{content:""!important;position:absolute!important;left:14px!important;right:14px!important;top:calc(50% + 14px)!important;height:1px!important;box-sizing:content-box!important;background:rgba(255,255,255,.7)!important;border:0!important;pointer-events:none!important;z-index:3!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"]{text-align:center!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"] input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"] input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-input{font-weight:700!important;color:#1b4332!important;text-align:center!important;cursor:default!important;pointer-events:none!important;line-height:1.2!important;border:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-root{display:flex!important;align-items:center!important;justify-content:center!important;height:' + BTN_SIZE + 'px!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiFormControl-root{display:flex!important;align-items:center!important;justify-content:center!important;margin:0!important;padding:0!important;height:' + BTN_SIZE + 'px!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInput-underline:before,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInput-underline:before,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInput-underline:before,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInput-underline:before,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInput-underline:after,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInput-underline:after,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInput-underline:after,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInput-underline:after{display:none!important;border:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] .MuiInputBase-input{color:#bdbdbd!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] input::placeholder,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] input::placeholder,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] .MuiInputBase-input::placeholder,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"][data-bw-zeit-empty="1"] .MuiInputBase-input::placeholder{color:#bdbdbd!important;opacity:1!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] [data-bw-clear-eraser="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] [data-bw-clear-eraser="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd .MuiIconButton-root:not([data-bw-zeit-clock-btn="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd .MuiIconButton-root:not([data-bw-zeit-clock-btn="1"]),.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd .MuiButton-root:not([data-bw-zeit-clock-btn="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd .MuiButton-root:not([data-bw-zeit-clock-btn="1"]){display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;min-width:0!important;min-height:0!important;overflow:hidden!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"]:not([data-bw-nr-permanent="1"]) input,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"]:not([data-bw-nr-permanent="1"]) input,.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"]:not([data-bw-nr-permanent="1"]) .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"]:not([data-bw-nr-permanent="1"]) .MuiInputBase-input{cursor:default!important;pointer-events:none!important;user-select:none!important;-webkit-user-select:none!important;background:transparent!important;color:inherit!important;text-align:center!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputAdornment-root,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputAdornment-root,.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"] [data-bw-clear-eraser="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-nr-cell="1"] [data-bw-clear-eraser="1"]{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;overflow:hidden!important}',
            '.adapter-smart-watering .MuiTableHead-root .MuiButton-root,.m.adapter-smart-watering .MuiTableHead-root .MuiButton-root,.adapter-smart-watering .MuiTableHead-root .MuiIconButton-root,.m.adapter-smart-watering .MuiTableHead-root .MuiIconButton-root{box-shadow:none!important;background:transparent!important;background-color:transparent!important;border:none!important;border-radius:0!important;width:auto!important;height:auto!important;min-width:0!important;max-width:none!important;min-height:0!important}',
            '.adapter-smart-watering .MuiGrid-item:not(:has(.MuiTable-root)) .MuiButton-root,.m.adapter-smart-watering .MuiGrid-item:not(:has(.MuiTable-root)) .MuiButton-root,.adapter-smart-watering .MuiGrid-item:not(:has(.MuiTable-root)) .MuiIconButton-root,.m.adapter-smart-watering .MuiGrid-item:not(:has(.MuiTable-root)) .MuiIconButton-root{box-shadow:none!important;background:transparent!important;background-color:transparent!important}',
            '.MuiTooltip-popper,.MuiTooltip-tooltip{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important}',
            '#bw-tip-layer{position:fixed;z-index:2147483646;display:none;background:rgba(33,33,33,0.94);color:#fff;padding:6px 10px;border-radius:4px;font-size:12px;font-weight:400;line-height:1.35;white-space:normal;text-align:center;min-width:120px;max-width:280px;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,0.28)}',
            '#bw-zeit-analog-backdrop{position:fixed;inset:0;z-index:300000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}',
            '.bw-zeit-analog-modal{background:#fff;border-radius:4px;overflow:hidden;box-shadow:0 11px 15px -7px rgba(0,0,0,.2),0 24px 38px 3px rgba(0,0,0,.14);width:min(360px,96vw)}',
            '.bw-zeit-analog-modal iframe{display:block;border:0;width:360px;max-width:96vw;height:400px;min-height:400px;background:#fff}',
            '#bw-astro-settings-backdrop{position:fixed;inset:0;z-index:300001;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}',
            '.bw-astro-settings-modal{background:#fff;border-radius:4px;overflow:hidden;box-shadow:0 11px 15px -7px rgba(0,0,0,.2),0 24px 38px 3px rgba(0,0,0,.14);width:min(360px,96vw)}',
            '.bw-astro-settings-modal iframe{display:block;border:0;width:360px;max-width:96vw;height:500px;min-height:500px;background:#fff}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-root{display:flex!important;align-items:center!important;flex-wrap:nowrap!important;position:relative!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-input{flex:1 1 auto!important;min-width:0!important;width:auto!important;max-width:calc(100% - 42px)!important;position:relative!important;z-index:1!important}',
            '.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-wrap="1"],.m.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-wrap="1"],.adapter-smart-watering [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd,.m.adapter-smart-watering [data-bw-zeit-cell="1"] .MuiInputAdornment-positionEnd{position:relative!important;z-index:5!important;flex:0 0 auto!important;pointer-events:auto!important}',
            '.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"],.m.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"]{font-size:0!important;line-height:0!important;color:transparent!important;width:' + ERASER_BTN_SIZE + 'px!important;height:' + ERASER_BTN_SIZE + 'px!important;min-width:' + ERASER_BTN_SIZE + 'px!important;max-width:' + ERASER_BTN_SIZE + 'px!important;min-height:' + ERASER_BTN_SIZE + 'px!important;max-height:' + ERASER_BTN_SIZE + 'px!important;margin:0 0 0 4px!important;padding:0!important;border:none!important;border-radius:4px!important;background:transparent!important;box-shadow:none!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;cursor:pointer!important;flex:0 0 auto!important;overflow:hidden!important;position:relative!important;z-index:3!important;pointer-events:auto!important}',
            '.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"]:hover,.m.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"]:hover{background:rgba(25,118,210,.08)!important}',
            '.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"] img.bw-tab2-zeit-clock-icon,.m.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"] img.bw-tab2-zeit-clock-icon,.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"] img,.m.adapter-smart-watering [data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"] img{width:' + ERASER_ICON_SIZE + 'px!important;height:' + ERASER_ICON_SIZE + 'px!important;max-width:' + ERASER_ICON_SIZE + 'px!important;max-height:' + ERASER_ICON_SIZE + 'px!important;display:block!important;object-fit:contain!important;pointer-events:auto!important;cursor:pointer!important;opacity:.92!important}',
            '#bw-tip-layer[data-place="bottom"]{text-align:left}',
            '.adapter-smart-watering .MuiTableBody-root>.MuiTableRow-root:has(>.MuiTableCell-root[colspan]:only-child):not(.bw-ventil-inline-panel-row):not([data-bw-inline-panel="1"]),.m.adapter-smart-watering .MuiTableBody-root>.MuiTableRow-root:has(>.MuiTableCell-root[colspan]:only-child):not(.bw-ventil-inline-panel-row):not([data-bw-inline-panel="1"]){display:none!important}',
            '.adapter-smart-watering [data-bw-ventil-section-item]:not([data-bw-ventil-visible="1"]),.m.adapter-smart-watering [data-bw-ventil-section-item]:not([data-bw-ventil-visible="1"]){display:none!important}',
            '.adapter-smart-watering [data-bw-ventil-info]:not([data-bw-ventil-visible="1"]),.m.adapter-smart-watering [data-bw-ventil-info]:not([data-bw-ventil-visible="1"]){display:none!important}',
            '.adapter-smart-watering [data-bw-ventil-section-item][data-bw-ventil-visible="1"],.m.adapter-smart-watering [data-bw-ventil-section-item][data-bw-ventil-visible="1"]{display:flex!important}',
            '.adapter-smart-watering .bw-vip-header,.m.adapter-smart-watering .bw-vip-header{margin-bottom:14px;border-bottom:1px solid #e8ede9;padding-bottom:10px}',
            '.adapter-smart-watering .bw-vip-title,.m.adapter-smart-watering .bw-vip-title{margin:0 0 4px;font-size:17px;font-weight:700;color:#1b4332;letter-spacing:-.01em}',
            '.adapter-smart-watering .bw-vip-subtitle,.m.adapter-smart-watering .bw-vip-subtitle{margin:0;font-size:12px;color:#607d8b;line-height:1.4}',
            '.adapter-smart-watering .bw-vip-modern,.m.adapter-smart-watering .bw-vip-modern{display:flex!important;flex-direction:column!important;gap:14px!important}',
            '.adapter-smart-watering .bw-vip-groups,.m.adapter-smart-watering .bw-vip-groups{display:flex!important;flex-direction:column!important;gap:14px!important}',
            '.adapter-smart-watering .bw-vip-group,.m.adapter-smart-watering .bw-vip-group{background:#f8fbf9!important;border:1px solid rgba(45,106,79,.22)!important;border-radius:10px!important;padding:14px 16px!important}',
            '.adapter-smart-watering .bw-vip-group-water,.m.adapter-smart-watering .bw-vip-group-water{border-left:4px solid #40916c!important}',
            '.adapter-smart-watering .bw-vip-group-sensors,.m.adapter-smart-watering .bw-vip-group-sensors{border-left:4px solid #4dd0e1!important}',
            '.adapter-smart-watering .bw-vip-group-objects,.m.adapter-smart-watering .bw-vip-group-objects{border-left:4px solid #1565c0!important}',
            '.adapter-smart-watering .bw-vip-group-vergleich,.m.adapter-smart-watering .bw-vip-group-vergleich{border-left:4px solid #5c6bc0!important;background:#f6f7fc!important}',
            '.adapter-smart-watering .bw-vip-group-threshold,.m.adapter-smart-watering .bw-vip-group-threshold{border-left:4px solid #2d6a4f!important}',
            '.adapter-smart-watering .bw-vip-object-cols,.m.adapter-smart-watering .bw-vip-object-cols{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))!important;gap:12px!important;margin-top:4px!important}',
            '.adapter-smart-watering .bw-vip-obj-stack,.m.adapter-smart-watering .bw-vip-obj-stack{display:flex!important;flex-direction:column!important;gap:10px!important}',
            '.adapter-smart-watering .bw-vip-obj-stack .bw-vip-field-oid,.m.adapter-smart-watering .bw-vip-obj-stack .bw-vip-field-oid{margin-bottom:2px!important}',
            '.adapter-smart-watering .bw-vip-obj-card,.m.adapter-smart-watering .bw-vip-obj-card{border:' + BTN_BORDER + '!important;border-radius:8px!important;padding:12px 14px!important}',
            '.adapter-smart-watering .bw-vip-groups-top,.m.adapter-smart-watering .bw-vip-groups-top{display:block!important}',
            '.adapter-smart-watering .bw-vip-sensor-stack,.m.adapter-smart-watering .bw-vip-sensor-stack{display:flex!important;flex-direction:column!important;gap:10px!important}',
            '.adapter-smart-watering .bw-vip-schwelle-hint,.m.adapter-smart-watering .bw-vip-schwelle-hint{margin:0 0 10px!important;font-size:12px!important;color:#607d8b!important;line-height:1.45!important}',
            '.adapter-smart-watering .bw-vip-threshold-cols,.m.adapter-smart-watering .bw-vip-threshold-cols{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))!important;gap:12px!important;margin-top:4px!important}',
            '.adapter-smart-watering .bw-vip-subgrid,.m.adapter-smart-watering .bw-vip-subgrid{display:grid!important;grid-template-columns:1fr 1fr!important;gap:10px 12px!important;align-items:end!important}',
            '.adapter-smart-watering .bw-vip-group-feucht,.m.adapter-smart-watering .bw-vip-group-feucht{border-top:3px solid #4dd0e1!important;background:#f4fcfd!important}',
            '.adapter-smart-watering .bw-vip-group-temp,.m.adapter-smart-watering .bw-vip-group-temp{border-top:3px solid #ff9800!important;background:#fffaf4!important}',
            '.adapter-smart-watering .bw-vip-group-title,.m.adapter-smart-watering .bw-vip-group-title{margin:0 0 10px;font-size:13px;font-weight:700;color:#1b4332;text-transform:uppercase;letter-spacing:.04em}',
            '.adapter-smart-watering .bw-vip-subgroup-title,.m.adapter-smart-watering .bw-vip-subgroup-title{margin:0 0 10px;font-size:12px;font-weight:700;color:#37474f}',
            '.adapter-smart-watering .bw-vip-subgroup-meta,.m.adapter-smart-watering .bw-vip-subgroup-meta{font-weight:400!important;font-style:italic!important;color:#9e9e9e!important}',
            '.adapter-smart-watering .bw-vip-subgroup-title .bw-vip-subgroup-meta,.m.adapter-smart-watering .bw-vip-subgroup-title .bw-vip-subgroup-meta{font-weight:400!important;font-style:italic!important;color:#9e9e9e!important}',
            '.adapter-smart-watering .bw-vip-grid-2,.m.adapter-smart-watering .bw-vip-grid-2{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))!important;gap:10px 16px!important}',
            '.adapter-smart-watering .bw-vip-field,.m.adapter-smart-watering .bw-vip-field{display:flex!important;flex-direction:column!important;gap:5px!important;margin-bottom:2px!important}',
            '.adapter-smart-watering .bw-vip-label,.m.adapter-smart-watering .bw-vip-label{font-size:12px;font-weight:600;color:#546e7a}',
            '.adapter-smart-watering .bw-vip-input,.m.adapter-smart-watering .bw-vip-input{padding:7px 10px;font-size:14px;border:1px solid #cfd8dc;border-radius:6px;box-sizing:border-box;background:#fff;width:100%;max-width:140px}',
            '.adapter-smart-watering .bw-vip-input-with-unit,.m.adapter-smart-watering .bw-vip-input-with-unit{display:flex!important;align-items:center!important;gap:8px!important}',
            '.adapter-smart-watering .bw-vip-input-unit,.m.adapter-smart-watering .bw-vip-input-unit{font-size:13px;color:#78909c}',
            '.adapter-smart-watering .bw-vip-oid-wrap,.m.adapter-smart-watering .bw-vip-oid-wrap{display:flex!important;gap:6px!important;width:100%!important}',
            '.adapter-smart-watering .bw-vip-oid,.m.adapter-smart-watering .bw-vip-oid{flex:1 1 auto!important;max-width:none!important}',
            '.adapter-smart-watering .bw-vip-picker,.m.adapter-smart-watering .bw-vip-picker{padding:7px 12px;border:' + BTN_BORDER + ';border-radius:' + BTN_RADIUS + 'px;background:' + BW_TAB1_DOTS_BG + ';background-color:' + BW_TAB1_DOTS_BG + ';cursor:pointer;font-size:18px;font-weight:700;color:' + BW_TAB1_DOTS_TEXT + '!important}',
            '.adapter-smart-watering .bw-vip-picker:hover,.m.adapter-smart-watering .bw-vip-picker:hover{background:' + BW_TAB1_DOTS_BG_HOVER + '!important;background-color:' + BW_TAB1_DOTS_BG_HOVER + '!important}',
            '.adapter-smart-watering .bw-vip-compare-box,.m.adapter-smart-watering .bw-vip-compare-box{background:#eef7f0;border:1px solid rgba(64,145,108,.35);border-radius:8px;padding:10px 12px}',
            '.adapter-smart-watering .bw-vip-compare-radios,.m.adapter-smart-watering .bw-vip-compare-radios{display:flex!important;flex-wrap:wrap!important;gap:10px 24px!important;align-items:flex-start!important}',
            '.adapter-smart-watering .bw-vip-radio,.m.adapter-smart-watering .bw-vip-radio{display:inline-flex!important;align-items:flex-start!important;gap:6px!important;font-size:13px;cursor:pointer}',
            '.adapter-smart-watering .bw-vip-radio-text,.m.adapter-smart-watering .bw-vip-radio-text{line-height:1.35!important}',
            '.adapter-smart-watering .bw-vip-check,.m.adapter-smart-watering .bw-vip-check{display:inline-flex!important;align-items:center!important;gap:6px!important;font-size:13px;cursor:pointer;color:#424242}',
            '.adapter-smart-watering .bw-vip-actions,.m.adapter-smart-watering .bw-vip-actions{display:flex!important;align-items:center!important;gap:12px!important;margin-top:14px!important;padding-top:12px!important;border-top:1px solid #e8ede9}',
            '.adapter-smart-watering .bw-vip-apply,.m.adapter-smart-watering .bw-vip-apply{padding:9px 18px;border:none;border:' + BTN_BORDER + '!important;border-radius:6px;background:#2d6a4f;color:#fff;cursor:pointer;font-size:13px;font-weight:600}',
            '.adapter-smart-watering .bw-vip-apply:hover,.m.adapter-smart-watering .bw-vip-apply:hover{background:#1b4332}',
            'tr[data-bw-inline-panel="1"],tr.bw-ventil-inline-panel-row{background:#d8f3dc!important;background-color:#d8f3dc!important;box-shadow:none!important}',
            'tr[data-bw-inline-panel="1"]>.MuiTableCell-root,td.bw-ventil-inline-panel-cell{background:#d8f3dc!important;background-color:#d8f3dc!important;border-top:2px solid #b7e4c7!important;border-bottom:2px solid #b7e4c7!important;border-left:none!important;border-right:none!important;padding:2px 8px 4px!important}',
            '.bw-ventil-inline-panel:not([style*="background:transparent"]){background:#d8f3dc!important;background-color:#d8f3dc!important;border:none!important;border-radius:0!important;box-shadow:none!important;max-width:none!important;margin:0!important;padding:0!important}',
            '.bw-ventil-inline-panel .bw-vip-header-inline{text-align:left!important;margin:0!important;padding:0 0 3px!important;border-bottom:1px solid rgba(45,106,79,.22)!important}',
            '.bw-ventil-inline-panel .bw-vip-section,.bw-ventil-inline-panel .bw-vip-groups{margin:0!important;padding:0!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3{padding-top:0!important;margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3>.bw-vip-inline-col,.bw-ventil-inline-panel .bw-vip-top-row-inline-3>.bw-vip-group{padding-top:0!important;margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-vip-header-inline .bw-vip-title{margin:0!important;font-size:16px!important;font-weight:700!important;color:#1b4332!important;line-height:1.3!important;letter-spacing:-.01em!important}',
            '.bw-ventil-inline-panel .bw-vip-modern{gap:0!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row{display:grid!important;grid-template-columns:minmax(160px,auto) minmax(0,1fr)!important;gap:8px 10px!important;align-items:start!important;padding:0 0 4px!important;margin:0!important;border-bottom:1px solid rgba(45,106,79,.18)!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3{grid-template-columns:minmax(0,max-content) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)!important;grid-template-rows:auto auto!important;gap:2px 6px!important;align-items:start!important;padding-top:0!important;margin-top:0!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head{min-height:auto!important;align-items:flex-start!important;margin:0!important;padding:0!important;line-height:1.25!important;white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head .bw-vip-threshold-head-line{white-space:nowrap!important;display:inline!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-water{grid-column:1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-feucht{grid-column:2!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-temp{grid-column:3!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-wasser{grid-column:4!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3 .bw-vip-inline-col-water{grid-column:1!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3 .bw-vip-inline-col-feucht{grid-column:2!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3 .bw-vip-inline-col-temp{grid-column:3!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row-inline-3 .bw-vip-inline-col-wasser{grid-column:4!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-col-head{font-size:13px!important;font-weight:700!important;color:#424242!important;margin:0 0 2px!important;line-height:1.25!important;min-height:auto!important;display:flex!important;align-items:flex-start!important;flex-wrap:nowrap!important;white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-col-head .bw-vip-subgroup-meta{white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-stack .bw-vip-field-threshold .bw-vip-col-head{min-width:0!important;overflow:visible!important}',
            '.bw-ventil-inline-panel .bw-vip-label{font-size:13px!important;font-weight:700!important;color:#424242!important;margin:0 0 2px!important;line-height:1.25!important;min-height:auto!important}',
            '.bw-ventil-inline-panel .bw-vip-check-inline-head{display:flex!important;align-items:center!important;flex-wrap:nowrap!important;gap:4px!important;min-height:auto!important;margin:0 0 2px!important;cursor:pointer!important;white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-check-inline-head .bw-vip-check-text{font-size:13px!important;font-weight:700!important;color:#424242!important;line-height:1.35!important;white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-check-inline-head input[type=checkbox]{flex:0 0 auto!important;margin:0 0 2px!important}',
            '.bw-ventil-inline-panel .bw-vip-subgroup-meta{font-weight:400!important;font-style:italic!important;color:#9e9e9e!important}',
            '.bw-ventil-inline-panel .bw-vip-label .bw-vip-subgroup-meta,.bw-ventil-inline-panel .bw-vip-col-head .bw-vip-subgroup-meta,.bw-ventil-inline-panel .bw-vip-radio-text .bw-vip-subgroup-meta{font-weight:400!important;font-style:italic!important;color:#9e9e9e!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-col{min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-stack-water{display:flex!important;flex-direction:row!important;align-items:flex-end!important;gap:18px!important;flex-wrap:wrap!important}',
            '.bw-ventil-inline-panel .bw-vip-stack-water .bw-vip-field{flex:0 0 auto!important}',
            '.bw-ventil-inline-panel [data-bw-vip-group="obj-feucht"].bw-vip-obj-stack,.bw-ventil-inline-panel [data-bw-vip-group="obj-temp"].bw-vip-obj-stack,.bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack:not(.bw-vip-trocken-stack){flex-direction:row!important;flex-wrap:wrap!important;align-items:flex-end!important;gap:6px 10px!important}',
            '.bw-ventil-inline-panel [data-bw-vip-group="obj-feucht"] > .bw-vip-field:not(.bw-vip-field-pair),.bw-ventil-inline-panel [data-bw-vip-group="obj-temp"] > .bw-vip-field:not(.bw-vip-field-pair),.bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"]:not(.bw-vip-trocken-stack) > .bw-vip-field:not(.bw-vip-field-pair){flex:1 1 100%!important}',
            '.bw-ventil-inline-panel .bw-vip-field-vergleich{align-self:stretch!important;padding-left:0!important}',
            '.bw-ventil-inline-panel .bw-vip-field-vergleich .bw-vip-compare-box{width:100%!important;background:#eef7f0!important;border:1px solid rgba(64,145,108,.35)!important;border-radius:8px!important;padding:8px 10px!important}',
            '.bw-ventil-inline-panel .bw-vip-field-pair{flex:1 1 42%!important;min-width:96px!important;max-width:50%!important}',
            '.bw-ventil-inline-panel .bw-vip-stack-water{margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-vip-stack-water .bw-vip-field:not(:first-child)>.bw-vip-col-head{min-height:auto!important;display:block!important;margin:0 0 2px!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-col-water{align-self:start!important;width:max-content!important;padding-right:6px!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-water{padding-right:6px!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-sync-head-feucht,.bw-ventil-inline-panel .bw-vip-inline-sync-head-temp,.bw-ventil-inline-panel .bw-vip-inline-sync-head-wasser{padding-left:6px!important;border-left:1px solid rgba(45,106,79,.2)!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-col-feucht,.bw-ventil-inline-panel .bw-vip-inline-col-temp,.bw-ventil-inline-panel .bw-vip-inline-col-wasser{width:100%!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-col-feucht,.bw-ventil-inline-panel .bw-vip-inline-col-temp,.bw-ventil-inline-panel .bw-vip-inline-col-wasser{padding-left:6px!important;border-left:1px solid rgba(45,106,79,.2)!important}',
            '.bw-ventil-inline-panel .bw-vip-group-objects{min-width:0!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-object-cols{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)!important;gap:12px 20px!important;align-items:start!important;margin-top:4px!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-card{min-width:0!important;width:100%!important}',
            '.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-obj-stack,.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-obj-stack{display:flex!important;flex-direction:column!important;gap:3px!important;width:100%!important;min-width:0!important}',
            '.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-feucht"].bw-vip-obj-stack,.m.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-feucht"].bw-vip-obj-stack,.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-temp"].bw-vip-obj-stack,.m.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-temp"].bw-vip-obj-stack,.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack:not(.bw-vip-trocken-stack),.m.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack:not(.bw-vip-trocken-stack){flex-direction:row!important;flex-wrap:wrap!important;align-items:flex-end!important;gap:6px 10px!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-stack .bw-vip-field-check>.bw-vip-check-inline-head{min-height:auto!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-stack .bw-vip-field-threshold{padding-left:16px!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-stack .bw-vip-field-threshold>.bw-vip-col-head{min-height:auto!important;display:block!important;margin:0 0 2px!important}',
            '.bw-ventil-inline-panel .bw-vip-threshold-head-line{white-space:nowrap!important;display:inline-block!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-stack .bw-vip-field-threshold .bw-vip-input-unit{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-wahl{width:100%!important;max-width:none!important}',
            '.bw-ventil-inline-panel .bw-vip-field-oid .bw-vip-oid-wrap{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;width:100%!important;max-width:none!important;min-width:0!important;gap:4px!important}',
            '.bw-ventil-inline-panel .bw-vip-field-oid .bw-vip-oid{flex:1 1 auto!important;width:auto!important;min-width:22ch!important;max-width:none!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row .bw-vip-group-title{margin:0 0 6px!important}',
            '.bw-ventil-inline-panel .bw-vip-groups{gap:0!important}',
            '.bw-ventil-inline-panel .bw-vip-group,.bw-ventil-inline-panel .bw-vip-obj-card{background:transparent!important;border:none!important;border-radius:0!important;box-shadow:none!important;padding:0!important}',
            '.bw-ventil-inline-panel .bw-vip-group-vergleich{padding:2px 0 0!important;border-bottom:none!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row>.bw-vip-group{border-bottom:none!important;padding:0!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-top-row:not(.bw-vip-top-row-inline-3)>.bw-vip-group-water{padding-right:10px!important;border-right:1px solid rgba(45,106,79,.2)!important}',
            '.bw-ventil-inline-panel .bw-vip-group-objects{border-bottom:none!important;padding-bottom:0!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-card{padding:0 12px 0 0!important;border-bottom:none!important}',
            '.bw-ventil-inline-panel .bw-vip-obj-card+.bw-vip-obj-card{padding:0 0 0 16px!important;border-left:1px solid rgba(45,106,79,.2)!important}',
            '.bw-ventil-inline-panel .bw-vip-group-water,.bw-ventil-inline-panel .bw-vip-group-vergleich,.bw-ventil-inline-panel .bw-vip-group-objects,.bw-ventil-inline-panel .bw-vip-group-feucht,.bw-ventil-inline-panel .bw-vip-group-temp,.bw-ventil-inline-panel .bw-vip-group-wasser{border-left:none!important;border-top:none!important}',
            '.bw-ventil-inline-panel .bw-vip-compare-box{background:#eef7f0!important;border:1px solid rgba(64,145,108,.35)!important;border-radius:8px!important;padding:8px 10px!important}',
            '.bw-ventil-inline-panel .bw-vip-vergleich-row{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:space-between!important;gap:6px 8px!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-vergleich-host{flex:1 1 auto!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-vergleich-row .bw-vip-field{margin-bottom:0!important}',
            '.bw-ventil-inline-panel .bw-vip-vergleich-row .bw-vip-label{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-vergleich-row .bw-vip-compare-box{background:transparent!important;border:none!important;padding:0!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-actions.bw-vip-actions-inline-vergleich{flex:0 0 auto!important;width:100%!important;margin:8px 0 0!important;padding:0!important;border:none!important;display:flex!important;align-items:center!important;justify-content:flex-end!important;align-self:stretch!important;gap:12px!important}',
            '.bw-ventil-inline-panel .bw-vip-apply-status{margin-right:0!important;font-size:13px!important}',
            '.bw-ventil-inline-panel .bw-vip-apply.bw-vip-close{padding:12px 32px!important;font-size:16px!important;font-weight:700!important;min-height:44px!important;min-width:140px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;background-color:' + BW_INLINE_BTN_BG + '!important;color:#1b4332!important;box-shadow:none!important}',
            '.bw-ventil-inline-panel .bw-vip-apply.bw-vip-close:hover{background:' + BW_INLINE_BTN_BG_HOVER + '!important;background-color:' + BW_INLINE_BTN_BG_HOVER + '!important;color:#1b4332!important;border:' + BTN_BORDER_HOVER + '!important;box-shadow:none!important}',
            '.bw-ventil-inline-panel .bw-vip-field{gap:2px!important;margin-bottom:0!important}',
            '.bw-ventil-inline-panel .bw-vip-stack-water .bw-vip-field:last-child{margin-top:0!important}',
            '.bw-ventil-inline-panel .bw-vip-oid{font-size:' + BW_TAB1_INPUT_FS + '!important;padding:' + BW_TAB1_INPUT_PAD + '!important;border:none!important;border-bottom:1px solid #9e9e9e!important;border-radius:0!important;background:transparent!important;color:#212121!important;max-width:none!important;line-height:1.5!important}',
            '.bw-ventil-inline-panel .bw-vip-oid:focus{border-bottom-color:#40916c!important;outline:none!important}',
            '.bw-ventil-inline-panel .bw-vip-input-num{box-sizing:border-box!important;flex:0 0 ' + BW_INLINE_NUM_W + 'px!important;width:' + BW_INLINE_NUM_W + 'px!important;min-width:' + BW_INLINE_NUM_W + 'px!important;max-width:' + BW_INLINE_NUM_W + 'px!important;min-height:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_INLINE_BTN_BG + '!important;background-color:' + BW_INLINE_BTN_BG + '!important;box-shadow:none!important;color:#1b4332!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important;line-height:1!important;text-align:center!important}',
            '.bw-ventil-inline-panel .bw-vip-input-num:focus{border-color:rgba(45,106,79,.4)!important;background:' + BW_INLINE_BTN_BG_HOVER + '!important;background-color:' + BW_INLINE_BTN_BG_HOVER + '!important;outline:none!important;box-shadow:none!important}',
            '.bw-ventil-inline-panel .bw-vip-input-with-unit{align-items:center!important;gap:4px!important}',
            '.bw-ventil-inline-panel .bw-vip-input-unit{font-size:' + BW_TAB1_INPUT_FS + '!important;color:#616161!important}',
            '.bw-ventil-inline-panel .bw-vip-picker{width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;flex:0 0 ' + BTN_SIZE + 'px!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BW_TAB1_DOTS_BG + '!important;background-color:' + BW_TAB1_DOTS_BG + '!important;box-shadow:none!important;color:' + BW_TAB1_DOTS_TEXT + '!important;font-size:18px!important;font-weight:700!important;line-height:1!important}',
            '.bw-ventil-inline-panel .bw-vip-picker:hover{background:' + BW_TAB1_DOTS_BG_HOVER + '!important;background-color:' + BW_TAB1_DOTS_BG_HOVER + '!important;border-color:#bdbdbd!important;box-shadow:none!important}',
            '.bw-ventil-inline-panel .bw-vip-compare-radios{display:flex!important;flex-wrap:wrap!important;gap:4px 14px!important;align-items:flex-start!important}',
            '.bw-ventil-inline-panel .bw-vip-radio-text{line-height:1.35!important}',
            '.bw-ventil-inline-panel .bw-vip-radio{align-items:flex-start!important}',
            '.bw-ventil-inline-panel .bw-vip-check,.bw-ventil-inline-panel .bw-vip-radio{font-size:' + BW_TAB1_INPUT_FS + '!important;color:#212121!important}',
            '.bw-ventil-inline-panel .bw-vip-compare-box{padding:2px 0!important}',
            '.bw-ventil-inline-panel .bw-vip-group-title{font-size:13px!important;margin:0 0 6px!important}',
            '.bw-ventil-inline-panel .bw-vip-subgroup-title{font-size:13px!important;margin:0 0 6px!important;font-weight:700!important;color:#424242!important}',
            '.bw-ventil-inline-panel .bw-vip-subgroup-title .bw-vip-subgroup-meta,.bw-ventil-inline-panel .bw-vip-group-title .bw-vip-subgroup-meta{font-weight:400!important;font-style:italic!important;color:#9e9e9e!important}',
            '.bw-ventil-inline-panel .bw-vip-schwelle-hint{font-size:13px!important;margin:0 0 6px!important;line-height:1.4!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-with-live{display:flex!important;gap:8px!important;align-items:stretch!important;width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-settings{flex:1 1 auto!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-main-grid{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:8px!important;align-items:stretch!important}',
            '.bw-ventil-inline-panel .bw-vip-main-rest{display:flex!important;flex-direction:column!important;gap:8px!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-card-pegel{height:100%!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-vip-card-pegel .bw-vip-threshold-head-line{white-space:normal!important}',
            '.bw-ventil-inline-panel .bw-vip-bew-row{margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-sensor-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;align-items:start!important}',
            '.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-sensor"],.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-lage"],.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-zeit"]{display:flex!important}',
            '.bw-ventil-inline-panel .bw-vip-card{min-width:0!important;border:1px solid rgba(45,106,79,.22)!important;border-radius:8px!important;padding:8px 10px!important;background:rgba(255,255,255,.35)!important}',
            '.bw-ventil-inline-panel .bw-vip-card-bew{display:flex!important;flex-direction:row!important;align-items:flex-end!important;gap:18px!important;flex-wrap:wrap!important;border:2px solid #1b4332!important;background:#fff8e1!important;background-color:#fff8e1!important;border-radius:10px!important;padding:10px 14px 12px!important;box-shadow:0 2px 0 rgba(27,67,50,.18)!important}',
            '.bw-ventil-inline-panel .bw-vip-alle-punkt{display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:6px!important;margin:0!important;cursor:pointer!important}',
            '.bw-ventil-inline-panel .bw-vip-alle-punkt input{width:22px!important;height:22px!important;margin:0 0 9px 2px!important;cursor:pointer!important}',
            '.bw-ventil-inline-panel .bw-vip-card-title{margin:0 0 6px!important;font-size:13px!important;font-weight:700!important;line-height:1.3!important;white-space:normal!important;color:#1b4332!important}',
            '.bw-ventil-inline-panel .bw-vip-card-note{margin:0 0 6px!important;font-size:12px!important;line-height:1.35!important;color:#546e7a!important}',
            '.bw-ventil-inline-panel .bw-vip-sicher-spuel-grid{display:flex!important;flex-direction:column!important;gap:12px!important;align-items:stretch!important;margin-top:10px!important;width:100%!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-sicher-spuel-grid:not(:has([data-bw-vip-block]:not([hidden]))){display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-trockenlauf,.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-spuel{display:block!important;flex:none!important;width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;overflow:visible!important;border:1px solid #90caf9!important;border-radius:8px!important;background:#e3f2fd!important;background-color:#e3f2fd!important;padding:10px 12px!important;margin:0!important;box-shadow:none!important}',
            '.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-trockenlauf .bw-vip-card-title,.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-spuel .bw-vip-card-title{color:#1565c0!important;margin:0 0 4px!important}',
            '.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-trockenlauf .bw-vip-card-note,.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-spuel .bw-vip-card-note{margin:0 0 10px!important;color:#546e7a!important}',
            '.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-trockenlauf[hidden],.bw-ventil-inline-panel .bw-vip-card.bw-vip-card-spuel[hidden]{display:none!important}',
            '.bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack.bw-vip-trocken-stack,.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack.bw-vip-trocken-stack,.m.adapter-smart-watering .bw-ventil-inline-panel [data-bw-vip-group="obj-wasser"].bw-vip-obj-stack.bw-vip-trocken-stack{display:grid!important;grid-template-columns:minmax(110px,140px) minmax(0,1fr) minmax(130px,160px) minmax(80px,100px) minmax(140px,160px)!important;grid-auto-flow:row!important;grid-auto-rows:auto!important;gap:10px 18px!important;row-gap:10px!important;column-gap:18px!important;align-items:start!important;justify-items:stretch!important;width:100%!important;max-width:100%!important;max-height:none!important;overflow:visible!important;height:auto!important;flex:none!important;flex-direction:unset!important;flex-wrap:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field,.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;align-self:start!important;flex:none!important;min-width:0!important;max-width:100%!important;width:auto!important;padding-left:0!important;gap:4px!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field[hidden],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field[hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > .bw-vip-field.bw-vip-field-threshold{padding-left:0!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterType"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterType"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterType"]{grid-column:1 / span 1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterSensor"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterSensor"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterSensor"]{grid-column:2 / span 1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterState"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterState"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="config.waterState"]{grid-column:3 / span 1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterTime"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterTime"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterTime"]{grid-column:4 / span 1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.invertWaterTime"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.invertWaterTime"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.invertWaterTime"]{grid-column:5 / span 1!important;grid-row:1!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterLower"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterLower"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterLower"]{grid-column:3 / span 1!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterUpper"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterUpper"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterUpper"]{grid-column:4 / span 1!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterComparison"],.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterComparison"],.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack > [data-bw-vip-path="threshold.waterComparison"]{grid-column:5 / span 1!important;grid-row:2!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-col-head,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-col-head,.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-col-head{display:block!important;margin:0 0 4px!important;padding:0!important;white-space:nowrap!important;line-height:1.25!important;min-height:1.25em!important;height:1.25em!important;overflow:visible!important;position:static!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-wahl,.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-input,.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-oid,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-wahl,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-input,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-oid{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid-wrap,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid-wrap,.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid-wrap{display:flex!important;align-items:center!important;gap:6px!important;width:100%!important;max-width:100%!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid,.m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-field-oid .bw-vip-oid{flex:1 1 auto!important;width:auto!important;min-width:0!important;max-width:100%!important}',
            '.bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-check-inline-head,.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack .bw-vip-check-inline-head{margin:1.25em 0 0!important;min-height:34px!important;align-items:center!important}',
            '.bw-ventil-inline-panel .bw-vip-spuel-stack{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;align-items:flex-end!important;gap:12px 24px!important;width:100%!important;max-height:none!important;overflow:visible!important;height:auto!important}',
            '.bw-ventil-inline-panel .bw-vip-spuel-stack > .bw-vip-field{display:flex!important;flex-direction:column!important;flex:0 0 auto!important;min-width:110px!important;padding-left:0!important;gap:4px!important;margin:0!important}',
            '.bw-ventil-inline-panel .bw-vip-spuel-stack .bw-vip-col-head{display:block!important;margin:0 0 4px!important;white-space:nowrap!important}',
            '.bw-ventil-inline-panel .bw-vip-spuel-stack .bw-vip-input-with-unit{display:flex!important;align-items:center!important;gap:6px!important}',
            '.bw-ventil-inline-panel .bw-vip-spuel-stack .bw-vip-input-num{width:88px!important;min-width:88px!important}',
            '.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="threshold.waterDelay"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="threshold.waterDelayOff"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="config.waterSensor"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="config.waterType"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="config.waterState"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="threshold.waterTime"],.bw-ventil-inline-panel .bw-vip-field[data-bw-vip-path="threshold.invertWaterTime"]{display:flex!important;visibility:visible!important;opacity:1!important;max-height:none!important;overflow:visible!important}',
            '.bw-ventil-inline-panel [data-bw-tank-darstellung="1"][hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-field[hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-sensor"]:not([hidden]),.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-lage"]:not([hidden]),.bw-ventil-inline-panel .bw-vip-live-row[data-bw-live-key="wasser-zeit"]:not([hidden]){display:flex!important}',
            '.bw-ventil-inline-panel .bw-vip-live-label{white-space:normal!important}',
            '.bw-ventil-inline-panel .bw-vip-live-val{font-weight:700!important;text-align:right!important}',
            '.bw-ventil-inline-panel .bw-vip-inline-settings{flex:1 1 auto!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-live-aside{flex:0 0 220px!important;width:220px!important;min-width:220px!important;max-width:220px!important;align-self:stretch!important;box-sizing:border-box!important;margin:0!important;padding:8px 10px!important;border:1px solid rgba(45,106,79,.22)!important;border-radius:8px!important;background:rgba(255,255,255,.35)!important}',
            '.bw-ventil-inline-panel .bw-vip-live-head{margin:0 0 6px!important;padding:0!important;border:none!important;font-size:13px!important;font-weight:700!important;line-height:1.3!important;color:#1b4332!important}',
            '.bw-ventil-inline-panel .bw-vip-live-list{display:flex!important;flex-direction:column!important;gap:0!important}',
            '.bw-ventil-inline-panel .bw-vip-live-row{display:flex!important;justify-content:space-between!important;align-items:baseline!important;gap:8px!important;padding:4px 0!important;font-size:13px!important;line-height:1.35!important;border-bottom:1px solid rgba(45,106,79,.1)!important}',
            '.bw-ventil-inline-panel .bw-vip-live-row[hidden],.bw-ventil-inline-panel .bw-vip-live-aside[hidden]{display:none!important}',
            '.bw-ventil-inline-panel .bw-vip-live-row:last-child{border-bottom:none!important}',
            '.bw-ventil-inline-panel .bw-vip-live-label{color:#424242!important;min-width:0!important}',
            '.bw-ventil-inline-panel .bw-vip-live-val{font-weight:700!important;color:#1b4332!important;white-space:nowrap!important;flex:0 0 auto!important}',
            '.bw-ventil-inline-panel .bw-vip-live-val.bw-live-on{color:#2e7d32!important}',
            '.bw-ventil-inline-panel .bw-vip-live-val.bw-live-off{color:#757575!important}',
            '.bw-ventil-inline-panel .bw-vip-live-val.bw-live-alarm{color:#c62828!important}',
            '.adapter-smart-watering .bw-oid-dup-warn,.m.adapter-smart-watering .bw-oid-dup-warn{margin:8px 0 10px;padding:8px 12px;border-radius:6px;background:#fff3e0;border:1px solid #ffb74d;color:#e65100;font-size:13px;line-height:1.4}',
            '.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-oid-dup-blocked="1"],.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-oid-dup-blocked="1"],.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-pump-oid-leer="1"],.m.adapter-smart-watering [data-bw-active-toggle="1"][data-bw-pump-oid-leer="1"]{opacity:.55!important;cursor:not-allowed!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"]{display:table-cell!important;width:' + BW_TAB_NR_COL_W + 'px!important;min-width:' + BW_TAB_NR_COL_W + 'px!important;max-width:' + BW_TAB_NR_COL_W + 'px!important;vertical-align:middle!important;text-align:center!important;padding-left:' + BW_TAB_NR_PAD_L + 'px!important;padding-right:' + BW_TAB_NR_PAD_R + 'px!important;padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;overflow:hidden!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-root{width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="nr"] .MuiInputBase-input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-nr-cell="1"] .MuiInputBase-input{width:100%!important;min-width:0!important;max-width:100%!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="aktiv"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="aktiv"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root[data-bw-active-cell="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-tab2-toggle-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-tab2-toggle-cell="1"]{display:table-cell!important;width:' + BW_TAB_AKTIV_COL_W + 'px!important;min-width:' + BW_TAB_AKTIV_COL_W + 'px!important;max-width:' + BW_TAB_AKTIV_COL_W + 'px!important;vertical-align:middle!important;text-align:center!important;padding-left:0!important;padding-right:0!important;padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;position:relative!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="zeit"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="zeit"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-zeit-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-zeit-cell="1"]{display:table-cell!important;width:' + BW_TAB_ZEIT_COL_W + 'px!important;min-width:' + BW_TAB_ZEIT_COL_W + 'px!important;max-width:' + BW_TAB_ZEIT_COL_W + 'px!important;vertical-align:middle!important;text-align:left!important;padding-left:' + BW_TAB_COL_PAD_L + 'px!important;padding-right:' + BW_TAB_COL_PAD_R + 'px!important;padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;overflow:hidden!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="zeit"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="zeit"] .MuiInputBase-input,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-zeit-cell="1"] .MuiInputBase-input{flex:0 0 ' + BW_TAB_ZEIT_DIGITS_W + 'px!important;width:' + BW_TAB_ZEIT_DIGITS_W + 'px!important;min-width:' + BW_TAB_ZEIT_DIGITS_W + 'px!important;max-width:' + BW_TAB_ZEIT_DIGITS_W + 'px!important;font-variant-numeric:tabular-nums!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="action"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="action"]{display:table-cell!important;vertical-align:middle!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableHead-root .MuiTableRow-root .MuiTableCell-root:last-child,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child{width:' + TAB2_ACTION_WIDTH + 'px!important;min-width:' + TAB2_ACTION_WIDTH + 'px!important;max-width:' + TAB2_ACTION_WIDTH + 'px!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root .MuiTableCell-root:last-child{grid-template-columns:repeat(' + TAB2_ACTION_COLS + ',' + BTN_SIZE + 'px)!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-edit-btn="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-edit-btn="1"]{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;opacity:0!important;overflow:hidden!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] .MuiTableBody-root .MuiTableRow-root>.MuiTableCell-root{vertical-align:middle!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="ein"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-col-kind="ein"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-astro-ein-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"][data-bw-events-table="1"] [data-bw-astro-ein-cell="1"]{display:table-cell!important;width:' + BW_TAB_EIN_COL_W + 'px!important;min-width:' + BW_TAB_EIN_COL_W + 'px!important;max-width:' + BW_TAB_EIN_COL_W + 'px!important;vertical-align:middle!important;text-align:center!important;padding-left:0!important;padding-right:0!important;padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;position:relative!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControl-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] .MuiFormControl-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] .MuiFormControl-root{position:absolute!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormControlLabel-label,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormControlLabel-label,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] .MuiFormControlLabel-label,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] .MuiFormControlLabel-label,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControlLabel-label,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControlLabel-label,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] .MuiFormControlLabel-label,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] .MuiFormControlLabel-label,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormHelperText-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="aktiv"] .MuiFormHelperText-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormHelperText-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormHelperText-root{display:none!important;width:0!important;height:0!important;overflow:hidden!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiCheckbox-root[data-bw-hidden-native="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiCheckbox-root[data-bw-hidden-native="1"]{display:none!important;position:absolute!important;width:0!important;height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;margin:0!important;padding:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControlLabel-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormControlLabel-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormGroup-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] .MuiFormGroup-root{margin:0!important;padding:0!important;display:contents!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] [data-bw-active-toggle="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-active-cell="1"] [data-bw-active-toggle="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] [data-bw-active-toggle="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-ein-cell="1"] [data-bw-active-toggle="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] [data-bw-active-toggle="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-tab2-toggle-cell="1"] [data-bw-active-toggle="1"]{margin:0 auto!important;flex:0 0 auto!important;display:inline-flex!important;vertical-align:middle!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] .MuiInputBase-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] .MuiInputBase-root,.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] [data-bw-dots-wrap="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] [data-bw-dots-wrap="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] .MuiInputAdornment-root,.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"] .MuiInputAdornment-root{display:none!important;visibility:hidden!important;width:0!important;height:0!important;overflow:hidden!important;pointer-events:none!important;opacity:0!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-wochentag-cell="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="wochentag"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="wochentag"]{display:table-cell!important;vertical-align:middle!important;text-align:left!important;padding-left:' + BW_TAB_COL_PAD_L + 'px!important;padding-right:' + BW_TAB_COL_PAD_R + 'px!important;width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;min-width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;max-width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;white-space:nowrap!important;overflow:hidden!important;box-sizing:border-box!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-wochentag-head="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-wochentag-head="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-col-kind="wochentag"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-col-kind="wochentag"]{width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;min-width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;max-width:' + BW_TAB_WOCHENTAG_COL_W + 'px!important;padding-left:' + BW_TAB_COL_PAD_L + 'px!important;padding-right:' + BW_TAB_COL_PAD_R + 'px!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-cell="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-astro-cell="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="astro"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] [data-bw-col-kind="astro"]{display:table-cell!important;vertical-align:middle!important;text-align:left!important;padding-left:' + BW_TAB_COL_PAD_L + 'px!important;padding-right:' + BW_TAB_COL_PAD_R + 'px!important;min-width:0!important;width:auto!important;max-width:none!important;white-space:nowrap!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-astro-head="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-astro-head="1"],.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-col-kind="astro"],.m.adapter-smart-watering .MuiTable-root[data-bw-tab2-events-table="1"] thead [data-bw-col-kind="astro"]{min-width:0!important;width:auto!important;max-width:none!important;padding-left:' + BW_TAB_COL_PAD_L + 'px!important;padding-right:' + BW_TAB_COL_PAD_R + 'px!important}',
            '.adapter-smart-watering [data-bw-wochentag-picker="1"],.m.adapter-smart-watering [data-bw-wochentag-picker="1"]{display:inline-flex!important;visibility:visible!important;opacity:1!important;flex-wrap:nowrap!important;gap:' + BW_WOCHENTAG_GAP + 'px!important;align-items:center!important;justify-content:flex-start!important;width:' + BW_WOCHENTAG_PICKER_W + 'px!important;min-width:' + BW_WOCHENTAG_PICKER_W + 'px!important;max-width:none!important;height:' + BTN_SIZE + 'px!important;vertical-align:middle!important;position:relative!important;z-index:2!important;pointer-events:auto!important}',
            '.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-wrap="1"],.m.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-wrap="1"]{display:inline-flex!important;visibility:visible!important;opacity:1!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;max-width:' + BTN_SIZE + 'px!important;min-height:' + BTN_SIZE + 'px!important;flex:0 0 ' + BTN_SIZE + 'px!important;border:' + WOCHENTAG_OFF_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + WOCHENTAG_OFF_FACE + '!important;background-color:' + WOCHENTAG_OFF_FACE + '!important;box-shadow:' + BTN_SHADOW + '!important;overflow:visible!important;box-sizing:border-box!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]),.m.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]){background:' + WOCHENTAG_OFF_FACE + '!important;background-color:' + WOCHENTAG_OFF_FACE + '!important;border:' + WOCHENTAG_OFF_BORDER + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekday"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekday"]{background:' + ACTIVE_BLUE + '!important;background-color:' + ACTIVE_BLUE + '!important;border-color:' + ACTIVE_BLUE + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekend"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekend"]{background:' + ACTIVE_WOCHENTAG_WEEKEND + '!important;background-color:' + ACTIVE_WOCHENTAG_WEEKEND + '!important;border-color:' + ACTIVE_WOCHENTAG_WEEKEND + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"]{background:' + ACTIVE_WOCHENTAG_FT + '!important;background-color:' + ACTIVE_WOCHENTAG_FT + '!important;border-color:' + ACTIVE_WOCHENTAG_FT + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]):hover,.m.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]):hover{background:' + WOCHENTAG_OFF_FACE_HOVER + '!important;background-color:' + WOCHENTAG_OFF_FACE_HOVER + '!important;border:' + WOCHENTAG_OFF_BORDER + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekday"]:hover,.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekday"]:hover{background:' + ACTIVE_BLUE_HOVER + '!important;background-color:' + ACTIVE_BLUE_HOVER + '!important;border-color:' + ACTIVE_BLUE + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekend"]:hover,.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="weekend"]:hover{background:' + ACTIVE_WOCHENTAG_WEEKEND_HOVER + '!important;background-color:' + ACTIVE_WOCHENTAG_WEEKEND_HOVER + '!important;border-color:' + ACTIVE_WOCHENTAG_WEEKEND + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"]:hover,.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"]:hover{background:' + ACTIVE_WOCHENTAG_FT_HOVER + '!important;background-color:' + ACTIVE_WOCHENTAG_FT_HOVER + '!important;border-color:' + ACTIVE_WOCHENTAG_FT + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-btn="1"],.m.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-btn="1"]{width:100%!important;height:100%!important;min-width:0!important;max-width:none!important;min-height:0!important;padding:0!important;margin:0!important;border:none!important;border-radius:0!important;background:transparent!important;background-color:transparent!important;background-image:none!important;box-shadow:none!important;color:' + WOCHENTAG_OFF_TEXT + '!important;font-size:18px!important;font-weight:700!important;line-height:1!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;box-sizing:border-box!important;overflow:visible!important;text-transform:none!important;cursor:pointer!important;appearance:none!important;-webkit-appearance:none!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]) [data-bw-wochentag-btn="1"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"]:not([data-bw-active="1"]) [data-bw-wochentag-btn="1"]{color:' + WOCHENTAG_OFF_TEXT + '!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"] [data-bw-wochentag-btn="1"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"] [data-bw-wochentag-btn="1"]{color:#fff!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"] [data-bw-wochentag-btn="1"],.m.adapter-smart-watering [data-bw-wochentag-wrap="1"][data-bw-active="1"][data-bw-wochentag-tone="ft"] [data-bw-wochentag-btn="1"]{color:#000!important}',
            '.adapter-smart-watering [data-bw-wochentag-wrap="1"].bw-btn-pressed,.m.adapter-smart-watering [data-bw-wochentag-wrap="1"].bw-btn-pressed{transform:scale(0.92)!important}',
            '.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-btn="1"][data-bw-wochentag="WeFeiertag"],.m.adapter-smart-watering [data-bw-wochentag-picker="1"] [data-bw-wochentag-btn="1"][data-bw-wochentag="WeFeiertag"]{font-size:15px!important;letter-spacing:-0.5px!important}',
            '.adapter-smart-watering [data-bw-astro-panel="1"],.m.adapter-smart-watering [data-bw-astro-panel="1"]{display:inline-flex!important;align-items:center!important;gap:6px!important;flex-wrap:nowrap!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;vertical-align:middle!important}',
            '.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-summary="1"],.m.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-summary="1"]{flex:1 1 auto!important;min-width:0!important;max-width:100%!important;height:' + BTN_SIZE + 'px!important;padding:0 10px!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:#f5f5f5!important;background-color:#f5f5f5!important;font-size:' + BW_ASTRO_SUMMARY_FS_MAX + 'px!important;font-weight:600!important;color:#000!important;text-align:left!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:clip!important;cursor:default!important;box-sizing:border-box!important;pointer-events:none!important;user-select:none!important;box-shadow:none!important;opacity:1!important}',
            '.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"],.m.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"]{flex:0 0 ' + BTN_SIZE + 'px!important;width:' + BTN_SIZE + 'px!important;min-width:' + BTN_SIZE + 'px!important;max-width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:#fff!important;font-size:0!important;line-height:0!important;color:transparent!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;cursor:pointer!important;box-sizing:border-box!important;pointer-events:auto!important;overflow:hidden!important}',
            '.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"] img.bw-tab2-astro-settings-icon,.m.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"] img.bw-tab2-astro-settings-icon,.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"] img,.m.adapter-smart-watering [data-bw-astro-panel="1"] [data-bw-astro-settings-btn="1"] img{width:' + ERASER_ICON_SIZE + 'px!important;height:' + ERASER_ICON_SIZE + 'px!important;max-width:' + ERASER_ICON_SIZE + 'px!important;max-height:' + ERASER_ICON_SIZE + 'px!important;display:block!important;object-fit:contain!important;pointer-events:auto!important;cursor:pointer!important;opacity:.92!important}',
            '.adapter-smart-watering [data-bw-astro-idle="1"],.m.adapter-smart-watering [data-bw-astro-idle="1"]{display:inline!important;font-size:14px!important;font-weight:600!important;color:#9e9e9e!important;line-height:' + BTN_SIZE + 'px!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-name-pencil="1"] img.bw-eraser-icon,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-name-pencil="1"] img.bw-eraser-icon,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) [data-bw-name-pencil="1"] img.bw-eraser-icon{filter:brightness(0) saturate(100%) invert(29%) sepia(98%) saturate(1752%) hue-rotate(201deg) brightness(97%) contrast(91%)!important;opacity:1!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"],.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"],.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"] .MuiTypography-root,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"] .MuiTypography-root,.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"] span,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) .MuiTableHead-root .MuiTableRow-root>.MuiTableCell-root[data-bw-name-head="1"] span{font-weight:700!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] input:not([data-bw-cloned-name="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] input:not([data-bw-cloned-name="1"]),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] textarea:not([data-bw-cloned-name="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] textarea:not([data-bw-cloned-name="1"]),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] .MuiInputBase-input:not([data-bw-cloned-name="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-cell="1"] .MuiInputBase-input:not([data-bw-cloned-name="1"]),.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-input="1"]:not([data-bw-cloned-name="1"]),.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]):not([data-bw-pump-table="1"]) [data-bw-name-input="1"]:not([data-bw-cloned-name="1"]){font-weight:700!important;color:inherit!important;-webkit-text-fill-color:currentColor!important;opacity:1!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"]>.MuiTableCell-root:not([data-bw-active-cell="1"])>*,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"]>.MuiTableCell-root:not([data-bw-active-cell="1"])>*,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"]>.MuiTableCell-root:not([data-bw-active-cell="1"])>*{opacity:.42!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::before,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::before,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::before{color:#c5c9d1!important;opacity:1!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::after,.m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::after,.MuiTable-root[data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row-inactive="1"][data-bw-row="first"]>.MuiTableCell-root:first-child::after{opacity:.42!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child{font-size:' + BW_TAB1_INPUT_FS + '!important;line-height:1.2!important;color:inherit!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::before,.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child::after{content:none!important;display:none!important;background:none!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child *{display:revert!important;visibility:visible!important;height:auto!important;max-height:none!important;overflow:visible!important;opacity:1!important;pointer-events:auto!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child input,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child input,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child input,.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child .MuiInputBase-input,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child .MuiInputBase-input,.MuiTable-root[data-bw-pump-table="1"][data-bw-events-table="1"]:not([data-bw-tab2-events-table="1"]) .MuiTableBody-root .MuiTableRow-root[data-bw-row="first"]>.MuiTableCell-root:first-child .MuiInputBase-input{color:inherit!important;font-size:' + BW_TAB1_INPUT_FS + '!important;font-weight:700!important;text-align:center!important;pointer-events:none!important;background:transparent!important;-webkit-text-fill-color:currentColor!important}',
            '.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"] input[data-bw-oid-hint="1"]::placeholder,.m.adapter-smart-watering .MuiTable-root[data-bw-pump-table="1"] input[data-bw-oid-hint="1"]::placeholder,.MuiTable-root[data-bw-pump-table="1"] input[data-bw-oid-hint="1"]::placeholder,.MuiTable-root[data-bw-pump-table="1"] input[data-bw-oid-hint="1"]::-webkit-input-placeholder{color:#9e9e9e!important;-webkit-text-fill-color:#9e9e9e!important;font-style:italic!important;opacity:1!important}',
            '[data-bw-nachrichten-lines="1"]{display:flex!important;flex-direction:column!important;width:100%!important;margin:0!important;padding:0!important}',
            '[data-bw-nachrichten-line="1"]{display:flex!important;align-items:center!important;gap:12px!important;width:100%!important;min-height:40px!important;padding:2px 0!important;border-bottom:1px solid #eeeeee!important;flex-wrap:nowrap!important}',
            '[data-bw-nachrichten-line="1"] .MuiGrid-item,[data-bw-nachrichten-line="1"] .MuiGrid2-root{display:flex!important;align-items:center!important;flex:0 1 auto!important;max-width:none!important;width:auto!important;padding:0!important;margin:0!important;min-height:0!important}',
            '[data-bw-nachrichten-line="1"] .MuiFormControl-root{display:flex!important;flex-direction:row!important;align-items:center!important;margin:0!important;padding:0!important;min-height:0!important;width:260px!important;max-width:280px!important;flex:0 0 auto!important}',
            '[data-bw-nachrichten-line="1"] .MuiFormControlLabel-root{margin:0!important}',
            '[data-bw-nachrichten-line="1"] .MuiFormControlLabel-label{min-width:92px!important}',
            '[data-bw-nachrichten-line="1"] .MuiInputLabel-root{display:none!important}',
            '[data-bw-nachrichten-line="1"] .MuiFormLabel-root{display:none!important}',
            '[data-bw-nachrichten-line="1"] .MuiInputAdornment-root,[data-bw-nachrichten-line="1"] .MuiIconButton-root{display:none!important}',
            '[data-bw-nachrichten-cap="1"]{font-size:13px!important;color:#616161!important;white-space:nowrap!important;margin:0 4px 0 8px!important}',
            '[data-bw-nachrichten-toggle="1"][data-bw-active="1"]{background:#2e7d32!important;background-color:#2e7d32!important}',
            '[data-bw-nachrichten-instance="1"]{min-width:220px!important;height:36px!important;border:1px solid #bdbdbd!important;border-radius:4px!important;padding:0 8px!important;background:#fff!important;color:#212121!important;font-size:14px!important}',
            '[data-bw-nachrichten="1"] [data-bw-nachrichten-row="1"]{display:flex!important;align-items:center!important;gap:12px!important;min-height:48px!important;padding-top:4px!important;padding-bottom:4px!important}',
            '[data-bw-nachrichten="1"] [data-bw-nachrichten-row="1"] .MuiFormControlLabel-label{font-weight:700!important;font-size:16px!important}',
            '[data-bw-nachrichten="1"] [data-bw-nachrichten-test="1"]{height:32px!important;min-width:72px!important;margin-left:8px!important;padding:0 12px!important;border:none!important;border-radius:16px!important;background:#1976d2!important;color:#fff!important;font-weight:700!important;cursor:pointer!important}',
            '[data-bw-nachrichten-config="1"]{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:' + BTN_SIZE + 'px!important;height:' + BTN_SIZE + 'px!important;margin-left:auto!important;padding:0!important;border:' + BTN_BORDER + '!important;border-radius:' + BTN_RADIUS + 'px!important;background:' + BTN_FACE + '!important;cursor:pointer!important;flex:0 0 auto!important}',
            '[data-bw-nachrichten-config="1"]:hover{background:' + BTN_FACE_HOVER + '!important;border:' + BTN_BORDER_HOVER + '!important}',
            '[data-bw-nachrichten-config="1"] img{width:' + ICON_SIZE + 'px!important;height:' + ICON_SIZE + 'px!important;display:block!important;pointer-events:none!important}',
            '[data-bw-nachrichten-panel="1"]{display:block!important;width:100%!important;box-sizing:border-box!important;margin:0 0 6px!important;padding:8px 12px 10px!important;background:#d8f3dc!important;border-top:2px solid #b7e4c7!important;border-bottom:2px solid #b7e4c7!important}',
            '[data-bw-nachrichten-panel="1"][hidden]{display:none!important}',
            '[data-bw-nachrichten-panel="1"] .bw-vip-fields{display:flex!important;flex-wrap:wrap!important;gap:10px 18px!important;align-items:flex-end!important}',
            '[data-bw-nachrichten-panel="1"] .bw-vip-field{display:flex!important;flex-direction:column!important;gap:4px!important;min-width:180px!important}',
            '[data-bw-nachrichten-panel="1"] .bw-vip-input,[data-bw-nachrichten-panel="1"] select.bw-vip-input,[data-bw-nachrichten-panel="1"] textarea.bw-vip-input{padding:7px 10px!important;font-size:14px!important;border:1px solid #cfd8dc!important;border-radius:6px!important;background:#fff!important;color:#212121!important;width:220px!important;max-width:100%!important;box-sizing:border-box!important}',
            '[data-bw-nachrichten-panel="1"] textarea.bw-vip-input{width:100%!important;min-height:68px!important;resize:vertical!important}',
            '[data-bw-nachrichten-panel="1"] .bw-vip-checks{display:flex!important;flex-wrap:wrap!important;gap:8px 22px!important;margin-top:8px!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-field-service][hidden]{display:none!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-nachrichten-optional="1"]{flex:1 1 100%!important;margin:8px 0 0!important;font-size:13px!important;font-weight:700!important;color:#1b4332!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-nachrichten-stil-scope="1"]{flex:1 1 100%!important;min-width:100%!important}',
            '[data-bw-nachrichten-panel="1"] .bw-stil-zeile{display:flex!important;align-items:center!important;gap:12px!important;flex-wrap:wrap!important}',
            '[data-bw-nachrichten-panel="1"] .bw-stil-zeile select.bw-vip-input{width:220px!important;flex:0 0 auto!important}',
            '[data-bw-nachrichten-panel="1"] .bw-stil-umfang{font-size:13px!important;font-weight:400!important;color:#1b4332!important;flex:1 1 220px!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-eigene-punkte="1"]{flex:1 1 100%!important;width:100%!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-eigene-punkte="1"][data-bw-eigene-offen="0"]{display:none!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-nachrichten-frei="1"]{flex:1 1 100%!important;min-width:100%!important;margin-top:8px!important}',
            '[data-bw-nachrichten-panel="1"] [data-bw-nachrichten-frei="1"][data-bw-frei-offen="0"]{display:none!important}',
            '[data-bw-nachrichten-panel="1"] .bw-vip-actions{display:flex!important;justify-content:flex-end!important;width:100%!important;margin-top:12px!important}',
            '.bw-ventil-inline-panel [data-bw-pump-live="1"] .bw-vip-live-val,[data-bw-nachrichten-panel="1"] .bw-vip-live-val{white-space:normal!important}',
            '[data-bw-nachrichten="1"] [data-bw-nachrichten-status="1"]{margin:10px 0 0!important;padding:8px 12px!important;border-radius:8px!important;background:#f4f8f6!important;color:#1b4332!important;white-space:pre-wrap!important;font-size:14px!important;line-height:1.35!important}',
            '[data-bw-nachrichten="1"] .MuiInput-underline:before{border-bottom-color:#9e9e9e!important}',
            'div[data-bw-wartung-tables="1"]{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:18px!important;align-items:flex-start!important;width:100%!important;margin-top:8px!important}',
            'div[data-bw-wartung-tables="1"] [data-bw-wartung-col="1"]{flex:1 1 0!important;width:50%!important;max-width:50%!important;min-width:0!important}',
            '[data-bw-wartung-title="1"]{background:#1976d2!important;color:#fff!important;font-weight:700!important;font-size:16px!important;padding:6px 12px!important;margin:0 0 8px!important}',
            '[data-bw-wartung-table="1"]{width:100%!important;border-collapse:collapse!important;color:#212121!important;background:#fff!important}',
            '[data-bw-wartung-table="1"] th{text-align:left!important;font-weight:500!important;color:#757575!important;font-size:13px!important;padding:8px 10px!important;border-bottom:1px solid #e0e0e0!important}',
            '[data-bw-wartung-table="1"] td{padding:8px 10px!important;border-bottom:1px solid #eeeeee!important;color:#212121!important;font-size:15px!important;background:#fff!important}',
            '[data-bw-wartung-toggle="1"][data-bw-active="1"]{background:#2e7d32!important;background-color:#2e7d32!important}',
            '[data-bw-wartung-toggle="1"] .bw-active-knob{position:absolute!important;top:' + BW_SWITCH_PAD + 'px!important;left:' + BW_SWITCH_PAD + 'px!important;right:auto!important;width:' + BW_SWITCH_KNOB + 'px!important;height:' + BW_SWITCH_KNOB + 'px!important}',
            '[data-bw-wartung-toggle="1"][data-bw-active="1"] .bw-active-knob{left:auto!important;right:' + BW_SWITCH_PAD + 'px!important}',
            '[data-bw-wartung-state="1"]{display:inline-block!important;min-width:32px!important;margin-left:8px!important;font-size:13px!important;font-weight:700!important;color:#757575!important}',
            '[data-bw-wartung-state="1"][data-bw-on="1"]{color:#2e7d32!important}'
        ].join('\n');
        CSS += `
/* Responsive overrides: keep the complete configuration usable at ioBroker xs/sm/md/lg widths. */
.adapter-smart-watering, .m.adapter-smart-watering,
.adapter-smart-watering *, .m.adapter-smart-watering * { box-sizing:border-box!important; }
.adapter-smart-watering input, .adapter-smart-watering textarea, .adapter-smart-watering select,
.m.adapter-smart-watering input, .m.adapter-smart-watering textarea, .m.adapter-smart-watering select {
    min-width:0!important; max-width:100%!important;
}
.adapter-smart-watering .MuiGrid-item, .m.adapter-smart-watering .MuiGrid-item,
.adapter-smart-watering .MuiTableContainer-root, .m.adapter-smart-watering .MuiTableContainer-root {
    min-width:0!important; max-width:100%!important;
}
#bw-zeit-analog-backdrop, #bw-astro-settings-backdrop, [data-bw-feiertag-backdrop] {
    max-width:100vw!important; overflow:auto!important;
}
#bw-zeit-analog-backdrop > *, #bw-astro-settings-backdrop > *, [data-bw-feiertag-backdrop] > * {
    max-width:calc(100vw - 24px)!important; max-height:calc(100dvh - 24px)!important; overflow:auto!important;
}
@media (max-width: 1200px) {
    .bw-ventil-inline-panel .bw-pump-szenario .bw-pump-paar,
    .bw-ventil-inline-panel .bw-pump-szenario .bw-pump-paar.bw-pump-paar-gleich,
    .bw-ventil-inline-panel .bw-tank-gruppen { grid-template-columns:minmax(0,1fr)!important; }
    .bw-ventil-inline-panel .bw-vip-top-row-inline-3 { grid-template-columns:repeat(2,minmax(0,1fr))!important; }
    .bw-ventil-inline-panel .bw-vip-top-row-inline-3 > * { grid-column:auto!important; grid-row:auto!important; }
    .bw-ventil-inline-panel .bw-vip-object-cols { grid-template-columns:repeat(2,minmax(0,1fr))!important; }
    .bw-ventil-inline-panel .bw-vip-trocken-stack,
    .adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack,
    .m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack {
        grid-template-columns:repeat(2,minmax(0,1fr))!important;
    }
    .bw-ventil-inline-panel .bw-vip-trocken-stack > * { grid-column:auto!important; grid-row:auto!important; }
}
@media (max-width: 900px) {
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"],
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] { display:block!important; width:100%!important; }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableHead-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableHead-root { display:none!important; }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root { display:block!important; width:100%!important; }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row],
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] {
        display:grid!important; grid-template-columns:repeat(2,minmax(0,1fr))!important; gap:8px 12px!important;
        width:100%!important; margin:0 0 12px!important; padding:12px!important;
        border:1px solid #d7e3d8!important; border-radius:8px!important; background:#fff!important;
    }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root {
        display:flex!important; flex-direction:column!important; align-items:stretch!important; justify-content:center!important;
        width:auto!important; min-width:0!important; max-width:none!important; height:auto!important;
        padding:0!important; border:0!important; white-space:normal!important; overflow:visible!important;
    }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root:last-child,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root:last-child {
        grid-column:1 / -1!important; display:grid!important; grid-template-columns:repeat(4,44px)!important;
        grid-template-rows:44px!important; justify-content:start!important; gap:8px!important;
    }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-show="1"],
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] [data-bw-show="1"],
    .adapter-smart-watering [data-bw-edit-btn="1"], .m.adapter-smart-watering [data-bw-edit-btn="1"] {
        width:44px!important; height:44px!important; min-height:44px!important;
    }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiFormControl-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiFormControl-root,
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiInputBase-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiInputBase-root {
        width:100%!important; min-width:0!important; max-width:100%!important; margin:0!important;
    }
    .adapter-smart-watering [data-bw-wochentag-wrap="1"], .m.adapter-smart-watering [data-bw-wochentag-wrap="1"],
    .adapter-smart-watering [data-bw-astro-panel="1"], .m.adapter-smart-watering [data-bw-astro-panel="1"] {
        flex-wrap:wrap!important; width:100%!important; height:auto!important;
    }
    .adapter-smart-watering [data-bw-wochentag-picker="1"], .m.adapter-smart-watering [data-bw-wochentag-picker="1"] {
        display:grid!important; grid-template-columns:repeat(4,44px)!important; gap:6px!important;
    }
    .adapter-smart-watering [data-bw-wochentag-btn="1"], .m.adapter-smart-watering [data-bw-wochentag-btn="1"] {
        width:44px!important; height:44px!important; min-width:44px!important; min-height:44px!important;
    }
    .bw-ventil-inline-panel-row, tr[data-bw-inline-panel="1"] { display:block!important; width:100%!important; }
    .bw-ventil-inline-panel-row > td, tr[data-bw-inline-panel="1"] > .MuiTableCell-root { display:block!important; width:100%!important; }
    .bw-ventil-inline-panel .bw-vip-top-row,
    .bw-ventil-inline-panel .bw-vip-top-row-inline-3,
    .bw-ventil-inline-panel .bw-vip-object-cols,
    .bw-ventil-inline-panel .bw-vip-threshold-cols,
    .bw-ventil-inline-panel .bw-vip-sensor-grid,
    .bw-ventil-inline-panel .bw-vip-subgrid,
    .bw-ventil-inline-panel .bw-vip-grid-2,
    .bw-ventil-inline-panel .bw-pump-szenario .bw-pump-timer-paar,
    .bw-ventil-inline-panel .bw-tank-gruppen .bw-tank-pegel { grid-template-columns:minmax(0,1fr)!important; }
    .bw-ventil-inline-panel .bw-vip-inline-with-live { flex-direction:column!important; }
    .bw-ventil-inline-panel .bw-vip-live-aside {
        flex:0 0 auto!important; width:100%!important; min-width:0!important; max-width:100%!important;
    }
    .bw-ventil-inline-panel .bw-vip-object-cols > *, .bw-ventil-inline-panel .bw-vip-inline-col,
    .bw-ventil-inline-panel .bw-vip-inline-col-water { width:100%!important; max-width:100%!important; }
    .bw-ventil-inline-panel .bw-vip-field-pair { max-width:100%!important; }
    .bw-ventil-inline-panel .bw-vip-input, .m.adapter-smart-watering .bw-vip-input { max-width:100%!important; }
    [data-bw-nachrichten-line="1"], [data-bw-nachrichten="1"] [data-bw-nachrichten-row="1"] { flex-wrap:wrap!important; }
    [data-bw-nachrichten-line="1"] .MuiFormControl-root { width:100%!important; max-width:100%!important; }
    [data-bw-nachrichten-instance="1"] { min-width:0!important; width:100%!important; }
    [data-bw-nachrichten-panel="1"] .bw-vip-field { min-width:0!important; width:100%!important; }
    [data-bw-nachrichten-panel="1"] .bw-vip-input { width:100%!important; }
    div[data-bw-wartung-tables="1"] { flex-direction:column!important; }
    div[data-bw-wartung-tables="1"] [data-bw-wartung-col="1"] { width:100%!important; max-width:100%!important; }
}
@media (max-width: 600px) {
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row],
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] {
        grid-template-columns:minmax(0,1fr)!important; padding:10px!important;
    }
    .adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root,
    .m.adapter-smart-watering .MuiTable-root[data-bw-events-table="1"] .MuiTableBody-root > .MuiTableRow-root[data-bw-row] > .MuiTableCell-root {
        grid-column:1 / -1!important;
    }
    .bw-ventil-inline-panel .bw-vip-group, .m.adapter-smart-watering .bw-vip-group { padding:10px!important; }
    .bw-ventil-inline-panel .bw-vip-trocken-stack,
    .adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack,
    .m.adapter-smart-watering .bw-ventil-inline-panel .bw-vip-trocken-stack { grid-template-columns:minmax(0,1fr)!important; }
    .bw-ventil-inline-panel .bw-vip-spuel-stack > .bw-vip-field { min-width:0!important; width:100%!important; }
    .MuiTabs-root[style*="gras-hintergrund"] .MuiTab-root { padding:2px 10px 1px!important; }
}
`;
        var el = doc.getElementById(STYLE_ID);
        if (!el) {
            el = doc.createElement('style');
            el.id = STYLE_ID;
        }
        el.textContent = CSS;
        doc.head.appendChild(el);
    }

