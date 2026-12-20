# Spieler-Cockpit

Stand 2026-12-12. Status: gebaut in zwei Schritten, erst Box mit Suche, Spieler-Reiter mit Kopf und Marken und die Namen in allen Boxen (2026-12-07), dann die Unterreiter „Übersicht“, „Kampf“ und „LGs“ (2026-12-12). Datenmodell: [Player](../datenmodell/player.md), Notizen aus den [Notizen](notizen.md).

**Zweck:** eine Box, die alles zu einem Spieler bündelt, sodass man für einen Spieler nur noch eine Box braucht. Sie ersetzt keine andere: Besuchte Stadt, PvP und Notizen bleiben (Nutzer, 2026-12-06).

## Was die Box tut

- **Box „Spieler“** (`src/content/features/players/`): eigenes Feature mit Eintrag im Menü (Kopf mit Schultern, der Kopf in Akzent, vorläufig) und eigener Gruppe „Spieler“ in den Einstellungen. 400 px breit, ohne Griff; die Höhe folgt dem Inhalt bis 70 % des Fensters.
- **Reiter „Suche“** (fest, immer zuerst): alle Spieler der Welt, die der PlayerStore kennt, ohne den eigenen. Ein Textfeld sucht im Namen und im Gildennamen (Teil des Worts, ohne Groß- und Kleinschreibung), daneben die Beziehungsschalter wie in Notizen und Investitionen (`relationToggles` aus `ui/relations.ts`, Nachbarn, Freunde, Gilde, Freundschaftsanfrage, ohne Beziehung) und die Zahl der Treffer. Spalten: Name, Gilde, Beziehung (Icons), Notiz-Symbol (Tooltip = Text der Notiz ohne Markdown), zuletzt gesehen (`formatWhen`). Nach Namen sortiert. Ignorierte Spieler bleiben in der Liste, gedämpft, Tooltip „Spieler ignoriert“. Zeilenfenster mit den zwei Knöpfen wie in PvP und Investitionen (`ui/windowed-rows.ts`), 15 Zeilen. Ein Klick auf einen Namen öffnet den Spieler-Reiter.
- **Spieler-Reiter:** einer je geöffnetem Spieler, rechts angehängt. Beschriftung ist der Name, gekürzt auf die Breite des Reiters (voller Name im Tooltip), mit einem ✕-Icon zum Schließen (`headerIcons.close`). Höchstens 5 offen; beim sechsten schließt der am längsten nicht angesehene. Wird der gezeigte Reiter geschlossen, zeigt die Box den Reiter ganz rechts, ohne Spieler-Reiter die Suche.
- **Kopf eines Spieler-Reiters:** Name mit dem Symbol für den externen Link, die Gilde als direkter Link (ohne Symbol), Zeitalter, Beziehungs-Symbole, Punkte und Rang („1.234.567 Punkte · Rang 42“). Rechts die fünf Marken in drei Gruppen mit etwas Abstand: LG (Stern, Ignorieren), PvP (gut zu plündern, nicht angreifen), Arena (nicht angreifen), mit denselben Icons wie in Investitionen, PvP und Arena. Der Tooltip nennt den Geltungsbereich: „In den Investitionen merken“, „In den Investitionen ignorieren“, „Im PvP gut zu plündern“, „Im PvP nicht angreifen“, „In der Arena nicht angreifen“ (an: „… nicht mehr …“, „Im PvP wieder angreifen“, „In der Arena wieder angreifen“). Umgeschaltet wird über den PlayerStore (`setFlag`), der die Paare ausschließend hält (Stern und Ignorieren, gut zu plündern und nicht angreifen). Einen Spieler, den der Store nicht kennt, zeigt der Kopf mit Name und ID aus der Box, die ihn geöffnet hat, ohne Marken.
- **Öffnen:** Ein Klick auf einen Spielernamen öffnet die Box, falls sie zu ist, wechselt zum vorhandenen Reiter des Spielers oder legt einen an (`ctx.open('players', id, name)` über die Shell, `features/shared/cockpit.ts`). Ein Stadtbesuch öffnet nichts von selbst.
- **Gemerkte Reiter:** die offenen Reiter mit der Reihenfolge ihres letzten Ansehens und der gezeigte Reiter als Ansichtswahl `players.tabs`. Ansichtswahlen gelten je Profil, also je Welt; jede Welt hat ihre eigenen Reiter. Beim Laden fällt ein Reiter, dessen Spieler der Store der Welt nicht kennt, still weg. Suchtext und Beziehungsschalter gelten nur, solange die Seite offen ist.

