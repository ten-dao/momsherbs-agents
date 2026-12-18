// Provenance check: fails when a tracked file or a commit message contains a banned term.
// The term list is stored base64-encoded so this file does not match itself.
// Skipped: font licences (they must ship with the fonts), lockfiles and binary files.
// Usage: node scripts/check-provenance.mjs
// CI checks out the full history (fetch-depth: 0) so every pushed commit is covered.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TERMS = [
  'Y2xhdWRl',
  'YW50aHJvcGlj',
  'Y2hhdGdwdA==',
  'b3BlbmFp',
  'Y29waWxvdA==',
  'Z2VuZXJhdGVkIGJ5',
  'Z2VuZXJhdGVkIHdpdGg=',
  'YWktZ2VuZXJhdGVk',
  'Y28tYXV0aG9yZWQtYnk=',
  'aW5zcGlyZWQgYnk=',
  'YWRhcHRlZCBmcm9t',
  'Y291cnRlc3kgb2Y=',
  // Studios and sites used as design references.
  'bHVzaW9u',
  'Y29zbWlj',
  'bWVudGFsZWRnZQ==',
  'ZG9vbXNjYWxpc2U=',
  'bmFzYXRlYW13',
  'Y29udGludWFuY2U=',
  'dW5sZWFzaGluZ2Jlc3Q=',
  'bm9vbW8=',
  'c2lsZW5jaW8=',
  'bmV0d29yay1oZXJvLWtpdA==',
  'cGFydGljbGVzLmpz',
  'YnJpdHRhbnljaGlhbmc=',
  'bGVlcm9i',
  'cGFjby5tZQ==',
].map((t) => Buffer.from(t, 'base64').toString('utf8'));
const SKIP = [/^fonts\/licenses\//, /(^|\/)package-lock\.json$/, /(^|\/)LICEN[CS]E(\.\w+)?$/i];

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// A term matches only as a whole word (letters on neither side), so a name is still caught in a web address
// but not inside a longer ordinary word.
const PATTERNS = TERMS.map((t) => [t, new RegExp('(^|[^a-z])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])')]);
const find = (text) => { const low = text.toLowerCase(); return PATTERNS.filter(([, re]) => re.test(low)).map(([t]) => t); };
const problems = [];

for (const file of git('ls-files', '-z').split('\0').filter(Boolean)) {
  if (SKIP.some((re) => re.test(file))) continue;
  let buf;
  try {
    buf = readFileSync(file);
  } catch {
    continue;
  }
  if (buf.includes(0)) continue; // binary
  buf
    .toString('utf8')
    .split('\n')
    .forEach((line, i) => {
      const hit = find(line);
      if (hit.length) problems.push(`${file}:${i + 1}: "${hit.join('", "')}"`);
    });
}

const SEP = '\x1e';
for (const entry of git('log', `--format=%h%x1f%an <%ae>%x1f%cn <%ce>%x1f%B${SEP}`).split(SEP)) {
  const [sha, author, committer, body] = entry.trim().split('\x1f');
  if (!sha) continue;
  const hit = find([author, committer, body].join('\n'));
  if (hit.length) problems.push(`commit ${sha}: "${hit.join('", "')}"`);
}

if (problems.length) {
  console.error(`Provenance check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Provenance check passed.');
