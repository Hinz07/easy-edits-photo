import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  CANVA_AUTH_URL,
  CANVA_SCOPES,
  COOKIE_OAUTH_STATE,
  COOKIE_PKCE_VERIFIER,
  generatePkcePair,
  getCanvaConfig,
} from '@/lib/canvaServer';

export async function GET(req: Request) {
  const cfg = getCanvaConfig(req.url);
  if (!cfg.configured) {
    const redirectUrl = new URL('/?canva=not_configured', req.url);
    return NextResponse.redirect(redirectUrl);
  }

  const { verifier, challenge, state } = generatePkcePair();
  const cookieStore = await cookies();
  const isProd = process.env.NODE_ENV === 'production';

  const cookieOpts = {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 600, // 10 minutes
  };

  cookieStore.set(COOKIE_PKCE_VERIFIER, verifier, cookieOpts);
  cookieStore.set(COOKIE_OAUTH_STATE, state, cookieOpts);

  const authUrl = new URL(CANVA_AUTH_URL);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', cfg.clientId);
  authUrl.searchParams.set('redirect_uri', cfg.redirectUri);
  authUrl.searchParams.set('scope', CANVA_SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  return NextResponse.redirect(authUrl.toString());
}
