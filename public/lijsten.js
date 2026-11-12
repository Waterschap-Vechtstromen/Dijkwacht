// The choices of the verdict on screen: [value as kept, text on the button]. The values and the damage patterns are the
// same as on the server (lib/logboek.js, lib/schema.js); a test keeps them equal.

export const KEUZES = {
  schadebeeld: [["klopt", "Ja"], ["klopt niet", "Nee"]],
  ernst: [["klopt", "Ja"], ["te zwaar", "Te zwaar"], ["te licht", "Te licht"]],
  plek: [["klopt", "Ja"], ["deels", "Deels"], ["klopt niet", "Nee"]],
  nut: [["ja", "Ja"], ["een beetje", "Een beetje"], ["nee", "Nee"]],
  juist_schadebeeld: [
    "weet ik niet",
    "Beschadiging grasbekleding",
    "Beschadiging harde bekleding",
    "Erosie",
    "Omgevallen boom",
    "Verdroogde of verbrande grasmat",
    "Beschadiging door mensen (werkzaamheden)",
    "Beschadiging door dieren",
    "Lekkage of uittredend water rondom kunstwerk",
    "Vervorming grond rondom kunstwerk",
    "Schade aan kunstwerk",
    "Verzakking van kunstwerk",
    "Drijfvuil",
    "IJsgang en kruiend ijs",
    "Aanvaring",
    "Overloop",
    "Overslag",
    "Langsscheuren",
    "Dwarsscheuren",
    "Craquelé (droogtescheuren)",
    "Opbarsten deklaag of opbolling",
    "Verzakking",
    "Afschuiving binnentalud",
    "Afschuiving buitentalud",
    "Horizontale verplaatsing",
    "Verweking",
    "Kwel",
    "Wel en zandmeevoerende wel",
    "Bestaande noodmaatregel (monitoring)",
    "Geen schade zichtbaar",
    "Niet te beoordelen",
  ],
};

/** The questions of the verdict, in the order on screen. */
export const VRAGEN = [
  ["schadebeeld", "Klopt het schadebeeld?"],
  ["ernst", "Klopt de ernst?"],
  ["plek", "Klopt de aangewezen plek?"],
  ["nut", "Had je hier iets aan?"],
];
