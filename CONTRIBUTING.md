# Contribution Guide

Thanks for helping improve the Writing Workbench. Please confirm the version first:**v8 of PR The goal is v8;v6 of PR The goal is master**.Fork displayed by default master Doesn't mean it should be developed from there v8.

## local development

Create a topic branch from a public branch, e.g. `git switch -c fix/install-help origin/v8`. Use Node 24.22.3,pnpm 11.27.1, press [Development Notes](docs/development.md) Install dependencies and run checks. No in-house development tools or private data are required.

A model key is not required for general inspection. Use the synthetic repository for testing and screenshots; do not submit your own API key, start token, full conversations or private novels.

## Issue

- Bug: Accurate installation package version,Node/DSH/OS, installation method, minimum recurrence, expected and actual, desensitization log; model-related questions are filled in separately provider/model.
- Feature Suggestions: Describe the writing scenario, problems encountered, and desired results. For larger process or format changes, discuss the plan first.
- Documentation: Gives the documentation path and failure steps. Ordinary use communication access [Discussions](https://github.com/netesy/writer/discussions).
- Security question button [security policy](SECURITY.md) Report privately.

## Pull Request

one PR Solve an explainable problem. Small document correction does not need to be opened first Issue. For title `fix(scope): ...`,`feat(scope): ...`,`docs: ...` or `chore: ...`, English instructions are available.

The main text clearly states the problem, final action, and connections. Issue, actual operation checks, and compatibility/Data impact. Don't paste AI dialogue; use AI Assistance also requires committers to understand and verify the code.

- Behavioral fixes come with valuable regression testing;UI A screenshot of the synthesis data is attached for the change.
- Skills/The prompt words belong to the running code and describe the process and model call impact.
- Modify the book warehouse format, finalization channel, permissions, dependent licenses or CI When doing so, explain the fallback boundary and the focus of the review.
- Rely on the change commit lock file; the public source code should be kept in the new directory and built independently, and cannot rely on personal paths.
- Users can perceive changes CHANGELOG of Unreleased; Only document corrections do not need to be made every time bump package version.

CI Passed, discussed and resolved, and merged after review by the maintainer, usually using squash merge;Retain original author and valid co-author signatures. The single maintainer's own changes also pass PR Keep records and do not force approval from a non-existent second maintainer.

All contributions are based on this project GPL-3.0-only receive. Please confirm that you have the right to submit the content and retain necessary copyright and third-party permission statements; this project does not require additional signatures CLA. See the rules of getting along [code of conduct](CODE_OF_CONDUCT.md).

## Merge and publish

Public mainline and distribution tag Don’t force it or rewrite it.Bug Fixes can be merged first and the fix version noted in the release notes later; merging does not automatically mean it has been released. For the precise release process, see [Release Maintenance Notes](docs/maintenance/releasing.md).
