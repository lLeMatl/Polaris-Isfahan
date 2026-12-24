#!/usr/bin/env node
// Isolated, persistent workspace for external repositories and agent skills.
// Repositories remain outside this app repo and can be executed from their own
// directories. Installing a repository is opt-in because package installers run
// code from that repository.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = process.env.ISFAHAN_WORKBENCH || path.join(os.homedir(), ".isfahan-agent-workbench");
const REPOS = path.join(HOME, "repos");
const SKILLS = path.join(HOME, "skills");

function fail(message) {
  console.error(`Workbench error: ${message}`);
  process.exit(1);
}

function run(command, args, cwd, env = process.env) {
  console.log(`\n$ ${command} ${args.join(" ")}  (in ${cwd})`);
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${command} exited with status ${result.status ?? "unknown"}`);
}

function repoNameFromUrl(raw) {
  let pathname;
  if (raw.startsWith("git@")) {
    const match = raw.match(/^git@[^:]+:(.+)$/);
    if (!match) fail("provide a valid SSH Git URL");
    pathname = match[1];
  } else {
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      fail("provide a valid https:// or ssh Git URL");
    }
    if (!["https:", "ssh:"].includes(parsed.protocol)) fail("only HTTPS or SSH Git repositories are accepted");
    pathname = parsed.pathname;
  }
  const name = path.posix.basename(pathname).replace(/\.git$/i, "");
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === "." || name === "..") {
    fail(`unsafe/invalid repository name derived from URL: ${name}`);
  }
  return name;
}

function safeRepoDir(name) {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === "." || name === "..") {
    fail("invalid repository name");
  }
  return path.join(REPOS, name);
}

function registerSkills(repoName, repoDir) {
  for (const skillFile of enumerateSkills(repoDir)) {
    const skillDir = path.dirname(skillFile);
    const skillName = path.basename(skillDir) === path.basename(repoDir)
      ? repoName
      : `${repoName}--${path.basename(skillDir)}`;
    const link = path.join(SKILLS, skillName);
    if (fs.existsSync(link)) {
      console.log(`Skill link already exists; leaving unchanged: ${link}`);
      continue;
    }
    fs.symlinkSync(skillDir, link, "dir");
    console.log(`Registered skill: ${link} → ${skillDir}`);
  }
}

function enumerateSkills(dir, prefix = "", depth = 0) {
  if (depth > 6 || !fs.existsSync(dir)) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    if ([".git", "node_modules", ".venv", "dist", "build"].includes(entry.name)) continue;
    const rel = path.join(prefix, entry.name);
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...enumerateSkills(abs, rel, depth + 1));
    else if (entry.name.toLowerCase() === "skill.md") found.push(abs);
  }
  return found;
}

function listRepos() {
  fs.mkdirSync(REPOS, { recursive: true });
  const entries = fs.readdirSync(REPOS, { withFileTypes: true }).filter((e) => e.isDirectory());
  if (!entries.length) console.log(`No repositories installed yet. Workbench: ${HOME}`);
  for (const entry of entries) {
    const dir = path.join(REPOS, entry.name);
    const skills = enumerateSkills(dir);
    console.log(`\n${entry.name}\n  path: ${dir}\n  skill files: ${skills.length ? skills.join(", ") : "none detected"}`);
  }
}

function installRepo(dir) {
  const ran = [];
  const has = (name) => fs.existsSync(path.join(dir, name));
  if (has("package.json")) {
    if (has("pnpm-lock.yaml")) run("corepack", ["pnpm", "install", "--frozen-lockfile"], dir);
    else if (has("yarn.lock")) run("corepack", ["yarn", "install", "--immutable"], dir);
    else if (has("package-lock.json") || has("npm-shrinkwrap.json")) run("npm", ["ci"], dir);
    else run("npm", ["install"], dir);
    ran.push("Node dependencies");
  }

  if (has("pyproject.toml") || has("requirements.txt")) {
    const venv = path.join(dir, ".venv");
    run("python3", ["-m", "venv", venv], dir);
    const pip = path.join(venv, "bin", "python");
    if (has("pyproject.toml")) run(pip, ["-m", "pip", "install", "-e", "."], dir);
    else run(pip, ["-m", "pip", "install", "-r", "requirements.txt"], dir);
    ran.push("Python dependencies (.venv)");
  }
  if (has("go.mod")) {
    run("go", ["mod", "download"], dir);
    run("go", ["build", "./..."], dir);
    ran.push("Go modules/build");
  }
  if (has("Cargo.toml")) {
    run("cargo", ["build", "--workspace"], dir);
    ran.push("Rust workspace/build");
  }
  if (has("pom.xml")) {
    run("mvn", ["-B", "verify"], dir);
    ran.push("Java/Maven dependencies + build + tests");
  } else if (has("gradlew")) {
    run("chmod", ["+x", "./gradlew"], dir);
    run("./gradlew", ["build"], dir);
    ran.push("Java/Gradle dependencies + build + tests");
  } else if (has("build.gradle") || has("build.gradle.kts")) {
    run("gradle", ["build"], dir);
    ran.push("Java/Gradle dependencies + build + tests");
  }
  if (has("docker-compose.yml") || has("docker-compose.yaml") || has("compose.yml") || has("compose.yaml")) {
    run("docker", ["compose", "build"], dir);
    ran.push("Docker Compose images (built only; services not started)");
  } else if (has("Dockerfile")) {
    const image = `isfahan-workbench-${path.basename(dir).toLowerCase().replace(/[^a-z0-9_.-]/g, "-")}:local`;
    run("docker", ["build", "--tag", image, "."], dir);
    ran.push(`Docker image ${image}`);
  }
  if (!ran.length) console.log("No supported dependency manifest detected; skill/documentation repositories are already ready to inspect and use from their path.");
  else console.log(`\nInstalled: ${ran.join(", ")}`);
}

function inspect(dir) {
  if (!fs.existsSync(dir)) fail(`repository not found: ${dir}`);
  const manifests = ["package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "Dockerfile", "compose.yaml", "docker-compose.yml"]
    .filter((file) => fs.existsSync(path.join(dir, file)));
  const skills = enumerateSkills(dir);
  console.log(`Repository path: ${dir}`);
  console.log(`Detected manifests: ${manifests.length ? manifests.join(", ") : "none"}`);
  console.log(`Skill files: ${skills.length ? skills.join("\n  ") : "none found (check repository instructions/README manually)"}`);
  const links = skills.map((file) => {
    const skillDir = path.dirname(file);
    const skillName = path.basename(skillDir) === path.basename(dir) ? path.basename(dir) : `${path.basename(dir)}--${path.basename(skillDir)}`;
    return path.join(SKILLS, skillName);
  });
  if (links.length) console.log(`Registered/discoverable skill paths:\n  ${links.join("\n  ")}`);
  console.log("\nRun tools in this actual checkout with:");
  console.log(`  npm run toolbox -- run ${path.basename(dir)} -- <command> [args...]`);
}

const [command, ...args] = process.argv.slice(2);
fs.mkdirSync(REPOS, { recursive: true });
fs.mkdirSync(SKILLS, { recursive: true });

if (command === "path") {
  console.log(HOME);
} else if (command === "list") {
  listRepos();
} else if (command === "add") {
  const url = args.find((arg) => !arg.startsWith("--"));
  if (!url) fail('usage: npm run toolbox -- add <git-url> [--install]');
  const name = repoNameFromUrl(url);
  const dest = path.join(REPOS, name);
  if (fs.existsSync(dest)) fail(`${dest} already exists; use inspect/list or remove it manually after review`);
  run("git", ["clone", "--", url, dest], ROOT);
  registerSkills(name, dest);
  if (args.includes("--install")) installRepo(dest);
  else console.log("Cloned outside the project repository. Inspect it first; rerun with --install only for sources you trust.");
  inspect(dest);
} else if (command === "inspect") {
  const name = args[0];
  if (!name) fail("usage: npm run toolbox -- inspect <repo-name>");
  inspect(safeRepoDir(name));
} else if (command === "run") {
  const sep = args.indexOf("--");
  if (sep < 1 || sep === args.length - 1) fail("usage: npm run toolbox -- run <repo-name> -- <command> [args...]");
  const name = args[0];
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || name === "." || name === "..") fail("invalid repository name");
  const dir = safeRepoDir(name);
  if (!fs.existsSync(dir)) fail(`repository not found: ${dir}`);
  const [executable, ...commandArgs] = args.slice(sep + 1);
  run(executable, commandArgs, dir);
} else if (command === "help" || command === "--help" || !command) {
  console.log(`Isfahan Agent Workbench — external repos are kept outside this git repository.\n\nWorkbench: ${HOME}\n\nCommands:\n  npm run toolbox -- add <git-url> [--install]  clone; optionally install supported dependencies\n  npm run toolbox -- list                      list installed repos/skill files\n  npm run toolbox -- inspect <repo-name>       inspect manifests and skills\n  npm run toolbox -- run <repo-name> -- <cmd>  execute a real command in that checkout\n  npm run toolbox -- path                      print external workspace location\n\nInstallers execute code from a repository. Use --install only for sources you trust.`);
} else {
  fail(`unknown command: ${command}; run npm run toolbox -- help`);
}
