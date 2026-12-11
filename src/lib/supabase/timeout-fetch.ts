/**
 * fetch with a time limit for server-side Supabase calls. If the database API
 * stops answering, the request fails after `ms` and the page shows its error
 * state, instead of spinning forever. A caller's own abort signal still works.
 */
export const SUPABASE_TIMEOUT_MS = 10_000;

export function timeoutFetch(ms = SUPABASE_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const limit = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
    return fetch(input, { ...init, signal });
  };
}
