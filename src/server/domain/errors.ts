/**
 * Typed domain errors. UI/API layers map these to messages / HTTP codes.
 */
export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details?: unknown;
  constructor(code: DomainErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}

export type DomainErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "GUARD_FAILED" // a state-machine guard blocked the transition
  | "ILLEGAL_TRANSITION"
  | "NEEDS_CONFIRMATION"; // soft warnings the user must confirm (details = warnings)

export const forbidden = (msg = "You don't have permission to do that.") =>
  new DomainError("FORBIDDEN", msg);
export const notFound = (what: string) => new DomainError("NOT_FOUND", `${what} not found.`);
export const invalid = (msg: string, fieldErrors?: Record<string, string>) =>
  new DomainError("VALIDATION", msg, fieldErrors ? { fieldErrors } : undefined);
export const conflict = (msg: string) => new DomainError("CONFLICT", msg);

export const httpStatus: Record<DomainErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  GUARD_FAILED: 422,
  ILLEGAL_TRANSITION: 409,
  NEEDS_CONFIRMATION: 409,
};
