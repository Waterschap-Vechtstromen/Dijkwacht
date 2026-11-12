# Dijkwacht – eerste beoordeling van een melding

Pilot van 1000 Bloemen voor de dijkwacht-oefening van vrijdag 13 november 2026 (Waterschap Vechtstromen).
De coördinator op de dijkpost laadt een foto uit een melding in en krijgt een eerste beoordeling: welk schadebeeld
uit het handboek het best past, hoe ernstig het lijkt, welk faalmechanisme speelt, wat de dijkwacht moet nalopen en
een conceptmelding voor het waarnemingsformulier.

De beoordeling is een voorzet. Hij staat in beeld als "Door AI gegenereerd concept"; de coördinator beslist.

**Stand op 12 november 2026:** de app werkt lokaal met een voorbeeldantwoord, met het logboek op de server. Nog te
doen: een API-sleutel, de uitrol naar Vercel met een Blob-opslag, en de proef met echte foto's (zie "Nog in te
richten").

## Hoe het werkt

1. De foto wordt in de browser verkleind (langste zijde 1600 pixels). Daarbij vallen de EXIF-gegevens weg, ook de
   GPS-positie.
2. De serverfunctie controleert de toegangscode en stuurt de foto met de tekst van de melding naar Claude Opus 5.5,
   met het handboek als naslag.
3. Het antwoord komt terug in een vaste vorm (`lib/schema.js`): het model kiest uit de 27 schadebeelden en de
   14 noodmaatregelen van het handboek.
4. De server bewaart de beoordeling met de foto's, de tekst van de melding, de versie van de kennisbasis
   (`kennis_versie`, een vingerafdruk van instructies en handboektekst) en het model.
5. De coördinator geeft zijn oordeel, direct onder het schadebeeld: klopt het schadebeeld (zo nee: wat is het wel),
   klopt de ernst (of is die te zwaar of te licht), klopt de aangewezen plek, en had hij er iets aan. Met "Plek
   aanpassen" onder de foto's kan hij de rode kaders verbeteren: verslepen, aan een hoek groter of kleiner trekken,
   weghalen, en een nieuw kader tekenen door over de foto te slepen (muis of vinger). De kaders van het model
   blijven apart bewaard (`antwoord.beoordeling.markeringen`), die van de coördinator staan in `plekken`; zo is
   later te meten hoe goed het model aanwijst, en zijn de gecorrigeerde kaders lesmateriaal voor een eigen
   beeldmodel. Het model zet hoogstens acht kaders per foto. Het logboek onderaan toont alle
   beoordelingen voor iedereen met de toegangscode; een regel opent de beoordeling opnieuw, met de foto's, zodat het
   oordeel ook later nog kan. Het logboek is als CSV te downloaden. Het is de opbrengst van de pilot: de foto's met
   het oordeel worden na de oefening een testset voor de proef.
6. **Proeven of oefening.** Het logboek heeft twee tabbladen. Bovenaan staat een schakelaar: "Start de oefening" en
   "Oefening beëindigen" (elk met een tweede klik ter bevestiging). Een nieuwe beoordeling komt bij het deel dat op
   dat moment aanstaat; naast de knop Beoordeel staat steeds waar hij terechtkomt. De stand staat op de server en
   geldt dus meteen op elke laptop. Een beoordeling in het verkeerde deel zet je om met "Hoort bij" onder het
   oordeel. Er wordt niets verborgen of gewist; de download bevat beide delen, met een kolom `deel`.

### Waar de gegevens staan

- Op Vercel in een **private Vercel Blob-opslag** (`lib/opslag.js`): per beoordeling een map
  `beoordelingen/<id>/` met `record.json` en de foto's, en `instellingen/stand.json` met de stand van de schakelaar.
  Alleen de functies van de app kunnen erbij, en alleen met de toegangscode. Er is voor de pilot toestemming om de
  foto's te bewaren.
