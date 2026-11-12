# Dijkwacht – eerste beoordeling van een melding

Pilot van 1000 Bloemen voor de dijkwacht-oefening van vrijdag 13 november 2026 (Waterschap Vechtstromen).
De coördinator op de dijkpost laadt een foto uit een melding in en krijgt een eerste beoordeling: welk schadebeeld
uit het handboek het best past, hoe ernstig het lijkt, welk faalmechanisme speelt, wat de dijkwacht moet nalopen en
een conceptmelding voor het waarnemingsformulier.

De beoordeling is een voorzet. Hij staat in beeld als "Door AI gegenereerd concept"; de coördinator beslist.

**Stand op 11 november 2026:** de app werkt lokaal met een voorbeeldantwoord. Nog te doen: een API-sleutel, de
uitrol naar Vercel en de proef met echte foto's (zie "Nog in te richten").

## Hoe het werkt

1. De foto wordt in de browser verkleind (langste zijde 1600 pixels). Daarbij vallen de EXIF-gegevens weg, ook de
   GPS-positie.
2. De serverfunctie controleert de toegangscode en stuurt de foto met de tekst van de melding naar Claude Opus 5.5,
   met het handboek als naslag.
3. Het antwoord komt terug in een vaste vorm (`lib/schema.js`): het model kiest uit de 27 schadebeelden en de
   14 noodmaatregelen van het handboek.
4. De coördinator geeft aan of de beoordeling klopt. Dat komt in een logboek in de browser, te downloaden als CSV.
   Dat logboek is de opbrengst van de pilot. Een regel in het logboek opent de beoordeling opnieuw, met de foto's,
   zodat de coördinator zijn oordeel ook later nog kan geven of aanpassen.

De server bewaart geen foto's en geen meldingen. De serverlog krijgt per aanvraag één regel met de uitkomst en de
tokenaantallen, nooit inhoud. De browser van de coördinator bewaart wel elke beoordeling met de foto's (IndexedDB,
`public/archief.js`); daar is voor de pilot toestemming voor. De CSV bevat geen foto's. "Logboek wissen" haalt alles
weg; doe dat na de oefening, nadat het logboek is gedownload.

Kennisbasis: het Handboek dijkbewaking, Waarnemen 2018 (STOWA 2018-20), te vinden op stowa.nl. De PDF zelf staat
niet in deze repository.

## Wat de pilot wel en niet zegt

- Of Claude dijkschade goed genoeg herkent, is niet bewezen. Dat meten de proef (`npm run proef`) en het logboek.
- De betrouwbaarheid in procenten is een eigen inschatting van het model, geen gemeten kans.
- Het model kan geen maten opmeten uit een foto. Het zegt wat de dijkwacht moet meten voor de score op het formulier.
- Het handboek zegt niet welke noodmaatregel bij welk schadebeeld hoort. Dat advies komt uit de algemene kennis van
  het model; de keuze is aan de dijkpost.
- De twee waarnemingsformulieren (`kennis/formulier.md`) zijn afgelezen van een kleine afbeelding in het handboek.
  De punten zijn een indicatie.

Niet in deze pilot: een koppeling met de ArcGIS-module "Meldingen incidenten dijkwacht", accounts per gebruiker en
het scheurmodel uit de AI-toolbox Waterkeringen (dat wijst alleen droogtescheuren aan op dronebeeld van boven).

## Lokaal draaien

Nodig: Node.js 22 of nieuwer.

```
npm install
npm run dev        # http://localhost:4180
npm test
```

Zonder instellingen antwoordt het **nepmodel**: één vast voorbeeldantwoord, er gaat niets naar Anthropic. Met een
sleutel in `.env.local` (kopieer `.env.example`) beoordeelt Claude echt.

## Kennisbasis bijwerken

| Bestand | Wat |
| --- | --- |
| `kennis/instructies.md` | Hoe het model beoordeelt. Hier stel je bij als de proef tegenvalt. |
| `kennis/handboek.md` | Tekst per schadebeeld, gemaakt door `python scripts/kennis-uit-pdf.py "STOWA 2018-20.pdf"` (PyMuPDF). |
| `kennis/formulier.md` | De twee voorbeeldformulieren uit het handboek. |
| `kennis/noodmaatregelen.md` | Welke noodmaatregel bij welk schadebeeld past, met de hand samengevat uit de Wiki Noodmaatregelen (wikinoodmaatregelen.nl). Het handboek zegt dat zelf niet. |

Na elke wijziging: `npm run kennis`. Dat bakt de drie bestanden in `lib/kennis.generated.js` (wat de app gebruikt)
en maakt `claude-project/projectinstructies.md` (voor het vangnet). De namen van de schadebeelden staan ook in
`lib/schema.js`; een test houdt de twee gelijk.

## De proef

```
python scripts/proef-fotos.py "STOWA 2018-20.pdf"   # eenmalig: haalt 64 voorbeeldfoto's uit het handboek
npm run proef                                       # één foto per schadebeeld
npm run proef -- --alle                             # alle foto's
```

De proef toont per foto of het model het schadebeeld van het handboek noemt, en wat de foto kostte. Hij verbruikt
API-tegoed: ongeveer 10 dollarcent per foto. De foto's in het handboek zijn klein (200 tot 600 pixels); een foto van
een telefoon laat meer zien.

## Nog in te richten

1. **API-sleutel.** Maak in de Anthropic-console een aparte sleutel voor deze pilot, met een eigen uitgavenplafond.
   Het uitgavenplafond van het account geldt voor alle sleutels samen.
2. **Vercel** (account `WVSdigitaldojo`, Pro). Vanuit deze map:

   ```
   npx vercel login
   npx vercel link          # nieuw project "dijkwacht"
   npx vercel deploy --prod
   ```

   Zet daarna bij Settings → Environment Variables, voor Production en als "Sensitive":

   | Naam | Waarde |
   | --- | --- |
   | `DIJKWACHT_TOEGANGSCODE` | de gedeelde code voor de dijkpost; kies er een van minstens 16 tekens |
   | `DIJKWACHT_ANTHROPIC_KEY` | de sleutel uit stap 1 |

   Rol na het zetten van de variabelen opnieuw uit. Zonder toegangscode staat de app op Vercel dicht (fout 503).
   Controleer bij Settings → Deployment Protection dat het productieadres zonder Vercel-login te openen is.
3. **Controle na de uitrol.** Een verkeerde code geeft "De toegangscode klopt niet"; de goede code met een foto
   geeft binnen een minuut een beoordeling; een foto van 8 MB werkt ook.
4. **Vangnet.** Zie `claude-project/LEESMIJ.md`.

Rol op de dag van de oefening na 12:00 niets meer uit.

## Kosten en gegevens

- Naar schatting 5 tot 20 dollarcent per beoordeling. De app toont het bedrag onder elke beoordeling.
- De foto's en de tekst van de melding gaan naar de API van Anthropic. Die verwerking blijft niet binnen de EU.
  Op foto's kunnen mensen, kentekens en woningen
  staan. Het model krijgt de opdracht die niet te beschrijven.
- Geen geheimen in de repository: de code en de sleutel staan alleen in Vercel en lokaal in `.env.local`.

## Indeling

```
public/        het scherm (HTML, CSS, JavaScript; geen bouwstap)
api/           de Vercel Function POST /api/beoordeel
lib/           aanroep van Claude, vaste lijsten, toegangscode, nepmodel
kennis/        instructies, handboektekst, formulieren
scripts/       kennis uit de PDF halen, lokale server, proef
tests/         node --test, met een nepclient: er gaat niets naar Anthropic
claude-project/  het vangnet in het Claude-abonnement
```
