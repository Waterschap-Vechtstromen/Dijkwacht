# Vangnet: het Claude-project

Voor als de webapp tijdens de oefening niet werkt, en om vooraf te proeven hoe goed Claude een foto beoordeelt.
Het project draait in het Claude-abonnement en kost geen API-tegoed. De dijkpost heeft er geen account voor: iemand van
1000 Bloemen bedient het.

## Inrichten (eenmalig, ongeveer vijf minuten)

1. Ga naar claude.ai en kies **Projecten** → **Nieuw project**. Naam: "Dijkwacht – eerste beoordeling".
2. Plak bij **Instructies** de hele inhoud van `claude-project/projectinstructies.md`.
3. Voeg bij **Projectkennis** deze twee bestanden toe: `kennis/handboek.md` en `kennis/formulier.md`.
4. Kies het zwaarste model dat het abonnement biedt.

De PDF van het handboek hoeft er niet in: de tekst staat al in `handboek.md`, en de PDF is groot.

## Gebruiken

Start in het project een nieuw gesprek per melding. Voeg de foto('s) toe en plak de tekst van de melding en de
dijkpaal erbij, bijvoorbeeld:

> Melding: natte plek met zandafzetting op het binnentalud. Dijkpaal: DP 12 + 40 m.

Het antwoord heeft dezelfde onderdelen als de webapp: schadebeeld, kenmerken, ernst, faalmechanisme, advies,
betrouwbaarheid, conceptmelding en vragen aan de dijkwacht.

## Verschil met de webapp

- Geen vast scherm en geen logboek: noteer zelf of de beoordeling klopte.
- Het antwoord is vrije tekst. De webapp houdt het model aan vaste lijsten; hier kan een naam afwijken.
- De foto's gaan ook hier naar Anthropic.

## Bijwerken

`projectinstructies.md` wordt gemaakt door `npm run kennis`, uit `kennis/instructies.md`, `kennis/noodmaatregelen.md` en de lijsten in
`lib/schema.js`. Verander je de instructies, draai dan `npm run kennis` en plak de nieuwe tekst in het project.
