const tokenEndpoint = 'https://www.bungie.net/platform/app/oauth/token/';

function json(body, status) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// Mount on the private Site at /api/bungie-token.
export async function exchangeBungieToken(request, env, fetchToken = fetch) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const origin = new URL(request.url).origin;
  if (
    !request.headers.get('oai-authenticated-user-id') ||
    request.headers.get('Origin') !== origin
  ) {
    return json({ error: 'forbidden' }, 403);
  }
  if (!env.BUNGIE_CLIENT_ID || !env.BUNGIE_CLIENT_SECRET) {
    return json({ error: 'not_configured' }, 503);
  }
  if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) {
    return json({ error: 'unsupported_media_type' }, 415);
  }

  const input = new URLSearchParams(await request.text());
  const grant = input.get('grant_type');
  const field =
    grant === 'authorization_code'
      ? 'code'
      : grant === 'refresh_token'
        ? 'refresh_token'
        : undefined;
  const token = field && input.get(field);
  if (!token || token.length > 4096) return json({ error: 'invalid_grant' }, 400);

  const body = new URLSearchParams({
    grant_type: grant,
    [field]: token,
    client_id: env.BUNGIE_CLIENT_ID,
    client_secret: env.BUNGIE_CLIENT_SECRET,
  });
  if (grant === 'authorization_code') body.set('redirect_uri', origin + '/return.html');

  let result;
  try {
    result = await fetchToken(tokenEndpoint, {
      method: 'POST',
      body,
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    });
  } catch (error) {
    console.error('Bungie OAuth network failure', error?.name ?? 'UnknownError');
    return json({ error: 'bungie_unavailable' }, 502);
  }
  if (!result.ok) {
    console.error('Bungie OAuth HTTP status', result.status);

    return json(
      { error: result.status < 500 ? 'bungie_rejected_request' : 'bungie_unavailable' },
      result.status < 500 ? result.status : 502,
    );
  }
  return new Response(result.body, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
