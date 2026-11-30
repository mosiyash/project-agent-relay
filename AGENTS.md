# Repository Instructions

## Releases

Use this procedure to publish a GitHub release.

1. Confirm the intended semantic version. This repository is currently private
   to npm (`"private": true`), so releases are GitHub releases, not `npm
   publish` operations.
2. Ensure every repository-facing document is in English. Update `README.md`,
   `CHANGELOG.md`, and any release notes as needed.
3. Update the root package version in both `package.json` and
   `package-lock.json`. Update tests that assert the CLI package version, in
   particular the `doctor-opencode` contract in `test/cli.test.ts`.
4. Add a dated changelog entry and verify that `LICENSE` is present and matches
   the chosen project license.
5. Run the complete verification suite:

   ```bash
   npm run format:check
   npm run lint
   npm run typecheck
   npm test
   git diff --check
   ```

6. Inspect and commit the exact release paths using the repository-local
   `.opencode/commit-candidate/` workflow. Do not use broad staging commands.
7. Create an annotated `v<version>` tag, then push the branch and tag:

   ```bash
   git tag -a v<version> -m "Release v<version>"
   git push origin main v<version>
   ```

8. Create the GitHub release with `gh release create`, using the changelog as
   the source for concise release notes. Confirm its URL and that `main` is
   clean and tracks `origin/main`.

The local relay project registry at
`~/.config/project-agent-relay/projects.json` is machine-specific and must not
be committed or published.
