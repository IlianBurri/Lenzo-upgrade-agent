// Läufe in den GitHub Actions des Nutzers: Rechenzeit und KI-Schlüssel gehören
// ihm, Lenzo verteilt nur den Auftrag und öffnet am Ende den Pull Request.
//
// Der Workflow weist sich mit dem OIDC-Token von GitHub aus. Das Token ist von
// GitHub signiert und sagt, aus welchem Repo und welchem Workflow es kommt. So
// steht kein Geheimnis in den Workflow-Eingaben, die jeder mit Lesezugriff sieht.
import { createRemoteJWKSet, jwtVerify } from "jose";

export const WORKFLOW_PATH = ".github/workflows/relvo.yml";
export const ACTION = "IlianBurri/relvo-action@v1";
const ISSUER = "https://token.actions.githubusercontent.com";

export interface ActionsClaims {
  /** "owner/name" des Repos, in dem der Workflow läuft */
  repository: string;
  /** Nummer des Workflow-Laufs, zum Abbrechen */
  runId: string;
}

/** Die Workflow-Datei, die Lenzo per Pull Request vorschlägt */
export function workflowYaml(relvoUrl: string): string {
  return `# Von Lenzo eingerichtet: ${relvoUrl}
# Lenzo startet diesen Workflow für jeden Lauf. Der Agent arbeitet hier, in deinen
# Actions-Minuten und mit deinem KI-Schlüssel. Hinterlege einen davon als Secret
# (Settings → Secrets and variables → Actions):
#   ANTHROPIC_API_KEY, CLAUDE_CODE_OAUTH_TOKEN oder OPENAI_API_KEY
name: Lenzo

on:
  workflow_dispatch:
    inputs:
      run_id:
        description: Lauf in Lenzo
        required: true

permissions:
  contents: write   # Branch mit dem Upgrade pushen
  id-token: write   # Bei Lenzo ausweisen, ohne Geheimnis

concurrency: relvo-\${{ inputs.run_id }}

jobs:
  relvo:
    runs-on: ubuntu-latest
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: ${ACTION}
        with:
          run-id: \${{ inputs.run_id }}
          relvo-url: ${relvoUrl}
        env:
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          CLAUDE_CODE_OAUTH_TOKEN: \${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
`;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/**
 * Prüft das OIDC-Token eines Workflows. Gültig nur, wenn GitHub es signiert hat,
 * es für diese Lenzo-Adresse ausgestellt ist und von genau dieser Workflow-Datei stammt.
 * Mehrere Adressen: ältere Workflows rufen noch die frühere Adresse auf.
 */
export async function verifyActionsToken(token: string, audience: string | string[]): Promise<ActionsClaims | null> {
  jwks ??= createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: ISSUER, audience });
    const repository = String(payload.repository ?? "");
    const workflowRef = String(payload.workflow_ref ?? "");
    if (payload.event_name !== "workflow_dispatch") return null;
    if (!workflowRef.toLowerCase().startsWith(`${repository}/${WORKFLOW_PATH}@`.toLowerCase())) return null;
    return { repository, runId: String(payload.run_id ?? "") };
  } catch {
    return null;
  }
}
