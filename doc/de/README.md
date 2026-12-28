# smart-watering – einfach erklärt

Diese Anleitung führt vom ersten Ventil bis zur automatischen Gartenbewässerung. Programmierkenntnisse sind nicht nötig.

**Die Grundbegriffe:** Ein **Ventil** lässt Wasser zu einem Regner. Eine **Pumpe** bringt das Wasser. Ein **Tank** speichert es. Eine **Schwelle** ist ein Messwert, der die Bewässerung erlaubt oder anhält.

Die mitgelieferte Visualisierung ist ein fertiges Beispiel. Karten können verschoben, Anzeigen entfernt und eigene Bilder verwendet werden. Die gespeicherten Einstellungen und Objekt-IDs bleiben dabei unverändert.

## 1. Installation und erster Probelauf

1. In ioBroker links **Adapter** öffnen und **smart-watering** suchen. Das Paket heißt `iobroker.smart-watering`.
2. Eine Instanz anlegen und starten. Der Verbindungspunkt muss grün sein.
3. Unter **Ventilauswahl** zunächst ein Ventil mit Namen und Objekt-ID seines Schaltausgangs eintragen.
4. Über den Stift **Bewässerungsdauer** auf 1 Minute und **Wiederholungen** auf 1 setzen. Übernehmen und unten links **Speichern**.
5. Dieses Ventil im Gartenbild oder in der Ventilauswahl mit **Ein** starten. Prüfen: Ventil öffnet, Restzeit läuft, Ventil schließt nach einer Minute.
6. Wird eine Pumpe gebraucht, diese vorher unter **Pumpensteuerung** einrichten. Zuerst ohne Schwellen und Parallelbetrieb testen.

**Vor dem Test:** Wasserzufuhr bereitstellen und den Test beaufsichtigen. Besonders bei invertierten Ausgängen prüfen, ob die Pumpe bei „Aus“ wirklich aus ist.

## 2. Was ist nötig, was ist freiwillig?

- **Nötig:** mindestens ein Ventil mit eigener Objekt-ID und eingestellter Dauer.
- **Für Automatik:** Zeitsteuerung ein, mindestens eine aktive Schaltzeit und ein passender Wochentag.
- **Je nach Anlage:** Pumpen, Tanks, Sensoren und Wetterquellen.
- **Freiwillig:** VIS-2, Nachrichten, Astrozeiten, Parallelbetrieb und Spülbetrieb.

Die Steuerung läuft im Adapter. Der JavaScript-Adapter wird nicht benötigt. Andere Visualisierungen und `sendTo` können dieselben ioBroker-Datenpunkte verwenden.

## 3. Manuell oder automatisch?

**Manuell:** Ein Ventil wird selbst eingeschaltet und läuft mit gespeicherter Dauer und Wiederholungen. Weitere eingeschaltete Ventile werden in die laufende Reihenfolge aufgenommen, ohne das aktive Ventil zu unterbrechen. Reparatur, Sicherheit und Schwellen gelten ebenfalls.

**Automatisch:** Eine aktive Schaltzeit startet die Reihe. Zeitsteuerung und die jeweilige Zeile müssen eingeschaltet sein. Nach allen Runden schließt alles wieder.

Der Hauptschalter **Ein/Aus** im Gartenbild hält die Bewässerung an. In der Automatik dient die Schleifenanzeige zur Kontrolle; die Reihenfolge wird in den Adaptereinstellungen festgelegt.

## 4. So läuft eine Bewässerung ab

Ohne Parallelbetrieb laufen die gewählten Ventile nacheinander, die kleine Nummer zuerst. Jedes Ventil bleibt für seine **Bewässerungsdauer** in Minuten geöffnet. Zwischen zwei Ventilen liegt eine kurze Pause.

**Wiederholungen** erzeugen zusätzliche Runden: 10 Minuten Dauer und 2 Wiederholungen bedeuten zweimal 10 Minuten, insgesamt 20 Minuten. Auch die übrigen Ventile kommen in jeder Runde dran. Der Kreis zeigt die verbleibende Gesamtzeit.

**Parallelbetrieb:** Am ersten Ventil den Stift öffnen, Parallelbetrieb aktivieren und Partner auswählen. Diese Gruppe läuft gleichzeitig. Erst wenn die ganze Gruppe fertig ist, geht es weiter. Beispiel: Ventile 1 und 3 laufen gemeinsam, danach Ventil 2. Pumpen können ebenfalls parallel laufen.

Eine bereits blockierende Schwelle lässt ein einzelnes Ventil aus. Tritt die Sperre während des Laufes ein, schließt das Ventil und die Restzeit bleibt stehen. Nach der Freigabe läuft genau diese Restzeit weiter.