- Lokaal (`npm run dev`) in de map `.lokaal-logboek/`, die niet in git komt.
- Is er geen opslag gekoppeld, dan werkt de beoordeling wel, maar wordt er niets bewaard en zegt het scherm dat.
- De serverlog krijgt per aanvraag één regel met de uitkomst en de tokenaantallen, nooit inhoud.
- Wissen kan niet vanuit de app. Na de evaluatie verwijdert 1000 Bloemen de opslag in Vercel (Storage → de
  Blob-opslag → Delete).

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
2. **Vercel.** Het project `dijkwacht` is **niet** aan GitHub gekoppeld: een push zet
   niets live. Uitrollen gaat vanuit deze map met de terminal:

   ```
   npx vercel deploy --prod
   git push -u origin main      # alleen voor GitHub; rolt niets uit
   ```

   Vercel kijkt naar de auteur van de laatste commit: die moet het e-mailadres van een teamlid hebben. Staat er een
   ander adres in `git config user.email`, dan weigert Vercel ("… attempted to deploy a commit … through the Vercel
   CLI, but they're not a member of the team"). Zet dan het adres van je Vercel-account voor deze repository
   (`git config user.email "…"`, zonder `--global`) en maak een nieuwe commit, desnoods een lege
   (`git commit --allow-empty -m "Uitrol naar Vercel"`).

   Zet bij Settings → Environment Variables, voor Production en als "Sensitive":

   | Naam | Waarde |
   | --- | --- |
   | `DIJKWACHT_TOEGANGSCODE` | de gedeelde code voor de dijkpost; kies er een van minstens 16 tekens |
   | `DIJKWACHT_ANTHROPIC_KEY` | de sleutel uit stap 1 |

   **Opslag voor het logboek.** In het project: Storage → Create Storage → **Blob** → Continue. Kies bij de toegang
   **Private** (dat is achteraf niet te wijzigen) en als regio **Frankfurt (fra1)**, waar ook de functies draaien
   (`vercel.json`). Koppel de opslag aan het project; Vercel zet dan zelf `BLOB_STORE_ID`, en de functies melden zich
   aan via OIDC. Een leestoken is niet nodig.

   Rol na het zetten van de variabelen en het koppelen van de opslag opnieuw uit (Deployments → de laatste →
   Redeploy, of `npx vercel deploy --prod`). Zonder toegangscode staat de app
   op Vercel dicht (fout 503). Controleer bij Settings → Deployment Protection dat het productieadres zonder
   Vercel-login te openen is.
3. **Controle na de uitrol.** Een verkeerde code geeft "De toegangscode klopt niet"; de goede code met een foto
   geeft binnen een minuut een beoordeling; een foto van 8 MB werkt ook. Onder de beoordeling staat "Nog geen
   oordeel gegeven" (niet "niet bewaard"), en na het herladen van de pagina staat de beoordeling in het logboek en
   opent hij met de foto's. Boven het logboek staat de oranje balk "Nu: proeven … Start de oefening".
4. **Vangnet.** Zie `claude-project/LEESMIJ.md`.

Rol op de dag van de oefening na 12:00 niets meer uit.

## Kosten en gegevens

- Gemeten op 12 november: ongeveer 5 dollarcent per beoordeling, en ongeveer 25 dollarcent voor de eerste na een
  stilte van meer dan een uur. Dan wordt het handboek opnieuw in de cache gezet; die blijft een uur staan
  (`lib/prompt.js`) en elke beoordeling begint het uur opnieuw. Een foto van een telefoon kost ongeveer een halve
  cent meer dan een kleine handboekfoto. De app toont het bedrag onder elke beoordeling.
- De foto's en de tekst van de melding gaan naar de API van Anthropic. Die verwerking blijft niet binnen de EU.
  Op foto's kunnen mensen, kentekens en woningen
  staan. Het scherm vraagt geen foto's te gebruiken waarop mensen herkenbaar zijn of kentekens en huisnummers te
  lezen zijn, en het model krijgt de opdracht die niet te beschrijven.
- De beoordelingen met de foto's staan in de Blob-opslag in Frankfurt (zie "Waar de gegevens staan"). Die kost voor
  een oefenavond minder dan een euro.
- Geen geheimen in de repository: de code en de sleutel staan alleen in Vercel en lokaal in `.env.local`.

## Indeling

```
public/        het scherm (HTML, CSS, JavaScript; geen bouwstap)
api/           de Vercel Functions: beoordeel, logboek, foto, oordeel, plekken, stand, deel (_opslag.js koppelt de Blob-opslag)
lib/           aanroep van Claude, vaste lijsten, toegangscode, nepmodel, opslag en logboek
kennis/        instructies, handboektekst, formulieren
scripts/       kennis uit de PDF halen, lokale server, proef
tests/         node --test, met een nepclient: er gaat niets naar Anthropic
claude-project/  het vangnet in het Claude-abonnement
```
