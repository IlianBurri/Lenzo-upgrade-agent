// GitHub-Anmeldung in Lenzo IDE über die GitHub-App von Lenzo statt über die von Microsoft (vscode.dev/redirect).
// Wie in der Lenzo-Desktop-App: Die Client-ID kommt von lenzo.fun (/api/desktop/github/config), der Browser springt
// nach dem Bestätigen auf 127.0.0.1 zurück, und lenzo.fun tauscht den Code gegen den Token (/api/desktop/github/token),
// weil nur der Server das Client-Secret kennt. Kein Lenzo-Konto nötig. Läuft mehrfach ohne Schaden.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ext = join(process.argv[2], "extensions", "github-authentication", "src");
const MARK = "// Lenzo: Anmeldung über die GitHub-App von Lenzo";

// Empfänger für den Rücksprung, nur auf diesem Rechner. Im Browser-Build (vscode.dev) gibt es ihn nicht.
writeFileSync(join(ext, "node", "lenzoServer.ts"), `${MARK}
import * as http from 'http';

/** Wartet auf einen Rücksprung an http://127.0.0.1:<port>/callback mit passendem state */
export async function lenzoReceiver(state: string, done: { title: string; text: string }): Promise<{ redirectUri: string; code: Promise<string>; close: () => void }> {
	let resolve: (code: string) => void = () => { };
	let reject: (err: Error) => void = () => { };
	const code = new Promise<string>((res, rej) => { resolve = res; reject = rej; });
	const server = http.createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://127.0.0.1');
		if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
		const got = url.searchParams.get('code') ?? '';
		const error = url.searchParams.get('error_description') || url.searchParams.get('error');
		if (error) { res.writeHead(400).end(error); reject(new Error(error)); return; }
		if (url.searchParams.get('state') !== state || !/^[\\w-]{8,100}$/.test(got)) { res.writeHead(400).end('Invalid sign-in response.'); return; }
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(\`<!doctype html><meta charset="utf-8"><title>\${done.title}</title><body style="font:15px system-ui;display:grid;place-items:center;min-height:90vh;margin:0;background:#0b0c0e;color:#eef0f5"><main style="text-align:center"><h1>\${done.title}</h1><p style="color:#8b90a0">\${done.text}</p></main>\`);
		resolve(got);
	});
	await new Promise<void>((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', () => res()); });
	const addr = server.address();
	if (!addr || typeof addr === 'string') { server.close(); throw new Error('No local port for the GitHub sign-in.'); }
	return { redirectUri: \`http://127.0.0.1:\${addr.port}/callback\`, code, close: () => { server.close(); reject(new Error('closed')); } };
}
`);
writeFileSync(join(ext, "browser", "lenzoServer.ts"), `${MARK}
export async function lenzoReceiver(_state: string, _done: { title: string; text: string }): Promise<{ redirectUri: string; code: Promise<string>; close: () => void }> {
	throw new Error('Not supported in the browser.');
}
`);

