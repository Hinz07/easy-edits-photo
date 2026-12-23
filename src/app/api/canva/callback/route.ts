import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  CANVA_API_BASE,
  COOKIE_OAUTH_STATE,
  COOKIE_PKCE_VERIFIER,
  encodeBasicAuth,
  getCanvaConfig,
  saveCanvaTokenCookies,
  type CanvaTokenPayload,
} from '@/lib/canvaServer';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error || !code || !state) {
    return NextResponse.redirect(new URL('/?canva=auth_cancelled', req.url));
  }

  const cfg = getCanvaConfig(req.url);
  if (!cfg.configured) {
    return NextResponse.redirect(new URL('/?canva=not_configured', req.url));
  }

  const store = await cookies();
  const savedState = store.get(COOKIE_OAUTH_STATE)?.value;
  const verifier = store.get(COOKIE_PKCE_VERIFIER)?.value;

  store.delete(COOKIE_OAUTH_STATE);
  store.delete(COOKIE_PKCE_VERIFIER);

  if (!savedState || !verifier || savedState !== state) {
    return NextResponse.redirect(new URL('/?canva=state_mismatch', req.url));
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    code_verifier: verifier,
  });

  const tokenRes = await fetch(`${CANVA_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: encodeBasicAuth(cfg.clientId, cfg.clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(new URL('/?canva=token_error', req.url));
  }

  const tokenPayload = (await tokenRes.json()) as CanvaTokenPayload;
  await saveCanvaTokenCookies(tokenPayload);

  return NextResponse.redirect(new URL('/?canva=connected', req.url));
}
