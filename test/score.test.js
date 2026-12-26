const { test } = require('node:test');
const assert = require('node:assert');
const { scoreOpportunity, buildQueries } = require('../src/score');
test('matching skills score higher', () => {
  const p = { skills: ['typescript'], interests: ['ai agents'] };
  const a = scoreOpportunity(p, { title: 'TypeScript AI agents hackathon', summary: 'official rules prize worldwide', prizeUsd: 2500 });
  const b = scoreOpportunity(p, { title: 'Cooking contest', summary: '' });
  assert.ok(a.total > b.total);
  assert.ok(a.total <= 100);
});
test('queries mention profile', () => {
  assert.ok(buildQueries({ skills: ['Rust'], interests: ['crypto'] })[0].includes('crypto'));
});
