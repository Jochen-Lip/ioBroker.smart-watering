    var STYLE_ID = 'smart-watering-admin-css';
    var BW_CSS_VER = '1493';
    var BW_LAYOUT_VER = 1685;
    var TAB2_ANALOG_CLOCK_URL = '/adapter/smart-watering/tab2-analog-clock.html?v=' + BW_CSS_VER;
    var TAB2_ASTRO_SETTINGS_URL = '/adapter/smart-watering/tab2-astro-settings.html?v=1495';
    var TAB2_ZEIT_HINT = 'HH:MM';
    var TAB2_ZEIT_EMPTY_DP = '--:--';
    var TAB2_ZEIT_ROW1_DEFAULT = '';
    var TAB2_ZEIT_ROW2_DEFAULT = '';
    var BW_SCHLEIFE_VENTIL_MAX = 4;
    var BW_TAB1_INPUT_FS = '16px';
    var BW_TAB1_INPUT_PAD = '4px 0 5px';
    var BW_INLINE_BTN_BG = '#ffffff';
    var BW_INLINE_BTN_BG_HOVER = '#fafafa';
    var BW_INLINE_BG = '#d8f3dc';
    var ADD_IDS = ['AddIcon', 'AddCircleOutlineIcon', 'AddCircleIcon'];
    var ADD_SPACER_COL = 3;
    var UP_IDS = ['KeyboardArrowUpIcon', 'ArrowUpwardIcon'];
    var DOWN_IDS = ['KeyboardArrowDownIcon', 'ArrowDownwardIcon'];
    var DEL_IDS = ['DeleteIcon', 'DeleteOutlineIcon'];
    var CLONE_IDS = ['CopyContentIcon', 'FileCopyIcon', 'ContentCopyIcon'];
    var BTN_SIZE = 40;
    var BW_ASTRO_SUMMARY_FS_MAX = 13;
    var BW_ASTRO_SUMMARY_FS_MIN = 9;
    var BW_INLINE_NUM_W = 56;
    var ICON_SIZE = 28;
    var BTN_RADIUS = 6;
    var BW_SWITCH_W = 52;
    var BW_SWITCH_H = 28;
    var BW_SWITCH_KNOB = 22;
    var BW_SWITCH_PAD = 3;
    var BW_SWITCH_OFF = '#bdbdbd';
    var BW_SWITCH_OFF_HOVER = '#aaaaaa';
    var BW_SWITCH_OFF_PRESSED = '#9e9e9e';
    var ZEIT_MASTER_ON = '#2e7d32';
    var ZEIT_MASTER_ON_HOVER = '#1b5e20';
    var ZEIT_MASTER_TEXT_ON = '#1b7f4e';
    var ZEIT_MASTER_TEXT_OFF = '#9e9e9e';
    var GAP = 8;
    var BTN_FACE = '#ffffff';
    var BTN_FACE_HOVER = '#fafafa';
    var BTN_BORDER = '1px solid #dddddd';
    var BTN_BORDER_HOVER = '1px solid #cfcfcf';
    var BTN_SHADOW = 'none';
    var BTN_SHADOW_HOVER = 'none';
    var BTN_FACE_ACTIVE = '#f5f5f5';
    var BTN_SHADOW_ACTIVE = 'none';
    var BTN_BORDER_ACTIVE = '1px solid #cfcfcf';
    var ACTIVE_BLUE = '#1976d2';
    var ACTIVE_BLUE_HOVER = '#1565c0';
    var ACTIVE_WOCHENTAG_WEEKEND = '#2e7d32';
    var ACTIVE_WOCHENTAG_WEEKEND_HOVER = '#1b5e20';
    var ACTIVE_WOCHENTAG_FT = '#fbc02d';
    var ACTIVE_WOCHENTAG_FT_HOVER = '#f9a825';
    var WOCHENTAG_OFF_FACE = '#e0e0e0';
    var WOCHENTAG_OFF_FACE_HOVER = '#d5d5d5';
    var WOCHENTAG_OFF_BORDER = '1px solid #bdbdbd';
    var WOCHENTAG_OFF_TEXT = '#616161';
    var ACTIVE_SHADOW = 'none';
    var ACTIVE_SHADOW_HOVER = 'none';
    var ACTIVE_BORDER = '1px solid #1976d2';
    var ACTIVE_BORDER_HOVER = '1px solid #1565c0';
    var DOTS_ICON_SIZE = 22;
    var BW_TAB1_DOTS_BG = '#e8e8e8';
    var BW_TAB1_DOTS_BG_HOVER = '#dddddd';
    var BW_TAB1_DOTS_TEXT = '#d32f2f';
    var ACTIVE_CHECK_SVG = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        '<path fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.5l5.5 5.5L19.5 7"/>' +
        '</svg>'
    );
    var ERASER_BODY = '#f48fb1';
    var ERASER_BODY_LIGHT = '#fce4ec';
    var ERASER_BODY_DARK = '#e91e63';
    var ERASER_METAL = '#78909c';
    var ERASER_METAL_DARK = '#455a64';
    var ERASER_LINE = '#9e9e9e';
    var ERASER_ICON_SIZE = 30;
    var ERASER_BTN_SIZE = 34;
    var ERASER_ICON_SRC = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        '<line x1="2" y1="20.5" x2="22" y2="20.5" stroke="' + ERASER_LINE + '" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path fill="' + ERASER_BODY + '" stroke="' + ERASER_BODY_DARK + '" stroke-width="1.8" stroke-linejoin="round" d="M4.2 19.2L7.8 6.8l11.2 2.8-3.6 12.4z"/>' +
        '<path fill="' + ERASER_BODY_LIGHT + '" stroke="none" d="M8.4 8.2l1.8 10.2 4.4 1.1-1.6-9.8z" opacity="0.85"/>' +
        '<path fill="' + ERASER_METAL + '" stroke="' + ERASER_METAL_DARK + '" stroke-width="1.4" stroke-linejoin="round" d="M17.2 8.2l2.2.6-3.4 11.8-2.2-.6z"/>' +
        '<line x1="8.8" y1="15.2" x2="14.8" y2="9.8" stroke="' + ERASER_BODY_DARK + '" stroke-width="1.3" stroke-linecap="round" opacity="0.45"/>' +
        '</svg>'
    );
    var ACTION_COLS = 4;
    var ACTION_WIDTH = BTN_SIZE * ACTION_COLS + GAP * (ACTION_COLS - 1) + 16;
    var TAB2_ACTION_COLS = 3;
    var TAB2_ACTION_WIDTH = BTN_SIZE * TAB2_ACTION_COLS + GAP * (TAB2_ACTION_COLS - 1) + 16;
    var BW_TAB_NR_COL_W = 40;
    var BW_TAB_AKTIV_COL_W = 56;
    var BW_TAB_NR_PAD_L = 12;
    var BW_TAB_NR_PAD_R = 4;
    var BW_TAB_COL_PAD_L = 16;
    var BW_TAB_COL_PAD_R = 16;
    var BW_TAB_ZEIT_RESERVE = 88;
    var BW_TAB_ZEIT_DIGITS_W = 40;
    var BW_TAB_ZEIT_INNER_W = BW_TAB_ZEIT_DIGITS_W + 4 + ERASER_BTN_SIZE + BW_TAB_ZEIT_RESERVE;
    var BW_TAB_ZEIT_COL_W = BW_TAB_COL_PAD_L + BW_TAB_ZEIT_INNER_W + BW_TAB_COL_PAD_R;
    var BW_WOCHENTAG_BTN_COUNT = 8;
    var BW_WOCHENTAG_GAP = 4;
    var BW_WOCHENTAG_PICKER_W = BTN_SIZE * BW_WOCHENTAG_BTN_COUNT + BW_WOCHENTAG_GAP * (BW_WOCHENTAG_BTN_COUNT - 1);
    var BW_TAB_WOCHENTAG_MIN_W = BW_WOCHENTAG_PICKER_W + BW_TAB_COL_PAD_L + BW_TAB_COL_PAD_R;
    var BW_TAB_WOCHENTAG_COL_W = BW_TAB_WOCHENTAG_MIN_W;
    var BW_TAB_EIN_COL_W = BW_TAB_AKTIV_COL_W;
    var ACTION_ICON_BASE = '/adapter/smart-watering/';
    var NAME_PENCIL_ICON_SRC = ACTION_ICON_BASE + 'Pencil.svg?v=' + BW_CSS_VER;
    var TAB2_CLOCK_LINES_ICON_SRC = ACTION_ICON_BASE + 'clock-lines.svg?v=' + BW_CSS_VER;
    var ACTION_ICON_SRCS = {
        edit: ACTION_ICON_BASE + 'action-edit.svg?v=1483',
        clone: ACTION_ICON_BASE + 'action-clone.svg?v=' + BW_CSS_VER,
        up: ACTION_ICON_BASE + 'action-up.svg?v=' + BW_CSS_VER,
        down: ACTION_ICON_BASE + 'action-down.svg?v=' + BW_CSS_VER,
        del: ACTION_ICON_BASE + 'action-del.svg?v=' + BW_CSS_VER,
        add: ACTION_ICON_BASE + 'action-add.svg?v=' + BW_CSS_VER
    };
    var EDIT_ICON_SRC = ACTION_ICON_SRCS.edit;
    var ROLE_TIPS = {
        edit: 'Ventil-Konfiguration (Inline-Panel)',
        clone: 'Diese Zeile kopieren',
        up: 'Eine Position nach oben verschieben',
        down: 'Eine Position nach unten verschieben',
        del: 'Diese Zeile löschen',
        delFirst: 'Diese Zeile löschen',
        add: 'Neues Ventil hinzufügen',
    };
    var TAB2_ROLE_TIPS = {
        edit: 'Spaltenanordnung wie Tab Ventile (kein Inline-Panel)',
        clone: 'Diese Schaltzeit-Zeile kopieren',
        up: 'Eine Position nach oben verschieben',
        down: 'Eine Position nach unten verschieben',
        del: 'Schaltzeit löschen (control.timer.scheduleN)',
        delFirst: 'Zeile 1 zurücksetzen (Schaltzeit1 bleibt, DPs bleiben erhalten)',
        add: 'Neue Schaltzeit anlegen (control.timer.scheduleN)',
    };
    var PUMP_ROLE_TIPS = {
        edit: 'Zusatzfunktionen dieser Pumpe',
        clone: 'Diese Zeile kopieren',
        up: 'Eine Position nach oben verschieben',
        down: 'Eine Position nach unten verschieben',
        del: 'Diese Zeile löschen',
        delFirst: 'Zeile 1 bleibt',
        add: 'Neue Zeile hinzufügen',
    };
    var FIELD_TIPS = {
        name: 'Name der Bewässerungszone oder des Ventils (z.B. Ventil1)',
        objectId: 'ioBroker-Datenpunkt zum Aktor (z.B. shelly.0.Relay0)',
        activeOn: 'Ventil ist aktiv – klicken zum Deaktivieren',
        activeOff: 'Ventil ist inaktiv – klicken zum Aktivieren',
        zeitOn: 'Zeitsteuerung ist aktiv – klicken zum Deaktivieren',
        zeitOff: 'Zeitsteuerung ist inaktiv – klicken zum Aktivieren',
        clear: 'Eingabe löschen',
        dots: 'Objekt-ID auswählen (Datenpunkt-Picker)'
    };
    var TAB2_FIELD_TIPS = {
        activeOn: 'Feste Uhrzeit ist aktiv – Astro ist aus. Klicken schaltet die Uhrzeit aus.',
        activeOff: 'Feste Uhrzeit ist aus – klicken schaltet auf Uhrzeit und Astro aus.',
        zeitOn: 'Zeitsteuerung ist aktiv – klicken zum Deaktivieren',
        zeitOff: 'Zeitsteuerung ist inaktiv – klicken zum Aktivieren',
        zeit: 'HH:MM eintippen oder Uhr-Symbol / Doppelklick für digitale Zeitauswahl.',
        wochentag: 'Wochentage Mo–So je Schaltzeit (SchaltzeitN.monday … TagSo)',
        wochentagFt: 'Feiertage: Fenster für Bundesland oder Land und den Feiertags-Datenpunkt',
        astroEinOn: 'Astro-Zeit ist aktiv – feste Uhrzeit ist aus. Klicken schaltet Astro aus.',
        astroEinOff: 'Astro-Zeit ist aus – klicken schaltet auf Astro und die Uhrzeit aus.',
        astroTyp: 'Astro-Ereignis (SchaltzeitN.astroType)',
        astroOffset: 'Verschiebung in Minuten (SchaltzeitN.AstroOffset)',
        astroSettings: 'Astro-Typ und Verschiebung einstellen',
        clear: 'Zeit-Eingabe löschen',
    };
    var HEADER_TIPS = {
        'Nr': 'Laufende Nummer',
        'An/Aus': 'Ventil aktivieren oder deaktivieren',
        'An / Aus': 'Ventil aktivieren oder deaktivieren',
        'On / Off': 'Ventil aktivieren oder deaktivieren',
        'Aktiv': 'Ventil aktivieren oder deaktivieren',
        'Name': 'Name der Bewässerungszone / des Ventils',
        'Objekt-ID-Sprinkler': 'Datenpunkt zum Magnetventil oder Aktor',
        'Objekt-ID': 'Datenpunkt zum Magnetventil oder Aktor',
        'Aktionen': 'Bearbeiten, Kopieren, Sortieren und Löschen'
    };
    var TAB2_HEADER_TIPS = {
        'Nr': 'Laufende Nummer der Schaltzeit',
        'Aktiv': 'Schaltzeit ein- oder ausschalten (SchaltzeitNAktiv)',
        'Active': 'Schaltzeit ein- oder ausschalten (SchaltzeitNAktiv)',
        'Zeit': 'Feste Uhrzeit (HH:MM) für SchaltzeitN',
        'Time': 'Fixed time (HH:MM) for SchaltzeitN',
        'Nächste Zeitschalt': 'Feste Uhrzeit oder nächste Astro-Schaltzeit (24h)',
        'Wochentag?': 'Mo–So und FT (Feiertage) je Schaltzeit',
        'Wochentage/Feiertage': 'Mo–So und Feiertage je Schaltzeit',
        'Weekday?': 'Applies on Mo–Su for this Schaltzeit (SchaltzeitN.monday…TagSo)',
        'Weekdays/Holidays': 'Weekdays and holidays for this Schaltzeit',
        'Ein': 'Astro-Zeitschaltuhr ein/aus (SchaltzeitN.Astro)',
        'On': 'Astro time switch on/off (SchaltzeitN.Astro)',
        'Astrozeitschaltuhr': 'Astro-Einstellungen je Schaltzeit',
        'Astro time switch': 'Astro settings per Schaltzeit',
        'Aktionen': 'Kopieren, Sortieren, Schaltzeit anlegen oder löschen'
    };

    var TANK_ROLE_TIPS = {
        edit: 'Pegelsteuerung dieses Tanks',
        clone: 'Diese Zeile kopieren',
        up: 'Eine Position nach oben verschieben',
        down: 'Eine Position nach unten verschieben',
        del: 'Diese Zeile löschen',
        delFirst: 'Zeile 1 bleibt',
        add: 'Neuen Tank hinzufügen',
    };

