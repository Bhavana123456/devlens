# Security Policy

DevLens analyses untrusted source code, so security reports are taken seriously.

## Reporting a vulnerability

Please do **not** open a public issue. Use GitHub's private vulnerability reporting:
**Security tab > Report a vulnerability** on this repository.

Include what you found, how to reproduce it, and the affected version or commit. Expect an acknowledgement; a fix timeline depends on severity.

## Scope of particular interest

- Command or argument injection through repository paths, revisions or file names.
- Path traversal outside a selected repository.
- Execution of repository-provided code (scripts, hooks, config) during analysis.
- Leakage of source code or credentials, including to external AI providers.

DevLens is pre-release; there are no supported versions yet.
