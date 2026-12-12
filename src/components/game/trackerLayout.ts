export const cardGap = 12;

// Width is measured inside the screen gutters. Leave space for the navigation
// bar, timer and game controls. The table can still scroll for larger text.
export function trackerLayout(width: number, height: number, players: number, fontScale: number) {
  const roomy = width >= 600;
  const minWidth = fontScale >= 1.3 ? 290 : roomy ? 204 : 154;
  const capacity = Math.max(1, Math.floor((width + cardGap) / (minWidth + cardGap)));
  const portraitDuel = players === 2 && height > width + 120;
  // Two rows from four players up. Keep smaller groups on one row
  // except for a portrait duel, where each player gets one end of the table.
  const preferred = portraitDuel ? 1 : players < 4 ? players : Math.ceil(players / 2);
  const columns = Math.max(1, Math.min(roomy ? preferred : 2, capacity, 4));
  const cardWidth = Math.floor((width - (columns - 1) * cardGap) / columns);
  const rows = Math.max(1, Math.ceil(players / columns));
  const rowHeight = Math.floor((height - 320 - (rows - 1) * cardGap) / rows);
  const dense = roomy && rowHeight < 250;
  const actionHeight = roomy ? Math.min(100, Math.max(52, Math.floor(rowHeight / 5))) : 56;
  const readoutHeight = roomy ? Math.max(dense ? 66 : 90, rowHeight - actionHeight - 110) : 90;
  const lifeSize = roomy
    ? Math.max(52, Math.min(168, Math.floor(readoutHeight * 0.65), Math.floor(cardWidth * 0.36)))
    : 52;
  return { columns, cardWidth, roomy, dense, actionHeight, readoutHeight, lifeSize };
}
