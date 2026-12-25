# smart-watering – a simple guide

This guide takes you from your first valve to automatic garden watering. No programming knowledge is needed.

**The basics:** A **valve** supplies water to a sprinkler. A **pump** moves the water. A **tank** stores it. A **threshold** is a measured condition that permits or stops watering.

The supplied visualization is a ready-to-use example. Move cards, remove elements and use your own pictures. Saved settings and object IDs remain unchanged.

## 1. Installation and first test

1. In ioBroker open **Adapters** and search for **smart-watering**. The package is `iobroker.smart-watering`.
2. Create and start an instance. Its connection indicator must be green.
3. Under **Valve selection**, start with one valve: enter a name and the object ID of its switch output.
4. Use the pencil to set **Watering duration** to 1 minute and **Repetitions** to 1. Select Apply, then **Save** at the bottom left.
5. Start this valve with **On** in the garden view or valve selection. Check that it opens, the remaining time counts down and it closes after one minute.
6. If a pump is required, configure it under **Pump control** before this test. Test first without thresholds and without parallel operation.

**Before testing:** Make the water supply available and supervise the test. Especially with inverted outputs, confirm that the pump is actually off when the display says “Off”.

## 2. Required and optional items

- **Required:** at least one valve with its own object ID and a configured duration.
- **Required for automatic mode:** time control enabled, at least one active schedule and a matching weekday.
- **Depending on your system:** pumps, tanks, sensors and weather sources.
- **Optional:** VIS-2, notifications, astro times, parallel operation and flush cycling.

Control runs entirely inside this adapter. The JavaScript adapter is not required. Other visualizations and `sendTo` can use the same ioBroker states.

## 3. Manual or automatic?

**Manual** means that you switch a valve on yourself. It uses its saved duration and repetitions. Additional valves switched on join the current queue without interrupting the active valve. Repair, safety and threshold restrictions still apply.

**Automatic** means that a schedule starts the queue. Time control and the individual schedule row must be enabled. After all rounds have finished, everything closes again.

The main **On/Off** switch in the garden view stops watering. In automatic mode, the loop display is for monitoring; configure the actual sequence in the adapter settings.

## 4. How watering runs

Without parallel operation, selected valves run one after another, lowest number first. Each valve stays open for its **Watering duration** in minutes. A short pause separates valves.

**Repetitions** add rounds: a duration of 10 minutes with 2 repetitions waters twice for 10 minutes, for a total of 20 minutes. The other selected valves also run in each round. The ring shows the total remaining time.

**Parallel operation:** Open the first valve's pencil, enable parallel operation and select its partners. This group runs together. Only after the entire group finishes does the remaining queue continue. Example: valves 1 and 3 run together, then valve 2. Pumps offer the same type of grouping.

A threshold that already blocks a valve skips that valve while the others continue. If a restriction occurs during a run, the valve closes and its remaining time is retained. Once permitted again, exactly that remaining time continues.

## 5. Valve selection and editor

![Valve selection](admin/vis-bilder/seite-einstellung-ventile.png)

Create one row per sprinkler with **Active**, a clear **Name** and its **Object ID (output)**. The output must be the valve's real switch state. Each object ID may be used only once. Without a valid output, the adapter cannot operate the device.

Click a row to select it. The pencil or a double-click opens its details. Select **Apply**, then do not forget **Save** at the bottom left.

| Color or switch | Meaning |
| --- | --- |
| Green | Every enabled condition permits watering. |
| Red | A condition blocks this valve; it will not be watered. |
| White | No threshold is enabled. |
| Orange / Repair | The valve stays closed and is excluded everywhere. The left checkbox in valve selection locks the valve. |
| Light orange / Maintenance | The valve may remain open continuously while you adjust sprinklers. Schedules exclude it. The right checkbox controls maintenance. Turn it off after the work. |
| All valves | Copies the entered duration and repetitions to every valve. Check first that this is intended. |

## 6. Thresholds: when may watering run?

A sensor supplies a measured value. **Use thresholds** enables the check. Without this checkbox or a sensor, that condition is not evaluated.

- **Humidity:** With the normal upper limit, overly wet soil blocks the start. “Invert threshold” reverses the direction.
- **Temperature:** Limits can protect against unsuitable temperatures. Follow the “Upper” or “Lower” direction shown in the editor.
- **Weather thresholds:** Air humidity, temperature, rain today and rain tomorrow can additionally permit or block watering. Disabled weather items never obstruct a run.
- **Safety / dry run:** As a **Switch**, choose whether “On blocks” or “Off blocks”. As **Digital**, evaluate a fill level with lower and upper thresholds.

