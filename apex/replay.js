import { validate } from './engine.js';

// A recording is newline-delimited JSON containing samples and explicit lap results.
export function replay(recording, engineer) {
  const events = [];
  let previous;
  for (const line of recording.split('\n')) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    if (record.type === 'finish') {
      if (!previous || record.lap !== previous.lap) throw new Error('Missing lap data');
      engineer.finish(record.ms);
      previous = null;
    } else {
      validate(record);
      if (previous && record.lap !== previous.lap) throw new Error('Missing finish');
      if (record.lap <= (engineer.laps.at(-1)?.lap ?? 0) ||
          (engineer.previous && record.session !== engineer.previous.session))
        throw new Error('Unexpected lap or session');
      events.push(...engineer.ingest(record));
      previous = record;
    }
  }
  if (previous) throw new Error('Incomplete recording');
  return events;
}
