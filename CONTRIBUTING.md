# Contributing to Elsewise

For setup problems, check the [hardware requirements](README.md#what-you-need) first. Search existing issues before opening a bug, model compatibility report or feature request. For anything sensitive, follow [SECURITY.md](SECURITY.md).

## Run the checks

Use Node.js 24.12 or later and npm. From the repository root on Linux, run

```sh
npm ci
npm run test:all
CHROMIUM=/usr/bin/chromium npm run test:ui
```

Set CHROMIUM to the actual Chrome or Chromium executable. The UI tests use simulated responses and do not require a GPU.

To check the actual desktop bridge, first run `npm run build` then `ELECTRON=/path/to/electron node tests/electron.mjs` on Linux. For optional integration tests set BASALT_TEST_ROOT to an unpacked Linux x64 Basalt 0.11.0 release with its uv environment, and BASALT_ARCHIVES to a folder containing the three original Windows archives named Basalt.zip, cuBLAS.zip and uv.zip. The service test runs the upstream scripted engine without weights. With those variables unset the two integration tests are skipped.

## Send a change

1. Start a branch from the latest main. Keep each pull request focused on one change.
2. Add a regression test for bug fixes. Update the README or changelog when user-visible behavior changes.
3. Explain what you tested and which checks you skipped. For UI changes, include a screenshot with sample data. Remove credentials, machine names, local paths and personal chats.
4. Submit the pull request against main. Keep generated installers, model weights, downloaded runtimes and local profiles out of Git.

## Maintainers

The test workflow runs for pushes to main and pull requests targeting main. A version tag matching the package version, such as `v1.2.3`, also builds the Windows installer and portable ZIP. Before tagging, check the version in package metadata, NSIS, Windows executable metadata, portable filenames, Settings and notices.

Review the draft, compare checksums and test a clean installation and an upgrade on supported Windows hardware. Publish after reviewing the release notes. Keep existing release assets immutable.
