/** Storage adapter contract. Business logic only ever talks to this. */
export interface StorageAdapter {
  readonly driver: string;
  put(
    key: string,
    body: Blob | Buffer | ArrayBuffer,
    opts?: { contentType?: string },
  ): Promise<{ key: string; url: string }>;
  delete(key: string): Promise<void>;
}