**Flush cycling:** The valve alternates between open and closed. **On duration** is the time with water and **Off duration** is the pause, both in seconds. Cycling applies during manual and automatic operation and, when enabled, maintenance. Leave it off for ordinary sprinklers.

![Thresholds](admin/vis-bilder/seite-schwellen.png)

**Tank pause example:** A valve has 30 minutes remaining. The tank reaches its lower limit: the valve closes, the filling pump starts and the display stays at 30 minutes. When the tank reaches its upper limit, filling stops and the same valve continues with exactly 30 minutes. It does not restart at the full duration.

## 7. Schedules: clock, weekdays and astro

![Time settings](admin/vis-bilder/seite-einstellung-zeiten.png)

**Time control** is the master switch for all automatic starts. In each row, configure **Active**, the time and weekdays. **FT** denotes a public holiday.

For holidays, enter in `control.timer.holidayCalendar` the object ID of a state that is true on a holiday. Configure the third-party holiday adapter in its own settings. Without a source, or when its value is false, the day is not treated as a holiday.

**Astro:** Instead of a fixed clock time, a start can follow sunrise, sunset or twilight. Use **Before/After** and minutes to shift it, for example sunset + 20 minutes. Optional earliest and latest limits constrain the calculated time. The coordinates configured in ioBroker must be correct.

## 8. Winter pause and night quiet

| Function | What it does | When does it end? |
| --- | --- | --- |
| **Winter pause** | No automatic start during the selected period. Choose From and Until under “Period”, then enable winter pause. | After the end date or after disabling it, the next valid start is possible. |
| **Night quiet, all pumps** | The shared restriction in Time settings applies to all pumps. Periods such as 22:00 to 06:00 may cross midnight. | After the quiet period, the next valid start is possible. |
| **Night quiet for one pump** | An additional restriction in the pump editor applies only to that pump. | The shared night quiet always takes priority. |

The garden view shows **Winter pause** or **Night quiet** as the reason why no automatic start is possible. “No winter pause” means only that this particular restriction is inactive. Other conditions, such as weekday, thresholds or night quiet, may still prevent a start.

## 9. Pump control

![Pump control](admin/vis-bilder/seite-einstellung-pumpen.png)

Give each pump a name and its own **output object ID**. **Active** permits automatic control. With **Valve-controlled**, choose exactly the valves for which this pump should run. Without this assignment, the first pump follows all valves.

The live column shows output, output status and settings. It is for monitoring and does not switch the hardware.

- **Repair:** This pump stays off and is excluded.
- **Maintenance:** Use only for deliberate service work and disable it afterwards.
- **Parallel operation:** Selected pumps run together. Partners must be active and free from restrictions.
- **Thresholds:** A level or limit switch can turn the pump on and off. “Invert threshold” changes between upper and lower direction.
- **Analog switch:** The dry-run contact permits with On and blocks with Off. On and off durations delay the response in seconds.
- **Flow meter:** If flow falls below the minimum, the pump stops for protection.
- **Timer:** Switch-on and switch-off delays can be enabled separately and configured in minutes and seconds.
- **Invert on/off:** For outputs whose hardware works in reverse. Always confirm this in a test.

## 10. Water tank and filling

![Water tank](admin/vis-bilder/seite-einstellung-wassertank.png)

Create and enable a tank, then select the real measured value under **Object ID (level)**. In the pencil editor, enable **Control pump** and choose one or more pumps from Pump control. The actual output and inversion are configured on the pump.

With source **Value**, filling starts at the lower value and stops at the upper value. Switch-on and switch-off delays are in seconds. “Pause loop until filling stops” holds watering and preserves the remaining time.

**Without a sensor – special exception only:** Leave the object ID empty, select source **Switch** and choose a filling pump. The adapter then displays a substitute value, not a measured level: pump off = **5%**, pump on = **100%**. This does not mean the tank is actually 5 or 100 percent full.

**Appearance:** Enable “Display active”, choose Standard, Own picture, Water level or Level display, then select Apply. Exactly that element is placed in the VIS editor. The checkbox then turns off again.

## 11. Notifications

If you do not want messages, leave everything disabled. Otherwise install and configure one service in its own adapter:

- **WhatsApp:** `whatsapp-cmb`, formerly `whatsapp`.
- **Telegram:** `telegram`, plus recipient or chat ID.
- **Email:** `email`, plus destination address. Subject: Bewässerung.
- **Pushover:** `pushover`.

Choose notification style Normal, Short, Detailed or Custom selection. “Wait before sending” delays a message, “Silent message” sends without an alert and “Only on error” suppresses routine messages. Further checkboxes select content such as next start, current valve, start/stop, tank, pump status, schedules, maintenance or custom text.

After saving, always use **Test**. Only a received test message confirms the delivery path.

## 12. Weather and VIS-2

