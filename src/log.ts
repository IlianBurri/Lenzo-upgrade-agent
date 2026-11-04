// Ereignisse während eines Laufs. Die CLI druckt sie aus, der Server speichert
// sie und schickt sie live an die Weboberfläche.

export type LogKind = "step" | "info" | "check" | "agent" | "tool" | "warn" | "error";

export interface LogEvent {
  kind: LogKind;
  text: string;
  /** nur bei kind "check": bestanden oder nicht */
  ok?: boolean;
}

export type Logger = (e: LogEvent) => void;

export const consoleLogger: Logger = (e) => {
  switch (e.kind) {
    case "step": return console.log(`\n${e.text}`);
    case "check": return console.log(`  ${e.ok ? "[ok]    " : "[fehler]"} ${e.text}`);
    case "agent": return console.log(`  Agent: ${e.text.split("\n")[0]}`);
    case "tool": return console.log(`  > ${e.text}`);
    case "warn": return console.log(`Warnung: ${e.text}`);
    case "error": return console.error(`Fehler: ${e.text}`);
    default: return console.log(`   ${e.text}`);
  }
};
