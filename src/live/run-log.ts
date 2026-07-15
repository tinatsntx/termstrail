import { mkdir, appendFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import type { LiveTokenUsage } from "./types";

interface LiveRunRecordBase {
  recordVersion: "1";
  runId: string;
  timestamp: string;
  purpose: string;
  sourceHash: string;
  cacheKey: string;
  requestedModel: string;
  promptVersion: string;
  schemaVersion: string;
}

export type LiveRunRecord = LiveRunRecordBase &
  (
    | { event: "started" }
    | {
        event: "succeeded";
        responseId: string;
        returnedModel: string;
        usage?: LiveTokenUsage;
        estimatedCostUsd?: number;
      }
    | {
        event: "failed";
        errorCode: string;
        responseId?: string;
        returnedModel?: string;
        usage?: LiveTokenUsage;
        estimatedCostUsd?: number;
      }
  );

export interface LiveRunLog {
  append(record: LiveRunRecord): Promise<void>;
}

export class JsonlLiveRunLog implements LiveRunLog {
  private readonly path: string;

  constructor(path: string) {
    this.path = resolve(path);
  }

  async append(record: LiveRunRecord) {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(record)}\n`, {
      encoding: "utf8",
    });
  }
}

export class MemoryLiveRunLog implements LiveRunLog {
  readonly records: LiveRunRecord[] = [];

  async append(record: LiveRunRecord) {
    this.records.push(structuredClone(record));
  }
}
