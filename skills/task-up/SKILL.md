---
name: task-up
description: Connect to a Task Up server to manage spaces, lists, tasks, and Offidia Docs using a personal API key. Use when the user asks to list/create/update Task Up tasks, inspect spaces, or read/edit Task Up Docs.
---

# Task Up Skill

Operate a Task Up workspace (Spaces, Lists, Tasks, and Offidia Docs) from any agent using a personal API key issued in **Settings → API Keys**.

## 1. Configuration

Issue an API key in Task Up under **Settings → My Settings → API Keys**, then configure the CLI once:

```bash
node scripts/taskup.mjs configure --url http://localhost:5310 --key tup_your_api_key
```

This writes `~/.config/task-up/config.json` (mode `0600`). You can also override with environment variables:

```bash
export TASKUP_URL="http://localhost:5310"
export TASKUP_API_KEY="tup_your_api_key"
```

## 2. Commands

Run `scripts/taskup.mjs` from this skill directory:

```bash
# Verify authentication
node scripts/taskup.mjs whoami

# List all spaces and their lists
node scripts/taskup.mjs spaces

# List tasks in a list (by list id or 5-6 char code). Each task has `key` (e.g. POT-123) and `id`.
node scripts/taskup.mjs tasks <listId>

# Create a task in a list
node scripts/taskup.mjs create-task <listId> --title "Ship v1" --desc "Markdown details..."

# Task detail by task ID (e.g. POT-123, the id people use), numeric id, or 5-6 char code,
# including comments, activity, and the Space's statuses.
# Comments and the description are stored as rich-text JSON; the output adds readable
# Markdown versions as `descriptionText` and each comment's `bodyText`.
node scripts/taskup.mjs task <id|code>

# Add a comment. Write Markdown and it is saved as rich text (headings, lists, bold, ...).
# --plain saves the text exactly as written.
node scripts/taskup.mjs comment <id|code> --body "## Done\n- **Fixed** the copy button"

# Markdown supported (also for --desc and --comment):
#   # / ## / ### headings   - bullet / 1. numbered / - [ ] checklist (indent to nest)
#   > quote   ``` code ```   ---   **bold** *italic* ~~strike~~ `code` [text](url) bare URLs
#   | a | b |  tables (a |---|---| separator row under the header row is required)
#   ```mermaid code blocks are drawn as charts (see "Mermaid Charts" below)

# Change status by name (--create adds a missing status; Space admin only)
node scripts/taskup.mjs set-status <id|code> "진행중"

# Change status and leave a comment in one step (the comment is posted first).
# Moving to "테스트" requires --comment describing what was done.
node scripts/taskup.mjs set-status <id|code> "테스트" --create --comment "[결과] ..."

# Read or write the Offidia Docs JSON document
node scripts/taskup.mjs docs get
node scripts/taskup.mjs docs set ./doc.json
```

## 3. Mermaid Charts

Whenever something in a description or comment you write can be explained with a Mermaid chart, draw it. Explain it briefly in text first, then add a ` ```mermaid ` block. Leave out the chart only when one sentence already says it all.

| Content | Chart |
|---|---|
| Procedure, branching decision | `flowchart TD` |
| Status changes | `stateDiagram-v2` |
| Exchange between people or systems | `sequenceDiagram` |
| Data and how it relates | `erDiagram` |
| Menu, feature or topic breakdown | `mindmap` |
| Schedule, dates | `gantt`, `timeline` |
| Proportions | `pie` |

- Prefer top-down charts: comments are shown in a narrow panel (clicking a chart there enlarges it).
- Keep it to about 10 nodes with short labels in the reader's language. Quote labels that contain brackets or other symbols: `A["Pay (card)"]`.
- If the app cannot draw a chart, it shows the code with the error, so check the syntax before posting.

## 4. Commit Messages

When you commit changes made for a task, start the subject with the task ID in brackets: `[POT-123] commit message`. Use the task's `key` exactly as returned, or its `code` if it has no `key`. This only sets the message format; commit only when the user or the workflow asks for it.

## 5. Direct REST API Reference

Every endpoint accepts `Authorization: Bearer <API_KEY>` or `X-API-Key: <API_KEY>`:

- `GET /api/auth/me` — Current authenticated user
- `GET /api/spaces` — Spaces, statuses, and lists
- `GET /api/lists/:listId/tasks` — Tasks in a list
- `POST /api/lists/:listId/tasks` — Create a task (`{ title, description?, statusId?, priority?, dueDate? }`)
- `PATCH /api/tasks/:taskId` — Update a task
- `GET /api/docs/document` — Get Offidia Docs JSON (`{ content, rev, updatedAt }`)
- `PUT /api/docs/document` — Save Offidia Docs JSON (`{ content }`)
