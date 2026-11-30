/** Validated fields from a zone list entry. */
export interface HomeyZone {
  readonly id: string;
  readonly name?: string;
  /** Parent zone ID, explicit null, or absent if the response omitted it. */
  readonly parent?: string | null;
}
