import './style.css';

const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,31}-[1-9][0-9]{0,18}$/;
const AGENT_NAME = 'Decision Desk Reviewer';
const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const formatDateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

const byId = (id) => document.getElementById(id);
const form = byId('lookup');
const keyInput = byId('issue-key');
const loadButton = form.querySelector('button');
const feedback = byId('feedback');
const results = byId('results');
const reviewer = byId('open-rovo');
const promptToggle = byId('copy-prompt');
const promptPanel = byId('prompt-panel');
const promptField = byId('review-prompt');
const reviewerStatus = byId('rovo-status');
const copyButton = byId('copy-text');

let currentIssueKey = '';
let lookupVersion = 0;
let bridge;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function forgeBridge() {
  bridge ??= import('@forge/bridge');
  return bridge;
}

async function loadPacket(issueKey) {
  if (import.meta.env.DEV) {
    const { getDemoPacket } = await import('./demo-data.js');
    return getDemoPacket(issueKey);
  }
  const { invoke } = await forgeBridge();
  return invoke('getDecisionPacket', { issueKey });
}

function showFeedback(title, message, tone = 'neutral') {
  results.hidden = true;
  feedback.hidden = false;
  feedback.dataset.tone = tone;
  byId('feedback-title').textContent = title;
  byId('feedback-detail').textContent = message;
  byId('lookup-status').textContent = `${title}. ${message}`;
}

function showFailure(code) {
  if (code === 'INVALID_ISSUE_KEY') {
    keyInput.setAttribute('aria-invalid', 'true');
    showFeedback('Check the issue key', 'Use a Jira issue key such as OPS-104.', 'error');
    keyInput.focus();
    return;
  }
  if (code === 'UNAVAILABLE_ISSUE') {
    showFeedback('Issue unavailable', 'Check the key or ask a Jira administrator whether you can view this issue.', 'error');
    return;
  }
  if (code === 'RATE_LIMITED' || code === 'JIRA_RATE_LIMITED') {
    showFeedback('Jira is temporarily limiting requests', 'Wait a moment, then try the same issue again.', 'error');
    return;
  }
  showFeedback('Could not read Jira', 'Try again. If the error continues, check that Decision Desk is installed and authorized in this Jira site.', 'error');
}

function dateLabel(value, formatter) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : formatter.format(date);
}

async function openIssue(issueKey, commentId) {
  if (!ISSUE_KEY.test(issueKey)) return;
  if (import.meta.env.DEV) {
    byId('lookup-status').textContent = `${issueKey} is a synthetic issue key.`;
    return;
  }
  try {
    const { router } = await forgeBridge();
    const comment = commentId ? `?focusedCommentId=${encodeURIComponent(commentId)}` : '';
    await router.open(`/browse/${issueKey}${comment}`);
  } catch {
    byId('lookup-status').textContent = `Could not open ${issueKey} in Jira.`;
  }
}

function sourceButton(label, issueKey, commentId) {
  if (import.meta.env.DEV) return element('span', label, 'issue-link mono');
  const button = element('button', label, 'issue-link mono');
  button.type = 'button';
  button.addEventListener('click', () => openIssue(issueKey, commentId));
  return button;
}

function showLinks(links) {
  const container = byId('issue-links');
  byId('link-count').textContent = links.length;
  if (!links.length) {
    container.replaceChildren(element('p', 'No linked work is visible for this issue.', 'empty-note'));
    return;
  }
  const list = element('ul', null, 'linked-list');
  for (const link of links) {
    const row = element('li', null, 'linked-row');
    const relationship = element('div', link.relationship, 'relationship');
    const detail = element('div', null, 'linked-detail');
    const key = sourceButton(link.key, link.key);
    detail.append(key, element('span', link.summary));
    row.append(relationship, detail, element('span', link.status, 'linked-status'));
    list.append(row);
  }
  container.replaceChildren(list);
}

function showComments(comments, issueKey) {
  const container = byId('issue-comments');
  byId('comment-count').textContent = comments.length;
  if (!comments.length) {
    container.replaceChildren(element('p', 'No recent comments are visible for this issue.', 'empty-note'));
    return;
  }
  const list = element('ul', null, 'comment-list');
  for (const comment of comments) {
    const row = element('li', null, 'comment-row');
    const header = element('div', null, 'comment-meta');
    header.append(
      element('strong', comment.author || 'Jira user'),
      element('span', dateLabel(comment.created, formatDateTime)),
      sourceButton(`Comment ${comment.id}`, issueKey, comment.id),
    );
    row.append(header, element('p', comment.body, 'evidence-body'));
    list.append(row);
  }
  container.replaceChildren(list);
}

function showPrompt(visible, focus = false) {
  promptPanel.hidden = !visible;
  promptToggle.textContent = visible ? 'Hide review prompt' : 'Show review prompt';
  promptToggle.setAttribute('aria-expanded', String(visible));
  if (focus) promptField.focus();
}

