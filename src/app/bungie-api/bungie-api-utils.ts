import { HttpClientConfig, HttpQueryParams } from 'bungie-api-ts/http';

const runtimeConfiguration = (
  globalThis as { dvcBungieConfiguration?: { apiKey?: string; clientId?: string } }
).dvcBungieConfiguration;

export const isVaultControlHosted = Boolean(runtimeConfiguration);

export const API_KEY =
  $DIM_FLAVOR !== 'dev'
    ? (runtimeConfiguration?.apiKey ?? $DIM_WEB_API_KEY)
    : localStorage.getItem('apiKey')!;

export function bungieApiUpdate(path: string, data?: Record<string, any>): HttpClientConfig {
  return {
    method: 'POST',
    url: `https://www.bungie.net${path}`,
    body: data,
  };
}

export function bungieApiQuery(path: string, params?: HttpQueryParams): HttpClientConfig {
  return {
    method: 'GET',
    url: `https://www.bungie.net${path}`,
    params,
  };
}

export function oauthClientId(): string {
  return $DIM_FLAVOR !== 'dev'
    ? (runtimeConfiguration?.clientId ?? $DIM_WEB_CLIENT_ID)
    : localStorage.getItem('oauthClientId')!;
}

export function oauthClientSecret(): string {
  return localStorage.getItem('oauthClientSecret')!;
}