## Unterreiter eines Spieler-Reiters

Unter dem festen Kopf eine Reiterleiste „Übersicht“, „Kampf“, „LGs“ (`tabBar` aus `ui/tabs.ts`, `features/players/player-tab.ts`). Ein neuer Spieler-Reiter beginnt auf „Übersicht“. Jeder Spieler-Reiter behält seinen Unterreiter, solange die Seite offen ist; gemerkt wird er nicht. Der Inhalt steht in einem eigenen Bereich unter Kopf und Leisten, der scrollt, wenn er höher ist, als die Box sein darf. Beim Wechsel des Unterreiters übernimmt er die Höhe des vorigen, wie „Besuchte Stadt“ zwischen Plündern und Kampf. Nach dem Wechsel des Spieler-Reiters hat der Bereich wieder die Höhe seines Inhalts.

- **Übersicht:** die Aktivitätszeile wie im LG-Rechner (`activityLine`, `activityVm`), dann „PvP, letzte 7 Tage“ mit drei Zeilen: „Deine Kämpfe gegen ihn“ (Siege, Niederlagen; erschlossene Kämpfe zählen als Sieg), „Seine Angriffe auf dich“ (abgewehrt, verloren; nur seine Kämpfe gegen meine Verteidigung, seine Plünderungen nicht, denn sie folgen einem verlorenen Kampf) und „Deine Plünderungen“ (erfolgreiche). Die Stores summieren nur über alle Zeit, darum liest das Cockpit die Zeilen des Spielers seitenweise, neueste zuerst, bis eine älter als 7 Tage ist (`features/players/pvp-week.ts`). Darunter die Notizkarte (`PlayerNoteCard`, direkt beschreibbar wie in Besuchte Stadt und PvP).
- **Aktivität ohne neue Abfrage:** Das Cockpit ist keine Ansicht, die foestats oder ScoreDB fragt (siehe [foestats](foestats.md)). Es zeigt, was diese Seite schon geladen hat, und sonst die gespeicherten Tage des Spielers (`FoestatsStore.stored`, liest nur die Datenbank). Ohne gespeicherte Tage und bei „Keine Abfrage“ fehlt die Zeile.
- **Kampf:** derselbe Baustein wie der Reiter „Kampf“ in „Besuchte Stadt“ (`ui/fight.ts`, `features/shared/fight.ts`): Angriffe dieses Spielers auf mich, Armeetabelle, letzter Kampf (aufklappbar), letzte eigene Plünderung mit Bild. Die berechnete Armee braucht die Stadt; sie steht nur da, solange die Stadt dieses Spielers die besuchte ist. Sonst zeigt die Tabelle nur die gemessene Verteidigung aus dem letzten Kampf. Die Einstellung „Armeewerte zeigen“ von „Besuchte Stadt“ gilt auch hier. Darunter der Link „In PvP zeigen“: Er öffnet die PvP-Box auf „Kämpfe“, alle Schalter an und den Namen im Namensfeld (`ctx.open('pvp', name)`).
- **LGs:** die bekannten LGs des Spielers aus dem Store (`greatBuildings.known(owner)`) mit Name, Stufe, Fortschritt (wie in den Investitionen, „x / y“ mit Balken), eigenem Platz („Platz 3“, nur solange er bekannt ist) und Stand („vor 3 Std.“), nach Stufe absteigend, die Zeile ohne Klick. Darunter die Links „Mögliche Investitionen“ und „Meine Investitionen“: Sie öffnen die Investitionen auf diesem Reiter mit dem Namen im Spielerfeld (`ctx.open('investments', tab, name)`).
- **Leerer Unterreiter:** „Noch nichts zu diesem Spieler aufgezeichnet.“ (derselbe Text wie in Besuchte Stadt). Die Übersicht ist nie leer, sie hat immer die Notizkarte.

