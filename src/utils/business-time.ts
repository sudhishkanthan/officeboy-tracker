// Calendar keys are organization-local. Stored instants remain UTC ISO strings.
export interface Schedule {
  timezone?: string;
  workStartTime?: string;
  workEndTime?: string;
}
const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string) {
  let fmt = clocks.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', { timeZone:zone, year:'numeric', month:'2-digit',
      day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' });
    clocks.set(zone, fmt);
  }
  return fmt;
}
export function validSchedule(s: Schedule) {
  try {
    if (!s.timezone || typeof s.timezone !== 'string') return false;
    clock(s.timezone);
    return [s.workStartTime, s.workEndTime].every(v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
  } catch { return false; }
}
export function localParts(instant: string | number | Date, s?: Schedule) {
  let formatter;
  try { formatter = clock(s?.timezone || 'Asia/Kolkata'); }
  catch { formatter = clock('Asia/Kolkata'); }
  const date = instant instanceof Date ? instant : new Date(instant);
  const p = Object.fromEntries(formatter.formatToParts(date).map(x => [x.type, x.value]));
  return { day: p.year+'-'+p.month+'-'+p.day, hm:p.hour+':'+p.minute, minutes:+p.hour*60 + +p.minute, seconds:+p.second };
}
export function shiftDate(day: string, amount: number) {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0,10);
}
export function businessDate(instant: string | Date | number, s?: Schedule) {
  const { day, hm } = localParts(instant,s);
  return s?.workStartTime && s.workEndTime && s.workStartTime > s.workEndTime && hm <= s.workEndTime
    ? shiftDate(day, -1) : day;
}
