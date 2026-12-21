import { nickname } from './league-rules.mjs';

// Calculate places on the full board, before search, pagination or display sorting.
// Tied collections share a place (1, 1, 3), regardless of player name or age.
export function cardStandings(players) {
  const sorted = [...players].sort((a,b) => b.value - a.value || nickname(a).localeCompare(nickname(b)));
  let rank = 0;
  return sorted.map((p,i) => {
    if (!i || p.value !== sorted[i-1].value) rank = i + 1;
    return {p,rank};
  });
}
