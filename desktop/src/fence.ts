// Fremder Text in einem Auftrag (Dateien, Ausgaben, Issues, Karten): steht zwischen Markierungen und gilt als Daten.
const closing = (name: string) => new RegExp(`<\\s*/\\s*(?=${name})`, "gi");

/** Text zwischen <name> und </name>. Eine schliessende Markierung im Text wird entschärft, sonst gälte der Rest als Anweisung. */
export const fence = (name: string, text: string) => `<${name}>\n${text.replace(closing(name), "&lt;/")}\n</${name}>`;
