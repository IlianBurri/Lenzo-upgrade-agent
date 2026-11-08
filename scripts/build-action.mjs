// Baut die öffentliche GitHub Action (IlianBurri/relvo-action) aus dem Worker.
// Ausgabe in dist-action/, deren Inhalt wird in das öffentliche Repo kopiert.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

execSync("node scripts/build-worker.mjs", { stdio: "inherit" });
const out = "dist-action";
mkdirSync(out, { recursive: true });
copyFileSync("dist-worker/worker.mjs", `${out}/worker.mjs`);
const worker = JSON.parse(readFileSync("dist-worker/package.json", "utf8"));
writeFileSync(`${out}/package.json`, JSON.stringify({ ...worker, name: "relvo-action" }, null, 2) + "\n");

// Werte aus dem Workflow nur über env, nie direkt in run: (Script-Injection)
writeFileSync(`${out}/action.yml`, `name: Lenzo
description: Baut ein Library-Update inklusive Breaking Changes ein, gestartet von Lenzo.
author: Ilian Burri
branding:
  icon: arrow-up-circle
  color: green

inputs:
  run-id:
    description: Lauf in Lenzo, setzt Lenzo beim Start
    required: true
  relvo-url:
    description: Adresse der Lenzo-Installation
    required: true

runs:
  using: composite
  steps:
    - uses: actions/setup-node@v4
      with:
        node-version: 22

    - name: Lenzo installieren
      shell: bash
      run: npm install --prefix "$GITHUB_ACTION_PATH" --omit=dev --no-audit --no-fund

    - name: Upgrade
      id: run
      shell: bash
      run: node "$GITHUB_ACTION_PATH/worker.mjs" run
      env:
        RELVO_RUN_ID: \${{ inputs.run-id }}
        RELVO_CALLBACK_URL: \${{ inputs.relvo-url }}
        GIT_AUTHOR_NAME: Lenzo
        GIT_AUTHOR_EMAIL: relvo@users.noreply.github.com
        GIT_COMMITTER_NAME: Lenzo
        GIT_COMMITTER_EMAIL: relvo@users.noreply.github.com

    # Eigener Schritt nach dem Agent: nur hier ist das GITHUB_TOKEN gesetzt. Hooks aus
    # und feste Adresse, weil der Agent .git verändern konnte.
    - name: Branch pushen
      if: steps.run.outputs.branch != ''
      shell: bash
      run: |
        case "$BRANCH" in upgrade/*|relvo/*) ;; *) echo "Unerwarteter Branch: $BRANCH"; exit 1;; esac
        auth=$(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 -w0)
        GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.https://github.com/.extraheader" \\
          GIT_CONFIG_VALUE_0="Authorization: Basic $auth" \\
          git -c core.hooksPath=/dev/null push "https://github.com/$GITHUB_REPOSITORY.git" "HEAD:refs/heads/$BRANCH"
      env:
        BRANCH: \${{ steps.run.outputs.branch }}
        GITHUB_TOKEN: \${{ github.token }}

    - name: Ergebnis an Lenzo
      if: always()
      shell: bash
      run: node "$GITHUB_ACTION_PATH/worker.mjs" finish
      env:
        RELVO_RUN_ID: \${{ inputs.run-id }}
        RELVO_CALLBACK_URL: \${{ inputs.relvo-url }}
`);

writeFileSync(`${out}/README.md`, `# Lenzo Action

Führt einen [Lenzo](https://relvo-upgrade-agent.vercel.app)-Lauf in den GitHub Actions deines Repos aus:
Paket anheben, Release Notes lesen, Code mit einem KI-Agent anpassen, Checks laufen lassen, Branch pushen.
Den Pull Request öffnet Lenzo. Gemergt wird nur von dir.

Du richtest das nicht von Hand ein: Lenzo schlägt die Workflow-Datei \`.github/workflows/relvo.yml\`
per Pull Request vor. Hinterlege danach einen dieser Schlüssel als Secret:
\`ANTHROPIC_API_KEY\`, \`CLAUDE_CODE_OAUTH_TOKEN\` oder \`OPENAI_API_KEY\`.

## Was die Action darf

- **Lesen und Branches pushen** in diesem Repo (\`contents: write\`). Sie merged nie.
- **Sich bei Lenzo ausweisen** mit dem OIDC-Token von GitHub (\`id-token: write\`). Darin steht nur,
  aus welchem Repo und Workflow der Lauf stammt. Lenzo gibt einen Lauf nur einmal und nur an sein Repo frei.
- Der Agent läuft in einem eigenen Schritt **ohne** \`GITHUB_TOKEN\`. Gepusht wird danach in einem
  getrennten Schritt, ohne Git-Hooks.

Der Agent sieht deinen KI-Schlüssel, denn er braucht ihn. Setze beim Anbieter ein Ausgabenlimit.

\`worker.mjs\` ist aus dem Lenzo-Quellcode gebaut.
`);
writeFileSync(`${out}/LICENSE`, `MIT License

Copyright (c) 2026 Ilian Burri

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`);
console.log(`Action gebaut in ${out}/`);
