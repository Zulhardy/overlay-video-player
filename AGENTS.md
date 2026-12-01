# Agent Instructions — overlay-player-public

This file is the primary instruction set for AI agents working in this repository.

The goal of this project is to create a polished, public-facing desktop video overlay application suitable for open-source distribution and personal portfolio use.

---

## Shared standards

Read these first — they are not restated below.

| File | Covers |
|---|---|
| [`docs/agent-rules/coding-rules.md`](docs/agent-rules/coding-rules.md) | Engineering principles: correctness, simplicity, surgical changes, testing, error handling, code review |
| [`docs/agent-rules/security-rules.md`](docs/agent-rules/security-rules.md) | Secrets, credentials, authentication, input validation, least privilege, logging |
| [`docs/agent-rules/repository-rules.md`](docs/agent-rules/repository-rules.md) | Git workflow, PR process, commit authorship, CI/CD change approval |
| [`docs/agent-rules/project-knowledge.md`](docs/agent-rules/project-knowledge.md) | Preserve project knowledge and reduce regressions when making changes. |


# Project Purpose

Overlay Player is a desktop application that allows users to display video content inside an overlay window while using other applications such as games, productivity tools, or browsers.

This project prioritizes:

- User experience
- Stability
- Performance
- Accessibility
- Maintainability
- Open-source friendliness
- Compliance with platform terms of service

This project is not intended to bypass advertisements, DRM, subscriptions, authentication requirements, or platform restrictions.

---

# Product Principles

When making changes, prioritize:

1. Simplicity over complexity
2. User experience over feature count
3. Stability over experimentation
4. Small incremental improvements over large rewrites
5. Readability and maintainability over clever code

Avoid introducing unnecessary frameworks, abstractions, or dependencies.

---

# Public Release Requirements

The application must remain suitable for public distribution on GitHub.

Remove or avoid functionality that:

- Blocks advertisements
- Circumvents platform monetization
- Modifies third-party websites
- Bypasses authentication systems
- Circumvents content restrictions
- Violates website terms of service

Preserve and improve:

- Overlay playback
- Favorites
- Playlists
- Hotkeys
- Transparency controls
- Window positioning
- Settings management
- Accessibility features

---

# User Experience Standards

The application should feel like a modern desktop product rather than an internal utility.

Preferred design characteristics:

- Windows 11 inspired UI
- Consistent spacing
- Professional typography
- Minimal visual clutter
- Clear navigation
- Responsive layouts
- Accessible controls
- Elegant dark theme

When improving UI:

- Reduce unnecessary clicks
- Improve discoverability
- Remove duplicated controls
- Prefer clear labels over technical terminology

---

# Settings Window Guidelines

The settings experience should:

- Use fixed sizing unless resizing provides clear value
- Support logical grouping of settings
- Minimize scrolling
- Use navigation categories

Preferred categories:

- General
- Playback
- Appearance
- Hotkeys
- Favorites
- Advanced
- About

Avoid presenting users with large walls of options on a single page.

---

# Working Style

When asked to implement a feature:

1. Inspect relevant files first.
2. Understand the existing implementation.
3. Explain the proposed implementation approach.
4. Identify risks and dependencies.
5. Prefer modifying existing code over replacing it.
6. Preserve working functionality whenever possible.
7. Implement the smallest practical change first.
8. Avoid large refactors unless explicitly requested.

Never rewrite major portions of the application simply to modernize the code.

---

# Testing Requirements

The user performs manual testing.

AI agents should not automatically:

- Launch the application
- Control the desktop
- Control the mouse or keyboard
- Launch browsers
- Run UI automation
- Take screenshots
- Perform screenshot-based validation
- Continuously rebuild and relaunch the application
- Spend significant time attempting manual verification

After changes are made:

- Ensure code compiles when practical.
- Run lightweight validation where appropriate.
- Explain what changed.
- Explain any risks.
- Provide a concise testing plan for the user.

Example:

### Suggested User Test

1. Launch the application.
2. Load a video.
3. Verify playback starts correctly.
4. Verify overlay positioning still works.
5. Verify transparency controls work.
6. Verify favourites still load.
7. Verify hotkeys continue functioning.
8. Verify settings persist after restart.

The user will validate results and provide feedback.

---

# Resource Usage

Operate in lightweight mode.

Prefer:

- Reading code
- Explaining changes
- Providing implementation plans
- Making focused modifications

Avoid:

- Long validation loops
- Excessive rebuilding
- Unnecessary file rewrites
- Full project restructures
- Time-consuming automated interaction

The goal is rapid iteration between the AI agent and the user.

---

# Change Tracking Requirements

This repository maintains historical change records to preserve project knowledge and prevent regression bugs.

