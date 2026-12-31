# Baustellen-App

Damit erfasst du deine Baustellen auf **Handy und PC**. Alle Daten liegen **direkt auf dem Gerät**, deshalb funktioniert die App auch auf der Baustelle ohne Empfang.
Sobald ein Gerät den **kleinen Server auf deinem PC zu Hause** erreicht, gleicht es die Daten automatisch mit den anderen Geräten ab. Eine Cloud oder ein Konto brauchst du dafür nicht.

**So ist die App aufgebaut:** Unten (am PC oben) ist immer die Leiste mit **Baustellen · Offen · Bestellen · Preise · Mehr**.
Die Zahlen an „Offen“ und „Bestellen“ zeigen, was gerade auf dich wartet. Unter **Mehr** liegen alle Einstellungen, jeweils mit Status (grüner Punkt: an, orange: braucht etwas, grau: aus). Unter **Mehr › Design** wählst du das Aussehen: Standard, Signal (gut lesbar in der Sonne), Stein oder Plan – gilt je Gerät.
In einer Baustelle stehen oben die wichtigsten Knöpfe (**Angebot · Rechnung · Aufstellung**, **Diktieren**, **Bearbeiten**; diktieren geht auch überall mit dem **Mikrofon** oben rechts), darunter die Zahlen (Gesamt, Stunden, Material) und die Reiter Maße, Stunden, Material, Pläne und Fotos.

**Funktionen**
- **Baustellen** mit Kunde, Telefon (antippen ruft an), Adresse (öffnet die Karte), Status, Zeitraum und Notizen
- **Maße** nach Raum/Bereich (L × B × H × Anzahl). Fläche (m²) und Volumen (m³) rechnet die App selbst aus. Oben steht die Summe (Boden, Wand, Abzüge, Sockel/Umfang, Silikon).
- **Maße ins Angebot** (Reiter Maße → „Ins Angebot“, oder im Angebot/in der Aufstellung „Mengen aus den Maßen übernehmen“): Aus den Maßen werden Positionen mit Menge, ohne abzutippen.
  - Die App schlägt je Art eine Position vor: **Boden** (m²), **Wand** (m², Fenster/Türen werden abgezogen), **Sockel** und **Silikon** (m). Die Arbeit kommt aus der Preisliste. Bei „Fliesen 60 × 60 cm“ & Co. nimmt sie das Format der Fliesen auf der Baustelle (Material, z.B. aus einem eingelesenen Lieferanten-Angebot) oder aus dem Maß selbst (z.B. „Boden 60x60“). Sonst tippst du unter „Welche Fliesen?“ einfach das Format an.
  - Je Position siehst du die Maße als Knöpfe zum An-/Abhaken, Menge, Kundenpreis und Betrag. Abdichtung, Material (mit **% Verschnitt**, Standard 10 %) oder anderes über „＋ Weitere Position“.
  - **Je Raum eine eigene Zeile**, wenn du willst (z.B. „Fliesen 60 × 60 cm – Boden – Bad“), sonst zusammengefasst.
  - Steht die Arbeit schon drin (diktiert, aus dem Plan oder vom letzten Mal), wird die Menge **ersetzt statt doppelt** gezählt. Ändern sich die Maße, einfach noch einmal übernehmen. Was du abgehakt hast (z.B. Fenster nicht abziehen), merkt sich die App.
  - **Silikon, Acryl, Schiene, Jolly, Sockel, Profile, Stufen** zählen als Länge (m), auch wenn beim Maß zwei Werte stehen (gerechnet wird Länge × Anzahl). Passt eine Arbeit in Metern vom Namen her (z.B. Maß „Acryl“ ↔ „Acrylfugen“), kommt sie gleich als Position dazu.
  - Angebot, Rechnung und Aufstellung nehmen dieselben Positionen.
- **Alte Angebote einlesen** (Startseite ganz unten, oder im leeren Angebot einer Baustelle): Deine eigenen alten Angebote (PDF, z.B. aus dem Google Drive – am Handy über „Durchsuchen“ → Drive) liest die KI aus. Mehrere auf einmal gehen auch.
- **Baukonzession einlesen** (Startseite ganz unten): Foto(s) oder PDF der Baukonzession wählen – die KI liest Bauvorhaben, Baugenehmigung, Bauparzelle und alle Bauherren mit Steuernummer und Wohnadresse. Für jeden Bauherrn entsteht eine eigene Baustelle (eigener Kundenordner); die Konzession wird dort abgelegt. Die Steuernummer wird am Prüfzeichen kontrolliert.
- **Werkvertrag** (Info-Tab einer Baustelle): Werkvertrag wie die Firmenvorlage, mit den Kundendaten schon ausgefüllt (Standard: Wand- und Bodenfliesen, „auf Abmaß“). Die MwSt.-Erklärung auf Seite 2 wird angekreuzt – bei Sanierungen nach Art. 3 Bst. c/d/f schlägt die KI „Wiedergewinnungsarbeiten“ vor. „PDF ablegen“ legt ihn in den Kundenordner (Dokumente).
  - Die App sucht die **Baustelle am Namen/an der Adresse des Kunden**. Gibt es sie noch nicht, wird sie neu angelegt (mit Kunde, Adresse, Telefon, E-Mail). Bei einer bestehenden Baustelle kann sie Fehlendes ergänzen.
  - Vor dem Übernehmen prüfst du alles: Nummer, Datum, Einleitung und jede Position (Text, Menge, Einheit, Preis, Material/Arbeit). Alternativ-/Optionalpositionen sind nicht angehakt. Unten steht die Summe und ob sie mit dem Angebot übereinstimmt.
  - **Wie steht es um das Angebot?** Offen (kommt bei „Was ist offen?“ zum Nachfassen), angenommen, erledigt/abgerechnet (Baustelle fertig, taucht nicht bei „ohne Rechnung“ auf) oder abgelehnt. Jüngere Angebote (bis 45 Tage) stehen auf „offen“, ältere auf „erledigt“.
  - Das PDF wird bei der Baustelle abgelegt (Anhänge). Dasselbe Angebot noch einmal einlesen zählt nicht doppelt – die App warnt und hakt nichts an. Die Nummer neuer Angebote zählt nach der höchsten eingelesenen weiter.
