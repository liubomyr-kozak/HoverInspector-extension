import { isGifSettled } from "./agentGif";

export interface WaitForRunOptions {
  timeoutMs: number;
  /** The run starts a moment after the request is answered: "not executing" is believed only after this long */
  graceMs: number;
  intervalMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** The run records a GIF: wait until it is written or has failed, it is built after the run */
  expectGif?: boolean;
}

interface RunState {
  executing: boolean;
  gif?: unknown;
}

const isRunState = (value: unknown): value is RunState =>
  typeof value === "object" && value !== null && typeof (value as RunState).executing === "boolean";

/**
 * Polls get_scenario_run until the run that run_scenario / run_steps started is over (and its GIF settled, with
 * expectGif); returns its final state
 */
export async function waitForRun(poll: () => Promise<unknown>, options: WaitForRunOptions): Promise<unknown> {
  const started = options.now();
  let seenExecuting = false;
  for (;;) {
    const state = await poll();
    if (!isRunState(state)) throw new Error("The extension returned no run state");
    if (state.executing) seenExecuting = true;
    else if (seenExecuting || options.now() - started >= options.graceMs) {
      if (!options.expectGif || isGifSettled(state.gif)) return state;
    }
    if (options.now() - started >= options.timeoutMs) {
      throw new Error(`The run did not finish in ${Math.round(options.timeoutMs / 1000)} s`);
    }
    await options.sleep(options.intervalMs);
  }
}
