# smart-watering

The adapter name is smart-watering. The package is `iobroker.smart-watering`.

Read the list first. Then set up the valves, the schedule, the pump and the tank. Each step has a picture of the current page.

The visualization is a usable pattern. Adapt it to your own garden. In the vis editor you move cards, leave out what you do not need, and put in your own pictures. The data points stay the same.

## Install

Open **Adapters** in ioBroker. Search for smart-watering, add an instance and start it. The dot next to the name must be green.

## What this adapter needs

The schedule, the valves, the pump and the tank run inside this adapter. You control them through states, so any visualization can use them. `sendTo` reaches the same functions. Vis 2 is only the supplied garden picture. It is not required.

The built-in engine opens the valves at the set time. This adapter does not install the JavaScript adapter, and it does not need it.

A public holiday is a yes or no. The state `control.timer.holidayCalendar` stays empty until you choose a source. Write the id of any state that is true on a holiday. This adapter does not require a holiday adapter.

## The supplied picture

The picture is a pattern for Vis 2. Skip this section if you do not use that view.

The web server shows the pages in the browser. It is often already there. Search name `web`.

In the pattern, `vis-timeandweather` draws the clock and the date, and `vis-2-widgets-gauges` draws the remaining-time ring. If you remove the clock or the ring from the view, you can skip that program. Restart Vis 2 once so the windows arrive.

The sprinkler cards ship with this adapter. No extra program is required for them. The weather symbols live in the adapter image folder.

## So temperature and rain show a number

One weather service is enough. The simple choice is `open-meteo-weather`. It needs no account. If you already use `daswetter` or `weatherunderground`, keep that one.

**Open-Meteo Weather.** Temperature, humidity and rain. Search name `open-meteo-weather`.

## Only if you want a message on your phone

Otherwise leave the Messages tab alone. One service is enough.

- **WhatsApp.** Search name `whatsapp-cmb`. The older name is `whatsapp`.
- **Telegram.** Search name `telegram`.
- **Email.** Search name `email`.
- **Pushover.** Search name `pushover`.

## How watering runs

It starts at the configured time. The valves run in order, lowest number first. With parallel mode off, one valve runs and the others wait. With parallel mode on, the selected valves run at the same time. The rest of the row waits until that group is finished.

Each valve stays open for the minutes set as duration. In one round every valve gets that single duration. If repeats is higher than 1, the same valve runs again in the next round. A short pause sits between two valves. When all rounds are done, the system stays quiet.

The total time of a valve is duration times repeats. While the valve runs, the ring on the tile shows how much of that time is left.

### A threshold can pause a valve

Moisture, temperature or the water level can pause a run. The valve closes. The remaining time stays where it is. It continues only when the threshold is clear again.

If the level falls below the lower value, the tank switches the selected pump on until the upper value is reached. The same valve then continues at the same point. The other valves wait.

If the threshold is already too high before the start, for example after too much rain, the whole round stays off. A single valve with a blocked threshold is skipped. The others keep running.

### What leaves a valve out

Repair: this valve stays closed and is skipped. The locked-valve list names it. Maintenance: the valve stays open so you can set the water jet and the angle. The time program skips it while that lasts. Night rest on the pump and the winter pause hold the start.

The Active switch on the pump lets the output follow the controller. With no watering, the output stays off. Invert on/off turns that signal around. The on-delay and the off-delay belong to the pump output and apply to the valves of that pump.

## If the program hangs or has to restart

This is the safeguard.

If the adapter freezes, its clock stops. It cannot close valves or switch pumps off by itself. The outputs stay as they were last set. Restart the adapter. While it is frozen and water keeps running, close the valve or the pump at the device.

On a stop and on the next start, open valves close. A valve in maintenance stays open. The pumps switch off when the adapter stops. The interrupted round does not continue. The remaining time and the repeat of that round are over. Clock times, time control and the winter pause stay as you set them. The next run is the next planned start. With no valve in the valve list, watering does not start.

If the process is killed so hard that the stop never runs, the next start still closes valves that are still on. Pumps switch off only on a clean stop. If a pump is still on afterwards, stop and start the adapter once, or switch that output off by hand.

## How to set it up

Always press **Save** at the bottom left. Otherwise the next open shows the previous values again. In the pencil window, press **Apply** for the same reason.

### 1 The sprinklers

Tab **Valve selection**. One row per sprinkler, with a name and an object id. The name is shown on the tile. The pencil opens duration, repeats and the thresholds. Green is watered, red is not, white has no threshold. Orange is repair, light orange is maintenance.

### 2 The schedule

