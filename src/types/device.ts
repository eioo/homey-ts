/** Validated read-only device fields. Omitted fields were absent from the response. */
export interface HomeyDevice {
  readonly id: string;
  readonly name?: string;
  readonly class?: string;
  readonly note?: string | null;
  /** Capability IDs, including custom IDs. Does not expose current values. */
  readonly capabilities?: readonly string[];
}
