// Profilbild: ein freundlicher Roboterkopf in der Farbe des Agenten, oder sein eigenes Bild.
// Jeder Agent bekommt aus Name und gewähltem Symbol seinen eigenen Kopf (avatar.ts robotOf): Form, Augen, Mund,
// Antenne oder Ohren. Flach, ohne Verläufe. Mit `mood` lebt er: ruhig blinzelt er ab und zu, wenn er arbeitet,
// schaut er herum, wenn er auf dich wartet, nickt er. Bei reduzierter Bewegung steht er still.
import {
  BookOpen, Bot, Brain, Cat, Coffee, Compass, Eye, FlaskConical, Heart, LayoutTemplate, Leaf, Megaphone, Music, Palette, Rocket, Search,
  Server, ShieldCheck, Sparkles, Star, Zap, CalendarCheck, ChartColumn, PenLine, type LucideIcon } from "lucide-react";
import { resolveAvatar, type AvatarChoice, type AvatarIcon, type AvatarMood } from "./avatar";
import { RobotHead } from "./RobotHead";
import { profileByName } from "./agentProfiles";

// Symbole für die Auswahl im Assistenten; sie bestimmen mit, wie der Kopf aussieht
export const AVATAR_ICON_COMPONENTS: Record<AvatarIcon, LucideIcon> = {
  manager: Compass, backend: Server, frontend: LayoutTemplate, research: Search, testing: FlaskConical,
  security: ShieldCheck, reviewer: Eye, devops: Rocket, docs: BookOpen, marketing: Megaphone, writer: PenLine, organizer: CalendarCheck, analyst: ChartColumn, bot: Bot,
  brain: Brain, sparkles: Sparkles, zap: Zap, coffee: Coffee, cat: Cat, leaf: Leaf, star: Star, palette: Palette, heart: Heart, music: Music,
};

/** Ohne `avatar` wird das Bild des gespeicherten Agenten mit diesem Namen genommen, sonst eines aus dem Namen erzeugt. */
export function AgentAvatar({ name, size = 24, avatar, mood = "ruhig" }: { name: string; size?: number; avatar?: AvatarChoice; mood?: AvatarMood }) {
  const choice = avatar ?? profileByName(name)?.avatar;
  const { color, image } = resolveAvatar(name, choice);
  if (image) return <img className="agent-avatar" src={image} alt="" aria-hidden="true" style={{ width: size, height: size, objectFit: "cover" }} />;
  return <RobotHead seed={`${name}|${choice?.icon ?? ""}`} color={color} size={size} mood={mood} />;
}
