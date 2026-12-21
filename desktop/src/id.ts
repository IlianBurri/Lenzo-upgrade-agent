/** Kurze zufällige Kennung (kein Geheimnis) */
export const newId = () => Math.random().toString(36).slice(2, 10);
