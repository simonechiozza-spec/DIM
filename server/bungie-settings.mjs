const setupPage = `<!doctype html>
<html lang="it">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Collega Bungie · Destiny Vault Control</title>
<style>
:root{color-scheme:dark;font:16px system-ui;background:#0a1422;color:#edf4fc}
main{max-width:34rem;margin:10vh auto;padding:1.5rem}
h1{color:#f3cd81}label{display:block;margin:1.1rem 0}
input,button{box-sizing:border-box;font:inherit;width:100%;margin-top:.35rem;padding:.75rem}
button{color:#101820;background:#f3cd81;border:0;border-radius:.35rem;font-weight:650}
a{color:#96dcff}
</style>
<main><h1>Configura Bungie</h1>
<p>Usa la chiave API e il segreto client di DestinyVaultControlV19 nel portale Bungie.</p>
<form method="post" autocomplete="off">
<label>Chiave API<input type="password" name="apiKey" maxlength="256" autocapitalize="off" spellcheck="false" required></label>
<label>Segreto client OAuth<input type="password" name="clientSecret" maxlength="256" autocapitalize="off" spellcheck="false" required></label>
<button type="submit">Salva configurazione</button>
</form>
<p><a href="/">Torna a Destiny Vault Control</a></p></main>
</html>`;

function json(body, status) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function configurationKey(env) {
  if (!/^[a-f0-9]{64}$/.test(env.DVC_CONFIGURATION_KEY ?? '')) {
    throw Error('Configuration encryption is unavailable');
  }
  const bytes = Uint8Array.from(env.DVC_CONFIGURATION_KEY.match(/../g), (pair) =>
    Number.parseInt(pair, 16),
  );
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function readBungieSettings(env, userId) {
  const saved = await env.VAULT_SETTINGS.get('bungie/' + userId);
  if (!saved) return {};
  const { iv, payload } = await saved.json();
  const data = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: Uint8Array.from(iv),
      additionalData: new TextEncoder().encode(userId),
    },
    await configurationKey(env),
    Uint8Array.from(payload),
  );
  return JSON.parse(new TextDecoder().decode(data));
}

export async function configureBungie(request, env, userId) {
  if (!userId) return json({ error: 'forbidden' }, 403);
  if (request.method === 'GET') {
    return new Response(setupPage, {
      headers: {
        'Content-Type': 'text/html;charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      },
    });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'forbidden' }, 403);
  if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) {
    return json({ error: 'unsupported_media_type' }, 415);
  }

  const body = await request.text();
  if (body.length > 2048) return json({ error: 'invalid_configuration' }, 400);
  const form = new URLSearchParams(body);
  const apiKey = form.get('apiKey')?.trim();
  const clientSecret = form.get('clientSecret')?.trim();
  if (!/^[!-~]{1,256}$/.test(apiKey ?? '') || !/^[!-~]{1,256}$/.test(clientSecret ?? '')) {
    return json({ error: 'invalid_configuration' }, 400);
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(userId) },
    await configurationKey(env),
    new TextEncoder().encode(JSON.stringify({ apiKey, clientSecret })),
  );
  await env.VAULT_SETTINGS.put(
    'bungie/' + userId,
    JSON.stringify({ iv: [...iv], payload: [...new Uint8Array(payload)] }),
  );
  return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store' } });
}

export function bungieBrowserConfiguration(clientId, settings) {
  return new Response(
    'globalThis.dvcBungieConfiguration=' + JSON.stringify({
      clientId,
      apiKey: settings.apiKey,
    }) + ';',
    {
      headers: {
        'Content-Type': 'text/javascript;charset=utf-8',
        'Cache-Control': 'no-store',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    },
  );
}
