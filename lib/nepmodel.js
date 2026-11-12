// The fake model: one fixed example answer, for when no API key is set (a developer's machine, the tests, a first
// look at the screen). Nothing goes to Anthropic. The screen shows that the answer is an example.

/** The example question from the dike post (28 October 2026): a wet spot with sand on the inner slope. */
export function fakeAnswer() {
  return {
    beoordeelbaar: true,
    schadebeeld: "Wel en zandmeevoerende wel",
    alternatieven: [{ schadebeeld: "Kwel", waarom: "Er staat ook water op het maaiveld; zonder het zand zou dit kwel zijn." }],
    kenmerken: [
      "Natte plek aan de binnenteen met een kratertje van licht zand.",
      "Het water in het kratertje is troebel.",
      "Geen scheuren of vervorming van het talud in beeld.",
    ],
    ernst: "zeer ernstig",
    ernst_toelichting:
      "Rond de wel ligt zand. Het handboek noemt dat ernstig: er wordt materiaal uit de waterkering meegevoerd. De maten zijn van de foto niet af te lezen.",
    nog_te_meten: ["Doorsnee van het kratertje en van de zandafzetting.", "Afstand van de wel tot de binnenteen.", "Of er meer wellen in de buurt zijn."],
    faalmechanisme: "Piping (zandmeevoerende wel)",
    faalmechanisme_toelichting: "Water stroomt onder de dijk door en neemt zand mee. Zo kan een pijp onder de dijk ontstaan.",
    vervolginspectie: "Blijf bij de wel en kijk elk kwartier of de zandafzetting groeit. Loop de teensloot en de berm 50 meter naar beide kanten na op meer wellen.",
    noodmaatregelen: [
      { maatregel: "Opkisten", waarom: "Een ring van zandzakken om de wel geeft tegendruk, zodat het zand blijft liggen." },
      { maatregel: "Kwelkade", waarom: "Te overwegen als er meer wellen dicht bij elkaar liggen." },
    ],
    betrouwbaarheid: 80,
    onzekerheden: ["Eén foto, zonder iets dat de schaal aangeeft.", "Niet te zien of het water nog stroomt."],
    conceptmelding: {
      formulier: "Uittredend water",
      locatie_op_profiel: "Teen of berm",
      waarneming: "Wel met zandafzetting aan de binnenteen. Het water is troebel.",
      afmetingen: "[invullen]",
      aandachtspunten: "Zand rond de wel. Controleren op meer wellen in de buurt.",
    },
    vragen_aan_dijkwacht: ["Stroomt het water nog, en neemt het zand mee?", "Hoe groot is de zandafzetting?", "Zie je meer wellen in de sloot of op de berm?"],
    markeringen: [{ foto: 1, links: 35, boven: 40, breedte: 30, hoogte: 30, wat: "voorbeeld, geen echte plek" }],
  };
}