## 5. Ventilauswahl und Stift-Fenster

![Ventilauswahl](admin/vis-bilder/seite-einstellung-ventile.png)

Pro Regner eine Zeile mit **Aktiv**, **Name** und **Objekt-ID (Ausgang)**. Der Ausgang muss ein echter Schaltzustand sein und darf nur einmal verwendet werden. Ohne gültigen Ausgang kann der Adapter das Gerät nicht schalten.

Ein Klick wählt die Zeile. Stift oder Doppelklick öffnet die Details. Nach **Übernehmen** zusätzlich unten links **Speichern**.

| Farbe oder Schalter | Bedeutung |
| --- | --- |
| Grün | Alle eingeschalteten Bedingungen geben die Bewässerung frei. |
| Rot | Eine Bedingung sperrt; dieses Ventil wird nicht bewässert. |
| Weiß | Keine Schwelle ist eingeschaltet. |
| Orange / Reparatur | Das Ventil bleibt geschlossen und wird überall ausgelassen. Der linke Haken sperrt das Ventil. |
| Hellorange / Wartung | Das Ventil kann zur Einstellung dauerhaft geöffnet bleiben. Der Zeitplan lässt es aus. Der rechte Haken schaltet die Wartung. Danach wieder ausschalten. |
| Alle Ventile | Überträgt Dauer und Wiederholungen auf alle Ventile. Vorher prüfen, ob das gewünscht ist. |

## 6. Schwellen: Wann darf gegossen werden?

Ein Sensor liefert den Messwert. **Schwellen nutzen** aktiviert die Prüfung. Ohne Haken oder Sensor wird diese Bedingung nicht ausgewertet.

- **Feuchtigkeit:** Mit normaler oberer Grenze sperrt zu feuchte Erde den Start. „Schwelle invertieren“ dreht die Richtung um.
- **Temperatur:** Grenzen schützen vor ungeeigneten Temperaturen. Die im Fenster angezeigte Richtung „Oben“ oder „Unten“ beachten.
- **Wetter-Schwellen:** Luftfeuchte, Temperatur, Regen heute und Regen morgen können zusätzlich freigeben oder sperren. Ausgeschaltete Wetterpunkte behindern den Lauf nicht.
- **Sicherheit / Trockenlauf:** Als **Schalter** wird gewählt, ob „Ein sperrt“ oder „Aus sperrt“. Als **Digital** werden Füllstand sowie untere und obere Schwelle ausgewertet.

**Spülbetrieb:** Das Ventil wechselt zwischen offen und geschlossen. **Ein-Dauer** ist die Zeit mit Wasser, **Aus-Dauer** die Pause, beide in Sekunden. Das Takten gilt während Manuell, Automatik und gegebenenfalls Wartung. Für normale Regner bleibt Spülbetrieb aus.

![Schwellen](admin/vis-bilder/seite-schwellen.png)

**Beispiel Tankpause:** Ein Ventil hat noch 30 Minuten Rest. Der Tank erreicht die untere Grenze: Das Ventil schließt, die Befüllungspumpe startet und die Anzeige bleibt bei 30 Minuten. Erreicht der Tank die obere Grenze, stoppt die Befüllung und dasselbe Ventil läuft mit genau 30 Minuten weiter. Es beginnt nicht wieder bei der vollen Dauer.

## 7. Zeiteinstellung: Uhr, Wochentage und Astro

![Zeiteinstellung](admin/vis-bilder/seite-einstellung-zeiten.png)

**Zeitsteuerung** ist der Hauptschalter für automatische Starts. Jede Zeile braucht **Aktiv**, eine Uhrzeit und Wochentage. **FT** bedeutet Feiertag.

Bei `control.timer.holidayCalendar` wird die Objekt-ID eines Zustands eingetragen, der an Feiertagen wahr ist. Der Feiertags-Adapter wird separat konfiguriert. Ohne Quelle oder bei „falsch“ gilt der Tag nicht als Feiertag.

**Astro:** Der Start kann an Sonnenaufgang, Sonnenuntergang oder Dämmerung gekoppelt werden. **Vorher/Nachher** und Minuten verschieben den Start, zum Beispiel Sonnenuntergang + 20 Minuten. Optional begrenzen „frühestens“ und „spätestens“ die berechnete Zeit. Die ioBroker-Koordinaten müssen korrekt sein.

## 8. Winterpause und Nachtruhe

