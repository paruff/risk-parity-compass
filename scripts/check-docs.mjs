// Checks the current docs: links resolve, and each change folder has its stages accepted in order.
// Run with `npm run docs:check`. History in docs/superpowers/ is not checked.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGES = ['intent.md', 'spec.md', 'plan.md'];
const FOLDER_NAME = /^\d+-[a-z0-9]+(-[a-z0-9]+)*$/;
const isAccepted = text => /^\*\*Status:\*\* Accepted\s*$/m.test(text);
const isPlaceholder = target => /[<*…]/.test(target);

export function findBrokenLinks(docs, exists) {
  const broken = [];
  for (const [file, text] of Object.entries(docs)) {
    const check = (target, repoPath) => {
      if (!exists(repoPath)) broken.push({ file, target });
    };
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)[^)]*\)/g)) {
      if (/^([a-z][a-z+.-]*:|#)/i.test(target) || isPlaceholder(target)) continue;
      const path = decodeURIComponent(target.split('#')[0]);
      check(target, posix.normalize(posix.join(posix.dirname(file), path)));
    }
    for (const [, target] of text.matchAll(/`(docs\/[^`\s]*)`/g)) {
      if (!isPlaceholder(target)) check(target, target);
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
        problems.push(`${dir}/${stage}: needs an accepted ${before} first`);
      }
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' })
    .split('\0')
    .filter(path => path && !path.startsWith('docs/superpowers/') && existsSync(path));
  const docs = Object.fromEntries(paths.map(path => [path, readFileSync(path, 'utf8')]));
  const problems = [
    ...findBrokenLinks(docs, existsSync).map(b => `${b.file}: ${b.target} does not exist`),
    ...findStageProblems(docs),
  ];
  problems.forEach(problem => console.error(problem));
  if (problems.length > 0) process.exit(1);
  console.log(`Checked ${paths.length} docs.`);
}