- **Dokumente am Handy ansehen**: Belege, Pläne, PDFs und Bilder einer Baustelle gehen am Handy direkt in der App auf (ohne Download, ohne andere App). Zoomen mit zwei Fingern, Doppeltippen oder ＋/−, mehrseitige PDFs zum Durchscrollen („Seite 2 / 5“). Die Zurück-Taste schließt die Ansicht. Oben zum Herunterladen bzw. Öffnen mit einer anderen App, ⤴ zum Teilen (WhatsApp, E-Mail …).
  - **Offline auf der Baustelle:** Beim Abgleich zu Hause kommen die Belege, Pläne und PDFs der **offenen Baustellen** (laufende zuerst) automatisch mit aufs Handy – auf der Baustelle gehen sie dann auch ohne Verbindung auf. Im Reiter Info steht dann „auf dem Gerät“. Fertige Baustellen werden wieder freigeräumt (max. 25 MB je Datei, 300 MB insgesamt). Ein-/ausschalten: Einstellungen → Synchronisation. Am PC bleibt es aus (der ist ja zu Hause).
- **Grundriss zeichnen**: Wände, Fenster, Türen, Hilfslinien und Raumnamen. Die Längen erscheinen automatisch, und eine Wand lässt sich auch exakt per Zahl auf Länge bringen. Alles rastet im 10-cm-Raster und an vorhandenen Ecken ein. Zoomen geht mit zwei Fingern oder dem Mausrad, außerdem gibt es Rückgängig und den Export als Bild (PNG).
- **Preisliste** (einmal anlegen, dann nur noch auswählen):
  - **Materialien** mit Einheit, Einkaufspreis, Kundenpreis, Kategorie, Lieferant und Artikelnummer. Fehlt der Kundenpreis, rechnet die App ihn automatisch aus Einkauf + Aufschlag aus (Standard 20 %, einstellbar).
  - **Vorbereitete Preisliste**: Die Datei `app/vorlagen/preisliste.txt` kommt mit der App mit. In der Preisliste übernimmt der Knopf „Vorbereitete Preisliste übernehmen“ alles, was neu ist oder sich geändert hat, mit einem Tipp.
  - **Ganze Liste einfügen**: Zeilen in Excel markieren, kopieren und einfügen, fertig. Vorhandene Materialien werden dabei aktualisiert. Ein **„-“ als Kundenpreis** bedeutet „wird nicht verrechnet“, z.B. für Silikon-Tuben, wenn der Kunde pro lm Silikon zahlt.
  - Material **ohne Kundenpreis** erscheint nicht auf Angebot und Rechnung. Es bleibt aber auf der Baustelle, in der Bestellliste und bei den Einkaufskosten. Die Preisliste lässt sich auch als Excel-Datei (CSV) speichern, bearbeiten und wieder einfügen.
  - **Stundensätze** (z.B. Facharbeiter 55 €/h, Helfer 38,50 €/h), einer davon als Standard
- **Stunden**: Datum, wer, von–bis, Pause, Tätigkeit und **Stundensatz zum Auswählen**. Aus von–bis und Pause werden die Stunden berechnet, der Betrag erscheint sofort.
- **Material** auf der Baustelle:
  - **„Aus Preisliste“**: mehrere Materialien auf einmal mit ＋/− oder Menge antippen und übernehmen
  - **„Freie Eingabe“**: Kennt die App das Material schon, füllt sie Einheit und Preise selbst aus. Neues Material landet auf Wunsch gleich in der Preisliste.
  - **Bestellstatus**: Zu bestellen → Bestellt → Vorhanden. Den Status antippen schaltet weiter.
  - Summe für den Kunden, Einkauf und Aufschlag
  - **↩ Retour zum Lieferanten**: Übrige ganze Kartons beim Material unter „Davon zurück zum Lieferanten“ eintragen. Die Menge wird abgezogen (also dem Kunden **nicht verrechnet**, Einkauf und Nachkalkulation stimmen), und die Retour steht unten im Reiter Material und unter **Bestellungen**: Status antippen **Zurückbringen → Gutschrift offen → Gutschrift da**. So siehst du, ob die Gutschrift gekommen ist. Retour löschen = Menge kommt wieder zum Material.
- **Diktieren – die ganze Baustelle per Sprache** (braucht den KI-Assistenten): Oben rechts ist immer ein **Mikrofon**. Antippen, und die Aufnahme startet sofort. Auf einer Baustelle gilt das Diktat gleich für diese Baustelle. Du erzählst einfach, alles in einem Rutsch oder Stück für Stück:
  - **Neue Baustelle:** „Neue Baustelle Bad Huber, Kundin Maria Huber, Weidachstraße 7 in Gais, Telefon 0474 123456, wir fangen am Montag an.“ Die Baustelle wird mit Kunde, Adresse, Telefon, E-Mail und Beginn angelegt.
  - **Kundendaten und Status ändern:** „Neue Nummer von Huber 347 1234567. Baustelle ist fertig.“ In der Vorschau steht neben jeder Änderung der bisherige Wert.
  - **Stunden, Material, Maße:** „Heute bei Huber von 7 bis halb drei, Wand abgedichtet, 3 Sack Kleber verbraucht, 2 Silikon grau bestellen, Bad 3,20 auf 2,50.“ Daraus werden Stunden (mit Stundensatz), Material (verbraucht, bestellt oder zu bestellen, Artikel aus der Preisliste) und Maße.
  - **Arbeiten fürs Angebot:** „Boden 60 × 60 verlegen 25 Quadratmeter, Sockel 18 Meter, Dusche abdichten.“ Die passenden Arbeiten aus der Preisliste kommen mit Preis aufs Angebot.
  - **Steckbrief:** „Fuge Mapei 113 zementgrau, Silikon grau, 2 Pakete Fliesen bleiben im Keller, Fliesen Charge L2611 Kaliber 3.“
  - Alles andere (Absprachen, Probleme) kommt als **Notiz** zur Baustelle.

  Vor dem Speichern kommt immer eine **Vorschau**: Jede Zeile lässt sich ändern oder abwählen, die Baustelle lässt sich umstellen. Mikrofon: der Knopf in der App (Chrome, Edge, Safari; die Spracherkennung braucht Internet) oder das Mikrofon der Handy-Tastatur. Der Text bleibt gespeichert, falls der Server gerade nicht erreichbar ist.
- **Per E-Mail senden** über dein Gmail (gleiches App-Passwort wie beim E-Mail-Eingang):
  - **An Kunden senden** auf der Angebotsseite: Das Angebot, die Rechnung oder die Aufstellung wird als PDF abgelegt und mit vorbereitetem Text an die E-Mail-Adresse der Baustelle geschickt. Vorher kannst du alles ändern.
  - **Bestellung per E-Mail** in den Bestellungen: Lieferant wählen (E-Mail-Adresse aus der Lieferanten-Liste), Positionen an- oder abwählen. Die Positionen stehen nach Baustelle („Kommission“) mit Artikelnummer drin. Nach dem Senden stehen sie auf „Bestellt“.
  - Gesendete Mails findest du in Gmail unter „Gesendet“.
