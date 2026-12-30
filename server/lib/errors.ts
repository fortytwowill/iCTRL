/** A caller mistake, answered 400. */
export class RequestError extends Error {}

/** State the caller has to resolve first, answered 409. */
export class ConflictError extends Error {}