## Namen in allen Boxen

Ist das Cockpit an, öffnet jeder Spielername in den Boxen den Spieler im Cockpit, und ein kleines Symbol daneben (`headerIcons.externalLink`, Pfeil aus einem Rahmen) öffnet seine Seite bei foestats.com oder scoredb.io nach der Einstellung „Verlinkung“, Tooltip „Bei foestats.com öffnen“ bzw. „Bei foe.scoredb.io öffnen“. Betroffen: Besuchte Stadt (Kopf), LG-Rechner und Snipehilfe (Eigentümer), PvP (Kämpfe, Angriffe auf mich, Arena samt „Gegner jetzt“), Kopf einer Spielernotiz, Investitionen (alle drei Reiter). Gildennamen bleiben direkte Links ohne Symbol. Trichter, Marken und Notizzeichen bleiben, wie sie sind. Der Baustein ist `playerLink` in `src/content/ui/player-link.ts`; die Boxen bekommen über die Lookups `playerOpen`, das undefined liefert, solange das Cockpit aus ist.

**Abschalten:** Einstellung „Spieler-Cockpit“ in der Gruppe „Spieler“, Standard an. Aus: Der Name ist wie bisher der externe Link, kein Symbol, die Box schließt und ihr Menüeintrag verschwindet.

## Entscheidungen

- Abgrenzung (Nutzer, 2026-12-06): zusätzliche Box, keine bestehende geht darin auf.
- Erster Schnitt (Nutzer, 2026-12-06): nur Daten, die schon gespeichert werden. Aktivitätsmuster kommen später als eigener Abschnitt.
- Aufbau (Nutzer, 2026-12-06): fester Reiter „Suche“ plus ein Reiter je geöffnetem Spieler. Gemerkt werden nur die offenen Reiter, die Daten kommen aus den Stores.
- Einstieg und Symbol (Nutzer, 2026-12-06): Klick auf einen Spielernamen öffnet dessen Reiter, daneben ein Symbol für den externen Link, an jedem Spielernamen in allen Boxen und im Kopf des Cockpits. Gildennamen bleiben direkter Link ohne Symbol, kein Gilden-Cockpit.
- Gliederung (Nutzer, 2026-12-06): fester Kopf, darunter Unterreiter „Übersicht“, „Kampf“, „LGs“ (zweiter Schritt).
- Kopf (Nutzer, 2026-12-06, geändert am selben Tag): Name mit Link-Symbol, Gilde als Link, Zeitalter, Beziehungs-Symbole, Punkte und Rang, dazu alle fünf Marken in drei Gruppen mit dem Geltungsbereich im Tooltip.
- Spieler-Reiter (Nutzer, 2026-12-06): gekürzter Name mit ✕, höchstens 5, beim sechsten schließt der am längsten nicht angesehene, ein neuer Reiter kommt rechts dazu.
- Reiter Suche (Nutzer, 2026-12-06): alle bekannten Spieler der Welt, Textfeld für Name und Gilde, Beziehungsfilter wie Notizen und Investitionen, Spalten Name, Gilde, Beziehung, Notiz-Symbol, zuletzt gesehen, Zeilenfenster, nach Namen sortiert. Ignorierte Spieler bleiben, gedämpft.
- Öffnen (Nutzer, 2026-12-06): Klick auf einen Namen öffnet die Box, wechselt zum vorhandenen Reiter oder legt einen an. Ein Stadtbesuch öffnet nichts von selbst.
- Abschalten (Nutzer, 2026-12-06): eigenes Feature, in den Einstellungen schaltbar; aus ist der Name wie bisher der externe Link, ohne Symbol.
- Box (Nutzer, 2026-12-06): heißt „Spieler“, Eintrag im Menü, 400 px breit, Höhe folgt dem Inhalt bis 70 %.
- Wenig Daten (Nutzer, 2026-12-06): Der Reiter öffnet mit dem Bekannten, mindestens Name und ID aus der klickenden Box.
- Gemerkte Reiter (Nutzer, 2026-12-06/07): je Welt als Ansichtswahl; ein unbekannter Spieler wird beim Laden still verworfen; jede Welt hat ihre eigenen Reiter.
- Startreiter (Nutzer, 2026-12-06): Ein neuer Spieler-Reiter beginnt auf „Übersicht“, jeder behält seinen Unterreiter, nur im Speicher.
- Übersicht (Nutzer, 2026-12-06): Aktivitätszeile wie im LG-Rechner, dann Kurzstatistik, dann Notizkarte.
- Kurzstatistik (Nutzer, 2026-12-06): nur PvP, letzte 7 Tage: meine Kämpfe gegen ihn (Siege/Niederlagen), seine Angriffe auf mich, Zahl meiner Plünderungen.
- Kampf (Nutzer, 2026-12-06): Inhalt des Reiters Kampf aus Besuchte Stadt als gemeinsamer Baustein, darunter „In PvP zeigen“.
- LGs (Nutzer, 2026-12-06): bekannte LGs mit Name, Stufe, Fortschritt, eigenem Platz, zuletzt gesehen, nach Stufe absteigend, ohne Klick; darunter „Mögliche Investitionen“ und „Meine Investitionen“ mit gesetztem Spielerfilter.
- Höhe (Nutzer, 2026-12-06): beim Unterreiter-Wechsel übernimmt der Inhalt die Höhe des vorigen, wie in Besuchte Stadt.
- Leerer Unterreiter (Nutzer, 2026-12-06): „Noch nichts zu diesem Spieler aufgezeichnet.“
- Bauplan (Nutzer, 2026-12-07): zwei Schritte. Erst Box, Suche, Kopf mit Marken und die Namen in allen Boxen, dann die Unterreiter.

