/**
 * The weekly maintenance slot rotates through these passes, one per week, so
 * each runs every third week instead of on its own cron. Each task text names
 * the skill it loads.
 */
export const MAINTENANCE_PASSES: readonly { label: string, task: string }[] = [
  {
    label: 'Repo health sweep',
    task: 'Load the repo-health-sweep skill, read only the compact ledger `apps/evi/agent/ledgers/repo-health-sweep.md`, choose bounded code, test, architecture, and communication cohorts, search `apps/evi/agent/ledgers/repo-health-sweep-rejected.jsonl` with rg for the scoped paths and areas, open an archive file only for a specific detail, then call simplification-sweep once. Read its reviewer health and exact counts before the findings. Reproduce every workflow-confirmed candidate against current main, and call nothing PR-ready before that parent verification passes. Open at most three ready PRs, one per batch of same-kind fixes that clears the full readiness gate, then record the run as one ledger commit that rewrites the compact ledger, appends one section to the archive file of the current month, and appends new rejected findings to the rejected file, pushed where the skill orders. Only after that push, read CI on each final head and request the code owners as reviewers once it passes.',
  },
  {
    label: 'Content pass',
    task: 'Load the content-pass skill and run one pass over the written corpus: the docs, the landing, the package READMEs, the skills, the AGENTS.md files. Open a single ready PR if anything held and the full readiness gate passes, and say so in one line either way.',
  },
  {
    label: 'Self review',
    task: 'Load the self-review skill and run both halves over the repository and your own surface: what has drifted out of coherence, and what capability is missing. Open ready PRs for mechanical fixes that clear the full readiness gate, request the code owners as reviewers after CI passes, and use Linear for findings or proposals that need a decision.',
  },
]

/** The pass due in the ISO week that contains `date` (UTC). */
export function maintenancePass(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  // The ISO week belongs to the year of its Thursday.
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7))
  const week = Math.ceil(((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)
  return MAINTENANCE_PASSES[week % MAINTENANCE_PASSES.length]!
}
