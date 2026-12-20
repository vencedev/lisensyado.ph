# Reviewee Study Journey

## Destination

An implementation-ready design for main-topic presentation across the Reviewee UI, planner-driven recommendations, and optional planner/readiness onboarding. Reaching this destination produces decisions for separate application implementation approval.

## Notes

- Show each Program's configured roots (main topics) across the Reviewee UI. Include all deep descendant lessons, questions, and cards without showing child-topic taxonomy labels; keep internal and Admin hierarchy unchanged. Do not hard-code or rename topic codes.
- Preserve the existing dashboard mastery formula while grouping descendant evidence under main topics.
- Onboarding offers planner setup first, then readiness diagnosis. Both steps are optional, skippable, and resumable through `/planner` and `/readiness`.
- Planner setup completes when preferences are saved and initial schedule generation succeeds. Existing saved plans qualify; schedule expiry never clears configured setup state.
- Diagnosis completes only through a submitted `readiness_check` attempt for the selected Program. Other exam types and expired or in-progress attempts do not qualify. Completion does not expire; retakes are optional. Locked or unavailable checks require an explanation and must not gate learning.
- "Recommended for Today" is capped at three entries and prioritizes: missing planner setup, then available missing diagnosis, then incomplete overdue or today planner tasks ordered oldest first using Manila dates. It provides full planner access and explicit empty, all-done, and error states.
- Existing scheduling remains unchanged. Diagnosis completion never automatically rewrites a plan.
- Historical diagnosis classification and provenance must not be assumed reconstructable through migration.
- Preserve existing uncommitted work. Do not touch `GLOSSARY.md`, ADRs, or existing application files during charting.

## Decisions so far

- [Main-topic projection](issues/01-root-projection.md) — Configured roots retain descendant content, preserve existing screen order, keep unmatched content accessible, and respect explicit root targets.

## Not yet specified

<!-- None currently; add only newly discovered in-scope uncertainty that cannot yet be stated as a sharp question. -->

## Out of scope

- Application implementation or execution during charting, including code, migrations, builds, services, browser validation, or tests.
- Remote issue tracker creation, updates, or pushes.
- Taxonomy deletion or Admin hierarchy redesign.
- Scoring unification or changing the dashboard mastery formula.
- New scheduling rules, algorithms, or automatic plan rewrites when diagnosis completes.
- Broad authentication refactoring.
- Entitlement or pricing changes.
