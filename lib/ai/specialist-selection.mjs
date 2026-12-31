const STOP_WORDS = new Set([
  "about", "after", "against", "among", "and", "are", "assess", "based",
  "being", "between", "brief", "business", "could", "describe", "develop",
  "does", "from", "have", "how", "identify", "into", "make", "need",
  "outlook", "provide", "review", "should", "that", "their", "these",
  "this", "through", "using", "what", "when", "where", "which", "with",
  "would", "your",
]);

function words(value) {
  return new Set(
    String(value ?? "")
      .normalize("NFKC")
      .toLocaleLowerCase("en")
      .match(/[\p{L}\p{N}]{3,}/gu) ?? [],
  );
}

function overlapScore(objectiveWords, value, weight) {
  const fieldWords = words(value);
  let score = 0;
  for (const word of objectiveWords) {
    if (fieldWords.has(word)) score += weight;
  }
  return score;
}

/**
 * Rank enabled specialists by their stated role and instructions.
 * Returns no result when no agent has an objective term in common, so callers
 * can ask for an explicit human selection instead of silently delegating.
 *
 * @param {Array<{id:string,name:string,department?:string|null,description?:string|null,instructions?:string|null}>} agents
 * @param {string} objective
 * @param {number} limit
 */
export function rankSpecialists(agents, objective, limit = 3) {
  const objectiveWords = [...words(objective)].filter((word) => !STOP_WORDS.has(word));
  if (objectiveWords.length === 0) return [];

  return agents
    .map((agent) => ({
      agent,
      score:
        overlapScore(objectiveWords, agent.department, 5) +
        overlapScore(objectiveWords, agent.name, 4) +
        overlapScore(objectiveWords, agent.description, 3) +
        overlapScore(objectiveWords, agent.instructions, 1),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.agent.name.localeCompare(b.agent.name))
    .slice(0, Math.max(1, Math.min(6, Math.floor(limit))))
    .map(({ agent, score }) => ({ ...agent, relevanceScore: score }));
}
