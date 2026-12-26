import { AppError } from '../../utils/errors.js';

export interface JudgeQueueConfig {
  concurrency: number;
  maxQueueSize: number;
}

interface QueueEntry {
  key: string;
  task: () => Promise<void>;
}

/**
 * Bounded in-memory execution queue with concurrency cap, queue-size limit,
 * and deduplication by submission key. Single-instance V1 design.
 */
export class JudgeQueue {
  private readonly concurrency: number;
  private readonly maxQueueSize: number;
  private readonly pending: QueueEntry[] = [];
  private readonly knownKeys = new Set<string>();
  private activeCount = 0;

  constructor(config: JudgeQueueConfig) {
    this.concurrency = Math.max(1, config.concurrency);
    this.maxQueueSize = Math.max(1, config.maxQueueSize);
  }

  get size(): number {
    return this.pending.length;
  }

  get active(): number {
    return this.activeCount;
  }

  enqueue(key: string, task: () => Promise<void>): boolean {
    if (this.knownKeys.has(key)) {
      return false;
    }
    if (this.pending.length >= this.maxQueueSize) {
      throw new AppError(
        503,
        'JUDGE_QUEUE_FULL',
        'Judging queue is temporarily full. Please retry in a moment.',
      );
    }

    this.knownKeys.add(key);
    this.pending.push({ key, task });
    this.drain();
    return true;
  }

  private drain(): void {
    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const entry = this.pending.shift();
      if (!entry) break;
      this.activeCount++;
      void entry
        .task()
        .catch(() => {
          // Task errors must be handled by the caller (e.g. marking JUDGE_ERROR).
        })
        .finally(() => {
          this.activeCount--;
          this.knownKeys.delete(entry.key);
          this.drain();
        });
    }
  }

  async waitForIdle(): Promise<void> {
    while (this.activeCount > 0 || this.pending.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  clear(): void {
    this.pending.length = 0;
    this.knownKeys.clear();
  }
}