One weather service is sufficient for temperature, humidity and rain. `open-meteo-weather` needs no account; `daswetter` or `weatherunderground` can also be used. Normal watering still works without a weather service, but weather values and weather thresholds are unavailable.

The VIS-2 example uses the `web` adapter. Clock and date come from `vis-timeandweather`, and the remaining-time ring from `vis-2-widgets-gauges`. If you remove these elements, the corresponding widget adapters are unnecessary. Restart VIS-2 once after an update.

## 13. Garden view, quick changes and history

![Overview](admin/vis-bilder/seite-uebersicht.png)

The top shows valves with name, humidity, switch and remaining time. Weather and sun are on the right. Short status, tank, line and pumps are below. Messages such as tank pause, night quiet, winter pause, repair or maintenance explain why watering is not running.

**Quick changes:** Change automatic mode, winter pause, valve thresholds, night quiet and pump inversion here. “All” copies valve time and repetitions to every valve. Afterwards verify the values in Valve selection.

**Schedules, thresholds and history:** The lists show planned times, permissions and restrictions. History helps you review recent runs and pump messages.

## 14. Restart, crash and power failure

**Important:** A frozen process cannot switch outputs. If water continues running, close the valve or pump directly at the device and restart the adapter. Where water damage is possible, an independent hardware shutoff is advisable.

On a clean shutdown and at the next start, open valves are closed. A valve in maintenance remains open. Pumps switch off on a clean shutdown. An interrupted watering round is **not resumed** after a restart; its remaining time and repetition are discarded. Schedules, time control, winter pause and saved settings remain intact. The next run is the next scheduled start.

After a hard crash or power failure, the next start closes valves that are still open. If a pump remains on afterwards, stop and start the adapter cleanly once, or switch that output off manually.

## 15. Quick troubleshooting

- **Automatic mode does not start:** Check time control, active schedule row, time, weekdays, winter pause, night quiet, available valves and holiday source.
- **A valve does not switch:** Check the green instance, correct and unique object ID, repair, thresholds and dry-run contact; also test the hardware.
- **A pump does not switch:** Check Active, output, valve assignment, night quiet, repair, switch, minimum flow and delays.
- **Tank does not resume watering:** Check the filling pump and “Pause loop”. Filling must actually stop at the upper value before the retained remaining time can continue.
- **Old values reappear:** Use Apply in the editor and then Save at the bottom left.
- **Weather is empty:** Check the weather service and its green connection. Without a source there are no measurements.
- **Ring or clock is missing:** Install the corresponding widget adapter or restore the removed element in the VIS example.
- **Valve cards are missing after an update:** Restart VIS-2. A deleted pump disappears from the example after a smart-watering restart.

**Language:** The guide follows the language detected in ioBroker. German is loaded for a German language setting; other or unrecognized languages receive English. Technical object IDs always remain English so scripts and visualizations work independently of language.

## Changelog

### 0.3.11 (2026-12-21)

- Fixes manual activation of `valveN.config.maintenance`, including valve 2: repair mode is no longer reset when the valve has no configured output.
- Repair remains manually switchable during startup and closes an existing output as required.
- The separate `config.underMaintenance` output test still requires an output and remains subject to night-rest and repair safety locks.

### 0.3.10 (2026-12-21)

- Fixes configured pumps in manual valve operation: the pump follows the active assigned valve, never a waiting valve, and switches off after the run.
- Applies pump on/off delays from the first control pass instead of bypassing them during initialization.
- Makes the dry-run contact a real safety permission for valve-controlled runs and prevents it from starting the pump on its own.
- Applies the flow-meter safety stop to manual valve-controlled pumps and preserves inversion, repair, maintenance and night-rest priorities.
- Re-verifies single-valve manual queues, valve 2 reactivation and the countdown output watchdog.

### 0.3.9 (2026-12-21)

- Manual loops now water exactly one valve at a time; manually queued valves may remain On without opening their outputs or showing the watering animation.
- Repeated manual On reactivates a paused or completed queued valve, including valve 2, without restarting the currently active valve.
- Both runtimes force every output without an active countdown off, with the explicit maintenance output test as the only exception; repair and night-rest locks remain effective.
- Automatic parallel partners remain limited to the current queue, and the flush, threshold, water-level, pump and pause safety behavior is regression-tested.

### 0.3.8 (2026-12-21)

* Fixes single-valve loops: configured parallel partners outside the current loop queue no longer open.
* Allows previously unselected valves to join a running manual loop and keeps their VIS On/Off state acknowledged until their turn.
* Applies the same manual enable handling to both runtimes while preserving repair, maintenance, threshold and safety locks.

### 0.3.7 (2026-12-21)

