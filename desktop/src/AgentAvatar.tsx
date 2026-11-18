// Profilbild: flacher farbiger Kreis mit Symbol, oder das eigene Bild des Agenten.
import {
  BookOpen, Bot, Brain, Cat, Coffee, Compass, Eye, FlaskConical, Heart, LayoutTemplate, Leaf, Megaphone, Music, Palette, Rocket, Search,
  Server, ShieldCheck, Sparkles, Star, Zap, CalendarCheck, ChartColumn, PenLine, type LucideIcon } from "lucide-react";
import { resolveAvatar, type AvatarChoice, type AvatarIcon } from "./avatar";
import { profileByName } from "./agentProfiles";

export const AVATAR_ICON_COMPONENTS: Record<AvatarIcon, LucideIcon> = {
  manager: Compass, backend: Server, frontend: LayoutTemplate, research: Search, testing: FlaskConical,
  security: ShieldCheck, reviewer: Eye, devops: Rocket, docs: BookOpen, marketing: Megaphone, writer: PenLine, organizer: CalendarCheck, analyst: ChartColumn, bot: Bot,
  brain: Brain, sparkles: Sparkles, zap: Zap, coffee: Coffee, cat: Cat, leaf: Leaf, star: Star, palette: Palette, heart: Heart, music: Music,
};

/** Ohne `avatar` wird das Bild des gespeicherten Agenten mit diesem Namen genommen, sonst eines aus dem Namen erzeugt. */
export function AgentAvatar({ name, size = 24, avatar }: { name: string; size?: number; avatar?: AvatarChoice }) {
  const { icon, color, image } = resolveAvatar(name, avatar ?? profileByName(name)?.avatar);
  if (image) return <img className="agent-avatar" src={image} alt="" aria-hidden="true" style={{ width: size, height: size, objectFit: "cover" }} />;
  const Icon = AVATAR_ICON_COMPONENTS[icon];
  return (
    <span className="agent-avatar" aria-hidden="true"
      style={{ width: size, height: size, background: color }}>
      <Icon size={Math.round(size * 0.56)} strokeWidth={2} />
    </span>
  );
}
