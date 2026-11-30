export type HomeyOperation =
  | "devices.list"
  | "devices.get"
  | "devices.setCapability"
  | "zones.list";

export type HomeyErrorDetails =
  | { readonly kind: "http" | "invalid-response"; readonly status: number }
  | { readonly kind: "network" | "timeout" | "abort" };

/** Safe diagnostics: no URL, request headers, response body, or original error. */
export class HomeyError extends Error {
  constructor(
    readonly operation: HomeyOperation,
    readonly details: HomeyErrorDetails,
    message: string,
  ) {
    super(message);
    this.name = "HomeyError";
  }
}