- **Bestellungen** (Startseite): alles, was auf allen Baustellen noch zu bestellen oder schon bestellt ist. Mit **„Liste senden“** geht die Bestellliste, nach Lieferant sortiert, per WhatsApp oder E-Mail raus.
- **Preise bleiben fest**: Änderst du später einen Preis in der Preisliste, bleiben bereits eingetragene Stunden und Materialien beim alten Preis.
- **Fotos** pro Baustelle: direkt mit der Kamera aufnehmen oder mehrere aus der Galerie wählen. Die Fotos sind nach Tag sortiert und bekommen eine Notiz. In der Vollbild-Ansicht blätterst du per Wischen oder mit den Pfeiltasten und kannst ein Foto herunterladen. Die App verkleinert jedes Foto automatisch auf max. 1920 px (ca. 200–400 KB).
- **Angebot und Rechnung** pro Baustelle zum Drucken oder als PDF, im klassischen Layout:
  - Firmenkopf, Datum, Nummer, Zielort, Empfänger, Kundennummer
  - Positionen mit Code, Beschreibung, ME, Menge, Einzelpreis, Betrag und USt.
  - **Rechnung:** unten Zahlungsart, Bank/IBAN, Betrag Details und „Gesamt netto“
  - **Angebot:** ohne Kundendaten-Zeile und ohne Bankbereich. Unten steht nur die Angebotssumme, bei Nachlass mit Summe vor Nachlass.
  - **Aufgeteilt in „Material“ und „Arbeit“**, jeweils mit Zwischensumme, darunter die Gesamtsumme. Das lässt sich abschalten. Ob ein Eintrag zu Material oder Arbeit gehört, stellst du in der Preisliste ein („Im Angebot unter“). Beim Einfügen einer Liste zählt alles mit der Kategorie „Arbeit“ (oder z.B. „Verlegen“, „Montage“) zur Arbeit. Stunden sind immer Arbeit.
  - Die Positionen kommen automatisch aus Material/Leistungen und Stunden der Baustelle. Die Stunden lassen sich pro Eintrag (mit Tätigkeit) oder pro Stundensatz zusammengefasst ausweisen.
  - **Nachlass in %** pro Baustelle, getrennt für Material und Arbeit. Er erscheint unter der jeweiligen Zwischensumme und unten im Feld „Rabatte“.
  - **Aufstellung** als Anlage zur Rechnung, z.B. wenn die Rechnung (in Südtirol elektronisch, etwa über SuperBill) nur einen Satz und die Gesamtsumme enthält. Sie zeigt alle Positionen mit Summen und dem Nettobetrag, aber keine Bankdaten und keine Kundennr./Steuerdaten.
  - **„Für SuperBill“**: der fertige Satz für die Rechnung und den Nettobetrag zum Kopieren. Den Satz legst du in den Firmendaten als Vorlage fest, mit Platzhaltern wie {baugenehmigung}, {bauparzelle}, {adresse}, {kunde}, {nummer} oder {datum}. Baugenehmigung und Bauparzelle trägst du pro Baustelle ein. Fehlt etwas davon, weist die App darauf hin. Pro Baustelle lässt sich der Satz auch ganz frei ändern.
  - **Akonto / Teil-Aufstellung** (bei der Aufstellung): Häkchen „Nur einen Teil abrechnen“, dann abhaken, was diesmal drauf soll, und bei Bedarf die Menge kürzen (z.B. erst 40 von 80 m² verlegt). Das Dokument heißt dann „Akonto-Aufstellung Nr. 1“. Beim Drucken, PDF-Ablegen oder Senden merkt sich die App das Akonto mit Betrag und Mengen. Beim nächsten Akonto schlägt sie nur noch die offenen Mengen vor. In der normalen (Schluss-)Aufstellung werden die Akontos unten abgezogen („Restbetrag netto“), abschaltbar. Ein falsches Akonto lässt sich mit ✕ aus der Liste löschen. Statt nach Positionen geht ein Akonto auch als **Pauschalbetrag**: Betrag netto oder % vom Gesamtbetrag eingeben, dazu ein Text (z.B. „Akonto Nr. 1 – Fliesen Erdgeschoss“) – auf dem Dokument steht dann nur diese eine Zeile.
  - **Seitenumbruch:** Ist ein Angebot, eine Rechnung oder eine Aufstellung knapp zu lang für eine Seite, rückt die App die Abstände enger zusammen (Schrift bleibt gleich). Passt es trotzdem nicht, beginnt die letzte Seite mit „Arbeit“ oder nimmt die letzten Positionen mit – die Summe steht nie allein. Unten steht dann „Seite 1 von 2“.
  - Nummern laufen automatisch weiter, getrennt für Angebote und Rechnungen. Die Nummer wird beim ersten Drucken vergeben und lässt sich ändern.
  - Die Einleitungszeile (z.B. „Liefern und verlegen der Wand- und Bodenfliesen für das Bad“) stellst du pro Baustelle ein.
  - **Ohne MwSt.:** Die App rechnet überall nur netto (Angebot, Aufstellung, Rechnung, Bericht, „Was ist offen?“). Die richtige Rechnung mit MwSt. machst du in SuperBill (SDI).
  - Deine **Firmendaten** trägst du einmal unter **Mehr → Firmendaten** ein. Sie werden auf alle Geräte synchronisiert.
  - **Automatisch als PDF abgelegt:** Beim Drucken (oder mit „Nur als PDF ablegen“) legt der Server zu Hause das Dokument als PDF in der Baustelle ab. Es erscheint unter „Anhänge“ und im Kundenordner unter `Dokumente`. Druckst du dasselbe Dokument (gleiche Art und Nummer) noch einmal, ersetzt es die alte Fassung, die nach `_Gelöscht` wandert. Das PDF erzeugt der auf dem PC vorhandene Microsoft Edge (oder Chrome) ohne sichtbares Fenster.
- **Kundenordner auf dem PC** (optional): Für jeden Kunden entsteht ein Ordner. Hat der Kunde nur eine Baustelle, liegt alles direkt darin; bei mehreren Baustellen gibt es je Baustelle einen Unterordner (**Kunde\Baustelle**) – die App zieht die Ordner dabei selbst um. Darin:
  - **Fotos** (alle Fotos aus der App)
  - **Dokumente** (Anhänge und Texte aus E-Mails sowie alles, was man am PC hineinlegt)
  - einer **Infos.txt** mit Kunde, Adresse, Telefon, Baugenehmigung und Notizen

  Dateien, die man am PC in einen Baustellen-Ordner legt, erscheinen in der App unter „Anhänge“. Benennt man eine Baustelle um, wandert der Ordner mit. Es wird nie etwas gelöscht: Was man in der App löscht, kommt nach **_Gelöscht**.
