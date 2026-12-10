// Profilbild: ein freundlicher Roboterkopf in der Farbe des Agenten, oder sein eigenes Bild.
// Jeder Agent bekommt aus Name und gewähltem Symbol seinen eigenen Kopf (avatar.ts robotOf): Form, Augen, Mund,
// Antenne oder Ohren. Flach, ohne Verläufe. Mit `mood` lebt er: ruhig blinzelt er ab und zu, wenn er arbeitet,
// schaut er herum, wenn er auf dich wartet, nickt er. Bei reduzierter Bewegung steht er still.
import type { CSSProperties } from "react";
import {
  BookOpen, Bot, Brain, Cat, Coffee, Compass, Eye, FlaskConical, Heart, LayoutTemplate, Leaf, Megaphone, Music, Palette, Rocket, Search,
  Server, ShieldCheck, Sparkles, Star, Zap, CalendarCheck, ChartColumn, PenLine, type LucideIcon } from "lucide-react";
import { resolveAvatar, robotOf, type AvatarChoice, type AvatarIcon, type AvatarMood, type Robot } from "./avatar";
import { profileByName } from "./agentProfiles";

// Symbole für die Auswahl im Assistenten; sie bestimmen mit, wie der Kopf aussieht
export const AVATAR_ICON_COMPONENTS: Record<AvatarIcon, LucideIcon> = {
  manager: Compass, backend: Server, frontend: LayoutTemplate, research: Search, testing: FlaskConical,
  security: ShieldCheck, reviewer: Eye, devops: Rocket, docs: BookOpen, marketing: Megaphone, writer: PenLine, organizer: CalendarCheck, analyst: ChartColumn, bot: Bot,
  brain: Brain, sparkles: Sparkles, zap: Zap, coffee: Coffee, cat: Cat, leaf: Leaf, star: Star, palette: Palette, heart: Heart, music: Music,
};

const INK = "#16171d";
const LIGHT = "#f4f2ec";

// Kopf: eckig-rund, rund, breit
const HEADS: { x: number; w: number; rx: number }[] = [{ x: 5, w: 22, rx: 7 }, { x: 5, w: 22, rx: 11 }, { x: 3, w: 26, rx: 6 }];

function Eyes({ kind, color }: { kind: Robot["eyes"]; color: string }) {
  switch (kind) {
    case 0: return <><circle cx="12.5" cy="16.5" r="2" fill={LIGHT} /><circle cx="19.5" cy="16.5" r="2" fill={LIGHT} /></>;
    case 1: return <><rect x="11.2" y="14" width="2.6" height="5" rx="1.3" fill={LIGHT} /><rect x="18.2" y="14" width="2.6" height="5" rx="1.3" fill={LIGHT} /></>;
    case 2: return <><circle cx="12.5" cy="16.5" r="2.1" fill="none" stroke={LIGHT} strokeWidth="1.4" /><circle cx="19.5" cy="16.5" r="2.1" fill="none" stroke={LIGHT} strokeWidth="1.4" /></>;
    default: return <rect x="10.5" y="15.3" width="11" height="2.4" rx="1.2" fill={color} />;
  }
}

function Mouth({ kind }: { kind: Robot["mouth"] }) {
  switch (kind) {
    case 0: return <path d="M13.5 23.6q2.5 1.8 5 0" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />;
    case 1: return <path d="M13.8 24h4.4" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />;
    default: return <g fill={INK}><circle cx="13.6" cy="24" r=".8" /><circle cx="16" cy="24" r=".8" /><circle cx="18.4" cy="24" r=".8" /></g>;
  }
}

function Top({ kind, color, head }: { kind: Robot["top"]; color: string; head: { x: number; w: number } }) {
  if (kind === 0) return <><path d="M16 8V4.6" stroke={INK} strokeWidth="1.4" strokeLinecap="round" opacity=".7" /><circle className="ra-bulb" cx="16" cy="3.6" r="1.9" fill={color} stroke={INK} strokeWidth="1" /></>;
  if (kind === 1) return <><rect x={head.x - 2.2} y="14" width="2.6" height="6" rx="1.1" fill={color} stroke={INK} strokeWidth="1" /><rect x={head.x + head.w - 0.4} y="14" width="2.6" height="6" rx="1.1" fill={color} stroke={INK} strokeWidth="1" /></>;
  return <path d="M13 8.4l3-3.4 3 3.4" fill={color} stroke={INK} strokeWidth="1" strokeLinejoin="round" />;
}

function RobotHead({ seed, color, size, mood }: { seed: string; color: string; size: number; mood: AvatarMood }) {
  const r = robotOf(seed);
  const head = HEADS[r.shape];
  return (
    <svg className={`agent-avatar robot-avatar ra--${mood}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"
      style={{ "--ra-delay": `${r.delay}s` } as CSSProperties}>
      <g className="ra-head">
        <Top kind={r.top} color={color} head={head} />
        <rect x={head.x} y="8" width={head.w} height="19.5" rx={head.rx} fill={color} stroke={INK} strokeWidth="1" />
        <rect x="8.5" y="11.6" width="15" height="9.8" rx="4" fill={INK} />
        <g className="ra-look"><g className="ra-eyes"><Eyes kind={r.eyes} color={color} /></g></g>
        <Mouth kind={r.mouth} />
      </g>
    </svg>
  );
}

/** Ohne `avatar` wird das Bild des gespeicherten Agenten mit diesem Namen genommen, sonst eines aus dem Namen erzeugt. */
export function AgentAvatar({ name, size = 24, avatar, mood = "ruhig" }: { name: string; size?: number; avatar?: AvatarChoice; mood?: AvatarMood }) {
  const choice = avatar ?? profileByName(name)?.avatar;
  const { color, image } = resolveAvatar(name, choice);
  if (image) return <img className="agent-avatar" src={image} alt="" aria-hidden="true" style={{ width: size, height: size, objectFit: "cover" }} />;
  return <RobotHead seed={`${name}|${choice?.icon ?? ""}`} color={color} size={size} mood={mood} />;
}
