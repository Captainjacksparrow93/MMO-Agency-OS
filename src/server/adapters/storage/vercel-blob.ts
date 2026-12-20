import "server-only";
import { del, put } from "@vercel/blob";
import type { StorageAdapter } from "./types";

/** Vercel Blob storage (current hosting). Swap via STORAGE_DRIVER. */
export function vercelBlobStorage(token?: string): StorageAdapter {
  return {
    driver: "vercel-blob",
    async put(key, body, opts) {
      const res = await put(key, body as Blob, {
        access: "public",
        contentType: opts?.contentType,
        token,
        addRandomSuffix: true,
      });
      return { key: res.pathname, url: res.url };
    },
    async delete(key) {
      await del(key, { token });
    },
  };
}
