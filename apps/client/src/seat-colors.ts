// Shared by the board, seat cards and map legend so ownership stays consistent.
export const SEAT_COLORS = [
  '#659b80',
  '#bc7657',
  '#6d99c5',
  '#b294c7',
  '#d5b75e',
  '#c7789a',
  '#68b7b9',
  '#a2b664',
  '#a88b70',
] as const;

export function seatColor(seatId: number) {
  return SEAT_COLORS[seatId % SEAT_COLORS.length];
}
