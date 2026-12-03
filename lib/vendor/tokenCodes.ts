// Firebase Auth error codes that mean the vendor's token itself is no good (sign in again). Any other failure of the
// revocation check is a server-side problem, not the vendor's. Pure, so it can be tested without the server-only imports.
export const TOKEN_PROBLEM_CODES: ReadonlySet<string> = new Set([
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/user-disabled",
  "auth/invalid-id-token",
  "auth/argument-error",
  "auth/user-not-found",
]);

export const isTokenProblem = (code: unknown): boolean => typeof code === "string" && TOKEN_PROBLEM_CODES.has(code);