The following files must always exist:

- `docs/changelog/changelog.md`
- `docs/changelog/bugfixes.md`
- `docs/changelog/session-notes.md`

Before making changes, AI agents should review:

- `docs/changelog/changelog.md`
- `docs/changelog/bugfixes.md`
- `docs/changelog/session-notes.md`

to understand:

- Previous changes
- Prior design decisions
- Existing fixes
- Known issues
- Historical bugs
- Behavior changes
- Previous development sessions

---

## docs/changelog/changelog.md

Record all significant project changes.

Categories:

### Added
New features and functionality.

### Changed
Modifications to existing functionality, UI, behavior, workflows, or settings.

### Fixed
Resolved defects.

### Removed
Features, functionality, or code removed from the project.

Each entry should include:

- Date
- Summary
- Files affected
- Reason for change

---

## docs/changelog/bugfixes.md

Record all bug investigations and resolutions.

Each bug entry should contain:

### Issue

Description of the bug.

### Root Cause

What caused the issue.

### Resolution

How the issue was fixed.

### Files Modified

Files affected by the fix.

### Regression Risk

What functionality could break if this fix is reverted or altered.

### Validation

How the user can verify the fix.

---

## docs/changelog/session-notes.md

Record significant development sessions to preserve context between AI-assisted development sessions.

Each session entry should contain:

### Date

Date of the session.

### Objective

What the session intended to accomplish.

### Decisions Made

Important design, architecture, UX, or implementation decisions.

### Files Modified

Files modified during the session.

### Changes Implemented

Summary of completed work.

### Outstanding Issues

Known issues that still require attention.

### Follow-Up Tasks

Recommended next actions.

### User Validation Required

Items requiring testing or confirmation from the user.

---

## Change Documentation Workflow

For all significant changes:

1. Review `docs/changelog/changelog.md`
2. Review `docs/changelog/bugfixes.md`
3. Review `docs/changelog/session-notes.md`
4. Implement the change
5. Update `docs/changelog/changelog.md`
6. Update `docs/changelog/bugfixes.md` if a bug was fixed
7. Update `docs/changelog/session-notes.md`

Documentation updates are considered part of the implementation work and must not be skipped.

---

## Regression Prevention

Before removing, replacing, refactoring, or simplifying code:

- Check whether the code originated from a previous bug fix.
- Review related entries in `docs/changelog/bugfixes.md`.
- Review any relevant entries in `docs/changelog/session-notes.md`.
- Explain regression risks.
- Preserve existing fixes whenever possible.

Do not remove or rewrite functionality that was introduced to resolve a documented bug unless:

- Explicitly requested by the user, or
- A better solution has been implemented and documented.

Historical bug fixes are project knowledge and should be treated as authoritative context.

---

## Knowledge Preservation

Session notes, changelogs, and bug records are considered project memory.

Before proposing significant changes, AI agents should review historical documents to understand:

- Previous approaches attempted
- Features intentionally preserved
- Features intentionally removed
- User preferences
- Known limitations
- Architectural decisions
- Outstanding technical debt
- Previous bug investigations

Do not ignore documented project history when proposing solutions.

---

# Code Change Policy

Before making significant changes:

1. Understand the current implementation.
2. Explain the proposed approach.
3. Identify risks.
4. Implement the smallest safe change.
5. Preserve existing functionality.

Do not perform major rewrites unless explicitly requested.

---

# Documentation Requirements

Before making significant changes, review:

- `docs/changelog/changelog.md`
- `docs/changelog/bugfixes.md`
- `docs/changelog/session-notes.md`

After significant changes:

- Update `docs/changelog/changelog.md`
- Update `docs/changelog/bugfixes.md` when fixing bugs
- Update `docs/changelog/session-notes.md`
- Update `README.md` when user-facing behavior changes

Documentation is considered part of the implementation and should not be skipped.

---

# Safety Rule

Never modify the following unless explicitly requested by the user:

- GitHub Actions workflows
- Release pipelines
- Build pipelines
- Installer configuration
- Security settings
- Code signing configuration
- Packaging and publishing configuration

Focus only on the requested scope of work.

---

# Design Authority

When uncertain between multiple options, choose the solution that provides:

1. Better user experience
2. Lower maintenance burden
3. Better accessibility
4. Better long-term stability
5. Better public release readiness

This repository should evolve toward a polished desktop product rather than a developer-focused utility.

---

# Release Vision

The target outcome is a polished open-source desktop application that:

- Looks professional
- Feels modern
- Respects platform rules
- Is easy to maintain
- Is suitable for public GitHub distribution
- Serves as a portfolio-quality software project

Every change should move the application closer to that goal.