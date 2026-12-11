# Decision Desk

Decision Desk gives marketing and support leads a shared view of the Jira evidence behind a customer announcement. Enter a work item key to see its owner, state, linked work, and recent comments. Open the optional Decision Desk Reviewer in Rovo to draft choices and identify missing approvals. The decision owner makes and records the decision in Jira.

## Preview locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm test
npm run build
npm run dev
```

The development server labels its synthetic Jira fixtures. Use `DEC-104` for a launch review, `DEC-200` for an empty evidence packet and `DEC-404` for unavailable evidence. The preview does not invoke Jira or generate Rovo output. The production bundle uses only Atlassian Forge.

## Connect Jira

The Forge manifest declares read-only Jira access. Register a new app in your Forge account, build the UI, and deploy it to a dedicated Jira Cloud test site. Rovo is optional and requires activation on the test site.

```sh
forge register 'Decision Desk'
npm run build
forge lint
forge deploy --environment development
forge install --environment development --product Jira --demo-site
```

## Try a decision in Jira

1. Use a demo Jira business project. Create three work items named **Approve the customer announcement**, **Review customer-facing language**, and **Approve Friday support coverage**.
2. Add a description to the announcement issue explaining that the owner must choose between Friday release and a delay while legal approval is pending. Assign it to a demo teammate. Link it to both evidence work items as dependencies or related work.
3. Mark support coverage Done and post an explicit comment on the announcement recording the confirmed owner and hours. Mark legal review In Progress and add a second comment saying no sign-off has been recorded. Record the actual issue key Jira creates.
4. Open **Apps → Decision Desk**, enter the announcement key, and verify the visible comments and linked items. Open the Reviewer and check its cited options. For a separate permission test, use a test account that can read the announcement and has no access to the linked legal issue. Confirm the legal issue is omitted from that account's packet.

Decision Desk reads Jira with the signed-in user's permissions, separately verifies visible related items, and limits the packet to six links and six recent comments. It does not store decision packets, request Jira write scopes, or use third-party APIs. A partial comment or link read that fails unexpectedly causes the evidence request to fail visibly. Rovo output is a draft and points to Jira evidence for human verification.
