/** Serialize writes within this tab, and drain active work before deleting the workspace. */
export function createSaveQueue<T, R>(save: (value: T) => Promise<R>) {
  let tail: Promise<unknown> = Promise.resolve();
  let generation = 0;
  let paused = false;
  return {
    enqueue(value: T): Promise<R | null> {
      const mine = generation;
      const next = tail.catch(() => undefined).then(() => paused || mine !== generation ? null : save(value));
      tail = next;
      return next;
    },
    async pauseAndDrain() {
      paused = true;
      generation++;
      await tail.catch(() => undefined);
    },
    resume() { paused = false; },
  };
}
