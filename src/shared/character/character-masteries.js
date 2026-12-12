const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const pageNumber = (value) => value === 1 || value === 2 || value === 3;

export function characterMasteries(player, ...skills) {
  const { masteryPage, masterySkills, masteryAway } = player;
  const current = { ranks: player.masteries, masteryPage: pageNumber(masteryPage) ? masteryPage : undefined };
  if (!current.masteryPage || !record(masterySkills)) return current;
  const skill = skills.find((key) => key && Object.hasOwn(masterySkills, key));
  if (!skill) return current;

  const page = masterySkills[skill];
  if (page === masteryPage) return current;
  if (
    pageNumber(page) &&
    record(masteryAway) &&
    Object.hasOwn(masteryAway, page) &&
    record(masteryAway[page])
  ) {
    return { ranks: masteryAway[page], masteryPage: page };
  }
  return { ...current, masteryFallback: true };
}
