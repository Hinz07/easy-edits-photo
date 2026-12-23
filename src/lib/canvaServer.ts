import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const CANVA_API_BASE = 'https://api.canva.com/rest/v1';
export const CANVA_AUTH_URL = 'https://www.canva.com/api/oauth/authorize';

export const CANVA_SCOPES = [
  'design:content:write',
  'design:meta:read',
  'asset:read',
  'asset:write',
].join(' ');

export const COOKIE_PKCE_VERIFIER = 'eep_canva_verifier';
export const COOKIE_OAUTH_STATE = 'eep_canva_state';
export const COOKIE_ACCESS_TOKEN = 'eep_canva_access';
export const COOKIE_REFRESH_TOKEN = 'eep_canva_refresh';
export const COOKIE_EXPIRES_AT = 'eep_canva_expires';

export function getCanvaConfig(reqUrl?: string) {
  const clientId = process.env.CANVA_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.CANVA_CLIENT_SECRET?.trim() || '';
  let redirectUri = process.env.CANVA_REDIRECT_URI?.trim() || '';

  if (!redirectUri && reqUrl) {
    const parsed = new URL(reqUrl);
    redirectUri = `${parsed.origin}/api/canva/callback`;
  }

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function generatePkcePair(): { verifier: string; challenge: string; state: string } {
  const verifier = crypto.randomBytes(64).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(24).toString('base64url');
  return { verifier, challenge, state };
}

export function encodeBasicAuth(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
}

export function encodeBase64Title(title: string, maxChars = 48): string {
  const clean = (title || 'Easy edits Photo').trim().slice(0, maxChars) || 'Easy edits Photo';
  return Buffer.from(clean, 'utf8').toString('base64');
}

export interface CanvaTokenPayload {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

export async function saveCanvaTokenCookies(token: CanvaTokenPayload): Promise<void> {
  const store = await cookies();
  const isProd = process.env.NODE_ENV === 'production';
  const expiresAt = Date.now() + Math.max(60, (token.expires_in || 3600) - 60) * 1000;

  const baseOpts = {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
  };

  store.set(COOKIE_ACCESS_TOKEN, token.access_token, {
    ...baseOpts,
    maxAge: Math.max(300, token.expires_in || 3600),
  });
  if (token.refresh_token) {
    store.set(COOKIE_REFRESH_TOKEN, token.refresh_token, {
      ...baseOpts,
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
  }
  store.set(COOKIE_EXPIRES_AT, String(expiresAt), {
    ...baseOpts,
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearCanvaTokenCookies(): Promise<void> {
  const store = await cookies();
  for (const name of [
    COOKIE_PKCE_VERIFIER,
    COOKIE_OAUTH_STATE,
    COOKIE_ACCESS_TOKEN,
    COOKIE_REFRESH_TOKEN,
    COOKIE_EXPIRES_AT,
  ]) {
    store.delete(name);
  }
}

/**
 * Returns a valid Canva access token from secure HttpOnly cookies,
 * automatically refreshing via refresh_token if expired!
 */
export async function getValidCanvaAccessToken(reqUrl?: string): Promise<string | null> {
  const store = await cookies();
  const accessToken = store.get(COOKIE_ACCESS_TOKEN)?.value;
  const refreshToken = store.get(COOKIE_REFRESH_TOKEN)?.value;
  const expiresAt = Number(store.get(COOKIE_EXPIRES_AT)?.value || 0);

  if (accessToken && Date.now() < expiresAt) {
    return accessToken;
  }

  if (!refreshToken) {
    return accessToken || null;
  }

  const cfg = getCanvaConfig(reqUrl);
  if (!cfg.configured) return null;

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const res = await fetch(`${CANVA_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: encodeBasicAuth(cfg.clientId, cfg.clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!res.ok) {
    return null;
  }

  const refreshed = (await res.json()) as CanvaTokenPayload;
  await saveCanvaTokenCookies(refreshed);
  return refreshed.access_token;
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

export interface CanvaDesignResult {
  designId: string;
  title: string;
  editUrl: string;
  viewUrl?: string;
}

/**
 * Imports a multi-layered .pptx binary into Canva as an editable design via POST /rest/v1/imports.
 */
export async function importPptxToCanva(params: {
  accessToken: string;
  pptxBuffer: Buffer;
  title: string;
}): Promise<CanvaDesignResult> {
  const metadata = JSON.stringify({
    title_base64: encodeBase64Title(params.title),
    mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });

  const startRes = await fetch(`${CANVA_API_BASE}/imports`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Import-Metadata': metadata,
    },
    body: new Uint8Array(params.pptxBuffer),
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => '');
    throw new Error(`CANVA_IMPORT_START_HTTP_${startRes.status}: ${errText.slice(0, 260)}`);
  }

  const startJson = (await startRes.json()) as { job?: { id?: string } };
  const jobId = startJson.job?.id;
  if (!jobId) {
    throw new Error('CANVA_IMPORT_NO_JOB_ID');
  }

  // Poll job until success or failed (max ~45s)
  for (let attempt = 0; attempt < 30; attempt++) {
    await sleep(1500);
    const pollRes = await fetch(`${CANVA_API_BASE}/imports/${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!pollRes.ok) continue;

    const pollJson = (await pollRes.json()) as {
      job?: {
        status?: string;
        result?: {
          designs?: Array<{
            id: string;
            title?: string;
            urls?: { edit_url?: string; view_url?: string };
          }>;
        };
        error?: { code?: string; message?: string };
      };
    };

    const status = pollJson.job?.status;
    if (status === 'success') {
      const design = pollJson.job?.result?.designs?.[0];
      if (!design?.urls?.edit_url) {
        throw new Error('CANVA_IMPORT_MISSING_EDIT_URL');
      }
      return {
        designId: design.id,
        title: design.title || params.title,
        editUrl: design.urls.edit_url,
        viewUrl: design.urls.view_url,
      };
    }

    if (status === 'failed') {
      throw new Error(
        `CANVA_IMPORT_FAILED: ${pollJson.job?.error?.message || pollJson.job?.error?.code || 'unknown'}`
      );
    }
  }

  throw new Error('CANVA_IMPORT_TIMEOUT');
}

/**
 * Uploads a raw flat image to Canva Asset Library and triggers Canva Magic Layers
 * (Image-to-Design) to convert it into an editable layered Canva Design!
 */
export async function importImageWithCanvaMagicLayers(params: {
  accessToken: string;
  imageBuffer: Buffer;
  filename: string;
  title: string;
}): Promise<CanvaDesignResult> {
  // Step 1: Upload image asset via POST /rest/v1/asset-uploads
  const assetMeta = JSON.stringify({
    name_base64: encodeBase64Title(params.filename),
  });

  const upRes = await fetch(`${CANVA_API_BASE}/asset-uploads`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Asset-Upload-Metadata': assetMeta,
    },
    body: new Uint8Array(params.imageBuffer),
  });

  if (!upRes.ok) {
    const errText = await upRes.text().catch(() => '');
    throw new Error(`CANVA_ASSET_UPLOAD_HTTP_${upRes.status}: ${errText.slice(0, 260)}`);
  }

  const upJson = (await upRes.json()) as { job?: { id?: string } };
  const uploadJobId = upJson.job?.id;
  if (!uploadJobId) throw new Error('CANVA_ASSET_NO_JOB_ID');

  let assetId = '';
  for (let attempt = 0; attempt < 25; attempt++) {
    await sleep(1200);
    const pollRes = await fetch(
      `${CANVA_API_BASE}/asset-uploads/${encodeURIComponent(uploadJobId)}`,
      { headers: { Authorization: `Bearer ${params.accessToken}` } }
    );
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      job?: { status?: string; asset?: { id?: string }; error?: { message?: string } };
    };
    if (pollJson.job?.status === 'success' && pollJson.job.asset?.id) {
      assetId = pollJson.job.asset.id;
      break;
    }
    if (pollJson.job?.status === 'failed') {
      throw new Error(`CANVA_ASSET_FAILED: ${pollJson.job.error?.message || 'failed'}`);
    }
  }

  if (!assetId) throw new Error('CANVA_ASSET_TIMEOUT');

  // Step 2: Trigger Canva Magic Layers (Image-to-Design Import)
  const endpoints = [
    `${CANVA_API_BASE}/imports/image-to-design`,
    `${CANVA_API_BASE}/image-to-design-imports`,
  ];

  let magicJobId = '';
  let activeEndpointBase = endpoints[0];
  let lastErr = '';

  for (const ep of endpoints) {
    const res = await fetch(ep, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        asset_id: assetId,
        title: params.title.slice(0, 50),
      }),
    });

    if (res.status === 402) {
      throw new Error('CANVA_CREDIT_QUOTA_EXCEEDED');
    }

    if (res.ok) {
      const json = (await res.json()) as { job?: { id?: string } };
      if (json.job?.id) {
        magicJobId = json.job.id;
        activeEndpointBase = ep;
        break;
      }
    } else {
      lastErr = `HTTP_${res.status}: ${(await res.text().catch(() => '')).slice(0, 220)}`;
    }
  }

  if (!magicJobId) {
    throw new Error(`CANVA_MAGIC_LAYERS_UNAVAILABLE: ${lastErr}`);
  }

  // Step 3: Poll Image-to-Design job until ready
  for (let attempt = 0; attempt < 35; attempt++) {
    await sleep(1600);
    const pollRes = await fetch(`${activeEndpointBase}/${encodeURIComponent(magicJobId)}`, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!pollRes.ok) continue;

    const pollJson = (await pollRes.json()) as {
      job?: {
        status?: string;
        result?: {
          design?: {
            id: string;
            title?: string;
            urls?: { edit_url?: string; view_url?: string };
          };
          designs?: Array<{
            id: string;
            title?: string;
            urls?: { edit_url?: string; view_url?: string };
          }>;
        };
        error?: { code?: string; message?: string };
      };
    };

    const status = pollJson.job?.status;
    if (status === 'success') {
      const design = pollJson.job?.result?.design ?? pollJson.job?.result?.designs?.[0];
      if (!design?.urls?.edit_url) {
        throw new Error('CANVA_MAGIC_MISSING_EDIT_URL');
      }
      return {
        designId: design.id,
        title: design.title || params.title,
        editUrl: design.urls.edit_url,
        viewUrl: design.urls.view_url,
      };
    }

    if (status === 'failed') {
      throw new Error(
        `CANVA_MAGIC_FAILED: ${pollJson.job?.error?.message || pollJson.job?.error?.code || 'failed'}`
      );
    }
  }

  throw new Error('CANVA_MAGIC_TIMEOUT');
}
