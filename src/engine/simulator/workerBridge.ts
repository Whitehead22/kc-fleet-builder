import type { SimulationSummary } from '../../types/domain';
import {
  buildKancolleReplayInput,
  mergeSimulationSummaries,
  parseKancolleReplayStats,
} from './payloadBuilder';
import type {
  SimSortieConfig,
  SimWorkerErrorEvent,
  SimWorkerHandle,
  SimWorkerLike,
  SimWorkerMessageEvent,
  SimWorkerProgress,
} from './types';

interface WorkerProgressMessage {
  type?: unknown;
  numDone?: unknown;
  result?: unknown;
}

function isWorkerProgressMessage(data: unknown): data is WorkerProgressMessage {
  return typeof data === 'object' && data !== null && (data as WorkerProgressMessage).type === 'progress';
}

function splitRunsAcrossWorkers(totalRuns: number, workerCount: number): number[] {
  const count = Math.max(1, Math.min(workerCount, totalRuns));
  const base = Math.floor(totalRuns / count);
  const remainder = totalRuns % count;
  const shards: number[] = [];
  for (let i = 0; i < count; i++) {
    shards.push(base + (i < remainder ? 1 : 0));
  }
  return shards;
}

/**
 * Parallel Web Worker pool for running `kancolle-replay` sortie simulations.
 * Shards `config.runs` across up to `concurrency` workers, aggregates progress,
 * supports immediate cancellation, and merges shard summaries weighted by runs.
 */
export class SimulatorPool {
  private readonly workerFactory: () => SimWorkerLike;
  private readonly concurrency: number;
  private readonly reuseWorkers: boolean;
  private readonly idleWorkers: SimWorkerLike[] = [];
  private readonly activeCancels = new Set<() => void>();

  constructor(
    workerFactory: () => SimWorkerLike,
    concurrency = 4,
    options?: { reuseWorkers?: boolean },
  ) {
    this.workerFactory = workerFactory;
    this.concurrency = Math.max(1, Math.floor(concurrency));
    this.reuseWorkers = Boolean(options?.reuseWorkers);
  }

  private terminateIdleWorkers(): void {
    while (this.idleWorkers.length > 0) {
      const worker = this.idleWorkers.pop()!;
      worker.onmessage = null;
      worker.onerror = null;
      try {
        worker.terminate();
      } catch {
        // Ignore terminate failures
      }
    }
  }