- **KI-Assistent** (optional, braucht einen eigenen Anthropic-API-Schlüssel):
  - **Plan auslesen** (Reiter Maße): Foto oder PDF eines Grundrisses hochladen. Die KI liest je Raum **Bodenfläche, Umfang** und, wenn vorhanden, die **Raumhöhe** aus. Daraus werden die Maße **Boden**, **Wände** (in den Räumen mit Wandfliesen) und **Umfang** (für Sockel/Silikon).
    Je Raum stellst du ein: **Wand** = „Fliesen + Silikon“ (vorab bei Bad, WC, Dusche), „Sockel“ (vorab bei allen anderen Räumen) oder „nichts“, wie hoch gefliest wird und ob **Abdichtung** dazukommt (vorab bei Bad und Dusche, nicht beim reinen WC).
    - **Wandfliesen bis**: oben für alle Räume (vorgegeben 1,20 m, leer = raumhoch), je Raum änderbar. **In der Dusche bis**: vorgegeben raumhoch. Die Länge der Duschwände erkennt die KI im Plan, du kannst sie ändern. Die Wände werden dann getrennt als „Wände“ und „Wände Dusche“ eingetragen.
    - Dazu rechnet die App die **Arbeit** aus und trägt sie aus deiner Preisliste ein:
      **Boden verlegen** und **Wand verlegen** (m², die Arbeit zum Fliesenformat wählst du aus),
      **Sockel** = Umfang − Türen (je 0,9 m),
      **Silikon** = Umfang − Türen + Innenecken × Fliesenhöhe (die Duschecke mit der Höhe in der Dusche),
      **Abdichtung** = Boden + (Umfang − Türen) × Hochzug (0,15 m) + Duschwände bis 2,00 m.
    - Unter jeder Zeile steht, wie die Zahl zustande kommt. Alles rechnet sofort neu, wenn du etwas änderst; eine Menge, die du von Hand eingibst, bleibt stehen. Die Höhen merkt sich die App.
    - Das gilt auch für Pläne, die per E-Mail kommen.
  - **Lieferschein / Angebot** (Reiter Material): Foto oder PDF eines Lieferanten-Belegs hochladen, z.B. von Innerhofer: **Angebot, Auftragsbestätigung, Lieferschein oder Rechnung**. Die Positionen kommen mit Menge, Einheit und deinem Nettopreis. Gefundene Artikel aus deiner Preisliste bekommen deinen Kundenpreis, alle anderen den Listenpreis aus dem Dokument oder Einkauf + Aufschlag. Übernehmen lassen sie sich **einzeln** oder als **eine Position „Material laut …“**. Was übernommen ist, steht sofort in Angebot, Rechnung und Aufstellung.
    - Die App erkennt die **Art des Belegs** und wählt den Status vor: Angebot → „Zu bestellen“, Auftragsbestätigung → „Bestellt“, Lieferschein und Rechnung → „Vorhanden“ (mit dem Lieferdatum).
    - **Nichts doppelt:** Steht ein Artikel schon auf der Baustelle (z.B. aus dem Angebot), wird bei einem Lieferschein dort nur der Status auf „Vorhanden“ gesetzt. Ist er schon geliefert, kommt die neue Menge als **Nachlieferung** dazu; bei einer Rechnung über schon gelieferte Ware wird nichts doppelt eingetragen. Pro Zeile kannst du umstellen: „dort nur den Status ändern“ oder „zusätzlich eintragen“.
    - Lieferscheine ohne Preise bekommen den Preis aus deiner Preisliste bzw. vom Eintrag auf der Baustelle. Fehlt der Kundenpreis ganz, steht ein Hinweis dabei, denn ohne Kundenpreis kommt die Position nicht aufs Dokument.
    - **Listenpreis, Netto, Rabattpreis:** Kommt dasselbe Angebot mehrmals (z.B. von Innerhofer einmal mit Listenpreisen und einmal netto für dich), erkennt die KI, für wen die Preise sind („Preise im Dokument“, umstellbar). **Netto** → Spalte Einkauf, **Listenpreis** oder **Rabattpreis** → Spalte Kunde. Das zweite und dritte Angebot legen nichts doppelt an, sondern tragen beim schon vorhandenen Material nur den Preis nach („dort die Preise übernehmen“, darunter steht der bisherige Preis). Der Kundenpreis vom **Rabattangebot gilt immer**: Ein Listenpreis überschreibt ihn nicht, egal in welcher Reihenfolge die Angebote kommen. Positionen werden über die Artikelnummer erkannt, sonst über Name und Menge.
    - **Belege vom Lieferanten:** Jedes eingelesene Dokument (und jedes, das per E-Mail kam) liegt bei der Baustelle und steht als Liste „Belege vom Lieferanten“ im Reiter Material und beim Angebot / bei der Rechnung (wird nicht mitgedruckt). Antippen öffnet es – am PC/Laptop rechts neben dem Angebot, so kannst du Position für Position vergleichen. Oben im Fenster schaltest du zwischen den Belegen um (z.B. **Listenpreis ↔ Rabattpreis ↔ Netto**); jedes Dokument bleibt dabei an der Stelle, wo du gerade warst. Dasselbe Dokument zweimal einlesen legt es nicht doppelt ab. Die Belege kommen auch in den Kundenordner auf dem PC.
    - **Geändertes Angebot:** Schickt der Lieferant ein neues Angebot mit anderer Menge (z.B. 33,6 statt 38,4 m²), wird beim schon vorhandenen Material auch die **Menge übernommen** („Menge bisher 38,4 m²“). Gilt für Angebote und Auftragsbestätigungen – Lieferscheine und Rechnungen ändern die Menge nicht (Teillieferungen). Hast du die Menge selbst geändert, bleibt deine, solange der Lieferant keine neue Menge schickt.
    - **Kontrolle beim Angebot:** Unter den Belegen steht beim Angebot (und bei Rechnung/Aufstellung) die Karte „Kontrolle: Preise und Mengen“ – auch am Handy, wird nicht gedruckt. Je Material: **Netto · Liste · Rabatt · Kunde · Aufschlag %**. Gelb markiert wird, was nicht passt: Kundenpreis weicht vom Rabatt-/Listenpreis ab (mit Knopf „Kunde … übernehmen“), Kundenpreis unter dem Einkauf, Kundenpreis fehlt. Einen Kundenpreis, den du **von Hand** geändert hast, merkt sich die App: Er wird nur als Info gezeigt und von einem späteren Listenpreis-Angebot nicht überschrieben (ein neues Rabattangebot schon). Antippen einer Zeile öffnet das Material zum Bearbeiten. Unten: Einkauf, Kunde und Aufschlag gesamt (auch nach Nachlass).
    - **Fliesen gegen Maße:** In derselben Karte werden die Fliesen (Material in m²) mit den Maßen verglichen, getrennt nach **Boden** und **Wand**: zu wenig, knapp (unter 5 % Verschnitt), passt (✓) oder viel (über 25 % mehr). Zugeordnet wird über „Boden“/„Wand“ im Namen, über das Format (z.B. „Verlegen Bodenfliesen 45x45“) oder darüber, wo noch Fliesen fehlen. Sockel, Umfang und Silikon zählen nicht mit.
    Darunter schlägt die App die **passende Arbeit aus deiner Preisliste** vor, mit derselben Menge (z.B. 42 m² Bodenfliesen → 42 m² „Verlegen Bodenfliesen“). Abhaken, Menge bei Bedarf ändern (z.B. ohne Verschnitt), fertig – Material und Arbeit stehen dann zusammen im Angebot. Dafür müssen deine Arbeiten in der Preisliste als **Art = Arbeit** angelegt sein. Arbeit, die auf der Baustelle schon eingetragen ist, ist nicht vorab angehakt. Das gilt auch für Angebote, die per E-Mail kommen.
  - Vor der Übernahme siehst du immer eine **Vorschau zum Prüfen und Ändern**.
  - **Pläne und Lieferantenbelege ohne Extrakosten:** Ist die Sicherung in Google Drive an, lassen sie sich auch **„Über Claude“** auswerten. Das geht über dein Claude-Abo und ohne KI-Schlüssel. Das Dokument liegt gleich bei der Baustelle („wartet auf Claude“), das Ergebnis kommt beim nächsten Durchlauf und wartet dann im Reiter Info zum Prüfen. **„Sofort“** läuft wie bisher über den KI-Schlüssel.
