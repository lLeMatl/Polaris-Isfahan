# Autonomous Environment, Network & Execution Recovery Protocol

**Mandatory for every teammate and every human/AI agent working in this repository.** Read this before development, research, testing, or execution. The policy is centralized here; repository and tool-specific instruction files link back to it. It requires determined, multi-path problem solving, but never authorizes bypassing security, network, permission, or organizational controls.

## 1. Core rule

When an execution or environment limitation appears—network/sandbox restrictions, DNS/TLS failure, unavailable shell/tool/browser, missing runtime/dependency, inaccessible file, GitHub permission, or port/origin issue—do not stop at the first failure and do not claim impossibility before diagnosis. Identify the exact failure, inspect what is already available, consider safe alternatives, choose the least risky practical path, execute it, and verify the result.

Do not repeat an identical failed command without changing a relevant condition. If there are at least three genuinely viable options, compare at least three; never invent irrelevant options just to reach a count. If fewer are actually viable, list the real ones and explain why.

## 2. Diagnose before creating an environment

1. Capture the exact command, error, exit code, and affected operation; distinguish a tool failure from an application/test failure.
2. Inspect the existing workspace, repository instructions, lockfiles, installed packages, runtimes, binaries, caches, containers/devcontainers, and available approved tools.
3. Check whether a smaller change or an existing supported command resolves the issue before creating another environment or downloading dependencies.
4. State the concrete constraint and any security or permission boundary that applies.

## 3. Build an isolated environment only when needed

Prefer, in order, a compatible environment already present, the repository's documented environment, and then a minimal isolated environment (for example, Python `venv`, Node project dependencies, or an approved container/devcontainer). Inspect versions and resource impact first. Reuse caches where safe. Install only necessary, trusted dependencies from approved registries; inspect repository scripts and external setup code before running them. Do not run arbitrary installers, add unnecessary dependencies, duplicate large runtimes, or place generated artifacts in Git unless the project requires it.

Run the actual project command and relevant tests in the resulting environment. Environment creation alone is not evidence that the task works.

## 4. Browser and UI alternatives

When a browser is unavailable, check for an installed Chromium/Chrome/Firefox and configured executable path (including `CHROMIUM_PATH`), then check repository-supported Playwright/Puppeteer or a permitted headless browser. If browser automation cannot be run, use relevant HTTP, static, unit, or integration checks only when they test the requested behavior; report clearly that visual/browser behavior remains unverified. `curl`/`wget` or API checks are not substitutes for rendering or user interaction.

For this repository's Arena preview, bind preview servers to `0.0.0.0`, permit the documented preview host/origin, and use relative browser-facing URLs. Browser code must not call sandbox `localhost`/`127.0.0.1` to reach another service.

## 5. Network and GitHub recovery

Diagnose network failures safely: use the actual error and permitted diagnostics to distinguish DNS, proxy, firewall/sandbox, TLS, authentication, and destination failures. Use only hosts, endpoints, proxies, and gateways explicitly permitted by the active environment and organization. Official alternate endpoints, local caches, and repository artifacts are options only when approved and relevant.

**Never** evade a sandbox or firewall by using a raw IP, alternate DNS, unapproved proxy/VPN/gateway, tunnel, mirror, credential, or endpoint. Never weaken TLS checks, disclose secrets, or place conversation/workspace data in requests. Respect repository permissions and branch protection. For GitHub operations use `git` and `gh`; do not request or store credentials. If configured GitHub authentication fails, ask the user to reconnect GitHub through the approved product flow.

## 6. File, tool, runtime, and port alternatives

Use files and directories the active environment authorizes. If access is denied, inspect repository-local copies, documented artifacts, and approved APIs; request the precise permission or input needed rather than trying to escape the boundary. If a runtime/tool is absent, check supported equivalents only when they can validate the same behavior. For database or service needs, prefer the repository's existing local/test implementation; substitute a lightweight local service (for example SQLite) only if semantically compatible. Diagnose occupied/unavailable ports and origins; do not expose a service beyond its approved scope.

## 7. Required recovery loop

For every meaningful blocker:

**Diagnose → inspect available capabilities → list/rank real safe options (at least three when three exist) → choose the least risky practical option → execute → test → verify.**

If one option fails, record why and move to the next viable option. Stop only when the goal is achieved or all safe, permitted options are exhausted. Do not bypass a policy to keep going.

## 8. Distinguish limits and ask for specific help

Report whether the limitation is:

- resolvable by configuring/reusing the current environment;
- resolvable with an approved, equivalent tool or artifact; or
- impossible without an external permission, credential reconnection, unavailable resource, or user decision.

In the last case, state exactly what access/action is needed and what work has already been validated. Never imply that a blocked check passed.

## 9. Evidence-based final report

Report only actions actually taken and results actually observed:

- the limitation and its diagnosed cause;
- viable alternatives considered and which were attempted;
- any environment created or reused;
- commands/checks and their real outcomes;
- what is verified and what remains unverified;
- the exact permission or user action still needed, if any.

No fabricated execution, connectivity, browser, test, or completion claims. The objective is to find a practical, safe path—not merely to retry the first tool, and never to evade a legitimate security boundary.
