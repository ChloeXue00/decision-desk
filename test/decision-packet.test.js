import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDecisionPacket } from '../src/jira.js';

function paragraph(text) {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function pathOf(route) {
  return typeof route === 'string' ? route : route.value;
}

const launchIssue = {
  key: 'DEC-104',
  fields: {
    summary: 'Approve the customer announcement',
    description: paragraph('Choose whether to release on Friday.'),
    assignee: { displayName: 'Avery Quinn' },
    status: { name: 'In Review' },
    issuelinks: [
      { type: { inward: 'is blocked by' }, inwardIssue: { key: 'DEC-98' } },
      { type: { outward: 'relates to' }, outwardIssue: { key: 'PRIVATE-6' } },
    ],
  },
};

test('normalizes the issue key and shows only linked evidence the user can read', async () => {
  const calls = [];
  const responses = {
    '/rest/api/3/issue/DEC-104': Response.json(launchIssue),
    '/rest/api/3/issue/DEC-104/comment': Response.json({
      comments: [{
        id: '18',
        author: { displayName: 'Avery Quinn' },
        body: paragraph('Support is ready. Legal sign-off is still pending.'),
      }],
    }),
    '/rest/api/3/issue/DEC-98': Response.json({
      key: 'DEC-98',
      fields: { summary: 'Verify customer-facing language', status: { name: 'In Progress' } },
    }),
    '/rest/api/3/issue/PRIVATE-6': new Response(null, { status: 403 }),
  };
  const result = await getDecisionPacket(' dec-104 ', (route) => {
    const [path] = pathOf(route).split('?');
    calls.push(path);
    return responses[path];
  });

  assert.equal(result.ok, true);
  assert.deepEqual(calls.sort(), Object.keys(responses).sort());
  assert.equal(result.packet.assignee, 'Avery Quinn');
  assert.equal(result.packet.description, 'Choose whether to release on Friday.');
  assert.deepEqual(result.packet.links.map((link) => [link.key, link.relationship]), [
    ['DEC-98', 'is blocked by'],
  ]);
  assert.equal(result.packet.comments[0].id, '18');
  assert.equal(result.packet.comments[0].body, 'Support is ready. Legal sign-off is still pending.');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test('shows a valid issue without comments, owner, or links', async () => {
  const result = await getDecisionPacket('DEC-200', (route) =>
    pathOf(route).includes('/comment')
      ? Response.json({ comments: [] })
      : Response.json({ key: 'DEC-200', fields: { summary: 'Draft decision' } }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.packet.assignee, null);
  assert.deepEqual(result.packet.links, []);
  assert.deepEqual(result.packet.comments, []);
});

test('rejects malformed keys without contacting Jira', async () => {
  const result = await getDecisionPacket('DEC-104/../PRIVATE-6', () => {
    assert.fail('Invalid key must never be used in a request');
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_ISSUE_KEY');
});

test('does not distinguish inaccessible and nonexistent issues', async () => {
  const call = (status) =>
    getDecisionPacket('DEC-404', () => new Response('Private data', { status }));
  const [denied, missing] = await Promise.all([call(403), call(404)]);
  assert.deepEqual(denied, missing);
  assert.equal(denied.error.code, 'UNAVAILABLE_ISSUE');
  assert.doesNotMatch(JSON.stringify(denied), /Private data/);
});

test('handles a temporary Jira failure without showing partial results', async () => {
  const result = await getDecisionPacket('DEC-104', (route) =>
    pathOf(route).includes('/comment')
      ? new Response('Internal service detail', { status: 503 })
      : Response.json(launchIssue),
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'JIRA_UNAVAILABLE');
  assert.equal(result.packet, undefined);
  assert.doesNotMatch(JSON.stringify(result), /Internal service detail/);
});

test('shows separate retry guidance for a Jira rate limit', async () => {
  const result = await getDecisionPacket('DEC-104', () => new Response(null, { status: 429 }));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'RATE_LIMITED');
});
