// Zustand eines Chats. Eigene Datei, damit die 3D-Welt ohne den ganzen Chat auskommt (die Website nutzt sie auch).
export type ChatStatus = "bereit" | "denkt" | "schreibt" | "arbeitet" | "wartet" | "freigabe" | "fertig" | "fehler";
