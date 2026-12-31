# Older changelog entries

### 0.2.26

- The English title is smart-watering. The package name in this release is still beregnungswerk.
- The built-in engine does not install the JavaScript adapter.
- Vis 2 stays optional. Control remains on states and sendTo.
- A holiday applies only when you choose the state. The old holiday-adapter default is cleared.

### 0.2.25

- Stopping the adapter also switches configured pumps off. stopEngine is always available to the engine.
- Startup no longer stops when a state subscription does not return a promise.

### 0.2.24

- The engine reads the instance configuration once at start. Runtime paths follow the current instance.

### 0.2.23

- Messages can include every active valve. The mode switch says Manual, and the tank help text is corrected.

### 0.2.22

- A new install has no preset place or instance paths. The JavaScript adapter is optional. Loop membership comes from each valve.

### 0.2.21

- Installing the adapter replaces an older stock view, including the Winterpause name and the current valve header.

### 0.2.20

- The view uses the name Winterpause, the same name as the schedule tab.

### 0.2.19

- A new system gets the current view: on/off text, winter pause, pipe and valve states. The stock pattern is refreshed. Foreign inputs and outputs stay out.
## 0.3.15 (2026-12-26)

- Removes invalid `def: null` entries from the four numeric weather measurement objects.
- Keeps runtime handling of missing measurements unchanged and adds a regression test.

## 0.3.14 (2026-12-25)

- Fixes schedule synchronization after saving in Admin or restarting the adapter.
- Newer Admin settings take precedence over stale states, while later VIS changes remain preserved.
- Adds regression tests for activation, time, weekdays and repeated adapter starts.

## 0.3.13 (2026-12-25)

- Fixes migration of legacy flat and grouped irrigation schedules.
- Preserves configured times, activation, weekdays, astro settings and holidays without replacing existing schedule channels.
- Adds regression tests for migrated timer values and existing schedule channels.

## 0.3.12 (2026-12-25)

- Improves tank filling: running valves pause during filling and resume with their exact remaining time in manual and automatic operation.
- Uses the tank level sensor selected in the instance settings and supports the documented 5/100 percent display without a sensor.
- Repairs VIS-2 status messages for winter pause and night quiet and synchronizes changed valve names without replacing custom layouts.
- Expands the German and English help and documentation.
- Limits `common.news` to the current fully translated release entry.

## 0.3.11 (2026-12-21)

- Fixes manual activation of `valveN.config.maintenance`, including valve 2: repair mode is no longer reset when the valve has no configured output.
- Repair remains manually switchable during startup and closes an existing output as required.
- The separate `config.underMaintenance` output test still requires an output and remains subject to night-rest and repair safety locks.

## 0.3.10 (2026-12-21)

- Fixes configured pumps in manual valve operation: the pump follows the active assigned valve, never a waiting valve, and switches off after the run.
- Applies pump on/off delays from the first control pass instead of bypassing them during initialization.
- Makes the dry-run contact a real safety permission for valve-controlled runs and prevents it from starting the pump on its own.
- Applies the flow-meter safety stop to manual valve-controlled pumps and preserves inversion, repair, maintenance and night-rest priorities.
- Re-verifies single-valve manual queues, valve 2 reactivation and the countdown output watchdog.

## 0.3.9 (2026-12-21)

- Manual loops now water exactly one valve at a time; manually queued valves may remain On without opening their outputs or showing the watering animation.
- Repeated manual On reactivates a paused or completed queued valve, including valve 2, without restarting the currently active valve.
- Both runtimes force every output without an active countdown off, with the explicit maintenance output test as the only exception; repair and night-rest locks remain effective.
- Automatic parallel partners remain limited to the current queue, and the flush, threshold, water-level, pump and pause safety behavior is regression-tested.

## 0.3.8 (2026-12-21)

* Fixes single-valve loops: configured parallel partners outside the current loop queue no longer open.
* Allows previously unselected valves to join a running manual loop and keeps their VIS On/Off state acknowledged until their turn.
* Applies the same manual enable handling to both runtimes while preserving repair, maintenance, threshold and safety locks.

## 0.3.7 (2026-12-21)