  /**
   * Starts a parallel simulation run and returns a handle with `promise` and `cancel()`.
   */
  run(
    config: SimSortieConfig,
    onProgress?: (progress: SimWorkerProgress) => void,
  ): SimWorkerHandle {
    const payload = buildKancolleReplayInput(config);
    const totalRuns = payload.numSim;
    const shards = splitRunsAcrossWorkers(totalRuns, this.concurrency);

    const activeWorkers = new Set<SimWorkerLike>();
    const shardSummaries: SimulationSummary[] = [];
    let completedRuns = 0;
    let finishedShards = 0;
    let settled = false;

    const cleanupWorkers = (sendCancelSignal: boolean): void => {
      for (const worker of activeWorkers) {
        worker.onmessage = null;
        worker.onerror = null;
        if (sendCancelSignal) {
          try {
            worker.postMessage({ type: 'cancel' });
          } catch {
            // Ignore postMessage failures on already-closed workers
          }
        }
        try {
          worker.terminate();
        } catch {
          // Ignore terminate failures
        }
      }
      activeWorkers.clear();
    };

    let cancelFn: () => void = () => {};

    const promise = new Promise<SimulationSummary>((resolve, reject) => {
      const finalizeCancel = (): void => {
        if (settled) return;
        settled = true;
        this.activeCancels.delete(finalizeCancel);
        cleanupWorkers(true);
        reject(new Error('Simulation cancelled'));
      };

      cancelFn = finalizeCancel;
      this.activeCancels.add(finalizeCancel);

      const failRun = (err: Error): void => {
        if (settled) return;
        settled = true;
        this.activeCancels.delete(finalizeCancel);
        cleanupWorkers(false);
        reject(err);
      };

      for (const shardRuns of shards) {
        let worker: SimWorkerLike;
        if (this.reuseWorkers && this.idleWorkers.length > 0) {
          worker = this.idleWorkers.pop()!;
        } else {
          try {
            worker = this.workerFactory();
          } catch (error) {
            failRun(error instanceof Error ? error : new Error(String(error)));
            return;
          }
        }
        activeWorkers.add(worker);

        worker.onmessage = (event: SimWorkerMessageEvent): void => {
          if (settled) return;
          if (
            typeof event.data === 'object' &&
            event.data !== null &&
            (event.data as { type?: unknown }).type === 'error'
          ) {
            const msg = (event.data as { message?: unknown }).message;
            failRun(new Error(typeof msg === 'string' && msg ? msg : 'Simulator worker error.'));
            return;
          }
          if (!isWorkerProgressMessage(event.data)) return;

          const numDone =
            typeof event.data.numDone === 'number' && Number.isFinite(event.data.numDone)
              ? Math.max(0, event.data.numDone)
              : 0;
          completedRuns = Math.min(totalRuns, completedRuns + numDone);

          onProgress?.({
            completedRuns,
            totalRuns,
            fraction: totalRuns > 0 ? completedRuns / totalRuns : 1,
          });

          if (event.data.result !== undefined) {
            const summary = parseKancolleReplayStats(event.data.result, shardRuns);
            shardSummaries.push(summary);
            finishedShards++;

            worker.onmessage = null;
            worker.onerror = null;
            activeWorkers.delete(worker);

            if (this.reuseWorkers) {
              this.idleWorkers.push(worker);
            } else {
              try {
                worker.terminate();
              } catch {
                // Ignore terminate failures
              }
            }

            if (finishedShards === shards.length) {
              settled = true;
              this.activeCancels.delete(finalizeCancel);
              resolve(mergeSimulationSummaries(shardSummaries));
            }
          }
        };

        worker.onerror = (event: SimWorkerErrorEvent): void => {
          const rawEvent = event as unknown as {
            type?: string;
            constructor?: { name?: string };
            colno?: number;
          };
          const detail = [
            event?.message,
            event?.filename ? `at ${event.filename}:${event.lineno ?? '?'}:${rawEvent?.colno ?? '?'}` : '',
          ]
            .filter(Boolean)
            .join(' ');
          const fallback = `Simulator worker error (${rawEvent?.constructor?.name ?? 'Event'}:${rawEvent?.type ?? 'error'}, finished=${finishedShards}/${shards.length}, completed=${completedRuns}/${totalRuns}).`;
          failRun(new Error(detail || fallback));
        };

        const shardDataInput = {
          ...payload.dataInput,
          numSims: shardRuns,
          numSimThread: 1,
        };

        worker.postMessage({
          type: 'init',
          dataInput: shardDataInput,
          dataReplay: payload.dataReplay,
          numSim: shardRuns,
        });
      }
    });

    return {
      promise,
      cancel: cancelFn,
    };
  }

  /**
   * Cancels all currently running simulations in this pool and terminates idle workers.
   */
  cancel(): void {
    for (const cancel of Array.from(this.activeCancels)) {
      cancel();
    }
    this.terminateIdleWorkers();
  }

  /**
   * Cancels active simulations and terminates all pooled idle workers.
   */
  dispose(): void {
    this.cancel();
  }
}

/**
 * Creates a classic Web Worker pointing to the synced `kancolle-replay`
 * `worker-sim-runStats.js` script for browser execution.
 */
export function createBrowserSimulatorWorker(
  vendorBaseUrl = '/vendor/kancolle-replay',
): SimWorkerLike {
  const normalizedBase = vendorBaseUrl.replace(/\/+$/, '');
  const workerUrl = `${normalizedBase}/worker-bridge.js`;
  return new Worker(workerUrl, { type: 'classic' }) as unknown as SimWorkerLike;
}

interface NodeVmModule {
  createContext(sandbox?: Record<string, unknown>): Record<string, unknown>;
  runInContext(code: string, context: Record<string, unknown>, options?: { filename?: string }): unknown;
}

interface NodeFsModule {
  readFileSync(filePath: string, encoding: 'utf8'): string;
}

interface NodePathModule {
  resolve(...paths: string[]): string;
}

interface NodeProcessLike {
  cwd(): string;
}

function getNodeCwd(): string {
  const maybeProcess = (globalThis as { process?: NodeProcessLike }).process;
  if (maybeProcess && typeof maybeProcess.cwd === 'function') {
    return maybeProcess.cwd();
  }
  return '.';
}

