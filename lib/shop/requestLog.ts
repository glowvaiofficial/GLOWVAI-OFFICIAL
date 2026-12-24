// One JSON line for each request that failed on the server or was slow, so a problem can be found by route and followed by
// request id (Vercel's x-vercel-id, the same id shown in its dashboard). Never carries a user id, a body or a token.
export const SLOW_REQUEST_MS = 1500;

export interface RequestLine {
  api: "vendor" | "rider";
  route: string;
  status: number;
  ms: number;
  requestId: string;
  error?: string;
}

export function requestLine(input: RequestLine): string | null {
  if (input.status < 500 && input.ms < SLOW_REQUEST_MS) return null;
  return JSON.stringify({ event: input.status >= 500 ? "request_failed" : "request_slow", ...input, requestId: input.requestId.slice(0, 80), ...(input.error ? { error: input.error.slice(0, 60) } : {}) });
}

export function logRequest(input: RequestLine): void {
  const line = requestLine(input);
  if (!line) return;
  if (input.status >= 500) console.error(line);
  else console.warn(line);
}
