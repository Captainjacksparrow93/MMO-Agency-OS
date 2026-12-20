import "server-only";

/**
 * Queue adapter. Phase 0 runs jobs inline (serverless-friendly). On the VPS
 * this can be backed by a Postgres-based queue or a worker process without
 * changing callers.
 */
export interface QueueAdapter {
  readonly driver: string;
  enqueue<T>(name: string, payload: T, run: (payload: T) => Promise<void>): Promise<void>;
}

const inlineQueue: QueueAdapter = {
  driver: "inline",
  async enqueue(_name, payload, run) {
    await run(payload);
  },
};

export function queue(): QueueAdapter {
  return inlineQueue;
}
