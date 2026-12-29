/** Seconds as a recording's length: `0:08`, `12:30`. */
export function clockOf(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
