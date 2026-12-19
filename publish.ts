import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

const root = import.meta.dirname;
const work = await mkdtemp(join(tmpdir(), "perfect-refresh-rate-fps-"));
const site = join(work, "site");
try {
  if ((await $`git status --porcelain`.cwd(root).text()) !== "") {
    throw new Error("commit or discard every change before publishing");
  }
  const head = (await $`git rev-parse HEAD`.cwd(root).text()).trim();
  await $`zig build site --prefix ${site}`.cwd(root);
  await writeFile(join(site, ".nojekyll"), "");
  const git = {
    ...process.env,
    GIT_DIR: join(root, ".git"),
    GIT_WORK_TREE: site,
    GIT_INDEX_FILE: join(work, "index"),
  };
  await $`git add --all`.env(git);
  const tree = (await $`git write-tree`.env(git).text()).trim();
  const commit = (
    await $`git commit-tree ${tree} -m ${`Site built from ${head}`}`
      .env(git)
      .text()
  ).trim();
  await $`git push --force origin ${commit}:refs/heads/gh-pages`.cwd(root);
  console.log(`published ${head} as ${commit}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
