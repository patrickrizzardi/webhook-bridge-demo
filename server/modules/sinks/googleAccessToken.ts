import { z } from 'zod';

import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import { postBody } from './postJson.ts';
import type { FetchFunction } from './sink.ts';

export const serviceAccountSchema = z.object({
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.url(),
});

export type ServiceAccount = z.infer<typeof serviceAccountSchema>;

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_LIFETIME_SECONDS = 3600;
const REFRESH_MARGIN_SECONDS = 60;
const MILLISECONDS_PER_SECOND = 1000;
const PEM_BODY_PATTERN = /-----(?:BEGIN|END) PRIVATE KEY-----|\s/g;

const accessTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int(),
});

const encodeBase64Url = (bytes: Uint8Array | string): string =>
  Buffer.from(bytes).toString('base64url');

const importPrivateKey = async (pem: string): Promise<CryptoKey> =>
  crypto.subtle.importKey(
    'pkcs8',
    Buffer.from(pem.replace(PEM_BODY_PATTERN, ''), 'base64'),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

const signAssertion = async (account: ServiceAccount, issuedAtSeconds: number): Promise<string> => {
  const header = encodeBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = encodeBase64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: SHEETS_SCOPE,
      aud: account.token_uri,
      iat: issuedAtSeconds,
      exp: issuedAtSeconds + TOKEN_LIFETIME_SECONDS,
    }),
  );
  const signingInput = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    await importPrivateKey(account.private_key),
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
};

export interface AccessTokenProvider {
  readonly getToken: () => Promise<Result<string, string>>;
}

export const createAccessTokenProvider = (
  account: ServiceAccount,
  fetchFunction: FetchFunction,
  now: () => number,
): AccessTokenProvider => {
  let cached: { readonly token: string; readonly expiresAtMs: number } | null = null;
  return {
    getToken: async (): Promise<Result<string, string>> => {
      if (cached !== null && cached.expiresAtMs > now()) {
        return succeed(cached.token);
      }
      const issuedAtSeconds = Math.floor(now() / MILLISECONDS_PER_SECOND);
      const assertion = await signAssertion(account, issuedAtSeconds);
      const response = await postBody(fetchFunction, {
        url: account.token_uri,
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }).toString(),
        contentType: 'application/x-www-form-urlencoded',
      });
      if (!response.ok) {
        return fail(`Google token request failed: ${response.error}`);
      }
      const parsed = accessTokenResponseSchema.safeParse(JSON.parse(response.value));
      if (!parsed.success) {
        return fail('Google token response had no access_token');
      }
      const { access_token: token, expires_in: expiresInSeconds } = parsed.data;
      cached = {
        token,
        expiresAtMs: now() + (expiresInSeconds - REFRESH_MARGIN_SECONDS) * MILLISECONDS_PER_SECOND,
      };
      return succeed(token);
    },
  };
};