| Funktion | Wirkung | Ende |
| --- | --- | --- |
| **Winterpause** | Kein automatischer Start im gewählten Zeitraum. Unter „Zeitraum“ Von und Bis einstellen, danach einschalten. | Nach dem Enddatum oder nach dem Ausschalten ist der nächste gültige Start möglich. |
| **Nachtruhe, alle Pumpen** | Gemeinsame Sperre für alle Pumpen. Zeiten wie 22:00 bis 06:00 dürfen über Mitternacht gehen. | Nach dem Ende ist der nächste gültige Start möglich. |
| **Nachtruhe einer Pumpe** | Zusätzliche Sperre nur für diese Pumpe im Stift-Fenster. | Die gemeinsame Nachtruhe hat immer Vorrang. |

Das Gartenbild zeigt **Winterpause** oder **Nachtruhe** als Grund, wenn kein automatischer Start möglich ist. „Keine Winterpause“ bedeutet nur, dass diese eine Sperre nicht aktiv ist. Andere Bedingungen können den Start trotzdem verhindern.

## 9. Pumpensteuerung

![Pumpensteuerung](admin/vis-bilder/seite-einstellung-pumpen.png)

Jede Pumpe bekommt einen Namen und ihren eigenen **Objekt-ID-Ausgang**. **Aktiv** erlaubt die automatische Steuerung. Mit **Ventilgesteuert** werden genau die Ventile gewählt, bei denen diese Pumpe laufen soll. Ohne Zuordnung folgt die erste Pumpe allen Ventilen.

Die Live-Spalte zeigt Ausgang, Ausgangsstatus und Einstellungen zur Kontrolle.

- **Reparatur:** Diese Pumpe bleibt aus und wird ausgelassen.
- **Wartung:** Nur für bewusste Servicearbeiten verwenden und danach beenden.
- **Parallelbetrieb:** Gewählte Pumpen laufen gemeinsam. Die Partner müssen aktiv und frei von Sperren sein.
- **Schwellen:** Füllstand oder Endschalter kann ein- und ausschalten. „Schwelle invertieren“ wechselt die Richtung.
- **Analoger Schalter:** Der Trockenlauf-Kontakt gibt mit Ein frei und sperrt mit Aus. Ein-/Ausdauer verzögert in Sekunden.
- **Durchflussmesser:** Unter dem Mindestfluss stoppt die Pumpe als Schutz.
- **Timer:** Einschalt- und Ausschaltverzögerung können getrennt aktiviert und in Minuten/Sekunden eingestellt werden.
- **Ein/Aus invertieren:** Für umgekehrt schaltende Hardware. Unbedingt testen.

## 10. Wassertank und Befüllung

![Wassertank](admin/vis-bilder/seite-einstellung-wassertank.png)

Tank anlegen, aktivieren und unter **Objekt-ID (Füllstand)** den echten Messwert wählen. Im Stift-Fenster **Pumpe steuern** aktivieren und eine oder mehrere Pumpen aus der Pumpensteuerung wählen. Ausgang und Invertieren werden bei der Pumpe eingestellt.

Bei Quelle **Wert** startet die Befüllung am unteren Wert und stoppt am oberen. Ein-/Aus-Verzögerungen sind Sekunden. „Schleife pausieren, bis die Befüllung stoppt“ hält die Bewässerung an und bewahrt die Restzeit.

**Ohne Sensor – besondere Ausnahme:** Objekt-ID leer lassen, Quelle **Schalter** und eine Befüllungspumpe wählen. Dann zeigt der Adapter keinen gemessenen Pegel, sondern einen Ersatzwert: Pumpe aus = **5 %**, Pumpe ein = **100 %**. Das ist keine echte Füllstandsmessung.

**Darstellung:** „Darstellung aktiv“, dann Standard, Eigenes Bild, Wasserstand oder Pegelanzeige wählen und Übernehmen. Genau dieses Element wird in den VIS-Editor gelegt; danach geht der Haken wieder aus.

## 11. Nachrichten

Ohne gewünschte Meldungen alles aus lassen. Sonst einen Dienst in dessen eigenem Adapter installieren und konfigurieren:

- **WhatsApp:** `whatsapp-cmb`, älter `whatsapp`.
- **Telegram:** `telegram`, plus Empfänger oder Chat-ID.
- **E-Mail:** `email`, plus Zieladresse. Betreff: Bewässerung.
- **Pushover:** `pushover`.

Benachrichtigungsstil: Normal, Kurz, Ausführlich oder Eigene Auswahl. „Warten auf den Versand“ verzögert, „Stille Nachricht“ sendet ohne Signal und „Nur bei Fehler“ unterdrückt normale Meldungen. Weitere Haken wählen nächsten Start, laufendes Ventil, Start/Stopp, Tank, Pumpenstatus, Schaltzeiten, Wartung oder eigenen Text.

