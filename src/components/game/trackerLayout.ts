// Dimensions are the usable area inside the safe insets, including in iPad split view.
// Turn the table itself on narrow phones so orientation lock doesn't hide any seats.
export function trackerLayout(width: number, height: number, players: number) {
  const sideways = players >= 5 && width < 660 && height > width;
  const tableWidth = sideways ? height : width;
  const tableHeight = sideways ? width : height;
  const bottom = Math.floor(players / 2);
  const top = players - bottom;
  const dense = tableHeight < 420;
  const gap = dense ? 4 : 8;
  const inset = dense ? 4 : 8;
  const cardHeight = (tableHeight - 2 * inset - 44 - 2 * gap) / 2;
  const edge = Math.max(28, Math.min(48, Math.floor((cardHeight - 46) / 2)));
  const cardWidth = (tableWidth - 2 * inset - gap * (top - 1)) / top;
  const lifeSize = Math.max(28, Math.min(180, Math.floor((cardHeight - edge * 2 - 2) * 0.78), Math.floor(cardWidth * 0.39)));
  return { sideways, tableWidth, tableHeight, top, bottom, dense, gap, inset, cardHeight, cardWidth, edge, lifeSize };
}

export function swapSeats(order: string[], source: string, target: string) {
  if (source === target || !order.includes(source) || !order.includes(target)) return order;
  return order.map((id) => id === source ? target : id === target ? source : id);
}
