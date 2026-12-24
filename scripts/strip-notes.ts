/** Keys that say where a value in data/ comes from: for whoever edits the data, never for players. */
const NOTE = /^(notes?|sources?)$|_note$|Note$/;
/** Not empty, because some of these fields are required. */
const LEFT_OUT = 'Left out of the build.';

/** The text of a data file without its private notes (names of photos, words of the owner). */
export const stripNotes = (json: string): string =>
  JSON.stringify(JSON.parse(json), (key, value: unknown) =>
    typeof value === 'string' && NOTE.test(key) ? LEFT_OUT : value,
  );
