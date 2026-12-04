/** Bookplate choices, shared by the server and the profile form. */
export const EMBLEMS = ["moth", "owl", "key", "lamp", "quill", "fern", "moon", "anchor"] as const;
export type Emblem = (typeof EMBLEMS)[number];

export const PLATE_COLOURS = {
  ink: { bg: "#23211d", fg: "#efe6d2", name: "Ink" },
  oxblood: { bg: "#6e2a22", fg: "#f3e3cf", name: "Oxblood" },
  moss: { bg: "#3f5636", fg: "#ecebd6", name: "Moss" },
  ochre: { bg: "#b07a24", fg: "#fbf1dc", name: "Ochre" },
  navy: { bg: "#1f3555", fg: "#e7e5da", name: "Navy" },
  plum: { bg: "#5a3352", fg: "#f2e3ea", name: "Plum" },
  teal: { bg: "#245d5b", fg: "#e4efe8", name: "Teal" },
  paper: { bg: "#ece3cf", fg: "#2a2620", name: "Paper" },
} as const;
export type PlateColour = keyof typeof PLATE_COLOURS;

export type Plate = { initials: string; emblem: Emblem; colour: PlateColour };