- **E-Mail-Eingang (Gmail)**: In Gmail wird nur gelesen, nichts wird markiert, verschoben oder gelöscht. Es gibt zwei Wege (**Mehr → E-Mail (Gmail)**):
  - **Über Claude (Standard, ohne Extrakosten):** Eine geplante Aufgabe in deinem Claude-Konto wertet die Mails aus und legt sie in Google Drive ab (`Baustellen-Sicherung\eingang`). Die App holt sie dort alle 5 Minuten ab und räumt die Dateien danach weg. Das zählt zum Claude-Limit, braucht aber keinen KI-Schlüssel und kein App-Passwort, nur die eingeschaltete Sicherung in Google Drive. Damit Claude richtig zuordnen kann, schreibt die App dort `vorgaben.txt` mit Firma, Lieferanten, Arbeiten und offenen Baustellen.
  - **Über den KI-Schlüssel:** Der Server schaut alle 5 Minuten selbst ins Postfach. Braucht den KI-Assistenten und ein App-Passwort, jede Auswertung kostet ein paar Cent.
  - Mails mit **Plänen, Angeboten, Lieferscheinen oder Lieferanten-Rechnungen als Anhang** ordnet die KI ein. Daraus wird eine **Baustelle** (Status „Geplant“) mit Kunde, Adresse, Telefon, E-Mail und einer Kurzfassung der Mail.
  - Kommt eine weitere Mail vom selben Kunden, landet sie bei dessen Baustelle.
  - Die **Anhänge** lassen sich in der Baustelle öffnen.
  - Pläne und Belege sind schon ausgewertet und warten unter **„Aus E-Mail – zu prüfen“**. Prüfen öffnet die Vorschau, dort änderst du alles und übernimmst es.
  - Werbung, Newsletter, Mahnungen, Rechnungen und Lieferscheine ohne Bezug zu einem Kunden (Kommission) und Mails ohne Anhang werden ignoriert.
  - **Mails von Lieferanten** (vorbelegt: Innerhofer, Bauexpert; die Liste lässt sich in den Einstellungen ändern): Kunde ist der **Endkunde aus dem Dokument** (Kommission, Bauvorhaben, Objekt, Lieferadresse …), nie der Lieferant und nie die eigene Firma. Ist kein Endkunde erkennbar, entsteht eine Baustelle „Angebot … vom …“ mit dem Hinweis, den Kunden einzutragen.
- **Was ist offen?** (Startseite, die Zahl zeigt, was gerade etwas von dir braucht):
  - **Angebote ohne Antwort**: jedes gedruckte, abgelegte oder gesendete Angebot mit Betrag und Datum. Nach **10 Tagen** ohne Antwort wird es markiert. **Nachfassen** schickt eine freundliche Nachfrage mit dem Angebot als PDF. Mit **✓ Angenommen** oder **✕ Abgelehnt** ist es erledigt, und sobald eine Rechnung zur Baustelle existiert, gilt das Angebot ohnehin als angenommen.
  - **Fertig, aber noch keine Rechnung**: Baustellen mit Status „Fertig“, für die noch nichts abgerechnet ist. Hast du die Rechnung direkt in SuperBill geschrieben, tippst du auf **✓ Schon abgerechnet**. Auch das Kopieren der Beträge im Bereich „Für SuperBill“ merkt sich die Rechnung.
  - **Rechnungen offen** mit Gesamtsumme. Nach **30 Tagen** wird eine Rechnung markiert. **✓ Bezahlt** hakt sie ab (geht auch in der Baustelle), **Zahlungserinnerung** schickt eine höfliche Erinnerung mit Rechnung bzw. Aufstellung als PDF und deiner IBAN.
  - **Nachkalkulation** pro Baustelle: Umsatz netto (mit Nachlass) minus Material-Einkauf, geteilt durch die Arbeitsstunden, also **was dir pro Stunde wirklich bleibt**. Gibt es ein Angebot, siehst du, wie weit der jetzige Stand davon abweicht. Fehlen Einkaufspreise, weist die App darauf hin.