- Restores the required loop order: automatic mode runs all selected valves in sequence; a direct manual run starts with the first switched valve and then continues with the selected valves.
- Additional manual valves join the running queue without restarting the first valve. A blocked requested valve still never falls through to another valve.
- Verifies parallel groups and flush cycling in both runtimes. Flush timers stop on pause and cannot reopen a paused valve; repair and the separate maintenance output test remain intact.
- Repairs all-valve presets and threshold updates, including valve 32, separate humidity/temperature inversion, water-level comparison and safety-time direction.

### 0.3.6 (2026-12-21)

- Fixes loop queues for up to 32 valves: automatic and global manual runs use only selected valves.
- A direct manual start is restricted to the requested valve; a blocked valve 2 can no longer fall through to valve 3.
- Every requested start 1–32 is tested against its own hardware output, including the selected sequence 2 → 4 → 32.
- Restores complete water-time threshold field names and avoids four phantom default valves in the JavaScript runtime.

### 0.3.5 (2026-12-20)

- Fixes repeated adapter restarts caused by 0.3.4 writing recovered settings to `system.adapter.*` during startup.
- Restores the non-writing startup behavior of 0.2.34 while retaining non-destructive runtime recovery.
- Runtime configuration is restored in memory only; native instance changes remain limited to explicit Admin saves/commands.
- Keeps the VIS-2 template update from 0.3.4 and verifies the quick view with populated and delayed state delivery.

### 0.3.4 (2026-12-20)

- Restores Admin tables and scalar settings from existing runtime states even when native contains factory rows with the same row count.
- Writes recovered instance settings through the foreign-object API, preserving valve names and VIS changes across restarts.
- Forces installed VIS-2 projects with legacy bindings to update; earlier releases incorrectly kept template version 28 unchanged.
- Verified all 204 original state definitions, 134 runtime bindings and all nine VIS views with populated upgrade data.

### 0.3.3 (2026-12-20)

- Updates no longer delete schedule, valve or pump states because an Admin table is missing or stale.
- Existing `06:00` and `18:00` schedules remain intact; configured times are never treated as disposable defaults.
- Interrupted ID migrations recover the user's legacy value when the canonical state still contains only its default.
- Restores missing Admin table rows from existing states and persists `timeEvents` in the correct native location.
- Preserves state values, acknowledgement/metadata, winter dates and `common.custom` logging configurations.
- Migrates all nine encoded VIS-2 scripts, including dynamic valve, pump, schedule, lock, threshold and weather paths.
- Adds repeatable upgrade regression tests and browser verification for every supplied VIS view.

### 0.3.2 (2026-12-20)

- Restored the time schedule controls in the German Admin interface.
- Time inputs, weekday/holiday buttons, Astro switches and Astro settings are available again.
- No adapter runtime or object-ID changes.

### 0.3.1 (2026-12-20)

- Added the historical changelog link required for repository admission.
- Release through GitHub Actions trusted publishing to provide npm provenance.
- No adapter runtime changes compared with 0.3.0.

### 0.3.0 (2026-12-20)

- Canonical English object IDs across adapter, Admin and supplied VIS-2 view.
- Automatic migration preserves object values, metadata and `common.custom` settings.
- Objects with custom History/SQL/InfluxDB configuration are protected from normal deletion.
- English log messages, language-aware help and responsive Admin tables/dialogs.
- Third-party holiday adapter configurations are no longer modified.

**Upgrade note:** Existing objects are migrated automatically at startup. Back up ioBroker before upgrading and update custom scripts or visualizations that still reference the former German IDs.

### 0.2.34 (2026-12-03)

- Same setup as 0.2.33. The package check is clean, so this version can be installed from npm.

### 0.2.33 (2026-12-03)

- The supplied view, its pictures and admin tabs 1 to 7 match the current setup for a new installation.
- Every valve from 1 to N needs an output. Without one, switch-on, maintenance and repair stay off.
- Without a fill-level source the tank shows no level.

### 0.2.32 (2026-12-02)

- After installation the garden pump stays off in VIS (`displays.gardenPump` = false) when night quiet is disabled.

### 0.2.31 (2026-12-02)

- The supplied view reads the instance smart-watering.0.

### 0.2.30 (2026-12-02)

- The changelog lists the published npm version.

### 0.2.29

- The notes list only the current releases, and the local sources-dist.json is removed.

### 0.2.28

- Titles, logs and the supplied script use the name smart-watering.

### 0.2.27

- The adapter name is smart-watering. New instances use `smart-watering.0`.

Older changelog entries are available in [CHANGELOG_OLD.md](../../CHANGELOG_OLD.md).

## License

Copyright (c) 2026 Jochen-Lip <jochen.lip@gmail.com>

MIT License. The full text is in [LICENSE](LICENSE).