const flowsPath = join(ext, "flows.ts");
let flows = readFileSync(flowsPath, "utf8");
if (!flows.includes(MARK)) {
  const need = (s) => { if (!flows.includes(s)) { console.error(`Muster nicht gefunden in flows.ts: ${s}`); process.exit(1); } };
  need("import { LoopbackAuthServer } from './node/authServer';");
  need("const allFlows: IFlow[] = [\n\tnew LocalServerFlow(),\n\tnew UrlHandlerFlow(),\n\tnew DeviceCodeFlow(),\n\tnew PatFlow()\n];");
  flows = flows.replace("import { LoopbackAuthServer } from './node/authServer';", "import { LoopbackAuthServer } from './node/authServer';\nimport { lenzoReceiver } from './node/lenzoServer';");
  flows = flows.replace("const allFlows: IFlow[] = [\n\tnew LocalServerFlow(),\n\tnew UrlHandlerFlow(),\n\tnew DeviceCodeFlow(),\n\tnew PatFlow()\n];", `${MARK}.
// Für github.com gibt es nur diesen Weg und das eigene Token (PAT). GitHub Enterprise bleibt wie bisher.
class LenzoServerFlow implements IFlow {
	label = 'Lenzo';
	options: IFlowOptions = {
		supportsGitHubDotCom: true,
		supportsGitHubEnterpriseServer: false,
		supportsHostedGitHubEnterprise: false,
		supportsRemoteExtensionHost: false,
		supportsWebWorkerExtensionHost: false,
		supportsNoClientSecret: true,
		supportsSupportedClients: true,
		supportsUnsupportedClients: true
	};
	async trigger({ scopes, baseUri, existingLogin, logger }: IFlowTriggerOptions): Promise<string> {
		const server = (workspace.getConfiguration('lenzo').get<string>('serverUrl') || 'https://lenzo.fun').replace(/\\/+$/, '');
		logger.info(\`Trying with Lenzo (\${server})... (\${scopes})\`);
		return await window.withProgress<string>({
			location: ProgressLocation.Notification,
			title: l10n.t('Signing in to GitHub in your browser...'),
			cancellable: true
		}, async (_, token) => {
			const config = await fetching(\`\${server}/api/desktop/github/config\`, { logger, retryFallbacks: true, expectJSON: true });
			if (!config.ok) { throw new Error(l10n.t('GitHub sign-in is not set up on {0} yet.', server)); }
			const { clientId } = await config.json() as { clientId?: string };
			if (!clientId) { throw new Error(l10n.t('GitHub sign-in is not set up on {0} yet.', server)); }
			const codeVerifier = generateRandomString(64);
			const codeChallenge = await generateCodeChallenge(codeVerifier);
			const state = generateRandomString(32);
			const receiver = await lenzoReceiver(state, { title: l10n.t('Signed in to GitHub'), text: l10n.t('You can close this window and go back to Lenzo IDE.') });
			try {
				const params = new URLSearchParams([
					['client_id', clientId],
					['redirect_uri', receiver.redirectUri],
					['scope', scopes],
					['state', state],
					['code_challenge', codeChallenge],
					['code_challenge_method', 'S256']
				]);
				if (existingLogin) { params.append('login', existingLogin); } else { params.append('prompt', 'select_account'); }
				// Als ganze Adresse parsen: .with({ query }) würde die schon kodierte Abfrage ein zweites Mal kodieren
				await env.openExternal(Uri.parse(\`\${baseUri.scheme}://\${baseUri.authority}/login/oauth/authorize?\${params.toString()}\`));
				const code = await Promise.race([
					receiver.code,
					new Promise<never>((_, reject) => setTimeout(() => reject(TIMED_OUT_ERROR), 300_000)),
					promiseFromEvent<any, any>(token.onCancellationRequested, (_, __, reject) => { reject(USER_CANCELLATION_ERROR); }).promise
				]);
				const res = await fetching(\`\${server}/api/desktop/github/token\`, {
					logger, retryFallbacks: false, expectJSON: true, method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
					body: JSON.stringify({ code, redirectUri: receiver.redirectUri, codeVerifier })
				});
				const body = await res.json() as { accessToken?: string; error?: string };
				if (!res.ok || !body.accessToken) { throw new Error(body.error || l10n.t('GitHub sign-in failed.')); }
				return body.accessToken;
			} finally {
				receiver.close();
			}
		});
	}
}

const allFlows: IFlow[] = [
	new LenzoServerFlow(),
	new LocalServerFlow(),
	new UrlHandlerFlow(),
	new DeviceCodeFlow(),
	new PatFlow()
];
// Die Wege mit der GitHub-App von Microsoft nicht für github.com, nur noch für GitHub Enterprise
for (const flow of allFlows) {
	if (flow instanceof LocalServerFlow || flow instanceof UrlHandlerFlow || flow instanceof DeviceCodeFlow) {
		flow.options = { ...flow.options, supportsGitHubDotCom: false };
	}
}`);
  writeFileSync(flowsPath, flows);
}
console.log("GitHub-Anmeldung: über die GitHub-App von Lenzo");
