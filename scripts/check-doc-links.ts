/**
 * Verifies every relative markdown link in a tracked `.md` file points at a tracked path.
 * Reads content from the git index so pre-commit and fresh CI checkouts get the same verdict.
 */
import { execFile as execFileCallback, execFileSync } from 'node:child_process';
import { dirname, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

const MARKDOWN_LINK = /\[[^\]]*\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))+)/g;
const FENCED_CODE_BLOCK = /^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1/gm;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const INLINE_CODE = /(`+)[^`\n]*\1/g;
const UNCHECKED_DIRS = ['/archive/', '/.claude/', '/.agents/', '/.impeccable/'];

const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();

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
  const markdownFiles = git('ls-files', '-z', '*.md')
    .split('\0')
    .filter(Boolean)
    .filter(file => !UNCHECKED_DIRS.some(dir => `/${file}`.includes(dir)));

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
