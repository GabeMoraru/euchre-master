// How CI (.github/workflows/ci.yml) splits the test files over its runners, which run side by side: each group gets a
// runner. The two tap crawlers (taps.js, motion.js) are the slowest files, so each has a runner of its own and crawls
// with CRAWL_PAGES pages at once; the rest share one. Keep the groups' CI times even (node --test prints each file's
// time) when adding a file or one gets slower.
// node test/support/groups.js 2/3   prints group 2's files, checking CI runs 3 groups
// node test/support/groups.js quick prints every file but the crawlers (npm run test:quick)
// A test file in no group, in two, or listed but gone fails every CI test job: a new file can't be skipped.
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** the slow crawlers: left out of `npm run test:quick` */
export const CRAWLERS = ['test/taps.js', 'test/motion.js'];
export const GROUPS = [['test/taps.js'], ['test/motion.js'], ['test/mobile.js', 'test/strategy.js', 'test/model.js']];

const testDir = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(testDir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => 'test/' + name);
const listed = GROUPS.flat();
const problems = [
  ...files.filter((f) => !listed.includes(f)).map((f) => `${f} is in no CI group`),
  ...listed.filter((f) => !files.includes(f)).map((f) => `${f} is listed but does not exist`),
  ...listed.filter((f, i) => listed.indexOf(f) !== i).map((f) => `${f} is listed twice`),
];
if (problems.length) throw new Error('test/support/groups.js: ' + problems.join('; '));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [which = ''] = process.argv.slice(2);
  const [, group, of] = which.match(/^(\d+)\/(\d+)$/) ?? [];
  if (which === 'quick') console.log(listed.filter((f) => !CRAWLERS.includes(f)).join(' '));
  else if (group && Number(of) === GROUPS.length && GROUPS[group - 1]) console.log(GROUPS[group - 1].join(' '));
  else
    throw new Error(
      `usage: node test/support/groups.js <group>/${GROUPS.length} | quick (CI's matrix must list every group)`,
    );
}