Tab **Schedule**. Leave the time-control switch on, or nothing waters on its own. The boxes are the weekdays. FT is the public holiday. Astro ties the time to sunrise or sunset. The winter pause holds the automatic run for the named period.

### 3 The pump

Tab **Pump control**. Active turns automatic mode on, and the output then follows the controller. The pencil opens the conditions. Valve-controlled picks the valves of this pump. If the box is clear, the first pump follows every valve. Extra control shows thresholds, an analog switch, flow and the timers. Current shows the output. Rows with no value stay closed, and the output status stays visible.

### 4 The message

Tab **Messages**. Leave everything off if you want no message. Otherwise turn one switch on and press **Test**. If the message arrives, the setup is right. It names the next start, the valve and a fault. The email subject is Irrigation.

### 5 The tank

Tab **Water tank**. Several tanks. The object id is the fill level. The pencil opens three cards. Control pump picks pumps from pump control; output and invert stay there. The lower value switches the pump on, the upper value switches it off. Display active places exactly one element into the vis editor: standard, own picture, water level or level gauge. The box then turns off again.

## How to read the garden picture

The picture is the pattern. Remove what you do not need in the vis editor. Put your own pictures in place of the supplied ones.

### 6 The overview

The picture for each day. At the top, the valves with name, moisture and switch. The on/off switch at the top left holds watering. Weather and sun sit on the right. Short status is at the bottom left, tank, pipe and pumps at the bottom right. The two buttons at the bottom right open Quick change and the history.

### 7 Quick change

Here you switch automatic mode, winter pause, the valve thresholds, and night rest plus invert for the pumps. The All box writes valve time and repeats into every valve.

### 8 Times, thresholds and history

Switch times lists the planned times and whether they are on or off. Thresholds shows weather, valves and pumps, and the list keeps scrolling. The history names the last runs and the pump messages.

## If something stays empty

Temperature or rain shows no number: the weather service is missing, or the dot is not green.

The ring is missing while a valve runs: the remaining-time ring for vis-2 is missing, or you removed the ring from the pattern.

Clock or date is missing: Time and date is missing, or you removed the clock from the pattern.

A public holiday does not pause watering: `holidayCalendar` is empty, or the state you entered is not true.

The sprinkler cards are missing in the supplied picture: restart Vis 2 once after the update.

A deleted pump is still in the picture: restart the adapter once. The card is then removed from the view.

## Changelog

### **WORK IN PROGRESS**

- Synchronizes valve, loop, and "all valves" controls with their actual states.
- Uses canonical English IDs for notification settings and migrates existing configurations.
- Restores configurable automatic notifications and shows the current settings in the admin UI.
- Adds visual feedback to the notification test button and excludes historical backups from the npm package.

### 0.3.17 (2026-12-28)

- Corrects German channel labels and the garden pump status default while preserving custom valve and pump names.
- Uses English-first admin object names and error messages, with German localization for the Astro dialog.
- Creates and migrates VIS-2 bindings for every adapter instance number without changing custom layouts.
- Moves the documentation to the required `doc/` directory.

### 0.3.16 (2026-12-26)

- Completes all ioBroker languages for the notification style options.
- Includes the numeric weather default correction from 0.3.15.

### 0.3.15 (2026-12-26)

- Removes invalid `def: null` entries from the four numeric weather measurement objects.
- Keeps runtime handling of missing measurements unchanged and adds a regression test.

### 0.3.14 (2026-12-25)

- Fixes schedule synchronization after saving in Admin or restarting the adapter.
- Newer Admin settings take precedence over stale states, while later VIS changes remain preserved.
- Adds regression tests for activation, time, weekdays and repeated adapter starts.

### 0.3.13 (2026-12-25)

- Fixes migration of legacy flat and grouped irrigation schedules.
- Preserves configured times, activation, weekdays, astro settings and holidays without replacing existing schedule channels.
- Adds regression tests for migrated timer values and existing schedule channels.

### 0.3.12 (2026-12-25)

- Improves tank filling: running valves pause during filling and resume with their exact remaining time in manual and automatic operation.
- Uses the tank level sensor selected in the instance settings and supports the documented 5/100 percent display without a sensor.
- Repairs VIS-2 status messages for winter pause and night quiet and synchronizes changed valve names without replacing custom layouts.
- Expands the German and English help and documentation.
- Limits `common.news` to the current fully translated release entry.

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

Older changelog entries are available in [CHANGELOG_OLD.md](CHANGELOG_OLD.md).

## License

Copyright (c) 2026 Jochen-Lip <jochen.lip@gmail.com>

MIT License. The full text is in [LICENSE](LICENSE).
