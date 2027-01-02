# Versioning & Releases

kk-date uses [semantic versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`) and is published on npm as
[`kk-date`](https://www.npmjs.com/package/kk-date).

You change the version in your PR, and CI publishes when it is merged to `main`. Nobody runs `npm publish` by hand (in the repository it
fails: what is published is made by `npm run build`), and nothing is published from `dev`.

## Bump the version

Pick one and run it on your PR branch:

```bash
npm version patch --no-git-tag-version   # bug fix          6.0.0 -> 6.0.1
npm version minor --no-git-tag-version   # new feature      6.0.0 -> 6.1.0
npm version major --no-git-tag-version   # breaking change  6.0.0 -> 7.0.0
```

What counts is what an application that works today has to change:

- **major**: a call that somebody can rely on gives another result, throws or is gone, or the code no longer compiles with the types. A correction
  can be one, too: since 6.0.0, negative numbers of ten digits are seconds, and `'Marketing 2024'` is no date. It needs a guide like
  [Upgrading to 6](UPGRADING-TO-6.md).
- **minor**: something new, and all that worked before gives the same.
- **patch**: what was wrong for everybody is right now.

Then commit and push:

```bash
git commit -am "chore: bump version" && git push
```

> While a PR does not change the version, the version-reminder bot comments the commands and the resulting versions.
> Docs / tests / CI / internal refactors need no bump; the reminder never blocks the merge.

## Prereleases

A version with a hyphen (`6.1.0-beta.0`) is published for those who ask for it, in the same way: bump it in a PR and merge
that to `main`.

```bash
npm version preminor --preid beta --no-git-tag-version     # the first one     6.0.0 -> 6.1.0-beta.0
npm version prerelease --preid beta --no-git-tag-version   # the next one      6.1.0-beta.0 -> 6.1.0-beta.1
npm version minor --no-git-tag-version                     # the release       6.1.0-beta.1 -> 6.1.0
```

(`prepatch` and `patch`, or `premajor` and `major`, for the other kinds of releases.)

It gets the npm tag `next`, not `latest`, and its GitHub Release is marked as a prerelease. `npm install kk-date` therefore
keeps installing the last release; `npm install kk-date@next` installs the last prerelease, also when a newer release
exists.

## Custom release notes

Everything in the section `## Release Notes` of the **PR description**, up to the next heading of this level, becomes the text of the GitHub
Release. Without this section, it is made of the titles of the PRs.

## Release checklist (`dev` → `main`)

1. If you pushed changes of the library or the benchmarks to `dev`, wait for its **Update Benchmark Docs** run to finish:
   it commits refreshed numbers back to `dev`. Don't open the release PR before that.
2. Bring `dev` up to date with `main` (`git merge origin/main`; `main` only accepts an up-to-date
   branch), bump the version, make sure the CHANGELOG has a section for exactly that version (write
   the version in the heading from the start, not "Unreleased"), commit and push.
   The PR's head must be a commit pushed by a person: commits pushed by the benchmark bot never
   trigger the PR checks, so a PR whose head is the bot's commit waits forever for
   `All checks passed`. (An empty commit is enough: when nothing but documents has changed since the
   last commit that has passed, the checks take a minute or two.)
3. Open the PR `dev` → `main` and add a `## Release Notes` section to its description.
4. When `All checks passed` is green and every conversation is resolved, a code owner other than the
   last pusher approves (an approval given before your last push is dismissed). Then merge with
   **Create a merge commit**. A squash merge puts every commit message of the PR into the commit on
   `main`; if one of them contains a CI-skip directive such as `[skip ci]`, no workflow starts and
   nothing is published. If it happens: merge `main` into `dev`, open a new PR and merge it with a merge
   commit.
5. `publish.yml` has three jobs: one makes the package, one runs the tests again, on the source and on
   this package, and one publishes it on npm (trusted publishing with provenance: npm knows the workflow
   by its file name, so don't rename it), tags `vX.Y.Z` and creates the GitHub Release. Only the last one
   has the right to publish, so it must not install or run anything of the development dependencies.
   Check with `npm view kk-date version` (`npm view kk-date@next version` for a prerelease).
6. Merge `main` back into `dev`.
