/**
 * Keeps the web app's entry free of static imports so the conditional Temporal polyfill runs
 * before any application module evaluates (Safari lacks native Temporal).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const POLYFILL = 'temporal-polyfill/global';
const FROM_CLAUSE = /^(?:import|export)\s+([^'";]+?)\s*from\s*'([^']+)'/gm;
const SIDE_EFFECT = /^import\s*'([^']+)'/gm;

// This project's root (the parent of `scripts/`), whether it is a repository of its own or a
// directory inside a larger one. Git runs from the repository root with a pathspec for the project:
// a git hook exports GIT_DIR, under which git would take any other working directory for the root.
const PROJECT_ROOT = realpathSync(resolve(import.meta.dirname, '..'));
const { GIT_DIR: _gitDir, GIT_WORK_TREE: _gitWorkTree, ...discoveryEnv } = process.env;
const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: PROJECT_ROOT,
  env: discoveryEnv,
  encoding: 'utf8',
}).trim();
const PROJECT_PATH = relative(REPO_ROOT, PROJECT_ROOT) || '.';

const blank = (match: string): string => '\n'.repeat(match.split('\n').length - 1);

const isTypeOnly = (clause: string): boolean => {
  if (/^type\s+[\w{*]/.test(clause)) return true;
  const named = /^\{([\s\S]*)\}$/.exec(clause)?.[1];
  if (named === undefined) return false;
  const specifiers = named.split(',').filter(specifier => specifier.trim() !== '');
  return specifiers.length > 0 && specifiers.every(specifier => /^type\s/.test(specifier.trim()));
};

const staticImportsOf = (source: string): { line: number; spec: string }[] => {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/\/\/.*$/gm, '');
  const lineAt = (index: number): number => code.slice(0, index).split('\n').length;

  const fromClauses = [...code.matchAll(FROM_CLAUSE)]
    .filter(match => !isTypeOnly(match[1] ?? ''))
    .map(match => ({ line: lineAt(match.index), spec: match[2] ?? '' }));
  const sideEffects = [...code.matchAll(SIDE_EFFECT)].map(match => ({
    line: lineAt(match.index),
    spec: match[1] ?? '',
  }));

  return [...fromClauses, ...sideEffects].toSorted((a, b) => a.line - b.line);
};

if (import.meta.main) {
  const read = (file: string): string => readFileSync(resolve(REPO_ROOT, file), 'utf8');
  const entries = execFileSync('git', ['ls-files', '-z', '--', `${PROJECT_PATH}/*/src/main.tsx`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
    .filter(file => read(file).includes(POLYFILL));

  const violations = entries.flatMap(file =>
    staticImportsOf(read(file)).map(({ line, spec }) => ({ file, line, spec })),
  );

  if (violations.length > 0) {
    for (const { file, line, spec } of violations) {
      console.error(`${file}:${line}  static import '${spec}' before Temporal polyfill`);
    }
    process.exit(1);
  }

  console.log(`Web entries OK (${entries.length} checked).`);
}
