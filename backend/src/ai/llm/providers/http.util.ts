/** Error thrown when a provider's HTTP API returns a non-2xx response. */
export class ProviderHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'ProviderHttpError';
  }
}

interface PostJsonInit {
  headers?: Record<string, string>;
  body: unknown;
  timeoutMs?: number;
}

/**
 * Minimal JSON POST with a hard timeout. Used by every provider adapter so the
 * AI layer carries no provider SDKs — each adapter just speaks the provider's
 * REST shape. Returns the parsed body; throws ProviderHttpError on non-2xx.
 */
export async function postJson<T = unknown>(
  url: string,
  init: PostJsonInit,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    init.timeoutMs ?? 30_000,
  );
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
      body: JSON.stringify(init.body),
      signal: controller.signal,
    });
    const raw = await res.text();
    let parsed: unknown;
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = { raw };
    }
    if (!res.ok) {
      throw new ProviderHttpError(
        `Provider responded ${res.status}`,
        res.status,
        parsed,
      );
    }
    return parsed as T;
  } finally {
    clearTimeout(timeout);
  }
}