function showPacket(packet) {
  currentIssueKey = packet.key;
  const reference = sourceButton(packet.key, packet.key);
  reference.id = 'issue-reference';
  byId('issue-reference').replaceWith(reference);
  byId('issue-title').textContent = packet.summary;
  byId('issue-status').textContent = packet.status || 'Status unavailable';
  byId('issue-assignee').textContent = packet.assignee || 'Unassigned';
  byId('issue-updated').textContent = dateLabel(packet.updated, formatDate);
  byId('issue-description').textContent = packet.description || 'No description is visible for this issue.';
  showLinks(packet.links, packet.key);
  showComments(packet.comments, packet.key);
  promptField.value = `Review Jira issue ${packet.key}. Use the Decision Desk evidence action for this issue key. Summarize the decision, verified blockers, and missing evidence. Cite Jira issue keys or comment IDs. List the next questions for the decision owner.`;
  showPrompt(false);
  reviewer.disabled = import.meta.env.DEV;
  reviewerStatus.textContent = import.meta.env.DEV ? 'Open this app in a Rovo-enabled Jira site to use the reviewer.' : '';
  feedback.hidden = true;
  results.hidden = false;
  byId('lookup-status').textContent = `Loaded ${packet.key}. ${packet.links.length} linked issues and ${packet.comments.length} recent comments.`;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const version = ++lookupVersion;
  const key = keyInput.value.trim().toUpperCase();
  currentIssueKey = '';
  keyInput.value = key;
  keyInput.removeAttribute('aria-invalid');
  if (!ISSUE_KEY.test(key)) {
    loadButton.disabled = false;
    showFailure('INVALID_ISSUE_KEY');
    return;
  }

  loadButton.disabled = true;
  showFeedback(`Loading ${key}`, 'Reading the evidence available to you in Jira.');
  try {
    const response = await loadPacket(key);
    if (version !== lookupVersion) return;
    if (response.ok) showPacket(response.packet);
    else showFailure(response.error?.code);
  } catch {
    if (version === lookupVersion) showFailure();
  } finally {
    if (version === lookupVersion) loadButton.disabled = false;
  }
});

keyInput.addEventListener('input', () => keyInput.removeAttribute('aria-invalid'));
promptToggle.addEventListener('click', () => showPrompt(promptPanel.hidden, promptPanel.hidden));

copyButton.addEventListener('click', async () => {
  const version = lookupVersion;
  try {
    await navigator.clipboard.writeText(promptField.value);
    if (version === lookupVersion) reviewerStatus.textContent = 'Prompt copied.';
  } catch {
    if (version !== lookupVersion) return;
    promptField.focus();
    promptField.select();
    reviewerStatus.textContent = 'Copy the selected prompt and paste it in Rovo Chat.';
  }
});

reviewer.addEventListener('click', async () => {
  const version = lookupVersion;
  const prompt = promptField.value;
  if (import.meta.env.DEV || !currentIssueKey) return;

  reviewer.disabled = true;
  reviewerStatus.textContent = 'Opening Rovo…';
  try {
    const { rovo } = await forgeBridge();
    if (typeof rovo.isEnabled === 'function' && !await rovo.isEnabled()) {
      if (version !== lookupVersion) return;
      reviewerStatus.textContent = 'Rovo is unavailable on this Jira site.';
      showPrompt(true);
      return;
    }
    if (version !== lookupVersion) return;
    await rovo.open({ type: 'forge', agentKey: 'decision-desk-reviewer', agentName: AGENT_NAME, prompt });
    if (version === lookupVersion) reviewerStatus.textContent = 'Review request opened in Rovo Chat.';
  } catch {
    if (version !== lookupVersion) return;
    reviewerStatus.textContent = `Open ${AGENT_NAME} in Rovo Chat and paste the review prompt.`;
    showPrompt(true);
  } finally {
    if (version === lookupVersion) reviewer.disabled = false;
  }
});

if (import.meta.env.DEV) {
  const notice = element('div', null, 'demo-notice');
  notice.append(element('strong', 'Local preview'), element('span', 'Synthetic Jira data. Rovo runs in Jira.'));
  document.querySelector('.page-header').after(notice);

  const options = element('div', null, 'sample-options');
  options.append(element('span', 'Try'));
  const samples = [
    ['DEC-104', 'launch review'],
    ['DEC-200', 'no linked evidence'],
    ['DEC-404', 'unavailable'],
  ];
  for (const [issueKey, label] of samples) {
    const button = element('button', `${issueKey} · ${label}`);
    button.type = 'button';
    button.addEventListener('click', () => {
      keyInput.value = issueKey;
      form.requestSubmit();
    });
    options.append(button);
  }
  form.after(options);
}