**Entschieden bei der Umsetzung (2026-12-07):**

- Das Zeilenfenster der Suche hat eine feste Zahl von 15 Zeilen wie die PvP-Box, nicht so viele, wie passen: Die Box hat keinen Griff und keine feste Höhe, an der sich die Zeilen messen ließen.
- Der eigene Spieler steht nicht in der Suche (wie im Spieler-Auswahlfeld der Notizen).
- Die Namen in der Suche öffnen nur den Reiter, ohne externes Symbol (wie in der abgenommenen Vorschau); das Symbol steht im Kopf.
- Gemerkt wird mit den offenen Reitern auch der gezeigte Reiter.
- Schließt der gezeigte Reiter, zeigt die Box den Reiter ganz rechts (wie in der Vorschau).
- Das Menü-Icon ist vorläufig der Kopf mit Schultern aus der Vorschau (siehe „Offene Icons“ im [UI-Kit](../ui-kit.md)).

**Entschieden bei der Umsetzung des zweiten Schritts (2026-12-12):**

- Das Öffnen eines Spieler-Reiters fragt foestats oder ScoreDB nicht: Das wäre ein neuer Anlass zum Fragen neben den Ansichten LG, Stadtbesuch und LG-Liste. Gezeigt wird, was gespeichert ist.
- Die Kurzstatistik zählt bei „Seine Angriffe auf dich“ nur Kämpfe (abgewehrt = Verteidigung gehalten, verloren = durchbrochen), nicht seine Plünderungen.
- Ohne die besuchte Stadt zeigt die Armeetabelle nur die gemessene Verteidigung (neuer Zweig im gemeinsamen Baustein, in Besuchte Stadt kommt er nicht vor, dort gibt es die berechnete Armee immer).
- „In PvP zeigen“ stellt die PvP-Box auf den Reiter „Kämpfe“ und alle Schalter an, wie das Armeefenster es tut.
- Die Höhe beim Unterreiter-Wechsel ist im Cockpit nachgebaut, nicht mit Besuchte Stadt geteilt: Dort hängt die Messung an der Zeilenzahl der Plünderliste.
