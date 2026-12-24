const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Load with two more tries: a dropped connection should not leave someone invisible. */
export async function patiently<T>(load: () => Promise<T>): Promise<T> {
  for (const pause of [1500, 6000]) {
    try {
      return await load();
    } catch {
      await wait(pause);
    }
  }
  return load();
}