Nach dem Speichern immer **Test** verwenden. Erst eine empfangene Testnachricht bestätigt den Empfängerweg.

## 12. Wetter und VIS-2

Für Temperatur, Feuchte und Regen genügt ein Wetterdienst. `open-meteo-weather` benötigt kein Konto; auch `daswetter` oder `weatherunderground` können genutzt werden. Ohne Wetterdienst funktioniert die normale Bewässerung, aber Wetterwerte und Wetterschwellen stehen nicht zur Verfügung.

Das VIS-2-Beispiel nutzt `web`. Uhr und Datum kommen aus `vis-timeandweather`, der Restzeit-Kreis aus `vis-2-widgets-gauges`. Werden diese Elemente entfernt, werden die jeweiligen Widget-Adapter nicht benötigt. Nach einem Update VIS-2 einmal neu starten.

## 13. Gartenbild, Schnell ändern und Historie

![Übersicht](admin/vis-bilder/seite-uebersicht.png)

Oben stehen Ventile mit Name, Feuchte, Schalter und Restzeit. Rechts erscheinen Wetter und Sonne. Unten stehen Kurzstatus, Tank, Leitung und Pumpen. Meldungen wie Tankpause, Nachtruhe, Winterpause, Reparatur oder Wartung erklären, warum nicht bewässert wird.

**Schnell ändern:** Automatik, Winterpause, Ventilschwellen, Nachtruhe und Invertieren der Pumpen ändern. „Alle“ überträgt Ventilzeit und Wiederholungen auf jedes Ventil. Danach die Werte in der Ventilauswahl kontrollieren.

**Schaltzeiten, Schwellen und Historie:** Die Listen zeigen geplante Zeiten, Freigaben und Sperren. Die Historie hilft bei der Prüfung vergangener Läufe und Pumpenmeldungen.

## 14. Neustart, Absturz und Stromausfall

**Wichtig:** Ein hängender Prozess kann keine Ausgänge mehr schalten. Läuft Wasser weiter, Ventil oder Pumpe direkt am Gerät schließen und den Adapter neu starten. Bei möglichem Wasserschaden ist eine unabhängige Hardware-Abschaltung sinnvoll.

Bei sauberem Beenden und beim nächsten Start werden offene Ventile geschlossen. Ein Ventil in Wartung bleibt geöffnet. Pumpen werden bei sauberem Beenden ausgeschaltet. Eine angefangene Runde wird nach einem Neustart **nicht fortgesetzt**; Restzeit und Wiederholung werden verworfen. Uhrzeiten, Zeitsteuerung, Winterpause und gespeicherte Einstellungen bleiben erhalten. Der nächste Lauf ist der nächste geplante Start.

Nach hartem Absturz oder Stromausfall schließt der nächste Start noch offene Ventile. Ist eine Pumpe danach noch an, den Adapter sauber stoppen und starten oder den Ausgang von Hand ausschalten.

## 15. Schnelle Fehlersuche

- **Automatik startet nicht:** Zeitsteuerung, aktive Zeile, Uhrzeit, Wochentage, Winterpause, Nachtruhe, freie Ventile und Feiertagsquelle prüfen.
- **Ventil schaltet nicht:** Grüne Instanz, richtige und einmalige Objekt-ID, Reparatur, Schwellen und Trockenlaufkontakt prüfen.
- **Pumpe schaltet nicht:** Aktiv, Ausgang, Ventilzuordnung, Nachtruhe, Reparatur, Schalter, Mindestfluss und Verzögerung prüfen.
- **Tank setzt nicht fort:** Befüllungspumpe und „Schleife pausieren“ prüfen. Erst nach tatsächlichem Befüllungsstopp läuft die gespeicherte Restzeit weiter.
- **Werte sind alt:** Im Stift-Fenster Übernehmen und danach unten links Speichern.
- **Wetter ist leer:** Wetterdienst und grüne Verbindung prüfen.
- **Kreis oder Uhr fehlt:** Widget-Adapter installieren oder entferntes Element im VIS-Beispiel wieder einsetzen.
- **Ventilkarten fehlen nach Update:** VIS-2 neu starten. Eine gelöschte Pumpe verschwindet nach einem smart-watering-Neustart.

**Sprache:** Die Hilfe folgt der erkannten ioBroker-Sprache. Deutsch wird bei deutscher Sprache geladen; andere oder nicht erkannte Sprachen erhalten Englisch. Technische Objekt-IDs bleiben immer englisch, damit Skripte und Visualisierungen unabhängig von der Sprache funktionieren.
