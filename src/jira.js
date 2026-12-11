import api, { route } from '@forge/api';

const issueKeyPattern = /^[A-Za-z][A-Za-z0-9]{1,31}-[1-9][0-9]{0,18}$/;
const commentLimit = 6;
const linkLimit = 6;
const adfBlocks = new Set([
  'blockquote', 'codeBlock', 'heading', 'listItem', 'paragraph', 'tableCell', 'tableHeader',
]);

const unavailable = {
  code: 'UNAVAILABLE_ISSUE',
  message: 'This work item is unavailable to your Jira account. Check the key and your access.',
};

const retry = {
  code: 'JIRA_UNAVAILABLE',
  message: 'Jira could not return the evidence packet. Try again in a moment.',
};

const rateLimited = {
  code: 'RATE_LIMITED',
  message: 'Jira is limiting requests. Wait a moment before reloading the evidence.',
};

function normalizeIssueKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  return issueKeyPattern.test(key) ? key.toUpperCase() : null;
}

function extractText(document, limit) {
  if (typeof document === 'string') return document.trim().slice(0, limit);

  let text = '';
  function add(value) {
    if (typeof value === 'string') text += value.slice(0, limit - text.length);
  }
  function visit(node, depth) {
    if (!node || depth > 40 || text.length >= limit) return;
    switch (node.type) {
      case 'text':
        add(node.text);
        return;
      case 'hardBreak':
        add('\n');
        return;
      case 'mention':
        add(node.attrs?.text ?? '@user');
        return;
      case 'emoji':
        add(node.attrs?.text ?? node.attrs?.shortName);
        return;
      default:
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            visit(child, depth + 1);
            if (text.length >= limit) break;
          }
        }
        if (adfBlocks.has(node.type)) add('\n');
    }
  }

  visit(document, 0);
  return text.trim();
}

function requestAsUser(path) {
  return api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readJson(request, path, { omitInaccessible = false } = {}) {
  const response = await request(path);
  if (response.ok) return response.json();
  if (response.status === 403 || response.status === 404) {
    if (omitInaccessible) return null;
    throw unavailable;
  }
  if (response.status === 401) throw unavailable;
  if (response.status === 429) throw rateLimited;
  throw retry;
}

async function readLinks(request, links) {
  if (!Array.isArray(links)) return [];

  const visibleLinks = await Promise.all(links.slice(0, linkLimit).map(async (link) => {
    const direction = link?.outwardIssue ? 'outward' : 'inward';
    const key = normalizeIssueKey(link?.[`${direction}Issue`]?.key);
    if (!key) return null;

    const issue = await readJson(
      request,
      route`/rest/api/3/issue/${key}?fields=summary,status`,
      { omitInaccessible: true },
    );
    const visibleKey = normalizeIssueKey(issue?.key);
    if (!visibleKey || !isObject(issue.fields) || typeof issue.fields.summary !== 'string') return null;

    return {
      key: visibleKey,
      relationship: link.type?.[direction] ?? link.type?.name ?? 'Related to',
      summary: issue.fields.summary,
      status: issue.fields.status?.name ?? null,
      direction,
    };
  }));

  return visibleLinks.filter(Boolean);
}

export async function getDecisionPacket(input, request = requestAsUser) {
  const key = normalizeIssueKey(input);
  if (!key) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ISSUE_KEY',
        message: 'Enter a Jira work item key such as LAUNCH-42.',
      },
    };
  }

  try {
    const issue = await readJson(
      request,
      route`/rest/api/3/issue/${key}?fields=summary,status,assignee,updated,description,issuelinks`,
    );
    const canonicalKey = normalizeIssueKey(issue?.key);
    if (!canonicalKey || !isObject(issue.fields) || typeof issue.fields.summary !== 'string') throw retry;

    const fields = issue.fields;
    const [commentPage, links] = await Promise.all([
      readJson(request, route`/rest/api/3/issue/${canonicalKey}/comment?maxResults=${commentLimit}&orderBy=-created`),
      readLinks(request, fields.issuelinks),
    ]);
    if (!Array.isArray(commentPage?.comments)) throw retry;
    const comments = commentPage.comments.slice(0, commentLimit)
      .filter((comment) => typeof comment?.id === 'string' && /^\d+$/.test(comment.id))
      .map((comment) => ({
        id: comment.id,
        author: comment.author?.displayName ?? 'Unknown author',
        created: comment.created ?? null,
        body: extractText(comment.body, 1000),
      }));

    return {
      ok: true,
      packet: {
        key: canonicalKey,
        summary: fields.summary,
        status: fields.status?.name ?? null,
        assignee: fields.assignee?.displayName ?? null,
        updated: fields.updated ?? null,
        description: extractText(fields.description, 3000),
        links,
        comments,
      },
    };
  } catch (error) {
    // Forge presents its consent prompt when the SDK authentication error reaches the platform.
    if (error?.name === 'NEEDS_AUTHENTICATION_ERR') throw error;
    const knownError = error === unavailable || error === rateLimited;
    return { ok: false, error: knownError ? error : retry };
  }
}
