---
name: verification
description: Verify changes in stages and compare the final result with explicit acceptance criteria.
---
# Verification

1. Check the diff and ensure only intended files changed; inspect generated/build artifacts.
2. Run syntax/type/lint checks available for touched components.
3. Run focused tests, then the project test suite/build when scope warrants.
4. Review dependency/security implications; inspect lockfile changes and avoid unnecessary packages.
5. Independently inspect the final diff and evidence; tests must not be self-reported as passing unless observed.
6. Map every acceptance criterion to a test/output or mark it blocked/unverified. Report missing browser, model telemetry, or API capability honestly.
7. Owner merge requires all GitHub checks finished successfully; never bypass protection. Other contributors merge manually according to `AGENTS.md`.
