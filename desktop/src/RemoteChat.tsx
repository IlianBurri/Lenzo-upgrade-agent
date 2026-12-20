// Live-Team: den Chat eines Agenten von jemand anderem mitlesen. Nur lesen, aktualisiert sich live (liveShare.ts).
import { useEffect, useRef } from "react";
import { Eye, X } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { STATUS_LABEL } from "./Chat";
import type { AvatarIcon } from "./avatar";
import type { RemoteAgent, SharedItem } from "./liveShare";
import { t } from "./i18n";

export function RemoteChat({ owner, online, agent, items, onClose }: { owner: string; online: boolean; agent: RemoteAgent; items: SharedItem[]; onClose: () => void }) {
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [items.length, items[items.length - 1]?.text.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const avatar = agent.avatar ? { icon: agent.avatar.icon as AvatarIcon | undefined, color: agent.avatar.color } : undefined;
  return (
    <div className="agent-layer open remote-layer">
      <div className="agent-backdrop" onClick={onClose} />
      <section className="agent-window remote-window" role="dialog" aria-modal="true" aria-label={t("Chat von {name} mitlesen", { name: agent.name })}>
        <header className="agent-window-head">
          <AgentAvatar name={agent.name} avatar={avatar} size={30} />
          <span className="agent-window-title">
            <b>{agent.name}<span className="remote-owner"> · von {owner}</span></b>
            <small><span className={`status-mark st-${agent.status}`} /> {STATUS_LABEL[agent.status] ?? agent.status}{agent.workingFor ? ` · ${t("für {name}", { name: agent.workingFor })}` : ""}{online ? "" : ` · ${t("offline")}`}</small>
          </span>
          <span className="remote-badge"><Eye size={13} aria-hidden="true" />{t("Nur lesen")}</span>
          <button className="icon-btn" title={t("Schliessen (Esc)")} aria-label={t("Schliessen")} onClick={onClose}><X size={16} aria-hidden="true" /></button>
        </header>
        <div className="agent-window-body">
          <div className="chat remote-chat">
            <div className="chat-log">
              {items.length === 0 && <div className="chat-empty muted">{online ? t("Noch nichts zu sehen. Sobald {name} arbeitet, erscheint es hier.", { name: agent.name }) : t("{name} ist gerade nicht verbunden.", { name: owner })}</div>}
              {items.map((it, i) => (
                <div key={i} className="msg-wrap">
                  {it.from && <span className="msg-from">{t("Auftrag von {name}", { name: it.from })}</span>}
                  <div className={`msg ${it.kind}${it.open ? " streaming" : ""}`}>{it.text}</div>
                </div>
              ))}
              {(agent.status === "denkt" || agent.status === "arbeitet") && (
                <div className="msg thinking" aria-live="polite">
                  <AgentAvatar name={agent.name} avatar={avatar} size={22} />
                  <span className="thinking-text">{agent.status === "arbeitet" ? "arbeitet" : "denkt nach"}</span>
                  <span className="dots" aria-hidden="true"><i /><i /><i /></span>
                </div>
              )}
              <div ref={bottom} />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
