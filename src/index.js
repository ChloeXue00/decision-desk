import { makeResolver } from '@forge/resolver';
import { getDecisionPacket } from './jira.js';

export const handler = makeResolver({
  getDecisionPacket: ({ payload }) => getDecisionPacket(payload?.issueKey),
});

export function rovoDecisionPacket(payload) {
  return getDecisionPacket(payload?.issueKey);
}
