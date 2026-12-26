// Transparent deterministic rubric (max 100). No model involved in scoring.
function scoreOpportunity(profile, opp) {
  const text = `${opp.title} ${opp.summary || ''}`.toLowerCase();
  const skills = (profile.skills || []).map(s => s.toLowerCase()).filter(Boolean);
  const interests = (profile.interests || []).map(s => s.toLowerCase()).filter(Boolean);
  const hits = [...skills, ...interests].filter(k => text.includes(k));
  const fit = Math.min(30, hits.length * 10);
  const prize = opp.prizeUsd ? Math.min(25, Math.round(Math.log10(opp.prizeUsd + 1) * 7)) : 6;
  let deadline = 8;
  if (opp.deadline) {
    const days = (new Date(opp.deadline) - Date.now()) / 864e5;
    deadline = days < 0 ? 0 : days < 3 ? 4 : days < 21 ? 15 : 11;
  }
  const eligibility = /indonesia|worldwide|global|anywhere|open to/i.test(text) ? 15 : 8;
  const source = /official|rules|prize|deadline/i.test(text) ? 10 : 5;
  const novelty = opp.seenBefore ? 0 : 5;
  const parts = { fit, prize, deadline, eligibility, source, novelty };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { total, parts, matched: hits };
}
function buildQueries(profile) {
  const skills = (profile.skills || ['TypeScript']).slice(0, 3).join(' ');
  const interests = (profile.interests || ['AI agents']).slice(0, 2).join(' ');
  return [
    `${interests} hackathon official rules prize deadline 2027`,
    `${skills} bounty program official prize deadline`,
    `online hackathon ${interests} open worldwide prize January 2027`,
  ];
}
module.exports = { scoreOpportunity, buildQueries };
