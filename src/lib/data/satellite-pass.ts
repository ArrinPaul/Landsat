const DAY_MS = 86_400_000;

export interface Acquisition {
  satellite: string;
  /** Which ground track the image came from; each track repeats separately. */
  track: string;
  time: number;
}

export interface NextPass {
  satellite: string;
  time: number;
  basedOn: number;
}

/**
 * The satellites used here fly fixed ground tracks and return to the same one after a
 * fixed number of days, at almost the same time of day. So the next pass is the last
 * real image of each track plus whole cycles.
 */
export function nextPass(
  acquisitions: Acquisition[],
  repeatDays: Record<string, number>,
  now: number
): NextPass | null {
  const latest = new Map<string, Acquisition>();
  for (const image of acquisitions) {
    if (!repeatDays[image.satellite]) continue;
    const key = `${image.satellite}|${image.track}`;
    const known = latest.get(key);
    if (!known || image.time > known.time) latest.set(key, image);
  }

  let best: NextPass | null = null;
  for (const image of latest.values()) {
    const cycle = repeatDays[image.satellite] * DAY_MS;
    const cycles = Math.max(1, Math.floor((now - image.time) / cycle) + 1);
    const time = image.time + cycles * cycle;
    if (!best || time < best.time) best = { satellite: image.satellite, time, basedOn: image.time };
  }
  return best;
}