- Restores the required loop order: automatic mode runs all selected valves in sequence; a direct manual run starts with the first switched valve and then continues with the selected valves.
- Additional manual valves join the running queue without restarting the first valve. A blocked requested valve still never falls through to another valve.
- Verifies parallel groups and flush cycling in both runtimes. Flush timers stop on pause and cannot reopen a paused valve; repair and the separate maintenance output test remain intact.
- Repairs all-valve presets and threshold updates, including valve 32, separate humidity/temperature inversion, water-level comparison and safety-time direction.

## 0.3.6 (2026-12-21)

- Fixes loop queues for up to 32 valves: automatic and global manual runs use only selected valves.
- A direct manual start is restricted to the requested valve; a blocked valve 2 can no longer fall through to valve 3.
- Every requested start 1–32 is tested against its own hardware output, including the selected sequence 2 → 4 → 32.
- Restores complete water-time threshold field names and avoids four phantom default valves in the JavaScript runtime.

## 0.3.5 (2026-12-20)

- Fixes repeated adapter restarts caused by 0.3.4 writing recovered settings to `system.adapter.*` during startup.
- Restores the non-writing startup behavior of 0.2.34 while retaining non-destructive runtime recovery.
- Runtime configuration is restored in memory only; native instance changes remain limited to explicit Admin saves/commands.
- Keeps the VIS-2 template update from 0.3.4 and verifies the quick view with populated and delayed state delivery.

## 0.3.4 (2026-12-20)

- Restores Admin tables and scalar settings from existing runtime states even when native contains factory rows with the same row count.
- Writes recovered instance settings through the foreign-object API, preserving valve names and VIS changes across restarts.
- Forces installed VIS-2 projects with legacy bindings to update; earlier releases incorrectly kept template version 28 unchanged.
- Verified all 204 original state definitions, 134 runtime bindings and all nine VIS views with populated upgrade data.

## 0.3.3 (2026-12-20)

- Updates no longer delete schedule, valve or pump states because an Admin table is missing or stale.
- Existing `06:00` and `18:00` schedules remain intact; configured times are never treated as disposable defaults.
- Interrupted ID migrations recover the user's legacy value when the canonical state still contains only its default.
- Restores missing Admin table rows from existing states and persists `timeEvents` in the correct native location.
- Preserves state values, acknowledgement/metadata, winter dates and `common.custom` logging configurations.
- Migrates all nine encoded VIS-2 scripts, including dynamic valve, pump, schedule, lock, threshold and weather paths.
- Adds repeatable upgrade regression tests and browser verification for every supplied VIS view.

## 0.3.2 (2026-12-20)

- Restored the time schedule controls in the German Admin interface.
- Time inputs, weekday/holiday buttons, Astro switches and Astro settings are available again.
- No adapter runtime or object-ID changes.

## 0.3.1 (2026-12-20)

- Added the historical changelog link required for repository admission.
- Release through GitHub Actions trusted publishing to provide npm provenance.
- No adapter runtime changes compared with 0.3.0.

## 0.3.0 (2026-12-20)

- Canonical English object IDs across adapter, Admin and supplied VIS-2 view.
- Automatic migration preserves object values, metadata and `common.custom` settings.
- Objects with custom History/SQL/InfluxDB configuration are protected from normal deletion.
- English log messages, language-aware help and responsive Admin tables/dialogs.
- Third-party holiday adapter configurations are no longer modified.

**Upgrade note:** Existing objects are migrated automatically at startup. Back up ioBroker before upgrading and update custom scripts or visualizations that still reference the former German IDs.

## 0.2.34 (2026-12-03)

- Same setup as 0.2.33. The package check is clean, so this version can be installed from npm.

## 0.2.33 (2026-12-03)

- The supplied view, its pictures and admin tabs 1 to 7 match the current setup for a new installation.
- Every valve from 1 to N needs an output. Without one, switch-on, maintenance and repair stay off.
- Without a fill-level source the tank shows no level.

## 0.2.32 (2026-12-02)

- After installation the garden pump stays off in VIS (`displays.gardenPump` = false) when night quiet is disabled.

## 0.2.31 (2026-12-02)

- The supplied view reads the instance smart-watering.0.

## 0.2.30 (2026-12-02)

- The changelog lists the published npm version.

## 0.2.29

- The notes list only the current releases, and the local sources-dist.json is removed.

## 0.2.28

- Titles, logs and the supplied script use the name smart-watering.

## 0.2.27

- The adapter name is smart-watering. New instances use `smart-watering.0`.
