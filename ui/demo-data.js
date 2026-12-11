const launch = {
  key: 'DEC-104',
  summary: 'Decide whether to launch the paid onboarding pilot',
  status: 'In review',
  assignee: 'Maya Chen',
  updated: '2026-11-24T10:15:00.000Z',
  description: 'Decide whether to open the pilot to ten customers. A launch depends on the billing rollback checklist, completed support training, and sign-off from the decision owner.',
  links: [
    { key: 'BILL-42', relationship: 'is blocked by', summary: 'Prove rollback for a failed paid upgrade', status: 'In progress', direction: 'inward' },
    { key: 'SUP-18', relationship: 'relates to', summary: 'Train support on pilot onboarding', status: 'Done', direction: 'outward' },
  ],
  comments: [
    { id: '10012', author: 'Riley Morgan', created: '2026-11-24T09:45:00.000Z', body: 'Support ran the pilot walkthrough. The escalation roster and handoff notes are ready.' },
    { id: '10011', author: 'Jordan Silva', created: '2026-11-23T18:10:00.000Z', body: 'Billing reproduced the rollback in staging. We still need evidence for the case where a retry creates a second payment attempt.' },
  ],
};

export function getDemoPacket(issueKey) {
  if (issueKey === launch.key) return { ok: true, packet: launch };
  if (issueKey === 'DEC-200') {
    return {
      ok: true,
      packet: {
        key: issueKey,
        summary: 'Assess readiness for the self-serve onboarding trial',
        status: 'Open',
        assignee: null,
        updated: '2026-11-23T16:00:00.000Z',
        description: '',
        links: [],
        comments: [],
      },
    };
  }
  if (issueKey === 'DEC-429') return { ok: false, error: { code: 'RATE_LIMITED' } };
  return { ok: false, error: { code: 'UNAVAILABLE_ISSUE' } };
}
