// Checks the current docs: links resolve, and each change folder has its stages accepted in order.
// Run with `npm run docs:check`. History in docs/superpowers/ is not checked.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGES = ['intent.md', 'spec.md', 'plan.md'];
const FOLDER_NAME = /^\d+-[a-z0-9]+(-[a-z0-9]+)*$/;
const ACCEPTED = '**Status:** Accepted';
const withoutFences = text => text.replace(/^\s*(```|~~~)[^]*?^\s*\1.*$/gm, '');
const isAccepted = text => /^\*\*Status:\*\* Accepted\s*$/m.test(withoutFences(text));
// Inline links (allowing <spaced paths> and one level of brackets), reference definitions, HTML.
const LINKS = [
  /\]\((<[^<>\n]+>|(?:[^()\s]|\([^()\s]*\))+)[^)]*\)/g,
  /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(<[^<>\n]+>|\S+)/gm,
  /<(?:a|img)\s[^>]*?(?<=\s)(?:href|src)=["']([^"']+)["']/gi,
];
const isPlaceholder = target => /[<*…]/.test(target);

const isChangeRecord = file => /^docs\/changes\/(?!_template\/)[^/]+\/./.test(file);

function decode(target) {
  try {
    return decodeURIComponent(target);
  } catch {
    return target; // malformed escape: look it up as written, so it is reported as missing
  }
}

// Looks up files and their folders by exact case, so macOS and CI agree.
export function pathLookup(files) {
  const known = new Set(['.']);
  for (const file of files) {
    for (let path = file; path !== '.'; path = posix.dirname(path)) known.add(path);
  }
  return path => known.has(path.replace(/\/$/, ''));
}

export function findBrokenLinks(docs, exists) {
  const broken = [];
  for (const [file, source] of Object.entries(docs)) {
    const text = withoutFences(source);
    const check = (target, repoPath) => {
      if (!exists(repoPath)) broken.push({ file, target });
    };
    const prose = text.replace(/`[^`\n]*`/g, '');
    for (const [, written] of LINKS.flatMap(pattern => [...prose.matchAll(pattern)])) {
      const target = written.replace(/^<(.*)>$/, '$1');
      if (/^([a-z][a-z+.-]*:|#|\/\/)/i.test(target) || isPlaceholder(target)) continue;
      const path = decode(target.split(/[?#]/)[0]);
      // A leading slash means the repository root, as on GitHub.
      const from = path.startsWith('/') ? '.' : posix.dirname(file);
      check(target, posix.normalize(posix.join(from, path)));
    }
    // A change's plan may name docs it creates or deletes, and it stays as a record.
    if (isChangeRecord(file)) continue;
    for (const [, target] of text.matchAll(/`(docs\/[^`\n]*)`/g)) {
      const path = target.replace(/(#.*|:\d+(-\d+)?)$/, '');
      // With a space it is only a path if it ends like a file; otherwise it is a command or prose.
      if (/\s/.test(path) && !/\.[a-z]+$/i.test(path)) continue;
      if (!isPlaceholder(path)) check(target, path);
    }
  }
  return broken;
}

export function findStageProblems(files) {
  const folders = new Set(
    Object.keys(files)
      .map(path => path.match(/^docs\/changes\/([^/]+)\/./)?.[1])
      .filter(name => name && name !== '_template')
  );
  const problems = [];
  for (const name of folders) {
    const dir = `docs/changes/${name}`;
    if (!FOLDER_NAME.test(name)) {
      problems.push(`${dir}: name the folder <issue>-<short-name>, such as 69-derive-balances`);
    }
    for (const [i, stage] of STAGES.entries()) {
      const before = STAGES[i - 1];
      if (before && `${dir}/${stage}` in files && !isAccepted(files[`${dir}/${before}`] ?? '')) {
        problems.push(
          `${dir}/${stage}: needs an accepted ${before} first ` +
            `(its status line must be exactly "${ACCEPTED}")`
        );
      }
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Includes new files that are not committed yet, so a local pass matches CI.
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const files = execFileSync('git', args, { encoding: 'utf8' })
    .split('\0')
    .filter(path => path && existsSync(path));
  const paths = files.filter(path => path.endsWith('.md') && !path.startsWith('docs/superpowers/'));
  const docs = Object.fromEntries(paths.map(path => [path, readFileSync(path, 'utf8')]));
  const problems = [
    ...findBrokenLinks(docs, pathLookup(files)).map(b => `${b.file}: ${b.target} does not exist`),
    ...findStageProblems(docs),
  ];
  problems.forEach(problem => console.error(problem));
  if (problems.length > 0) process.exit(1);
  console.log(`Checked ${paths.length} docs.`);
}
