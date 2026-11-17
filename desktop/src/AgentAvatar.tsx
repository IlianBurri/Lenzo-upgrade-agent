// Erzeugtes Profilbild: farbiger Kreis mit Lichtpunkt und einem Symbol für die Rolle.
import { BookOpen, Bot, Compass, Eye, FlaskConical, LayoutTemplate, Megaphone, Rocket, Search, Server, ShieldCheck, type LucideIcon } from "lucide-react";
import { avatarColor, avatarIcon, type AvatarIcon } from "./avatar";

const ICONS: Record<AvatarIcon, LucideIcon> = {
  manager: Compass, backend: Server, frontend: LayoutTemplate, research: Search, testing: FlaskConical,
  security: ShieldCheck, reviewer: Eye, devops: Rocket, docs: BookOpen, marketing: Megaphone, bot: Bot,
};

export function AgentAvatar({ name, size = 24 }: { name: string; size?: number }) {
  const Icon = ICONS[avatarIcon(name)];
  return (
    <span className="agent-avatar" aria-hidden="true"
      style={{ width: size, height: size, background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,.4), transparent 55%), ${avatarColor(name)}` }}>
      <Icon size={Math.round(size * 0.56)} strokeWidth={2} />
    </span>
  );
}
