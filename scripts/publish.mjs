// Copies only the distribution manifest into an independent clone when run from a source ZIP.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  lstatSync,
} from "node:fs";
import { resolve, dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
const root = process.cwd(),
  state = join(process.env.LOCALAPPDATA || process.env.HOME, "CineOS-Publish");
const config = join(state, "repo.json");
mkdirSync(state, { recursive: true });
const saved = existsSync(config) ? JSON.parse(readFileSync(config)) : {};
const input = createInterface({ input: stdin, output: stdout });
let cwd = root;
const git = (...args) =>
  execFileSync(
    "git",
    ["-c", "credential.helper=", "-c", "credential.helper=manager", ...args],
    { cwd, encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] },
  ).trim();
try {
  git("credential-manager", "--version");
  const existing = existsSync(join(root, ".git"));
  const origin =
    existing && git("remote").split("\n").includes("origin")
      ? git("config", "--get", "remote.origin.url")
      : "";
  if (
    origin &&
    !/^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(origin)
  )
    throw Error("Use an HTTPS GitHub origin without credentials.");
  const name =
    (origin || "")
      .replace(/^https:\/\/github.com\//, "")
      .replace(/\.git$/, "") ||
    saved.repo ||
    "GamingCat9439/CineOS";
  const repo =
    (
      await input.question("GitHub owner/repository [" + name + "] > ")
    ).trim() || name;
  if (
    !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repo) ||
    repo.endsWith("/..") ||
    repo.endsWith("/.")
  )
    throw Error("Use owner/repository.");
  const url = "https://github.com/" + repo + ".git";
  if (origin && origin.replace(/\.git$/, "") !== url.slice(0, -4))
    throw Error("Existing origin differs. Review it in Git.");
  const checkout = join(state, repo.replace("/", "_"));
  if (!existing) {
    if (!existsSync(checkout)) git("clone", url, checkout);
    cwd = checkout;
    if (git("config", "--get", "remote.origin.url") !== url)
      throw Error("Unexpected origin.");
    if (git("status", "--porcelain"))
      throw Error("Review pending changes in " + checkout);
  } else if (!origin) git("remote", "add", "origin", url);
  if (git("diff", "--cached", "--name-only"))
    throw Error("Commit or unstage existing work first.");
  git("fetch", "origin");
  const branch = git("branch", "--show-current");
  if (!branch) throw Error("Check out a branch before publishing.");
  const remote = git(
    "ls-remote",
    "--heads",
    "origin",
    "refs/heads/" + branch,
  ).split(/\s/)[0];
  const head = remote ? git("rev-parse", "HEAD") : "";
  if (
    remote &&
    ((!existing && saved.repo !== repo) || (!existing && saved.head !== remote))
  )
    throw Error(
      "Remote history needs review. Clone the repository and merge the source there.",
    );
  if (remote) git("merge-base", "--is-ancestor", remote, head);
  const files = JSON.parse(readFileSync(join(root, "scripts/files.json")));
  for (const file of files) {
    if (
      !/^[a-zA-Z0-9_./-]+$/.test(file) ||
      file.includes("..") ||
      file.startsWith("/") ||
      file.startsWith(".git/")
    )
      throw Error("Invalid manifest");
    const source = resolve(root, file),
      destination = resolve(cwd, file);
    if (!lstatSync(source).isFile()) throw Error("Expected file " + file);
    if (!existing) {
      let check = destination;
      while (check !== cwd) {
        if (existsSync(check) && lstatSync(check).isSymbolicLink())
          throw Error("Unexpected link in checkout");
        check = dirname(check);
      }
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(source, destination);
    }
  }
  git("add", "--", ...files);
  console.log(git("diff", "--cached", "--stat"));
  const version = JSON.parse(readFileSync(join(root, "package.json"))).version;
  if (git("diff", "--cached", "--name-only"))
    git(
      "commit",
      "-m",
      "CineOS v" + version + " • " + new Date().toISOString().slice(0, 10),
    );
  git("push", "-u", "origin", "HEAD:refs/heads/" + branch);
  writeFileSync(
    config,
    JSON.stringify({ repo, head: git("rev-parse", "HEAD") }),
  );
  console.log("Published to " + url);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  input.close();
}
