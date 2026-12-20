import "server-only";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StorageAdapter } from "./types";

/** Local-disk storage for dev and VPS (mount a volume at STORAGE_LOCAL_DIR). */
export function localStorage(dir: string, publicBase = "/api/files"): StorageAdapter {
  const root = path.resolve(dir);
  const safe = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error("Invalid storage key");
    return p;
  };
  return {
    driver: "local",
    async put(key, body) {
      const file = safe(key);
      await mkdir(path.dirname(file), { recursive: true });
      const buf =
        body instanceof Blob
          ? Buffer.from(await body.arrayBuffer())
          : Buffer.from(body as ArrayBuffer);
      await writeFile(file, buf);
      return { key, url: `${publicBase}/${key}` };
    },
    async delete(key) {
      await rm(safe(key), { force: true });
    },
  };
}