/**
 * Loads the real synced `vendor/kancolle-replay` scripts inside a Node `vm`
 * sandbox and executes `worker-sim-runStats.js` end-to-end.
 * Intended for Node/Vitest verification and headless batch evaluation.
 */
export async function runHeadlessNodeSimulation(
  config: SimSortieConfig,
  options?: { vendorDir?: string },
): Promise<SimulationSummary> {
  const payload = buildKancolleReplayInput(config);

  const vmSpecifier = 'node:vm';
  const fsSpecifier = 'node:fs';
  const pathSpecifier = 'node:path';

  const [vmMod, fsMod, pathMod] = (await Promise.all([
    import(/* @vite-ignore */ vmSpecifier),
    import(/* @vite-ignore */ fsSpecifier),
    import(/* @vite-ignore */ pathSpecifier),
  ])) as [NodeVmModule, NodeFsModule, NodePathModule];

  const vendorDir = options?.vendorDir
    ? pathMod.resolve(options.vendorDir)
    : pathMod.resolve(getNodeCwd(), 'vendor/kancolle-replay');

  return new Promise<SimulationSummary>((resolve, reject) => {
    let settled = false;

    const finishResolve = (summary: SimulationSummary): void => {
      if (settled) return;
      settled = true;
      resolve(summary);
    };

    const finishReject = (err: unknown): void => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    class NodeShimXMLHttpRequest {
      public response = '';
      public responseText = '';
      public status = 200;
      public onload: (() => void) | null = null;
      public onerror: ((err: unknown) => void) | null = null;
      private requestUrl = '';

      open(_method: string, url: string): void {
        this.requestUrl = url;
      }

      send(): void {
        try {
          const fullPath = pathMod.resolve(vendorDir, this.requestUrl);
          const content = fsMod.readFileSync(fullPath, 'utf8');
          this.response = content;
          this.responseText = content;
          this.onload?.();
        } catch (error) {
          if (this.onerror) {
            this.onerror(error);
          } else {
            finishReject(error);
          }
        }
      }
    }

    const sandbox: Record<string, unknown> = {
      console,
      Math,
      Date,
      JSON,
      Array,
      Object,
      Number,
      String,
      Boolean,
      RegExp,
      Error,
      TypeError,
      Map,
      Set,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      setTimeout,
      clearTimeout,
      navigator: { hardwareConcurrency: 1 },
      XMLHttpRequest: NodeShimXMLHttpRequest,
      postMessage: (message: unknown): void => {
        if (!isWorkerProgressMessage(message)) return;
        if (message.result !== undefined) {
          const simObj = context.SIM as { _errors?: Array<{ txt?: string }> } | undefined;
          if (simObj?._errors && simObj._errors.length > 0) {
            const errorSummary = simObj._errors.map((e) => e.txt ?? 'Unknown SIM error').join('; ');
            finishReject(new Error(`kancolle-replay simulation error: ${errorSummary}`));
            return;
          }
          finishResolve(parseKancolleReplayStats(message.result, payload.numSim));
        }
      },
    };

    const context = vmMod.createContext(sandbox);
    context.self = context;
    context.importScripts = (...scriptPaths: string[]): void => {
      for (const relPath of scriptPaths) {
        const fullPath = pathMod.resolve(vendorDir, relPath);
        const code = fsMod.readFileSync(fullPath, 'utf8');
        vmMod.runInContext(code, context, { filename: fullPath });
      }
    };

    try {
      const workerEntryPath = pathMod.resolve(vendorDir, 'worker-sim-runStats.js');
      const workerCode = fsMod.readFileSync(workerEntryPath, 'utf8');
      vmMod.runInContext(workerCode, context, { filename: workerEntryPath });

      const onmessage = context.onmessage as ((event: SimWorkerMessageEvent) => void) | undefined;
      if (typeof onmessage !== 'function') {
        finishReject(new Error('worker-sim-runStats.js did not register an onmessage handler.'));
        return;
      }

      onmessage({
        data: {
          type: 'init',
          dataInput: payload.dataInput,
          dataReplay: payload.dataReplay,
          numSim: payload.numSim,
        },
      });
    } catch (error) {
      finishReject(error);
    }
  });
}
