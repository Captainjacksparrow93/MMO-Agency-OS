import "server-only";
import { env } from "@/lib/env";
import { localStorage } from "./local";
import type { StorageAdapter } from "./types";
import { vercelBlobStorage } from "./vercel-blob";

export type { StorageAdapter };

let instance: StorageAdapter | undefined;

export function storage(): StorageAdapter {
  if (!instance) {
    const e = env();
    instance =
      e.STORAGE_DRIVER === "vercel-blob"
        ? vercelBlobStorage(e.BLOB_READ_WRITE_TOKEN)
        : localStorage(e.STORAGE_LOCAL_DIR);
  }
  return instance;
}
