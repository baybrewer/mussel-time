// Publishes the last commit to Cloudflare Pages: node scripts/publish.mjs
//
// The stylesheet and scripts go out under a folder named for the commit. The
// custom domain tells browsers to reuse saved copies of those files for hours
// without asking, so a returning visitor once got a new page with an old
// stylesheet and old scripts. A new address for every version cannot be stale.
import { execFileSync, execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PAGES_PROJECT = 'mussel-time';
const ASSET_REFERENCES = [
  { from: 'href="styles.css"', to: (folder) => `href="${folder}/styles.css"` },
  { from: "'./src/ui/app.js'", to: (folder) => `'./${folder}/src/ui/app.js'` },
];

export function withVersionedAssets(pageHtml, versionFolder) {
  return ASSET_REFERENCES.reduce((html, reference) => {
    if (html.split(reference.from).length !== 2) {
      throw new Error(`Expected index.html to contain ${reference.from} exactly once.`);
    }
    return html.replace(reference.from, reference.to(versionFolder));
  }, pageHtml);
}

function publish() {
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const versionFolder = `v/${commit}`;
  const stageDir = mkdtempSync(join(tmpdir(), 'mussel-publish-'));

  // From the commit, not the working tree, so what is live is always something in history.
  execSync(`git archive ${commit} index.html styles.css src | tar -x -C "${stageDir}"`);
  mkdirSync(join(stageDir, versionFolder), { recursive: true });
  renameSync(join(stageDir, 'styles.css'), join(stageDir, versionFolder, 'styles.css'));
  renameSync(join(stageDir, 'src'), join(stageDir, versionFolder, 'src'));
  const pagePath = join(stageDir, 'index.html');
  writeFileSync(pagePath, withVersionedAssets(readFileSync(pagePath, 'utf8'), versionFolder));

  execFileSync(
    'wrangler',
    ['pages', 'deploy', stageDir, '--project-name', PAGES_PROJECT, '--branch', 'main', '--commit-dirty=true'],
    { stdio: 'inherit' },
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) publish();
