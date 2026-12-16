---
name: kelid-sync
description: Bring the latest develop into the current Kelid branch and resolve merge conflicts safely (migrations, package-lock, graphify outputs). Use when the user says "update from develop", "sync", "pull the teammate's changes", or when a PR shows conflicts.
---

# Sync a Kelid branch with develop

1. Commit or stash local work first. `git fetch origin`.
2. On `develop`: `git pull --ff-only`. On a feature branch: `git merge origin/develop` (don't rebase a branch someone else has pulled).
3. **Conflict rules**
   - `graphify-out/*` → take develop's version (`git checkout --theirs graphify-out/`), finish the merge, then `graphify update .` and commit the refreshed graph. Never hand-merge `graph.json`.
   - `package-lock.json` → take develop's version, then `npm install` to re-add this branch's packages, and commit the result.
   - `packages/core/src/sql/schema.ts` → both sides appended migrations: keep **develop's migrations first, unchanged and in order**, then this branch's after them. Never edit or renumber a migration that is already on develop or main. Run `npm test`.
   - `AGENTS.md` / docs → keep both sides' rules; remove duplicates.
   - Code → resolve by intent (read both sides' commits: `git log --oneline origin/develop -10`), never by deleting the other side's work.
4. After merging: if `package-lock.json` changed run `npm install`; then `npm run typecheck` and `npm test` must pass before pushing.
5. Summarise for the user what came in from develop (`git log --oneline HEAD@{1}..HEAD`) and how each conflict was resolved.
