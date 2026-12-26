# Garapan Hunter 🎄

Garapan Hunter is a personal agent that lives on a Fly.io Sprite and helps an
Indonesian developer find hackathons, bounties, and paid build opportunities
that actually fit their skills, schedule, and eligibility.

## What it does
- Remembers skills, interests, constraints, saved opportunities, and rejections
  with **Pinecone** (integrated-embedding index `garapan-hunter-memory`).
- Searches official opportunity pages with **Tavily** (hosted MCP connector).
- Scores each opportunity with a transparent deterministic rubric
  (fit 30, prize 25, deadline 15, eligibility 15, source 10, novelty 5).
- Turns the best match into a **GitHub issue checklist** through the GitHub connector.
- Keeps profile, hunt history, and decisions on the Sprite disk with SQLite.

## Why Sprites
The agent needs a persistent home, a public URL, and access to real services
without holding their credentials. Sprites provides the Linux computer and the
connector gateway (`http://sprite.internal/v1/gateway/list` discovery);
Pinecone, Tavily, and GitHub credentials stay outside the Sprite.

## Run
```sh
npm test
npm start   # PORT=8080 by default
```
No dependencies: Node.js built-ins only (`node:http`, `node:sqlite`, `fetch`).

## Demo flow
1. Save a short developer profile.
2. Run a hunt.
3. Inspect sourced opportunities and score breakdowns.
4. Reject a poor match — memory records it for the next hunt.
5. Create a GitHub plan for the best opportunity.

Built for Fly.io Hack-mas, 26 December 2026 – 1 January 2027.
