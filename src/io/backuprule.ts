// The rule for the daily backup file (no browser parts, so it is unit-tested on its own).

export interface AutoInfo {
  day?: string;
  sig?: string;
  /** The most notebooks a backup file was written with. */
  max?: number;
  /** When this device was first seen without any record (a new device, or one whose storage was wiped). */
  first?: number;
  /** Since when the backup has been held back because the library shrank (after 14 days the smaller set is taken as wanted). */
  shrunk?: number;
  /** When an automatic backup was last started (so a failing one is not retried every few minutes). */
  tried?: number;
}

/**
 * May the daily backup file be rewritten with `count` notebooks? Never with far fewer than the fullest backup made
 * so far (notebooks lost from the device must not wipe the copy that can bring them back), and on a device with no
 * record at all (new, or its storage was wiped) only after three days, so a teacher whose notebooks vanished has time
 * to open the old file.
 */
export function backupAllowed(info: AutoInfo, count: number, now = Date.now()): boolean {
  // (records made before `max` existed still list the notebooks of the last backup in `sig`)
  const max = info.max ?? (info.sig ? info.sig.split('|').length : 0);
  if (max >= 3 && count < Math.ceil(max * 0.7)) return !!info.shrunk && now - info.shrunk > 14 * 86_400_000;
  if (!info.day && !max) return !!info.first && now - info.first > 3 * 86_400_000;
  return true;
}
