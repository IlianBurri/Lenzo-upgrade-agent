# 8. Vom eigenen Tool zum Produkt

## Roadmap

### Phase 1 – Nur für mich ✅ Grundgerüst steht
- [x] CLI: Version erkennen, Changelog holen, upgraden, Fix-Loop, Report
- [ ] EMBERFALL: Smoke-Test einrichten, three 0.170 → 0.171 → neueste
- [ ] Hoverwing: openai, zod, @modelcontextprotocol/sdk
- [ ] 5 Läufe messen (→ [06-testen.md](06-testen.md))
- [x] Lokale Weboberfläche (`upgrade-agent serve`): Repos, Agent-Profile, Jobs mit Zeitplan,
      Live-Log, Reports, Diffs. Jeder Lauf in eigenem Git-Worktree. Später die Basis für das
      Dashboard der GitHub App (Phase 4).

### Phase 2 – GitHub-Bot
- [ ] GitHub Action: läuft wöchentlich (`schedule`) oder von Hand (`workflow_dispatch`)
- [ ] Findet veraltete Pakete (`npm outdated --json` / `pnpm outdated --format json`)
- [ ] Pro Paket ein Branch + Pull Request, Report als PR-Beschreibung
- [ ] API-Key als GitHub Secret, Token mit minimalen Rechten

Skizze `.github/workflows/upgrade-agent.yml`:
```yaml
name: upgrade-agent
on:
  schedule: [{ cron: "0 6 * * 1" }]   # jeden Montag
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: write
jobs:
  upgrade:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npx upgrade-agent three   # später: alle veralteten Pakete
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
      - run: gh pr create --fill --head "$(git branch --show-current)"
        env:
          GH_TOKEN: ${{ github.token }}
```
(Noch nicht getestet. Vorher muss der Agent den Branch pushen.)

### Phase 3 – Interesse testen
- [ ] Demo-Video (1–2 Min.): echtes Three.js-Upgrade in EMBERFALL
- [ ] Landingpage: 1 Satz Nutzen + Video + E-Mail-Feld (Warteliste)
- [ ] Posten: r/threejs, r/webdev, «Show HN», X/LinkedIn (build in public)
- [ ] 5–10 Gespräche mit Entwicklern (Fragen unten)
- [ ] **Weiter, wenn:** ~50 auf der Warteliste oder 3–5 wollen es jetzt und fragen nach dem Preis

### Phase 4 – Erste zahlende Kunden
- [ ] GitHub App statt Action (einfacher für Kunden: «Install» klicken)
- [ ] Bezahlung (Stripe oder ein Merchant of Record wie Paddle / Lemon Squeezy)
- [ ] Preisidee testen: z. B. gratis für öffentliche Repos, X CHF/Monat pro privatem Repo
- [ ] Datenschutzerklärung (→ [05-sicherheit.md](05-sicherheit.md))

## Interview-Fragen

Nach vergangenem Verhalten fragen, nicht nach Meinungen:

1. Wie oft schiebst du Updates von Libraries vor dir her, und warum?
2. Wann hat dich ein Update das letzte Mal richtig Zeit gekostet? Wie viel?
3. Wer macht bei euch im Team die Upgrades? Wie läuft das ab?
4. Nutzt ihr Dependabot/Renovate? Was nervt daran?
5. Wenn ein Bot das zuverlässig macht: Würdest du es nutzen? Würde deine Firma dafür zahlen?

Antworten in `docs/interviews.md` notieren (ohne Namen, wenn die Person das nicht will).

## Konkurrenz (noch genauer prüfen!)

- **Dependabot / Renovate:** erhöhen Versionen, reparieren aber keinen Code.
- **Allgemeine Coding-Agents** (Copilot, Claude Code, Cursor …): können Upgrades, wenn man sie
  von Hand anstösst. Unser Vorteil: läuft automatisch, mit Checks und Report, ohne dass jemand daran denken muss.
- **Code-Migrations-Tools** (z. B. Codemods, OpenRewrite für Java): regelbasiert, stark für
  bekannte Migrationen, aber jemand muss die Regeln zuerst schreiben.

## Rechtliches (Kurzfassung, keine Rechtsberatung)

- In der Freizeit bauen, auf dem eigenen Laptop, mit eigenen Accounts, nicht im Lehrbetrieb.
- Lehrvertrag auf Regeln zu Nebenbeschäftigungen prüfen, offen mit dem Berufsbildner reden.
- AHV: Nebenerwerb bis CHF 2'500 Reingewinn pro Jahr nur auf Wunsch beitragspflichtig, Steuern immer.
- MWST und Handelsregister erst ab CHF 100'000 Umsatz Pflicht.
