/**
 * Shared API utilities for admin pages.
 * Handles CSRF token fetching and common HTTP methods.
 */

/** CSRF token shape returned by the `/_csrf` endpoint. */
export interface CsrfToken {
    headerName: string;
    parameterName: string;
    token: string;
}

/**
 * Fetch a fresh CSRF token from the server.
 */
export async function fetchCsrf(): Promise<CsrfToken> {
    const res = await fetch('/_csrf', {
        headers: { Accept: 'application/json' },
    });
    return res.json() as Promise<CsrfToken>;
}

/** HTTP error thrown by the shared fetch helpers, preserving status code. */
export class ApiError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

async function throwIfNotOk(res: Response): Promise<void> {
    if (!res.ok) {
        throw new ApiError(res.status, (await res.text()) || `HTTP ${res.status}`);
    }
}

async function parseJsonOrNull<T>(res: Response): Promise<T | null> {
    if (res.status === 204) return null;
    const contentLength = res.headers.get('Content-Length');
    if (contentLength === '0') return null;
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
}

/**
 * Perform a JSON POST request with CSRF protection.
 */
export async function apiPost<T = any>(url: string, body?: unknown): Promise<T> {
    const csrf = await fetchCsrf();
    const headers: Record<string, string> = {
        Accept: 'application/json',
        [csrf.headerName]: csrf.token,
    };
    const init: RequestInit = {
        method: 'POST',
        headers,
    };
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
    }
    const res = await fetch(url, init);
    await throwIfNotOk(res);
    return (await parseJsonOrNull<T>(res)) as T;
}

/**
 * Perform a JSON PUT request with CSRF protection.
 */
export async function apiPut<T = any>(url: string, body: unknown): Promise<T | null> {
    const csrf = await fetchCsrf();
    const res = await fetch(url, {
        method: 'PUT',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            [csrf.headerName]: csrf.token,
        },
        body: JSON.stringify(body),
    });
    await throwIfNotOk(res);
    return parseJsonOrNull<T>(res);
}

/**
 * Perform a JSON PATCH request with CSRF protection.
 */
export async function apiPatch<T = any>(url: string, body: unknown): Promise<T | null> {
    const csrf = await fetchCsrf();
    const res = await fetch(url, {
        method: 'PATCH',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            [csrf.headerName]: csrf.token,
        },
        body: JSON.stringify(body),
    });
    await throwIfNotOk(res);
    return parseJsonOrNull<T>(res);
}

/**
 * Perform a DELETE request with CSRF protection.
 */
export async function apiDelete<T = any>(url: string): Promise<T | null> {
    const csrf = await fetchCsrf();
    const res = await fetch(url, {
        method: 'DELETE',
        headers: {
            Accept: 'application/json',
            [csrf.headerName]: csrf.token,
        },
    });
    await throwIfNotOk(res);
    return parseJsonOrNull<T>(res);
}

/**
 * Perform a JSON GET request.
 */
export async function apiGet<T = any>(url: string): Promise<T | null> {
    const res = await fetch(url, {
        headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return res.json() as Promise<T>;
}

/**
 * Extract a human-readable message from an error surfaced by the fetch
 * helpers above (unwrapping Spring Boot's JSON error body when present).
 */
export function extractApiError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err);
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
            const parsed = JSON.parse(trimmed) as {
                message?: unknown;
                error?: unknown;
                status?: unknown;
            };
            if (typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
                return parsed.message;
            }
            if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
                return parsed.status ? `${parsed.error} (${parsed.status})` : parsed.error;
            }
        } catch {
            // ignore JSON parse failures and return raw string
        }
    }
    return raw;
}
