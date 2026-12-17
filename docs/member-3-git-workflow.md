# Member 3 — Git & Workspace Workflow Guide (AI/ML Developer)

## Workspace & Ownership Rules

- **Shared Repository**: `https://github.com/rudravinayakg/Tech_3.0.git`
- **Local Repository Root**: `coercion-shield/`
- **Dedicated Branch**: `feature/ai-engine`
- **Permitted Working Directory**: `ai-engine/`

> **Isolation Rule**: Only edit files inside `ai-engine/` (plus this personal guide if instructed). Do **not** modify `frontend/`, `backend/`, or shared docs/contracts (`docs/api-contracts.md`, `docs/architecture.md`, `docs/database-schema.md`) without coordinating with the team first. Never commit or push directly to `main`.

---

## 1. Initial Setup & Verification Commands

Run these commands from inside the `coercion-shield/` folder:

```powershell
# 1. Confirm you are inside the repository and check the remote URL
git rev-parse --show-toplevel
git remote -v
# Expected origin: https://github.com/rudravinayakg/Tech_3.0.git

# 2. Fetch all remote branches
git fetch origin --prune

# 3. Inspect branches and switch to your existing branch (do not create a duplicate)
git branch -a
git checkout feature/ai-engine

# 4. Confirm active branch and clean working tree
git branch -vv
git status
```

If cloning fresh onto a new machine:
```powershell
git clone https://github.com/rudravinayakg/Tech_3.0.git coercion-shield
cd coercion-shield
git checkout feature/ai-engine
```

### GitHub Authentication
- Use **Git Credential Manager** (built into Git for Windows), **GitHub CLI** (`gh auth login`), or **SSH keys** when Git prompts for authentication.
- Never paste passwords or Personal Access Tokens (PATs) into any file, `.env`, or Git remote URL.

---

## 2. Daily Git Workflow (Every Development Session)

Follow this exact sequence every time you start and finish a task:

```powershell
# 1. Check current branch (must say: feature/ai-engine)
git branch --show-current

# 2. Check Git status (make sure you have no leftover unrelated edits)
git status

# 3. Fetch latest updates from GitHub
git fetch origin --prune

# 4. Check whether origin/main has new commits not yet in feature/ai-engine
git log HEAD..origin/main --oneline

# 5. If origin/main has new commits and your working tree is clean, merge main safely
git merge origin/main

# 6. Work ONLY inside ai-engine/
#    Activate venv: cd ai-engine; .\.venv\Scripts\Activate.ps1

# 7. Run tests before committing
cd ai-engine
pytest -v
cd ..

# 8. Review which files changed (verify ONLY ai-engine/ files appear)
git status
git diff

# 9. Stage ONLY AI-related files
git add ai-engine/

# 10. Commit with a clear, descriptive message
git commit -m "feat(ai-engine): describe your change"

# 11. Push to your feature branch on GitHub
git push -u origin feature/ai-engine
```

### Step 12–13: Pull Request & Review Procedure
1. Open `https://github.com/rudravinayakg/Tech_3.0` on GitHub.
2. Click **Compare & pull request** for `feature/ai-engine` → base branch `main`.
3. Summarize what changed inside `ai-engine/`, list `pytest -v` results, and confirm no files outside `ai-engine/` were altered.
4. Wait for a teammate (e.g., Member 4) to review and merge the Pull Request. Do not self-merge without review.

---

## 3. Safe Troubleshooting Scenarios

### A. Merge Conflicts (when running `git merge origin/main`)
1. Check which files have conflicts:
   ```powershell
   git status
   ```
2. Open the conflicted file in VS Code, inspect `<<<<<<<`, `=======`, `>>>>>>>` markers, and choose the right code (keep team API contracts intact).
3. If you are unsure or want to cancel the merge safely before committing:
   ```powershell
   git merge --abort
   ```
4. Once resolved, run `pytest -v`, then finish the merge:
   ```powershell
   git add <resolved-file>
   git commit
   ```

### B. Failed Push (`rejected` / `non-fast-forward`)
This happens if `origin/feature/ai-engine` has commits you do not have locally. **Never use `git push --force`.** Instead:
```powershell
git fetch origin
git pull --no-rebase origin feature/ai-engine
# Run pytest -v to verify everything still passes
git push origin feature/ai-engine
```

### C. Accidentally Modified Files Belonging to Other Members
If `git status` shows changes in `frontend/`, `backend/`, or shared docs that you did not mean to edit:
```powershell
# Inspect the unintended diff first so you know what happened
git diff frontend/ backend/

# Restore only the specific unintended file(s)
git restore path/to/unintended-file
```
*(Double-check the file path before running `git restore` so you never discard your own `ai-engine/` work.)*

### D. Existing Uncommitted Changes When Switching or Pulling
If you need to pull `origin/main` while you have unfinished edits in `ai-engine/`:
```powershell
git stash push -m "wip: ai-engine work"
git fetch origin
git merge origin/main
git stash pop
```

### E. Remote Branch Updates
Check incoming changes from teammates without touching your files:
```powershell
git fetch origin
git log HEAD..origin/main --oneline
git diff HEAD..origin/main -- docs/api-contracts.md
```

### F. Pull Request Review Feedback
If reviewers request changes on your PR:
1. Stay on `feature/ai-engine`.
2. Edit files inside `ai-engine/`, run `pytest -v`, and make a new commit:
   ```powershell
   git add ai-engine/
   git commit -m "fix(ai-engine): address PR review feedback"
   git push origin feature/ai-engine
   ```
3. The open Pull Request on GitHub updates automatically.

---

## 4. Quick Verification Commands

```powershell
git branch --show-current        # Must output: feature/ai-engine
git remote -v                    # Must point to https://github.com/rudravinayakg/Tech_3.0.git
git status                       # Verify clean tree or only ai-engine/ changes
git status --ignored -s ai-engine/  # Verify .venv, __pycache__, and .env are ignored
```
