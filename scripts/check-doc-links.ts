/**
 * Verifies every relative markdown link in a tracked `.md` file under this project (the parent of
 * `scripts/`) points at a tracked path. Reads content from the git index so pre-commit and fresh
 * CI checkouts get the same verdict, whether the project is a repository of its own or a
 * directory inside a larger one.
 */
import { execFile as execFileCallback, execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

const MARKDOWN_LINK = /\[[^\]]*\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))+)/g;
const FENCED_CODE_BLOCK = /^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1/gm;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const INLINE_CODE = /(`+)[^`\n]*\1/g;
// Archived notes, and tool state kept in dot-directories, may point at files that are gone.
const isUnchecked = (file: string): boolean =>
  file
    .split('/')
    .some((segment, index, all) =>
      index < all.length - 1 ? segment === 'archive' || segment.startsWith('.') : false,
    );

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

const git = (...args: string[]): string =>
  execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

const blank = (match: string): string => '\n'.repeat(match.split('\n').length - 1);

const extractLinks = (markdown: string): { line: number; target: string }[] =>
  markdown
    .replace(FENCED_CODE_BLOCK, blank)
    .replace(HTML_COMMENT, blank)
    .split('\n')
    .flatMap((rawLine, index) => {
      const line = rawLine.replace(INLINE_CODE, '');
      return [...line.matchAll(MARKDOWN_LINK)].flatMap(([, captured]) => {
        if (captured === undefined) return [];
        const target = captured.startsWith('<') ? captured.slice(1, -1) : captured;
        const isRelative =
          target !== '' &&
          !/^[a-z][a-z\d+\-.]*:/i.test(target) &&
          !target.startsWith('#') &&
          !target.startsWith('/');
        return isRelative ? [{ line: index + 1, target }] : [];
      });
    });

const resolveTarget = (fromFile: string, target: string): string => {
  const [withoutFragment = ''] = target.split(/[#?]/);
  const decoded = (() => {
    try {
      return decodeURIComponent(withoutFragment);
    } catch {
      return withoutFragment;
    }
  })();
  return relative(REPO_ROOT, resolve(REPO_ROOT, dirname(fromFile), decoded)) || '.';
};

const trackedPaths = (): ReadonlySet<string> => {
  const paths = new Set<string>(['.']);
  for (const file of git('ls-files', '-z').split('\0').filter(Boolean)) {
    paths.add(file);
    for (let dir = dirname(file); dir !== '.' && !paths.has(dir); dir = dirname(dir)) {
      paths.add(dir);
    }
  }
  return paths;
};

const readFromIndex = async (file: string): Promise<string> => {
  const { stdout } = await execFile('git', ['show', `:${file}`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
};

if (import.meta.main) {
  const markdownFiles = git('ls-files', '-z', '--', `${PROJECT_PATH}/*.md`)
    .split('\0')
    .filter(Boolean)
    .filter(file => !isUnchecked(file));

  const tracked = trackedPaths();
  const links = (
    await Promise.all(
      markdownFiles.map(async file =>
        extractLinks(await readFromIndex(file)).map(link => ({ file, ...link })),
      ),
    )
  ).flat();
  const broken = links.filter(({ file, target }) => !tracked.has(resolveTarget(file, target)));

  if (broken.length > 0) {
    for (const { file, line, target } of broken) {
      console.error(`${file}:${line}  ->  ${target}`);
    }
    console.error(`\n${broken.length} broken doc link(s).`);
    process.exit(1);
  }

  console.log(`Doc links OK (${markdownFiles.length} files, ${links.length} links).`);
}
