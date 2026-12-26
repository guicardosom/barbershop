/** Days with more periods than the hours form's two (ISO weekdays). */
export function crowdedDays(hours: readonly { weekday: number }[]): number[] {
  const days = [1, 2, 3, 4, 5, 6, 7];
  return days.filter((day) => hours.filter((row) => row.weekday === day).length > 2);
}