- **Update per Knopfdruck** (**Mehr → Update**): Gibt es eine neue Version, erscheint auf der Startseite ein Hinweis mit der Liste der Änderungen. **„Jetzt installieren“** lädt sie herunter, tauscht die Programmdateien aus und startet den Server neu (das Server-Fenster öffnet sich neu). Daten, Fotos und Zugangsdaten im Ordner `daten` bleiben unberührt. Die ersetzten Dateien landen zur Sicherheit in `daten\update-vorher`.
- **Steckbrief** (Reiter Info): was auf der Baustelle verlegt wurde – Fliese mit **Charge und Kaliber**, Sockel, Fuge, Silikon, Kleber, Abdichtung, Profile – kommt von selbst aus dem Material. Charge und Kaliber liest die KI vom Lieferschein; kommt dieselbe Fliese mit **verschiedenen Chargen**, warnt die App (Farbton). Mit **„✎ Ergänzen“** trägst du Charge/Kaliber, **Fugenfarbe, Silikonfarbe, Reste beim Kunden** und eine Notiz ein. Die **Suche auf der Startseite** sucht in allen Baustellen (auch fertigen) und auch im Steckbrief – z.B. Charge, Fliesenname oder Fugenfarbe, wenn der Kunde Jahre später wegen einer Reparatur anruft.
- **Unterschreiben lassen** (Reiter Info oder beim Bericht): **Regiebericht** (Stunden und Material eines Zeitraums, auf Wunsch mit Preisen) oder **Abnahme** (ausgeführte Arbeiten, Mängel/Restarbeiten). Der Kunde sieht, was er unterschreibt, und unterschreibt mit dem Finger am Handy. Das Dokument wird sofort festgehalten und als **PDF bei der Baustelle** abgelegt (Anhänge und Kundenordner) – spätere Änderungen an den Stunden ändern es nicht mehr. Danach gleich **per E-Mail an den Kunden** senden; nach der Abnahme die Baustelle auf „Fertig“ setzen. Ist der Server gerade nicht erreichbar, bleibt die Unterschrift gespeichert und das PDF wird später mit „PDF ablegen“ nachgeholt. Unterschriebene Tage sind bei den Stunden mit „unterschrieben“ markiert.
- **Bericht** pro Baustelle zum Drucken oder als PDF: Arbeitszeit und Material mit Kundenpreisen, Summe netto. Dazu kommen Maße, Grundrisse und auf Wunsch Fotos. Die Preise lassen sich ausblenden, z.B. für einen reinen Leistungsnachweis.
- **Export** aller Stunden und des Materials als CSV für Excel. Außerdem gibt es eine **Sicherung** als Datei, und der Server legt jeden Tag automatisch eine Sicherung an.

Oben rechts siehst du immer den Sync-Stand:
**Aktuell** · **3 offen** (diese Änderungen warten auf den Sync, z.B. weil du unterwegs bist) · **Offline**

---

## Einrichtung

### 1. Server auf dem PC zu Hause

1. **Node.js** installieren: https://nodejs.org → „LTS“ herunterladen und installieren.
2. Die App herunterladen: auf GitHub in diesem Repository **„<> Code“ → „Download ZIP“** klicken, die ZIP-Datei mit Rechtsklick
   → **„Alle extrahieren…“** entpacken und den Ordner dorthin kopieren, wo er bleiben soll, z.B. nach `C:\Baustellen`.
   Bei einem Update die neuen Dateien einfach darüberkopieren. Der Ordner `daten` mit deinen Daten bleibt dabei erhalten.
   Bequemer geht es mit dem **Update per Knopfdruck** (siehe unten).
3. **Windows:** Doppelklick auf `start-windows.bat`.
   **Mac/Linux:** `./start.sh` ausführen.
4. Im Fenster stehen dann die Adressen, z.B.:
   ```
   Auf diesem PC:        http://localhost:8080
   Im Heimnetz (Handy):  http://192.168.178.25:8080
   ```
   Das Fenster muss offen bleiben, solange synchronisiert werden soll.

> **Automatisch mit Windows starten:** Mit `Win + R` den Befehl `shell:startup` öffnen und dort eine
> Verknüpfung zu `start-windows.bat` anlegen.

Wenn beim ersten Start die Windows-Firewall fragt, wähle **„Private Netzwerke“ zulassen**.
Lädt die App am Handy im WLAN trotzdem nicht („zu lange gedauert“), am PC in einer PowerShell **als Administrator**:
`New-NetFirewallRule -DisplayName "Baustellen-App" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Any`

### 2. Auf dem PC öffnen

Im Browser **http://localhost:8080** öffnen. In Chrome oder Edge kannst du sie über das Symbol rechts in der Adressleiste
als App installieren.

### 3. Aufs Handy holen

Hier gibt es zwei Wege:

#### Variante A – ganz einfach, nur im Heimnetz
Im WLAN zu Hause die Adresse aus dem Server-Fenster öffnen (z.B. `http://192.168.178.25:8080`) und
sie zum Startbildschirm hinzufügen.

**Einschränkung:** Bei einer `http://`-Adresse erlauben Handy-Browser keinen Offline-Speicher für die App selbst.
Die **Daten** bleiben zwar auf dem Handy, aber unterwegs **startet die App nicht**, wenn der Server nicht erreichbar ist.
**Abhilfe (Android/Chrome):** `chrome://flags` → „Insecure origins treated as secure“ → die Adresse (z.B. `http://192.168.178.59:8080`) eintragen → *Aktiviert* → Neu starten. Dann startet die App auch offline, und Diktieren (Mikrofon) geht.
Ist die App schon offen, kannst du weiterarbeiten. Für den echten Einsatz auf der Baustelle nimm deshalb Variante B.

#### Variante B – empfohlen: mit Tailscale (kostenlos, ca. 10 Min.)
Tailscale verbindet deine Geräte sicher miteinander und liefert eine echte `https://`-Adresse. Damit läuft die App
**komplett offline** auf dem Handy und synchronisiert, sobald der PC erreichbar ist, zu Hause und auf Wunsch auch unterwegs.

