    function tab1EditSchwelleFace(el) {
        if (!el || el.getAttribute('data-bw-edit-btn') !== '1') {
            return null;
        }
        var row = el.closest('.MuiTableRow-root, tr');
        if (!row) {
            return null;
        }
        var table = row.closest('.MuiTable-root');
        if (!isTab1VentilTable(table)) {
            return null;
        }
        var farbe = row.getAttribute('data-bw-schwelle-farbe');
        if (farbe === 'gruen') {
            return { face: '#2e7d32', pressed: '#1b5e20', border: '1px solid #1b5e20' };
        }
        if (farbe === 'rot') {
            return { face: '#c62828', pressed: '#8e1c1c', border: '1px solid #8e1c1c' };
        }
        return null;
    }

    function applyPressableVisual(el, mode) {
        if (!el) {
            return;
        }
        var palette = getPressablePalette(el, mode);
        el.style.setProperty('background', palette.face, 'important');
        el.style.setProperty('background-color', palette.face, 'important');
        el.style.setProperty('box-shadow', palette.shadow, 'important');
        el.style.setProperty('border', palette.border, 'important');
        if (mode === 'pressed') {
            el.style.setProperty('transform', isActiveToggle(el) ? 'scale(0.96)' : 'scale(0.92)', 'important');
        } else {
            el.style.removeProperty('transform');
        }
    }

    function syncPressableVisual(el) {
        if (!el) {
            return;
        }
        if (el.classList.contains('bw-btn-pressed')) {
            applyPressableVisual(el, 'pressed');
        } else if (el.matches(':hover')) {
            applyPressableVisual(el, 'hover');
        } else {
            applyPressableVisual(el, 'normal');
        }
    }

    function ensurePressable3D(el) {
        if (!el) {
            return;
        }
        el.classList.add('bw-action-wrap');
        el.style.setProperty('border-radius', BTN_RADIUS + 'px', 'important');
        el.style.setProperty('transition', 'transform .08s ease, background-color .12s ease, border-color .12s ease', 'important');
        el.style.setProperty('overflow', 'visible', 'important');
        syncPressableVisual(el);
        wireActionPressAnimation(el);
    }

    function styleActionWrap(wrap) {
        ensurePressable3D(wrap);
    }

    function styleActionButton(btn, innerOnly) {
        if (!btn) {
            return;
        }
        btn.classList.add('bw-action-btn');
        if (innerOnly) {
            btn.classList.add('bw-action-inner');
        }
        btn.style.setProperty('width', BTN_SIZE + 'px', 'important');
        btn.style.setProperty('height', BTN_SIZE + 'px', 'important');
        btn.style.setProperty('min-width', BTN_SIZE + 'px', 'important');
        btn.style.setProperty('border-radius', innerOnly ? '0' : BTN_RADIUS + 'px', 'important');
        btn.style.setProperty('padding', '0', 'important');
        btn.style.setProperty('margin', '0', 'important');
        btn.style.setProperty('overflow', 'visible', 'important');
        btn.style.setProperty('display', 'inline-flex', 'important');
        btn.style.setProperty('align-items', 'center', 'important');
        btn.style.setProperty('justify-content', 'center', 'important');
        btn.style.setProperty('border', 'none', 'important');
        btn.style.setProperty('color', '#000', 'important');
        if (innerOnly) {
            btn.style.setProperty('background', 'transparent', 'important');
            btn.style.setProperty('background-color', 'transparent', 'important');
            btn.style.setProperty('background-image', 'none', 'important');
            btn.style.setProperty('box-shadow', 'none', 'important');
        }
        btn.querySelectorAll('svg').forEach(function (svg) {
            svg.style.setProperty('width', ICON_SIZE + 'px', 'important');
            svg.style.setProperty('height', ICON_SIZE + 'px', 'important');
            svg.style.setProperty('font-size', ICON_SIZE + 'px', 'important');
            svg.style.setProperty('color', '#000', 'important');
            svg.style.setProperty('fill', '#000', 'important');
            svg.querySelectorAll('path').forEach(function (path) {
                path.setAttribute('fill', '#000000');
                path.style.setProperty('fill', '#000000', 'important');
                path.style.setProperty('stroke', '#000000', 'important');
                path.style.setProperty('stroke-width', '1.2px', 'important');
            });
        });
        btn.querySelectorAll('img.bw-action-icon, img.bw-edit-icon').forEach(function (img) {
            img.style.setProperty('width', ICON_SIZE + 'px', 'important');
            img.style.setProperty('height', ICON_SIZE + 'px', 'important');
            img.style.setProperty('display', 'block', 'important');
            img.style.setProperty('object-fit', 'contain', 'important');
            img.style.setProperty('pointer-events', 'none', 'important');
        });
    }

    function applyActionRoleIcon(target, role, muted) {
        if (!target || !role) {
            return;
        }
        var src = ACTION_ICON_SRCS[role];
        if (!src) {
            return;
        }
        var btn = target.matches && target.matches('.MuiIconButton-root, button')
            ? target
            : buttonFromWrap(target);
        if (!btn) {
            btn = target;
        }
        btn.querySelectorAll('svg, .MuiSvgIcon-root').forEach(function (svg) {
            svg.remove();
        });
        btn.querySelectorAll('.iob-ani-trash').forEach(function (el) {
            el.style.setProperty('position', 'absolute', 'important');
            el.style.setProperty('width', '0', 'important');
            el.style.setProperty('height', '0', 'important');
            el.style.setProperty('margin', '0', 'important');
            el.style.setProperty('overflow', 'hidden', 'important');
            el.style.setProperty('opacity', '0', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
        });
        var img = btn.querySelector('img.bw-action-icon');
        if (!img) {
            btn.querySelectorAll('img.bw-edit-icon').forEach(function (old) {
                old.remove();
            });
            img = btn.ownerDocument.createElement('img');
            img.className = 'bw-action-icon';
            img.alt = '';
            btn.appendChild(img);
        }
        img.src = src;
        img.style.setProperty('width', ICON_SIZE + 'px', 'important');
        img.style.setProperty('height', ICON_SIZE + 'px', 'important');
        img.style.setProperty('display', 'block', 'important');
        img.style.setProperty('object-fit', 'contain', 'important');
        img.style.setProperty('pointer-events', 'none', 'important');
        if (muted) {
            img.style.setProperty('opacity', '0.38', 'important');
        } else {
            img.style.removeProperty('opacity');
        }
    }

    function setEditIcon(btn) {
        if (!btn) {
            return;
        }
        applyActionRoleIcon(btn, 'edit', false);
    }

    function isTextClearButton(btn) {
        if (!btn) {
            return false;
        }
        if (btn.getAttribute('data-bw-zeit-clock-btn') === '1') {
            return false;
        }
        if (btn.getAttribute('data-bw-dots-inner') === '1' || btn.closest('[data-bw-dots-wrap="1"]')) {
            return false;
        }
        if (btn.closest('.MuiTableCell-root:last-child, td:last-child')) {
            return false;
        }
        var cell = btn.closest('.MuiTableCell-root, td');
        if (!cell || !cell.querySelector('input, .MuiInputBase-root, .MuiTextField-root')) {
            return false;
        }
        var label = (btn.textContent || '').trim();
        if (btn.querySelector('[data-testid="MoreHorizIcon"]') || label === '...' || label === '\u2026') {
            return false;
        }
        if (btn.closest('.MuiInputAdornment-root')) {
            return true;
        }
        if (btn.querySelector('[data-testid="ClearIcon"], [data-testid="CloseIcon"], [data-testid="CancelIcon"]')) {
            return true;
        }
        if (label === '\u00d7' || label === '\u2715' || label === 'X' || label === 'x') {
            return true;
        }
        var aria = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (aria.indexOf('clear') >= 0 || aria.indexOf('l\u00f6sch') >= 0 || aria.indexOf('delete') >= 0 || aria.indexOf('empty') >= 0) {
            return true;
        }
        if ((btn.classList.contains('MuiIconButton-root') || btn.classList.contains('MuiButton-root')) &&
            btn.closest('.MuiInput-root, .MuiInputBase-root, .MuiTextField-root, .MuiFormControl-root')) {
            return true;
        }
        return false;
    }

    function isNameColumnClearButton(btn) {
        var cell = btn.closest('.MuiTableCell-root, td');
        var row = btn.closest('.MuiTableRow-root, tr');
        if (!cell || !row) {
            return false;
        }
        var table = row.closest('.MuiTable-root[data-bw-events-table="1"]');
        if (!table) {
            return false;
        }
        if (isTab2VentilTable(table)) {
            var zeitCell = getCellByHeader(row, table, ['Zeit', 'time', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (zeitCell === cell) {
                return false;
            }
        }
        return getNameCell(row, table) === cell;
    }

    function setTab2ZeitClockPickerIcon(btn) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-zeit-clock-btn', '1');
        btn.removeAttribute('data-bw-name-pencil');
        btn.removeAttribute('data-bw-clear-eraser');
        btn.classList.add('bw-eraser-flat');
        btn.style.setProperty('font-size', '0', 'important');
        btn.style.setProperty('line-height', '0', 'important');
        btn.querySelectorAll('.MuiSvgIcon-root, svg').forEach(function (svg) {
            svg.style.setProperty('display', 'none', 'important');
            svg.style.setProperty('visibility', 'hidden', 'important');
        });
        var img = btn.querySelector('img.bw-tab2-zeit-clock-icon');
        if (!img) {
            btn.textContent = '';
            img = btn.ownerDocument.createElement('img');
            img.className = 'bw-tab2-zeit-clock-icon';
            btn.appendChild(img);
        }
        img.src = TAB2_CLOCK_LINES_ICON_SRC;
        img.alt = 'Digitale Zeitauswahl';
        img.setAttribute('width', String(ERASER_ICON_SIZE));
        img.setAttribute('height', String(ERASER_ICON_SIZE));
        img.style.setProperty('width', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('height', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('max-width', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('max-height', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('display', 'block', 'important');
        img.style.setProperty('object-fit', 'contain', 'important');
        img.style.setProperty('pointer-events', 'auto', 'important');
        img.style.setProperty('cursor', 'pointer', 'important');
        img.style.setProperty('opacity', '0.92', 'important');
    }

    function prepareTab2AstroSummaryButton(btn) {
        if (!btn) {
            return;
        }
        if (btn.tagName !== 'BUTTON') {
            return;
        }
        btn.type = 'button';
        btn.setAttribute('data-bw-astro-summary', '1');
        btn.setAttribute('disabled', 'disabled');
        btn.setAttribute('aria-disabled', 'true');
        btn.setAttribute('tabindex', '-1');
        btn.style.setProperty('cursor', 'default', 'important');
        btn.style.setProperty('pointer-events', 'none', 'important');
        btn.style.setProperty('color', '#000', 'important');
    }

    function fitTab2AstroSummaryFontSize(btn) {
        if (!btn) {
            return;
        }
        var doc = btn.ownerDocument;
        var win = doc && doc.defaultView;
        if (!win) {
            return;
        }
        function measure() {
            var fs = BW_ASTRO_SUMMARY_FS_MAX;
            btn.style.setProperty('font-size', fs + 'px', 'important');
            btn.style.setProperty('color', '#000', 'important');
            if (btn.clientWidth <= 0) {
                return;
            }
            while (fs > BW_ASTRO_SUMMARY_FS_MIN && btn.scrollWidth > btn.clientWidth) {
                fs -= 1;
                btn.style.setProperty('font-size', fs + 'px', 'important');
            }
        }
        measure();
        if (btn.clientWidth <= 0) {
            win.requestAnimationFrame(function () {
                measure();
            });
        }
    }

    function fitAllTab2AstroSummaryFonts(doc) {
        if (!doc || !doc.querySelectorAll) {
            return;
        }
        doc.querySelectorAll('[data-bw-astro-summary="1"]').forEach(function (summary) {
            fitTab2AstroSummaryFontSize(summary);
        });
    }

    function ensureTab2AstroSummaryResize(doc) {
        if (!doc || !doc.body || doc.body.getAttribute('data-bw-astro-summary-resize') === '1') {
            return;
        }
        doc.body.setAttribute('data-bw-astro-summary-resize', '1');
        var win = doc.defaultView || window;
        if (!win || !win.addEventListener) {
            return;
        }
        win.addEventListener('resize', function () {
            fitAllTab2AstroSummaryFonts(doc);
        }, true);
    }

    function setTab2AstroSettingsIcon(btn) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-astro-settings-btn', '1');
        btn.style.setProperty('font-size', '0', 'important');
        btn.style.setProperty('line-height', '0', 'important');
        btn.style.setProperty('color', 'transparent', 'important');
        var img = btn.querySelector('img.bw-tab2-astro-settings-icon');
        if (!img) {
            btn.textContent = '';
            img = btn.ownerDocument.createElement('img');
            img.className = 'bw-tab2-astro-settings-icon';
            btn.appendChild(img);
        }
        img.src = TAB2_CLOCK_LINES_ICON_SRC;
        img.alt = 'Astro-Einstellungen';
        img.setAttribute('width', String(ERASER_ICON_SIZE));
        img.setAttribute('height', String(ERASER_ICON_SIZE));
        img.style.setProperty('width', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('height', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('max-width', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('max-height', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('display', 'block', 'important');
        img.style.setProperty('object-fit', 'contain', 'important');
        img.style.setProperty('pointer-events', 'auto', 'important');
        img.style.setProperty('cursor', 'pointer', 'important');
        img.style.setProperty('opacity', '0.92', 'important');
    }

    function resolveTab2ZeitClockClick(target) {
        if (!target || !target.closest) {
            return null;
        }
        var btn = target.closest('[data-bw-zeit-clock-btn="1"]');
        if (!btn) {
            var img = target.closest('img.bw-tab2-zeit-clock-icon');
            if (img) {
                btn = img.closest('[data-bw-zeit-clock-btn="1"]');
            }
        }
        if (!btn) {
            return null;
        }
        var cell = btn.closest('[data-bw-zeit-cell="1"]');
        var row = btn.closest('.MuiTableRow-root, tr');
        var table = btn.closest('.MuiTable-root[data-bw-tab2-events-table="1"]');
        if (!cell || !row || !table || !isDataRow(row)) {
            return null;
        }
        return { btn: btn, row: row, table: table };
    }

    function triggerTab2ZeitClockOpen(hit, e) {
        if (!hit) {
            return false;
        }
        if (e) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        }
        var idx = getVentilDataRows(hit.table).indexOf(hit.row);
        openTab2AnalogClockForRow(hit.row, hit.table, idx >= 0 ? idx : 0);
        return true;
    }

    function wireTab2ZeitClockPickerButton(btn, row, table) {
        if (!btn || !row || !table) {
            return;
        }
        if (btn._bwZeitClockHandler) {
            btn.removeEventListener('mousedown', btn._bwZeitClockHandler, true);
        }
        btn._bwZeitClockHandler = function (e) {
            triggerTab2ZeitClockOpen({ btn: btn, row: row, table: table }, e);
        };
        btn.addEventListener('mousedown', btn._bwZeitClockHandler, true);
        setTooltip(btn, 'Digitale Zeitauswahl öffnen', 'bottom');
    }

    function ensureTab2ZeitClockGlobalClick(doc) {
        if (!doc || !doc.body || doc.body.getAttribute('data-bw-tab2-zeit-clock-global') === '1') {
            return;
        }
        doc.body.setAttribute('data-bw-tab2-zeit-clock-global', '1');
        doc.body.addEventListener('mousedown', function (e) {
            triggerTab2ZeitClockOpen(resolveTab2ZeitClockClick(e.target), e);
        }, true);
    }

    function ensureTab2ZeitClockClickDelegation(table) {
        ensureTab2ZeitClockGlobalClick((table && table.ownerDocument) || parentDoc());
    }

    function removeTab2StandaloneClockButtons(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        table.querySelectorAll('[data-bw-zeit-cell="1"] [data-bw-zeit-clock-btn="1"]').forEach(function (btn) {
            if (!btn.closest('.MuiInputAdornment-root, [data-bw-zeit-clock-wrap="1"]')) {
                btn.remove();
            }
        });
    }

    function ensureTab2ZeitClockEndButton(row, table, rowIndex) {
        var cell = getCellByHeader(row, table, ['Zeit', 'time', 'Time', 'Nächste Zeitschalt', 'Next switch']);
        if (!cell) {
            return;
        }
        var inputRoot = cell.querySelector('.MuiInputBase-root');
        if (!inputRoot) {
            return;
        }
        var btn = cell.querySelector('[data-bw-zeit-clock-btn="1"]');
        if (!btn) {
            btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-zeit-clock-btn', '1');
            btn.setAttribute('aria-label', 'Digitale Zeitauswahl');
        }
        setTab2ZeitClockPickerIcon(btn);
        styleEraserFlatButton(btn);
        wireEraserPressAnimation(btn);
        wireTab2ZeitClockPickerButton(btn, row, table);

        var adornEnd = inputRoot.querySelector('.MuiInputAdornment-positionEnd');
        if (adornEnd) {
            adornEnd.setAttribute('data-bw-zeit-clock-wrap', '1');
            adornEnd.appendChild(btn);
            return;
        }
        var wrap = inputRoot.querySelector('[data-bw-zeit-clock-wrap="1"]');
        if (!wrap) {
            wrap = cell.ownerDocument.createElement('div');
            wrap.className = 'MuiInputAdornment-root MuiInputAdornment-positionEnd';
            wrap.setAttribute('data-bw-zeit-clock-wrap', '1');
            inputRoot.appendChild(wrap);
        }
        wrap.appendChild(btn);
    }

    function ensureTab2ZeitClockButtons(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        ensureTab2ZeitClockClickDelegation(table);
        removeTab2StandaloneClockButtons(table);
        getVentilDataRows(table).forEach(function (row, idx) {
            ensureTab2ZeitClockEndButton(row, table, idx);
        });
    }

    function setClearFieldIcon(btn, iconSrc, altText) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-clear-eraser', '1');
        btn.classList.add('bw-clear-eraser-btn');
        btn.style.setProperty('font-size', '0', 'important');
        btn.style.setProperty('line-height', '0', 'important');
        btn.style.setProperty('color', 'transparent', 'important');
        btn.querySelectorAll('.MuiSvgIcon-root, svg').forEach(function (svg) {
            svg.style.setProperty('display', 'none', 'important');
            svg.style.setProperty('visibility', 'hidden', 'important');
        });
        var img = btn.querySelector('img.bw-eraser-icon');
        if (!img) {
            btn.textContent = '';
            img = btn.ownerDocument.createElement('img');
            img.className = 'bw-eraser-icon';
            btn.appendChild(img);
        }
        img.alt = altText || 'Text l\u00f6schen';
        img.src = iconSrc;
        img.style.setProperty('width', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('height', ERASER_ICON_SIZE + 'px', 'important');
        img.style.setProperty('display', 'block', 'important');
        img.style.setProperty('object-fit', 'contain', 'important');
        img.style.setProperty('pointer-events', 'none', 'important');
    }

    function setEraserIcon(btn) {
        btn.removeAttribute('data-bw-zeit-clock-lines');
        setClearFieldIcon(btn, ERASER_ICON_SRC, 'Text l\u00f6schen');
        var img = btn.querySelector('img.bw-eraser-icon');
        if (img) {
            img.removeAttribute('data-bw-zeit-clock-lines');
        }
    }

    function setNamePencilIcon(btn) {
        btn.setAttribute('data-bw-name-pencil', '1');
        btn.removeAttribute('data-bw-zeit-clock-lines');
        setClearFieldIcon(btn, NAME_PENCIL_ICON_SRC, 'Name l\u00f6schen');
        var img = btn.querySelector('img.bw-eraser-icon');
        if (img) {
            img.removeAttribute('data-bw-zeit-clock-lines');
        }
    }

    function syncEraserFlatVisual(btn) {
        if (!btn) {
            return;
        }
        if (btn.classList.contains('bw-btn-pressed')) {
            btn.style.setProperty('transform', 'scale(0.88)', 'important');
            btn.style.setProperty('opacity', '0.72', 'important');
        } else {
            btn.style.removeProperty('transform');
            btn.style.setProperty('opacity', '1', 'important');
        }
    }

    function styleEraserFlatButton(btn) {
        if (!btn) {
            return;
        }
        btn.classList.add('bw-eraser-flat');
        btn.style.setProperty('width', ERASER_BTN_SIZE + 'px', 'important');
        btn.style.setProperty('height', ERASER_BTN_SIZE + 'px', 'important');
        btn.style.setProperty('min-width', ERASER_BTN_SIZE + 'px', 'important');
        btn.style.setProperty('max-width', ERASER_BTN_SIZE + 'px', 'important');
        btn.style.setProperty('min-height', ERASER_BTN_SIZE + 'px', 'important');
        btn.style.setProperty('padding', '0', 'important');
        btn.style.setProperty('margin', '0 0 0 4px', 'important');
        btn.style.setProperty('border', 'none', 'important');
        btn.style.setProperty('border-radius', '4px', 'important');
        btn.style.setProperty('background', 'transparent', 'important');
        btn.style.setProperty('background-color', 'transparent', 'important');
        btn.style.setProperty('box-shadow', 'none', 'important');
        btn.style.setProperty('display', 'inline-flex', 'important');
        btn.style.setProperty('align-items', 'center', 'important');
        btn.style.setProperty('justify-content', 'center', 'important');
        btn.style.setProperty('transition', 'transform .08s ease, opacity .08s ease', 'important');
        btn.style.setProperty('cursor', 'pointer', 'important');
        var parallelRow = btn.closest && btn.closest('tr[data-bw-parallel="1"]');
        if (btn.getAttribute('data-bw-name-pencil') === '1' && parallelRow) {
            btn.style.setProperty('display', 'none', 'important');
            btn.style.setProperty('width', '0', 'important');
            btn.style.setProperty('min-width', '0', 'important');
            btn.style.setProperty('max-width', '0', 'important');
            btn.style.setProperty('margin', '0', 'important');
            btn.style.setProperty('pointer-events', 'none', 'important');
        }
        syncEraserFlatVisual(btn);
    }

    function wireEraserPressAnimation(btn) {
        if (!btn || btn.getAttribute('data-bw-eraser-press-wired') === '1') {
            return;
        }
        btn.setAttribute('data-bw-eraser-press-wired', '1');
        function pressOn() {
            btn.classList.add('bw-btn-pressed');
            syncEraserFlatVisual(btn);
        }
        function pressOff() {
            btn.classList.remove('bw-btn-pressed');
            syncEraserFlatVisual(btn);
        }
        btn.addEventListener('mousedown', pressOn, true);
        btn.addEventListener('mouseup', pressOff, true);
        btn.addEventListener('mouseleave', pressOff);
        btn.addEventListener('touchstart', pressOn, { passive: true, capture: true });
        btn.addEventListener('touchend', pressOff, true);
        btn.addEventListener('touchcancel', pressOff, true);
    }

    function isTab2ZeitNoClearButton(btn) {
        if (!btn || btn.getAttribute('data-bw-zeit-clock-btn') === '1') {
            return false;
        }
        var cell = btn.closest('[data-bw-zeit-cell="1"]');
        return !!(cell && cell.getAttribute('data-bw-zeit-no-clear') === '1' && isTextClearButton(btn));
    }

    function hideTab2ZeitClearButton(btn) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-zeit-clear-hidden', '1');
        btn.style.setProperty('display', 'none', 'important');
        btn.style.setProperty('visibility', 'hidden', 'important');
        btn.style.setProperty('pointer-events', 'none', 'important');
        btn.style.setProperty('width', '0', 'important');
        btn.style.setProperty('height', '0', 'important');
        btn.style.setProperty('min-width', '0', 'important');
        btn.style.setProperty('min-height', '0', 'important');
        btn.style.setProperty('overflow', 'hidden', 'important');
        btn.style.setProperty('margin', '0', 'important');
        btn.style.setProperty('padding', '0', 'important');
    }

    function ensureEraserClearButton(btn) {
        if (!btn || !isTextClearButton(btn)) {
            return;
        }
        if (btn.getAttribute('data-bw-zeit-clock-btn') === '1') {
            return;
        }
        if (isTab2ZeitNoClearButton(btn)) {
            hideTab2ZeitClearButton(btn);
            return;
        }
        if (isNameColumnClearButton(btn)) {
            setNamePencilIcon(btn);
        } else {
            btn.removeAttribute('data-bw-name-pencil');
            btn.removeAttribute('data-bw-zeit-clock-lines');
            btn.removeAttribute('data-bw-zeit-clock-btn');
            btn.removeAttribute('data-bw-zeit-clock-wired');
            setEraserIcon(btn);
        }
        styleEraserFlatButton(btn);
        wireEraserPressAnimation(btn);
    }

    function ensureDotsButtonWrapped(btn) {
        if (!btn) {
            return;
        }
        if (isTextClearButton(btn)) {
            ensureEraserClearButton(btn);
            return;
        }
        var wrap = btn.closest('[data-bw-dots-wrap="1"]');
        if (!wrap) {
            wrap = btn.ownerDocument.createElement('span');
            wrap.setAttribute('data-bw-dots-wrap', '1');
            wrap.setAttribute('data-bw-dots', '1');
            btn.parentNode.insertBefore(wrap, btn);
            wrap.appendChild(btn);
        }
        btn.setAttribute('data-bw-dots-inner', '1');
        btn.classList.add('bw-dots-btn', 'bw-action-btn', 'bw-action-inner');
        styleActionButton(btn, true);
        ensurePressable3D(wrap);
        wrap.style.setProperty('flex-shrink', '0', 'important');
        wrap.style.setProperty('margin-left', '4px', 'important');
        wrap.style.setProperty('align-self', 'center', 'important');
        btn.style.setProperty('max-height', 'none', 'important');
        btn.style.setProperty('min-width', '0', 'important');
        btn.style.setProperty('width', '100%', 'important');
        btn.style.setProperty('height', '100%', 'important');
    }

    function getActiveCell(row) {
        var native = row.querySelector(':scope > .MuiTableCell-root .MuiCheckbox-root, :scope > td .MuiCheckbox-root');
        return native ? native.closest('.MuiTableCell-root, td') : null;
    }

    function readActiveChecked(cell) {
        if (!cell) {
            return false;
        }
        var input = cell.querySelector('input[type="checkbox"]');
        if (input) {
            return !!input.checked;
        }
        var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
        if (toggle && toggle.hasAttribute('data-bw-active')) {
            return toggle.getAttribute('data-bw-active') === '1';
        }
        var muiCb = cell.querySelector('.MuiCheckbox-root');
        return !!(muiCb && muiCb.classList.contains('Mui-checked'));
    }

    function setNativeActiveChecked(cell, muiCb, input, want, silent) {
        if (!cell || !input) {
            return !!want;
        }
        var checked = !!want;
        try {
            var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'checked');
            if (desc && desc.set) {
                desc.set.call(input, checked);
            } else {
                input.checked = checked;
            }
        } catch (eSet) {
            input.checked = checked;
        }
        if (muiCb) {
            if (checked) {
                muiCb.classList.add('Mui-checked');
            } else {
                muiCb.classList.remove('Mui-checked');
            }
            var iconBtn = muiCb.querySelector('.MuiIconButton-root');
            if (iconBtn) {
                iconBtn.setAttribute('aria-checked', checked ? 'true' : 'false');
            }
        }
        if (!silent) {
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return checked;
    }

    function invokeTab2ConfigField(input, value) {
        if (!input) {
            return false;
        }
        var fiberKey = '';
        var keys = Object.keys(input);
        var i;
        for (i = 0; i < keys.length; i += 1) {
            if (keys[i].indexOf('__reactFiber') === 0) {
                fiberKey = keys[i];
                break;
            }
        }
        var fiber = fiberKey ? input[fiberKey] : null;
        var n = 0;
        while (fiber && n < 40) {
            var props = fiber.memoizedProps;
            if (props && props.attr && typeof props.onChange === 'function') {
                props.onChange(props.attr, value);
                return true;
            }
            fiber = fiber.return;
            n += 1;
        }
        return false;
    }

    function invokeTab2CheckboxField(cell, want) {
        var input = cell ? cell.querySelector('input[type="checkbox"]') : null;
        return invokeTab2ConfigField(input, !!want);
    }

    function updateTab2ReactRows(input, rowIndex, patch) {
        if (!input || !patch || rowIndex < 0) {
            return false;
        }
        var fiberKey = '';
        var keys = Object.keys(input);
        var i;
        for (i = 0; i < keys.length; i += 1) {
            if (keys[i].indexOf('__reactFiber') === 0) {
                fiberKey = keys[i];
                break;
            }
        }
        var fiber = fiberKey ? input[fiberKey] : null;
        var node = null;
        var n = 0;
        while (fiber && n < 70) {
            var state = fiber.stateNode && fiber.stateNode.state;
            if (state && Array.isArray(state.value) && state.value[0] && state.value[0].zeit !== undefined) {
                node = fiber.stateNode;
                break;
            }
            fiber = fiber.return;
            n += 1;
        }
        if (!node || !node.state.value[rowIndex]) {
            return false;
        }
        var rows;
        try {
            rows = JSON.parse(JSON.stringify(node.state.value));
        } catch (eClone) {
            return false;
        }
        Object.keys(patch).forEach(function (key) {
            rows[rowIndex][key] = patch[key];
        });
        node.setState({ value: rows }, function () {
            try {
                if (typeof node.validateUniqueProps === 'function') {
                    node.validateUniqueProps();
                }
                if (typeof node.onChangeWrapper === 'function') {
                    node.onChangeWrapper(rows, true);
                }
            } catch (eCb) {}
        });
        return true;
    }

    function syncTab2ModeToggles(row, table) {
        if (!row || !table || !isTab2VentilTable(table)) {
            return;
        }
        var clockCell = getActiveCell(row);
        var astroCell = getAstroEinCell(row, table);
        var aktiv = !!(clockCell && readActiveChecked(clockCell));
        var astro = !!(astroCell && readActiveChecked(astroCell));
        var clockBtn = clockCell ? clockCell.querySelector('[data-bw-active-toggle="1"]') : null;
        var astroBtn = astroCell ? astroCell.querySelector('[data-bw-active-toggle="1"]') : null;
        if (clockBtn && clockBtn.getAttribute('data-bw-toggle-kind') !== 'astro-ein') {
            syncActiveToggle(clockBtn, aktiv && !astro);
        }
        if (astroBtn) {
            syncActiveToggle(astroBtn, astro);
        }
        syncTab2AstroPanelVisibility(row, table);
        syncTab2AstroZeitBadge(row, table);
    }

    function tab2ClockModeOn(row, table) {
        var clockCell = getActiveCell(row);
        var aktiv = !!(clockCell && readActiveChecked(clockCell));
        return aktiv && !isTab2AstroEinActive(row, table);
    }

    function applyTab2WechselMode(row, table, mode) {
        if (!row || !table || !isTab2VentilTable(table)) {
            return;
        }
        var clockCell = getActiveCell(row);
        var astroCell = getAstroEinCell(row, table);
        if (!clockCell) {
            return;
        }
        var wantAktiv = mode === 'clock' || mode === 'astro';
        var wantAstro = mode === 'astro';
        row.setAttribute('data-bw-schleife-sync', '1');
        row.setAttribute('data-bw-astro-sync', '1');
        var clockInput = clockCell.querySelector('input[type="checkbox"]');
        var astroInput = astroCell ? astroCell.querySelector('input[type="checkbox"]') : null;
        var rowIndex = getTimeRowIndex(row, table);
        var patched = updateTab2ReactRows(clockInput || astroInput, rowIndex, {
            enabled: wantAktiv,
            astroEin: wantAstro
        });
        if (!patched) {
            if (clockInput) {
                invokeTab2CheckboxField(clockCell, wantAktiv);
            }
            if (astroInput) {
                invokeTab2CheckboxField(astroCell, wantAstro);
            }
        }
        if (clockInput) {
            setNativeActiveChecked(clockCell, clockCell.querySelector('.MuiCheckbox-root'), clockInput, wantAktiv, true);
        }
        if (astroInput) {
            setNativeActiveChecked(astroCell, astroCell.querySelector('.MuiCheckbox-root'), astroInput, wantAstro, true);
        }
        markActiveUserChange(row);
        syncTab2ModeToggles(row, table);
        if (wantAstro) {
            refreshTab2AstroPanelForRow(row, table, parentDoc() || row.ownerDocument || null, true);
        }
        pushTimeActiveStates(row, table, wantAktiv, { skipNative: !!clockInput });
        pushTimeAstroStates(row, table, wantAstro, { skipNative: !!astroInput });
        window.setTimeout(function () {
            row.removeAttribute('data-bw-schleife-sync');
            row.removeAttribute('data-bw-astro-sync');
        }, 0);
    }

    function toggleActiveCell(cell, row, muiCb, input, toggleBtn) {
        if (!cell || !input) {
            return false;
        }
        var ventilTableEarly = row ? row.closest('.MuiTable-root') : null;
        if (ventilTableEarly && isTab2VentilTable(ventilTableEarly)) {
            var clockOn = tab2ClockModeOn(row, ventilTableEarly);
            applyTab2WechselMode(row, ventilTableEarly, clockOn ? 'off' : 'clock');
            return !clockOn;
        }
        if (ventilTableEarly && isPurePumpTable(ventilTableEarly) && row) {
            if (syncPumpAktivMitAusgang(row, ventilTableEarly)) {
                return false;
            }
        }
        if (ventilTableEarly && ventilTableEarly.getAttribute('data-bw-events-table') === '1' && row &&
            !isTab2VentilTable(ventilTableEarly)) {
            if (isRowObjectIdDuplicate(row, ventilTableEarly)) {
                applySchleifeActiveToRow(row, ventilTableEarly, false);
                flashObjectIdDuplicateHint(ventilTableEarly);
                return false;
            }
        }
        markActiveUserChange(row);
        input.click();
        var checked = readActiveChecked(cell);
        if (toggleBtn) {
            syncActiveToggle(toggleBtn, checked);
        }
        var ventilTable = row ? row.closest('.MuiTable-root') : null;
        if (ventilTable && ventilTable.getAttribute('data-bw-events-table') === '1' && row) {
            if (isTab2VentilTable(ventilTable)) {
                pushTimeActiveStates(row, ventilTable, checked);
            } else if (isPurePumpTable(ventilTable)) {
                pushPumpActiveState(row, ventilTable, checked);
            } else if (!isTankTable(ventilTable)) {
                pushVentilActiveStates(row, ventilTable, checked);
            }
        }
        return checked;
    }

    function hideNativeActiveCheckbox(muiCb) {
        if (!muiCb) {
            return;
        }
        muiCb.setAttribute('data-bw-hidden-native', '1');
        muiCb.style.setProperty('display', 'none', 'important');
        muiCb.style.setProperty('position', 'absolute', 'important');
        muiCb.style.setProperty('width', '0', 'important');
        muiCb.style.setProperty('height', '0', 'important');
        muiCb.style.setProperty('overflow', 'hidden', 'important');
        muiCb.style.setProperty('opacity', '0', 'important');
        muiCb.style.setProperty('pointer-events', 'none', 'important');
    }

    function ensureActiveKnob(btn) {
        if (!btn) {
            return null;
        }
        var knob = btn.querySelector('.bw-active-knob');
        if (!knob) {
            var oldMark = btn.querySelector('.bw-active-mark');
            if (oldMark) {
                oldMark.className = 'bw-active-knob';
                oldMark.textContent = '';
                oldMark.querySelectorAll('img, svg').forEach(function (node) {
                    node.remove();
                });
                knob = oldMark;
            } else {
                knob = btn.ownerDocument.createElement('span');
                knob.className = 'bw-active-knob';
                knob.setAttribute('aria-hidden', 'true');
                btn.appendChild(knob);
            }
        }
        knob.style.setProperty('position', 'absolute', 'important');
        knob.style.setProperty('top', BW_SWITCH_PAD + 'px', 'important');
        knob.style.setProperty('width', BW_SWITCH_KNOB + 'px', 'important');
        knob.style.setProperty('height', BW_SWITCH_KNOB + 'px', 'important');
        knob.style.setProperty('border-radius', '50%', 'important');
        knob.style.setProperty('background', '#ffffff', 'important');
        knob.style.setProperty('background-color', '#ffffff', 'important');
        knob.style.setProperty('box-shadow', '0 1px 3px rgba(0,0,0,.28)', 'important');
        knob.style.setProperty('pointer-events', 'none', 'important');
        knob.style.setProperty('transition', 'left .2s ease, right .2s ease', 'important');
        return knob;
    }

    function syncActiveKnobPosition(btn, checked) {
        var knob = ensureActiveKnob(btn);
        if (!knob) {
            return;
        }
        if (checked) {
            knob.style.setProperty('left', 'auto', 'important');
            knob.style.setProperty('right', BW_SWITCH_PAD + 'px', 'important');
        } else {
            knob.style.setProperty('left', BW_SWITCH_PAD + 'px', 'important');
            knob.style.setProperty('right', 'auto', 'important');
        }
    }

    function syncActiveToggle(btn, checked) {
        if (!btn) {
            return;
        }
        btn.setAttribute('data-bw-active', checked ? '1' : '0');
        btn.setAttribute('aria-pressed', checked ? 'true' : 'false');
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('role', 'switch');
        var row = btn.closest('.MuiTableRow-root, tr');
        var table = row ? row.closest('.MuiTable-root') : null;
        if (table) {
            tagAdminTable(table);
        }
        var tips = fieldTipsForTable(table);
        if (btn.getAttribute('data-bw-toggle-kind') === 'astro-ein') {
            setTooltip(btn, checked ? tips.astroEinOn : tips.astroEinOff);
        } else {
            setTooltip(btn, checked ? tips.activeOn : tips.activeOff);
        }
        syncActiveKnobPosition(btn, checked);
        syncPressableVisual(btn);
        syncTab1InactiveRowLook(btn, checked);
    }

    function syncTab1InactiveRowLook(btn, checked) {
        if (!btn || btn.getAttribute('data-bw-toggle-kind') === 'astro-ein') {
            return;
        }
        var row = btn.closest('.MuiTableRow-root, tr');
        if (!row) {
            return;
        }
        var table = row.closest('.MuiTable-root');
        if (!isTab1VentilTable(table)) {
            return;
        }
        row.removeAttribute('data-bw-row-inactive');
    }

    var bwSchwelleFarbeCache = {};
    var bwSchwelleFarbeBusy = false;
    var bwSchwelleFarbeAt = 0;

    function schwelleBool(val) {
        if (val === true || val === 1) {
            return true;
        }
        var s = String(val == null ? '' : val).trim().toLowerCase();
        return s === 'true' || s === '1' || s === 'on' || s === 'ein';
    }

    /** Rot bei einem Gesperrt. Grün, wenn jede genutzte Zeile Frei ist. „aus“ bleibt neutral. */
    function farbeAusLageTexten(lagen) {
        var hatGesperrt = false;
        var hatFrei = false;
        var unbekannt = false;
        var i;
        for (i = 0; i < lagen.length; i += 1) {
            if (lagen[i] === 'Gesperrt') {
                hatGesperrt = true;
            } else if (lagen[i] === 'Frei') {
                hatFrei = true;
            } else if (lagen[i] !== 'aus') {
                unbekannt = true;
            }
        }
        if (hatGesperrt) {
            return 'rot';
        }
        if (hatFrei && !unbekannt) {
            return 'gruen';
        }
        return 'weiss';
    }

    function zahlAusState(val) {
        if (val == null || val === '') {
            return null;
        }
        if (typeof val === 'number') {
            return Number.isFinite(val) ? val : null;
        }
        var m = String(val).match(/-?\d+(?:[.,]\d+)?/);
        if (!m) {
            return null;
        }
        var n = parseFloat(m[0].replace(',', '.'));
        return Number.isNaN(n) ? null : n;
    }

    function pegelLageText(aktiv, wert, unten, oben, gehalten) {
        if (!aktiv) {
            return 'aus';
        }
        if (wert == null || unten == null || oben == null) {
            return '—';
        }
        var lo = Math.min(unten, oben);
        var hi = Math.max(unten, oben);
        if (wert < lo) {
            return 'Gesperrt';
        }
        if (wert >= hi) {
            return 'Frei';
        }
        return String(gehalten || '').indexOf('Gesperrt') >= 0 ? 'Gesperrt' : 'Frei';
    }

    function bandLageText(aktiv, wert, unten, oben) {
        if (!aktiv) {
            return 'aus';
        }
        if (wert == null || unten == null || oben == null) {
            return '—';
        }
        var lo = Math.min(unten, oben);
        var hi = Math.max(unten, oben);
        return (wert < lo || wert > hi) ? 'Gesperrt' : 'Frei';
    }

    function wasserLageTextAusBag(bag) {
        if (!schwelleBool(bag.wasserAktiv)) {
            return 'aus';
        }
        if (String(bag.wasserArt || '') === 'analog') {
            var ein = analogEinAusText(bag.wasserWert == null ? '' : String(bag.wasserWert));
            return ein === null ? '—' : (ein ? 'Frei' : 'Gesperrt');
        }
        return pegelLageText(true, zahlAusState(bag.wasserWert), zahlAusState(bag.wasserUnten), zahlAusState(bag.wasserOben), bag.wasserLage);
    }

    function lagenAusBag(bag) {
        return [
            bandLageText(schwelleBool(bag.feuchtAktiv), zahlAusState(bag.feuchtWert), zahlAusState(bag.feuchtUnten), zahlAusState(bag.feuchtOben)),
            bandLageText(schwelleBool(bag.tempAktiv), zahlAusState(bag.tempWert), zahlAusState(bag.tempUnten), zahlAusState(bag.tempOben)),
            wasserLageTextAusBag(bag)
        ];
    }

    function applyTab1SchwelleFarbe(table) {
        if (!isTab1VentilTable(table)) {
            return;
        }
        getVentilDataRows(table).forEach(function (row) {
            var nr = resolveVentilNrForRow(row, table);
            var farbe = bwSchwelleFarbeCache[nr] || 'weiss';
            if (row.getAttribute('data-bw-schwelle-farbe') !== farbe) {
                row.setAttribute('data-bw-schwelle-farbe', farbe);
            }
            row.querySelectorAll('[data-bw-name-input="1"]').forEach(function (inp) {
                inp.removeAttribute('data-bw-name-input');
            });
            var nameCell = getNameCell(row, table);
            if (!nameCell) {
                return;
            }
            nameCell.querySelectorAll('input, textarea').forEach(function (inp) {
                inp.setAttribute('data-bw-name-input', '1');
                if (inp.getAttribute('data-bw-cloned-name') === '1') {
                    return;
                }
                inp.style.removeProperty('color');
                inp.style.removeProperty('-webkit-text-fill-color');
            });
            var edit = row.querySelector('[data-bw-edit-btn="1"]');
            if (edit) {
                syncPressableVisual(edit);
            }
        });
    }

    function refreshTab1SchwelleFarben(table, doc) {
        applyTab1SchwelleFarbe(table);
        var now = Date.now();
        if (bwSchwelleFarbeBusy || (now - bwSchwelleFarbeAt) < 2000) {
            return;
        }
        bwSchwelleFarbeBusy = true;
        bwSchwelleFarbeAt = now;
        var busyWatch = window.setTimeout(function () {
            bwSchwelleFarbeBusy = false;
        }, 4000);
        getAdminSocketAsync(doc, function (err, socket) {
            if (err || !socket || !table.isConnected) {
                window.clearTimeout(busyWatch);
                bwSchwelleFarbeBusy = false;
                return;
            }
            var rows = getVentilDataRows(table);
            var leftRows = rows.length;
            if (!leftRows) {
                bwSchwelleFarbeBusy = false;
                return;
            }
            var paths = {
                feuchtAktiv: 'threshold.humidityActive',
                feuchtUnten: 'threshold.humidityLower',
                feuchtOben: 'threshold.humidityValue',
                feuchtSensor: 'config.humiditySensor',
                tempAktiv: 'threshold.temperatureActive',
                tempUnten: 'threshold.temperatureLower',
                tempOben: 'threshold.temperatureValue',
                tempSensor: 'config.temperatureSensor',
                wasserAktiv: 'threshold.waterActive',
                wasserArt: 'config.waterType',
                wasserSensor: 'config.waterSensor',
                wasserUnten: 'threshold.waterLower',
                wasserOben: 'threshold.waterUpper',
                wasserLage: 'threshold.waterPosition'
            };
            var keys = Object.keys(paths);
            function fertigZeile(nr) {
                leftRows -= 1;
                if (leftRows > 0) {
                    return;
                }
                window.clearTimeout(busyWatch);
                bwSchwelleFarbeBusy = false;
                if (table.isConnected) {
                    applyTab1SchwelleFarbe(table);
                    applyParallelRows(table);
                }
            }
            function liesSensor(bag, key, sensorKey, done) {
                var oid = String(bag[sensorKey] || '').trim();
                if (!oid) {
                    bag[key] = null;
                    done();
                    return;
                }
                getStateViaAdmin(socket, oid, function (e3, sensorState) {
                    bag[key] = !e3 && sensorState && Object.prototype.hasOwnProperty.call(sensorState, 'val')
                        ? sensorState.val
                        : null;
                    done();
                });
            }
            rows.forEach(function (row) {
                var nr = resolveVentilNrForRow(row, table);
                var bag = {};
                var pending = keys.length;
                keys.forEach(function (key) {
                    getStateViaAdmin(socket, ventilDpId(nr, paths[key]), function (e2, state) {
                        bag[key] = !e2 && state && Object.prototype.hasOwnProperty.call(state, 'val') ? state.val : null;
                        pending -= 1;
                        if (pending > 0) {
                            return;
                        }
                        var sensorOffen = 3;
                        function sensorFertig() {
                            sensorOffen -= 1;
                            if (sensorOffen > 0) {
                                return;
                            }
                            bwSchwelleFarbeCache[nr] = farbeAusLageTexten(lagenAusBag(bag));
                            fertigZeile(nr);
                        }
                        liesSensor(bag, 'feuchtWert', 'feuchtSensor', sensorFertig);
                        liesSensor(bag, 'tempWert', 'tempSensor', sensorFertig);
                        liesSensor(bag, 'wasserWert', 'wasserSensor', sensorFertig);
                    });
                });
            });
        });
    }

    function prepareTab2ToggleCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-tab2-toggle-cell', '1');
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('text-align', 'center', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('padding-left', '0', 'important');
        cell.style.setProperty('padding-right', '0', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.style.setProperty('position', 'relative', 'important');
        cell.querySelectorAll('.MuiFormControl-root').forEach(function (wrap) {
            wrap.style.setProperty('position', 'absolute', 'important');
            wrap.style.setProperty('left', '0', 'important');
            wrap.style.setProperty('top', '0', 'important');
            wrap.style.setProperty('width', '0', 'important');
            wrap.style.setProperty('height', '0', 'important');
            wrap.style.setProperty('overflow', 'hidden', 'important');
            wrap.style.setProperty('opacity', '0', 'important');
            wrap.style.setProperty('pointer-events', 'none', 'important');
            wrap.style.setProperty('margin', '0', 'important');
            wrap.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('.MuiFormControlLabel-root, .MuiFormGroup-root').forEach(function (wrap) {
            wrap.style.setProperty('margin', '0', 'important');
            wrap.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('.MuiFormControlLabel-label, .MuiFormHelperText-root, .MuiTypography-caption').forEach(function (lab) {
            lab.style.setProperty('display', 'none', 'important');
            lab.style.setProperty('width', '0', 'important');
            lab.style.setProperty('height', '0', 'important');
            lab.style.setProperty('overflow', 'hidden', 'important');
            lab.style.setProperty('margin', '0', 'important');
            lab.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('[data-bw-active-toggle="1"]').forEach(function (btn) {
            btn.style.setProperty('display', 'inline-flex', 'important');
            btn.style.setProperty('margin', '0 auto', 'important');
            btn.style.setProperty('vertical-align', 'middle', 'important');
        });
    }

    function alignActiveCell(cell) {
        if (!cell) {
            return;
        }
        var table = cell.closest('.MuiTable-root');
        var tab2 = isTab2VentilTable(table);
        cell.setAttribute('data-bw-active-cell', '1');
        if (tab2) {
            cell.setAttribute('data-bw-col-kind', 'aktiv');
            prepareTab2ToggleCell(cell);
            cell.style.setProperty('width', BW_TAB_AKTIV_COL_W + 'px', 'important');
            cell.style.setProperty('min-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
            cell.style.setProperty('max-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
            return;
        }
        cell.style.setProperty('display', 'flex', 'important');
        cell.style.setProperty('align-items', 'center', 'important');
        cell.style.setProperty('justify-content', 'center', 'important');
        cell.style.setProperty('width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('text-align', 'center', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.querySelectorAll('.MuiFormControlLabel-root, .MuiFormGroup-root').forEach(function (wrap) {
            wrap.style.setProperty('margin', '0', 'important');
            wrap.style.setProperty('padding', '0', 'important');
            wrap.style.setProperty('display', 'contents', 'important');
        });
    }

    function alignTab2NrCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'nr');
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.style.setProperty('width', BW_TAB_NR_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_NR_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_NR_COL_W + 'px', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.style.setProperty('padding-left', BW_TAB_NR_PAD_L + 'px', 'important');
        cell.style.setProperty('padding-right', BW_TAB_NR_PAD_R + 'px', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('text-align', 'center', 'important');
        cell.style.setProperty('overflow', 'hidden', 'important');
        cell.querySelectorAll('.MuiFormControl-root, .MuiInputBase-root').forEach(function (wrap) {
            wrap.style.setProperty('width', '100%', 'important');
            wrap.style.setProperty('min-width', '0', 'important');
            wrap.style.setProperty('max-width', '100%', 'important');
            wrap.style.setProperty('margin', '0', 'important');
            wrap.style.setProperty('display', 'flex', 'important');
            wrap.style.setProperty('align-items', 'center', 'important');
            wrap.style.setProperty('justify-content', 'center', 'important');
            wrap.style.setProperty('height', BTN_SIZE + 'px', 'important');
            wrap.style.setProperty('padding', '0', 'important');
        });
        cell.querySelectorAll('input, .MuiInputBase-input').forEach(function (inp) {
            inp.style.setProperty('width', '100%', 'important');
            inp.style.setProperty('min-width', '0', 'important');
            inp.style.setProperty('max-width', '100%', 'important');
            inp.style.setProperty('padding', '0', 'important');
            inp.style.setProperty('line-height', '1.2', 'important');
            inp.style.setProperty('border', 'none', 'important');
        });
    }

    function alignTab2AktivCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'aktiv');
        cell.setAttribute('data-bw-active-cell', '1');
        prepareTab2ToggleCell(cell);
        cell.style.setProperty('width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_AKTIV_COL_W + 'px', 'important');
        cell.style.setProperty('padding-left', '0', 'important');
        cell.style.setProperty('padding-right', '0', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.style.setProperty('text-align', 'center', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
    }

    function alignTab2ZeitCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'zeit');
        cell.setAttribute('data-bw-zeit-cell', '1');
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.style.setProperty('width', BW_TAB_ZEIT_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_ZEIT_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_ZEIT_COL_W + 'px', 'important');
        cell.style.setProperty('padding-left', BW_TAB_COL_PAD_L + 'px', 'important');
        cell.style.setProperty('padding-right', BW_TAB_COL_PAD_R + 'px', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.style.setProperty('text-align', 'left', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('overflow', 'hidden', 'important');
    }

    function alignTab2WochentagColCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'wochentag');
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.style.setProperty('width', BW_TAB_WOCHENTAG_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_WOCHENTAG_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_WOCHENTAG_COL_W + 'px', 'important');
        cell.style.setProperty('padding-left', BW_TAB_COL_PAD_L + 'px', 'important');
        cell.style.setProperty('padding-right', BW_TAB_COL_PAD_R + 'px', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('text-align', 'left', 'important');
        cell.style.setProperty('white-space', 'nowrap', 'important');
        cell.style.setProperty('overflow', 'hidden', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
    }

    function alignTab2AstroEinCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'ein');
        cell.setAttribute('data-bw-astro-ein-cell', '1');
        prepareTab2ToggleCell(cell);
        cell.style.setProperty('width', BW_TAB_EIN_COL_W + 'px', 'important');
        cell.style.setProperty('min-width', BW_TAB_EIN_COL_W + 'px', 'important');
        cell.style.setProperty('max-width', BW_TAB_EIN_COL_W + 'px', 'important');
        cell.style.setProperty('padding-left', '0', 'important');
        cell.style.setProperty('padding-right', '0', 'important');
        cell.style.setProperty('padding-top', '0', 'important');
        cell.style.setProperty('padding-bottom', '0', 'important');
        cell.style.setProperty('box-sizing', 'border-box', 'important');
        cell.style.setProperty('text-align', 'center', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
    }

    function alignTab2AstroColCell(cell) {
        if (!cell) {
            return;
        }
        cell.setAttribute('data-bw-col-kind', 'astro');
        cell.setAttribute('data-bw-astro-cell', '1');
        cell.style.setProperty('display', 'table-cell', 'important');
        cell.style.setProperty('width', 'auto', 'important');
        cell.style.setProperty('min-width', '0', 'important');
        cell.style.removeProperty('max-width');
        cell.style.setProperty('padding-left', BW_TAB_COL_PAD_L + 'px', 'important');
        cell.style.setProperty('padding-right', BW_TAB_COL_PAD_R + 'px', 'important');
        cell.style.setProperty('vertical-align', 'middle', 'important');
        cell.style.setProperty('text-align', 'left', 'important');
        cell.style.setProperty('white-space', 'nowrap', 'important');
    }

    function tab2ColWidthForKind(kind) {
        if (kind === 'nr') {
            return BW_TAB_NR_COL_W + 'px';
        }
        if (kind === 'aktiv') {
            return BW_TAB_AKTIV_COL_W + 'px';
        }
        if (kind === 'zeit') {
            return BW_TAB_ZEIT_COL_W + 'px';
        }
        if (kind === 'wochentag') {
            return BW_TAB_WOCHENTAG_COL_W + 'px';
        }
        if (kind === 'ein') {
            return BW_TAB_EIN_COL_W + 'px';
        }
        if (kind === 'astro') {
            return '';
        }
        if (kind === 'action') {
            return TAB2_ACTION_WIDTH + 'px';
        }
        return '0px';
    }

    function ensureTab2Colgroup(table) {
        if (!isTab2VentilTable(table)) {
            return;
        }
        var headRow = table.querySelector('.MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr');
        if (!headRow) {
            return;
        }
        var headCells = headRow.querySelectorAll(':scope > .MuiTableCell-root, :scope > th, :scope > td');
        var tableEl = table.tagName === 'TABLE' ? table : table.querySelector('table.MuiTable-table, table');
        if (!tableEl || !headCells.length) {
            return;
        }
        var colgroup = tableEl.querySelector('colgroup[data-bw-tab2-cols="1"]');
        if (!colgroup) {
            colgroup = tableEl.ownerDocument.createElement('colgroup');
            colgroup.setAttribute('data-bw-tab2-cols', '1');
            tableEl.insertBefore(colgroup, tableEl.firstChild);
        }
        var colSig = headCells.length + ':' + Array.prototype.map.call(headCells, function (cell) {
            return cell.getAttribute('data-bw-col-kind') || '';
        }).join('|');
        if (colgroup.getAttribute('data-bw-col-sig') === colSig &&
            colgroup.childElementCount === headCells.length) {
            return;
        }
        colgroup.setAttribute('data-bw-col-sig', colSig);
        while (colgroup.firstChild) {
            colgroup.removeChild(colgroup.firstChild);
        }
        var i;
        for (i = 0; i < headCells.length; i += 1) {
            var col = tableEl.ownerDocument.createElement('col');
            var kind = headCells[i].getAttribute('data-bw-col-kind');
            if (!kind && i === headCells.length - 1) {
                kind = 'action';
            }
            col.style.width = tab2ColWidthForKind(kind || '');
            if (!col.style.width) {
                col.removeAttribute('style');
            }
            colgroup.appendChild(col);
        }
        tableEl.style.removeProperty('table-layout');
        tableEl.style.setProperty('width', '100%', 'important');
    }

    function markTab2ColumnHeaders(table) {
        if (!isTab2VentilTable(table)) {
            return;
        }
        var headRow = table.querySelector('.MuiTableHead-root .MuiTableRow-root, .MuiTableHead-root tr');
        if (!headRow) {
            return;
        }
        var seenClockAktiv = false;
        headRow.querySelectorAll(':scope > .MuiTableCell-root, :scope > th, :scope > td').forEach(function (cell) {
            var label = (cell.textContent || '').replace(/\s+/g, ' ').trim();
            cell.removeAttribute('data-bw-col-kind');
            if (label === 'Nr' || label === 'No.' || label === 'No') {
                cell.setAttribute('data-bw-col-kind', 'nr');
                alignTab2NrCell(cell);
            } else if (label === 'Aktiv' || label === 'active' || label === 'Active' || label === 'Ein' || label === 'On') {
                if (label === 'Ein' || label === 'On' || seenClockAktiv) {
                    cell.setAttribute('data-bw-col-kind', 'ein');
                    alignTab2AstroEinCell(cell);
                } else {
                    seenClockAktiv = true;
                    cell.setAttribute('data-bw-col-kind', 'aktiv');
                    alignTab2AktivCell(cell);
                }
            } else if (label === 'time' || label === 'Time' || label === 'Nächste Zeitschalt' || label === 'Next switch') {
                cell.setAttribute('data-bw-col-kind', 'zeit');
                alignTab2ZeitCell(cell);
            } else if (label.indexOf('Wochentag') >= 0 || label.indexOf('Weekday') >= 0 || label.indexOf('Feiertage') >= 0 || label.indexOf('Holidays') >= 0) {
                cell.setAttribute('data-bw-col-kind', 'wochentag');
                alignTab2WochentagColCell(cell);
            } else if (label.indexOf('Astrozeitschaltuhr') >= 0 || label.indexOf('Astro time') >= 0) {
                cell.setAttribute('data-bw-col-kind', 'astro');
                cell.setAttribute('data-bw-astro-head', '1');
                alignTab2AstroColCell(cell);
            }
        });
        var lastCell = headRow.querySelector(':scope > .MuiTableCell-root:last-child, :scope > td:last-child');
        if (lastCell) {
            lastCell.setAttribute('data-bw-col-kind', 'action');
        }
    }

    function applyTab2SharedColumnMarkers(table) {
        if (!table || !isTab2VentilTable(table)) {
            return;
        }
        markTab2ColumnHeaders(table);
        getVentilDataRows(table).forEach(function (row) {
            var nrCell = getNrCell(row, table);
            if (nrCell) {
                alignTab2NrCell(nrCell);
            }
            var activeCell = getActiveCell(row);
            if (activeCell) {
                alignTab2AktivCell(activeCell);
            }
            var zeitCell = getCellByHeader(row, table, ['Zeit', 'time', 'Time', 'Nächste Zeitschalt', 'Next switch']);
            if (zeitCell) {
                alignTab2ZeitCell(zeitCell);
            }
            var wtCell = getWochentagCell(row, table);
            if (wtCell) {
                alignTab2WochentagColCell(wtCell);
            }
            var einCell = getAstroEinCell(row, table);
            if (einCell) {
                alignTab2AstroEinCell(einCell);
            }
            var astroCell = getAstroCell(row, table);
            if (astroCell) {
                alignTab2AstroColCell(astroCell);
            }
            var actionCell = getActionCell(row);
            if (actionCell) {
                actionCell.setAttribute('data-bw-col-kind', 'action');
            }
        });
        ensureTab2Colgroup(table);
    }

    function styleActiveToggle(btn) {
        if (!btn) {
            return;
        }
        btn.classList.add('bw-active-toggle', 'bw-action-btn');
        btn.style.setProperty('width', BW_SWITCH_W + 'px', 'important');
        btn.style.setProperty('height', BW_SWITCH_H + 'px', 'important');
        btn.style.setProperty('min-width', BW_SWITCH_W + 'px', 'important');
        btn.style.setProperty('min-height', BW_SWITCH_H + 'px', 'important');
        btn.style.setProperty('max-width', BW_SWITCH_W + 'px', 'important');
        btn.style.setProperty('padding', '0', 'important');
        btn.style.setProperty('margin', '0', 'important');
        btn.style.setProperty('flex-shrink', '0', 'important');
        btn.style.setProperty('align-self', 'center', 'important');
        btn.style.setProperty('vertical-align', 'middle', 'important');
        btn.style.setProperty('border', 'none', 'important');
        btn.style.setProperty('border-radius', (BW_SWITCH_H / 2) + 'px', 'important');
        btn.style.setProperty('box-shadow', 'none', 'important');
        btn.style.setProperty('display', 'inline-flex', 'important');
        btn.style.setProperty('align-items', 'center', 'important');
        btn.style.setProperty('justify-content', 'flex-start', 'important');
        btn.style.setProperty('cursor', 'pointer', 'important');
        btn.style.setProperty('box-sizing', 'border-box', 'important');
        btn.style.setProperty('overflow', 'hidden', 'important');
        btn.style.setProperty('position', 'relative', 'important');
        btn.style.setProperty('line-height', '1', 'important');
        btn.style.setProperty('transition', 'transform .08s ease, background-color .2s ease', 'important');
        ensureActiveKnob(btn);
    }

    function ensureActiveButton(row) {
        var cell = getActiveCell(row);
        if (!cell) {
            return;
        }
        var muiCb = cell.querySelector('.MuiCheckbox-root');
        var input = cell.querySelector('input[type="checkbox"]');
        if (!muiCb || !input) {
            return;
        }

        alignActiveCell(cell);
        hideNativeActiveCheckbox(muiCb);

        var btn = cell.querySelector('[data-bw-active-toggle="1"]');
        if (!btn) {
            btn = cell.ownerDocument.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-bw-active-toggle', '1');
            ensureActiveKnob(btn);
            btn.setAttribute('data-bw-active-click-wired', '1');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                var host = row.closest('.MuiTable-root');
                if (host && isTab1VentilTable(host)) {
                    tab1ToggleAusgang(row, host, btn);
                    return;
                }
                toggleActiveCell(cell, row, muiCb, input, btn);
            }, true);
            cell.appendChild(btn);
        } else if (btn.getAttribute('data-bw-active-click-wired') !== '1') {
            btn.setAttribute('data-bw-active-click-wired', '1');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                var host = row.closest('.MuiTable-root');
                if (host && isTab1VentilTable(host)) {
                    tab1ToggleAusgang(row, host, btn);
                    return;
                }
                toggleActiveCell(cell, row, muiCb, input, btn);
            }, true);
        }

        if (!input.hasAttribute('data-bw-active-listener')) {
            input.setAttribute('data-bw-active-listener', '1');
            input.addEventListener('change', function () {
                if (row.getAttribute('data-bw-schleife-sync') === '1') {
                    return;
                }
                var ventilTable = row.closest('.MuiTable-root');
                if (ventilTable && ventilTable.getAttribute('data-bw-events-table') === '1') {
                    if (!isTab2VentilTable(ventilTable) &&
                        isRowObjectIdDuplicate(row, ventilTable) && readActiveChecked(cell)) {
                        applySchleifeActiveToRow(row, ventilTable, false);
                        syncActiveToggle(cell.querySelector('[data-bw-active-toggle="1"]'), false);
                        flashObjectIdDuplicateHint(ventilTable);
                        return;
                    }
                }
                markActiveUserChange(row);
                var toggle = cell.querySelector('[data-bw-active-toggle="1"]');
                var checked = readActiveChecked(cell);
                if (ventilTable && isTab2VentilTable(ventilTable)) {
                    syncTab2ModeToggles(row, ventilTable);
                } else if (ventilTable && isTab1VentilTable(ventilTable)) {
                    applyTab1AusgangVisual(row, ventilTable);
                } else {
                    syncActiveToggle(toggle, checked);
                }
                if (ventilTable && ventilTable.getAttribute('data-bw-events-table') === '1') {
                    if (isTab2VentilTable(ventilTable)) {
                        pushTimeActiveStates(row, ventilTable, checked);
                    } else if (isPurePumpTable(ventilTable)) {
                        pushPumpActiveState(row, ventilTable, checked);
                    } else if (!isTankTable(ventilTable)) {
                        pushVentilActiveStates(row, ventilTable, checked);
                    }
                }
            });
        }

        styleActiveToggle(btn);
        var hostTable = row.closest('.MuiTable-root');
        if (hostTable && isTab1VentilTable(hostTable)) {
            applyTab1AusgangVisual(row, hostTable);
        } else if (hostTable && isTab2VentilTable(hostTable)) {
            syncTab2ModeToggles(row, hostTable);
        } else {
            syncActiveToggle(btn, readActiveChecked(cell));
        }
        wireActionPressAnimation(btn);
    }

