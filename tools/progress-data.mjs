// Builds the data files of the "WhereIsIt build progress" dashboard from
// docs/pm/BUILD-SESSIONS.md and docs/pm/BACKLOG.md.
// Usage: node tools/progress-data.mjs <output folder>
// Writes sessions.json, stories.json and followups.json, each {rows, meta}.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const root = resolve(scriptPath, '../..');
const outDir = resolve(process.argv[2] ?? join(root, 'tmp/progress'));
const read = (path) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');

/** Plain text from a markdown cell or bullet: no bold, code ticks or links. */
const plain = (text) =>
  text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();

const cells = (line) => line.split('|').slice(1, -1).map((cell) => plain(cell));

// Sessions: the plan tables, then the log for which are done.
const sessionsDoc = read('docs/pm/BUILD-SESSIONS.md');
const sessions = [];
let release = null;
for (const line of sessionsDoc.split('\n')) {
  const heading = line.match(/^## Release (\d)/);
  if (heading) release = `R${heading[1]}`;
  if (/^\| \*\*S\d+/.test(line) && release) {
    const [title, scope, stories, doneWhen = ''] = cells(line);
    const [, id, name] = title.match(/^(S\d+)\s+(.*)$/);
    sessions.push({ session: id, name, release, scope, stories, doneWhen, status: 'Planned', completed: null });
  }
}
const logEntries = [...sessionsDoc.matchAll(/^### (S\d+) [^\n]*?: (\d{4}-\d{2}-\d{2}), done/gm)];
for (const [, id, date] of logEntries) {
  const session = sessions.find((s) => s.session === id);
  if (session) Object.assign(session, { status: 'Done', completed: date });
}
const next = sessions.find((s) => s.status !== 'Done');
if (next) next.status = 'Next';
sessions.forEach((s, i) => (s.order = i + 1));

// Leftovers and notes for the next session, from each log entry.
const followups = [];
const sections = sessionsDoc.split(/^### (?=S\d+ )/m).slice(1);
for (const section of sections) {
  const id = section.match(/^(S\d+)/)[1];
  let kind = null;
  for (const line of section.split('\n')) {
    const label = line.match(/^\*\*(.+?)\*\*\s*$/);
    if (label) {
      kind = /^Leftovers/.test(label[1]) ? 'Leftover' : /^Notes for (S\d+)/.test(label[1]) ? 'Note' : null;
      continue;
    }
    const bullet = line.match(/^- (.*)$/);
    if (kind && bullet) {
      const forSession = kind === 'Note' ? section.match(/\*\*Notes for (S\d+)\*\*/)[1] : null;
      followups.push({ session: id, kind, forSession, item: plain(bullet[1]) });
    }
  }
}
followups.forEach((f, i) => (f.n = i + 1));

// Stories: the backlog table.
const stories = [];
for (const line of read('docs/pm/BACKLOG.md').split('\n')) {
  if (!/^\| [A-Z]+-/.test(line)) continue;
  const [id, story, priority, points, statusCell, rel, sprint] = cells(line);
  const status = statusCell.match(/^(Idea|Ready|In progress|In review|Done|Dropped)/)?.[1] ?? statusCell;
  const note = statusCell.match(/\((.*)\)\s*$/)?.[1] ?? '';
  stories.push({
    id,
    epic: id.split(/[-\s]/)[0],
    story,
    priority,
    points: Number(points),
    status,
    note,
    release: rel,
    sprint,
  });
}

const meta = (input) => [
  { label: 'progress-data.mjs', value: readFileSync(scriptPath, 'utf8'), type: 'code', lang: 'javascript' },
  { label: 'Input', value: input },
  { label: 'Generated', value: new Date().toISOString() },
];

mkdirSync(outDir, { recursive: true });
const write = (name, rows, input) =>
  writeFileSync(join(outDir, name), JSON.stringify({ rows, meta: meta(input) }, null, 1));
write('sessions.json', sessions, 'docs/pm/BUILD-SESSIONS.md');
write('stories.json', stories, 'docs/pm/BACKLOG.md');
write('followups.json', followups, 'docs/pm/BUILD-SESSIONS.md (session log)');
console.log(
  `${sessions.length} sessions (${logEntries.length} done), ${stories.length} stories, ${followups.length} follow-ups -> ${outDir}`,
);