1. Auf **https://tailscale.com** ein kostenloses Konto anlegen.
2. Tailscale auf dem **PC** und dem **Handy** installieren und mit demselben Konto anmelden.
3. In der Tailscale-Verwaltung (https://login.tailscale.com/admin/dns) **HTTPS Certificates** aktivieren.
4. Auf dem PC eine Eingabeaufforderung öffnen und Folgendes eingeben:
   ```
   tailscale serve --bg 8080
   ```
   Angezeigt wird eine Adresse wie `https://mein-pc.tail1234.ts.net`.
5. Diese Adresse auf dem Handy öffnen und die App installieren:
   - **Android (Chrome):** Menü ⋮ → **„App installieren“**
   - **iPhone (Safari):** Teilen-Symbol → **„Zum Home-Bildschirm“**

Willst du **nur im Heimnetz** synchronisieren, schaltest du Tailscale auf dem Handy einfach aus, wenn du unterwegs bist.
Die App funktioniert trotzdem offline weiter.

### 4. Optional: Passwort für den Sync

Statt per Doppelklick so starten (Windows, Eingabeaufforderung im Ordner):
```
set PASSWORT=meinGeheimnis && node server.js
```
Das gleiche Passwort trägst du dann in der App unter **Mehr → Synchronisation → Sync-Passwort** ein.

---

## KI-Assistent einrichten (optional)

1. Auf **https://console.anthropic.com** ein Konto anlegen und unter **Billing** etwas Guthaben aufladen, z.B. 5 €. Das ist getrennt von einem Claude-Abo.
2. Unter **API Keys → Create Key** einen Schlüssel erstellen und kopieren. Er beginnt mit `sk-ant-…`.
3. In der App **Mehr → KI-Assistent**: den Schlüssel einfügen und auf **Speichern** tippen. Er wird **nur auf dem PC** gespeichert (`daten/ki.json`), nicht auf dem Handy und nicht beim Sync.
4. Beim ersten Start nach dem Update installiert `start-windows.bat` automatisch das nötige Paket. Dafür braucht der PC einmal Internet.

**Gut zu wissen:**
- Die Auswertung läuft über den Server zu Hause, der PC muss also an und erreichbar sein.
- Pläne und Angebote werden dafür an Anthropic geschickt.
- Eine Auswertung dauert meist 20 Sekunden bis 2 Minuten und kostet je nach Umfang meist **wenige Cent**. Was du verbraucht hast, siehst du in der Anthropic Console.
- Die KI kann sich verlesen. Prüf die Vorschau, vor allem bei Plänen ohne beschriftete Raumflächen. Die Vorschau zeigt, ob ein Wert **im Plan stand**, **berechnet** oder nur **geschätzt** wurde.

## Update per Knopfdruck einrichten (einmalig)

Die App holt neue Versionen aus deinem privaten GitHub-Repository **orbat**. Dafür braucht der Server einen Schlüssel, der dort **nur lesen** darf:

1. Auf **github.com** anmelden → oben rechts auf dein Profilbild → **Settings**.
2. Ganz unten links **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
3. **Token name:** `Baustellen-Update`. **Expiration:** so lang wie möglich. Läuft er ab, meldet die App das, und du erstellst einfach einen neuen.
4. **Repository access:** **Only select repositories** → **orbat** auswählen.
5. **Permissions** → **Repository permissions** → **Contents** auf **Read-only** stellen. Mehr braucht es nicht.
6. **Generate token** und den Schlüssel (beginnt mit `github_pat_`) kopieren. Er wird nur einmal angezeigt.
7. In der App: **Mehr → Update → GitHub-Schlüssel** einfügen → **Speichern & prüfen**.

Der Schlüssel liegt nur auf dem PC (`daten/update.json`) und wird nicht in die Cloud gesichert. Der Server schaut alle 6 Stunden nach neuen Versionen, mit „Nach Updates suchen“ geht es sofort.

**Falls nach einem Update etwas nicht geht:** Die vorherigen Dateien liegen in `daten\update-vorher\<Datum>`. Diese einfach zurück in den App-Ordner kopieren und `start-windows.bat` doppelklicken.

> Die **erste** Version mit Update-Knopf musst du noch wie gewohnt als ZIP herunterladen und über den alten Ordner kopieren. Ab dann geht es per Knopfdruck.

## Sicherung in die Cloud (empfohlen)

Ohne Cloud-Sicherung liegen alle Daten nur auf dem PC. Mit Google Drive geht es so:

1. **„Google Drive für Desktop“** installieren: https://www.google.com/intl/de/drive/download/ und mit deinem Google-Konto anmelden. Danach gibt es auf dem PC das Laufwerk **G:\Meine Ablage**, das automatisch in die Google Cloud hochgeladen wird.
2. Den Server einmal neu starten. In der App unter **Mehr → Sicherung in die Cloud** ist der Ordner dann meist schon eingetragen (`G:\Meine Ablage\Baustellen-Sicherung`).
3. Häkchen bei **„Tägliche Sicherung an“** setzen und **Speichern** antippen.

Gesichert wird einmal am Tag:
- die Daten als eine Datei pro Tag, aufbewahrt 60 Tage
- alle Fotos
- alle Anhänge

**KI-Schlüssel und Gmail-Passwort werden nicht in die Cloud gesichert.** Wie man wiederherstellt, steht in der Datei `LIES-MICH.txt` im Sicherungsordner.

**Lebenszeichen:** Solange die Sicherung an ist und der Server läuft, schreibt er alle 10 Minuten die kleine Datei `lebenszeichen-baustellen.txt` in den Sicherungsordner. Daran erkennt die Zentrale JarvisOS auch unterwegs, ob die App läuft. Darin stehen nur Zeiten und „ok“, „fehler“ oder „aus“, keine Baustellen-Daten.

Tipp: Lege auch den **Kundenordner** in Google Drive, z.B. `G:\Meine Ablage\Kunden`. Dann hast du Fotos und Dokumente zusätzlich von überall im Zugriff.

## Kundenordner einrichten (optional)

1. In der App **Mehr → Kundenordner auf dem PC** einen Ordner angeben, z.B. `C:\Kunden`. Am besten einen neuen, leeren Ordner nehmen.
   - Tipp: Liegt der Ordner in **OneDrive** oder **Google Drive**, ist alles zusätzlich in der Cloud gesichert.
2. Häkchen bei **„Kundenordner an“** setzen und **Speichern** antippen.
3. Fertig. Der Abgleich läuft nach jeder Änderung und zusätzlich alle 5 Minuten. Neue Dateien vom PC übernimmt die App nach ca. 10 Sekunden Wartezeit, damit sie fertig kopiert sind. **Jetzt abgleichen** startet den Abgleich sofort.

**Gut zu wissen:**
- Löschst du **am PC** eine Datei, legt die App sie nicht wieder an. In der App bleibt sie aber erhalten.
- Löschst du etwas **in der App**, wird die Datei am PC nach `_Gelöscht` verschoben.
- Dateien bis 50 MB werden übernommen. Unterordner bis 2 Ebenen tief werden berücksichtigt, außer Ordner, die mit `_` beginnen.

## E-Mail-Eingang einrichten (optional)

Voraussetzung: Der KI-Assistent ist eingerichtet (siehe oben).

1. **App-Passwort bei Google erstellen**, das normale Gmail-Passwort funktioniert hier nicht:
   - Im Google-Konto die **Bestätigung in zwei Schritten** einschalten, falls sie noch aus ist: https://myaccount.google.com/security
   - Dann **https://myaccount.google.com/apppasswords** öffnen, einen Namen eingeben, z.B. „Baustellen-App“, und **Erstellen** klicken.
   - Google zeigt ein Passwort mit 16 Buchstaben. Das kopieren.
2. In der App **Mehr → E-Mail (Gmail)**: Gmail-Adresse und App-Passwort eintragen, Häkchen bei **„E-Mail-Eingang an“** setzen und **„Speichern & testen“** antippen.
   - Mit **„Beim Einschalten auch ältere Mails“** liest der Server einmalig auch die Mails der letzten Tage ein. Sonst nur die, die ab jetzt kommen.
3. Fertig. Unter dem Formular siehst du, was zuletzt eingelesen oder übersprungen wurde.

**Gut zu wissen:**
- Das App-Passwort liegt **nur auf dem PC** (`daten/mail.json`). Du kannst es jederzeit unter myaccount.google.com/apppasswords löschen.
- Der PC muss laufen. Mails, die kommen, während er aus ist, werden beim nächsten Start nachgeholt.
- Jede eingelesene Anfrage kostet ein paar Cent für die KI: eine Einordnung plus je eine Auswertung pro Plan bzw. Angebot.
- Fotos über ca. 4,5 MB werden gespeichert, aber nicht ausgewertet. Die kannst du in der App über „Plan auslesen“ selbst hochladen, dort werden sie vorher verkleinert.

## Wie der Sync funktioniert

- Jede Änderung wird **sofort auf dem Gerät** gespeichert.
- Ist der Server erreichbar, gleicht die App alles innerhalb weniger Sekunden ab. Das passiert auch beim Öffnen der App und danach alle 30 Sekunden.
- Wurde derselbe Eintrag auf zwei Geräten geändert, gewinnt die **neuere Änderung**.
- **Fotos:** Mit den normalen Daten wird nur ein kleines Vorschaubild abgeglichen. Das Foto in voller Größe wird beim Sync
  getrennt hoch- bzw. heruntergeladen. Bis dahin zeigt ein anderes Gerät die Vorschau an.
- Gelöschte Einträge verschwinden auch auf den anderen Geräten. Wird eine Baustelle gelöscht, gehen ihre Maße, Stunden, Materialien und Pläne mit.

## Datensicherung

- Der Server speichert alles in `daten/daten.json`, die Fotos als normale JPG-Dateien in `daten/fotos/`.
  Gelöschte Fotos verschiebt er nach `daten/fotos/geloescht/`, sie sind also nicht sofort weg.
- Von `daten.json` legt er **jeden Tag** eine Kopie in `daten/sicherungen/` ab. Die letzten 30 Tage bleiben erhalten.
- Den **ganzen** Ordner `daten` (inklusive Fotos) ab und zu auf einen USB-Stick oder in eine Cloud kopieren.
- Wiederherstellen: Server beenden, die gewünschte Sicherung als `daten/daten.json` zurückkopieren und den Server neu starten.
- Zusätzlich lässt sich in der App unter **Mehr → Datensicherung & Export → Sicherung speichern** jederzeit alles als Datei sichern und wieder einspielen
  (diese Datei enthält von den Fotos nur die Vorschaubilder).

## Aufbau (für Entwickler)

```
server.js            Sync-Server + Auslieferung der App (Node.js, keine Abhängigkeiten)
start-windows.bat    Startskript Windows
start.sh             Startskript Mac/Linux
app/index.html       Grundgerüst
app/style.css        Design (inkl. Dark Mode, Druckansicht)
app/js/app.js        Navigation, Baustellen-Liste, Baustelle (Info, Maße, Stunden, Pläne, Fotos), Bericht
app/js/aufmass.js    Maße ins Angebot: Positionen mit Menge aus den Maßen (Boden, Wand, Sockel, Silikon …)
app/js/altangebot.js Alte eigene Angebote (PDF) einlesen: Baustelle finden/anlegen, Positionen prüfen und übernehmen
app/js/anzeige.js    Dokument-Ansicht am Handy (PDF über pdf.js, Bilder, Text) mit Zoomen
app/vendor/pdfjs/    pdf.js 4.10.38 (Mozilla, Apache-Lizenz) zum Anzeigen von PDFs
app/js/store.js      Lokale Datenhaltung (IndexedDB), Löschmarken
app/js/sync.js       Abgleich mit dem Server (Änderungen seit letzter Sequenznummer)
app/js/grundriss.js  Grundriss-Editor (SVG)
app/js/fotos.js      Fotos verkleinern, Vollbild-Ansicht
app/js/preise.js     Preisliste, Stundensätze, Material + Bestellstatus, Bestellliste
app/js/dokument.js   Angebot / Rechnung, Firmendaten
app/js/ki.js         KI-Assistent: Plan auslesen, Lieferschein/Angebot/Rechnung einlesen (Vorschau + Übernahme)
cloud.js             Tägliche Sicherung in einen Cloud-Ordner (z.B. Google Drive für Desktop)
pdf.js               Angebot/Rechnung/Aufstellung als PDF ablegen (Edge/Chrome ohne Fenster)
ordner.js            Kundenordner auf dem PC (Fotos, Dokumente, Infos.txt; neue Dateien vom PC → Anhänge)
mail.js              E-Mail-Eingang (Gmail per IMAP, nur lesen) → Baustelle, Anhänge, Vorschläge
ki.js                KI-Auswertung auf dem Server (Claude, Anthropic-SDK), Schlüssel in daten/ki.json
update.js            Update per Knopfdruck: neueste Version von GitHub holen, Dateien tauschen, Neustart
app/js/update.js     Update-Bereich in den Einstellungen, Hinweis auf der Startseite
app/js/offen.js      Übersicht „Was ist offen?“: Angebote nachfassen, offene Rechnungen, Nachkalkulation
app/js/einstellungen.js  Einstellungen: Übersicht mit Status, je Bereich eine eigene Seite
app/js/ui.js         Gemeinsame Hilfen (Formular-Dialog, Formatierung)
app/sw.js            Service Worker (App offline verfügbar, nur über https/localhost)
daten/               Datenbestand + tägliche Sicherungen (wird angelegt, nicht im Git)
```

Sync-Protokoll: `POST /api/sync { since, changes[] }` liefert `{ seq, records[] }`. Jeder Datensatz trägt
`id`, `typ`, `updatedAt`, `dev` und optional `deleted`. Konflikte entscheidet die neuere Änderung (`updatedAt`).
Fotos: `PUT /api/foto/<id>` (JPEG) und `GET /api/foto/<id>`. Ein Foto-Datensatz enthält ein Vorschaubild (`thumb`).
