/**
 * Test findings from a Stryker JSON report (mutation-testing-report-schema):
 * - `kills-nothing`: the test runs mutated code but no mutant makes it fail.
 * - `subsumed`: every mutant the test kills is also killed by one other test in
 *   the same file, which kills more or, for an identical set, comes first.
 *   Removing it loses no detected fault. Tests in other files do not count: an
 *   integration test killing a unit test's mutants does not make the unit test
 *   redundant, since the unit test is the one that points at the fault.
 *
 * Both need the run to record every test that kills a mutant (`disableBail`).
 * With Stryker's default bail, `killedBy` holds only the first failing test, so
 * a test that always runs second looks useless when it is not. A report where
 * no mutant has two killers is treated as bailed and yields no findings.
 */
export function mutationFindings(report) {
  const names = new Map()
  for (const [file, { tests }] of Object.entries(report.testFiles ?? {})) {
    for (const test of tests) names.set(test.id, { file, name: test.name, line: test.location?.start.line })
  }
  const order = [...names.keys()]

  const kills = new Map()
  const covers = new Map()
  let multiKill = 0
  for (const { mutants } of Object.values(report.files)) {
    for (const mutant of mutants) {
      for (const id of mutant.coveredBy ?? []) covers.set(id, (covers.get(id) ?? 0) + 1)
      const killers = mutant.status === 'Killed' ? mutant.killedBy ?? [] : []
      if (killers.length > 1) multiKill++
      for (const id of killers) kills.set(id, (kills.get(id) ?? new Set()).add(mutant.id))
    }
  }
  if (multiKill === 0) return { bailed: true, findings: [] }

  const findings = []
  const describe = id => names.get(id) ?? { file: null, name: id }
  for (const [id, covered] of covers) {
    if (!kills.has(id)) findings.push({ kind: 'kills-nothing', ...describe(id), covered })
  }
  const killers = [...kills.entries()]
  for (const [id, own] of killers) {
    const wider = killers.find(([other, set]) => other !== id
      && names.get(other)?.file === names.get(id)?.file
      && (set.size > own.size || (set.size === own.size && order.indexOf(other) < order.indexOf(id)))
      && [...own].every(m => set.has(m)))
    if (wider) findings.push({ kind: 'subsumed', ...describe(id), kills: own.size, by: describe(wider[0]).name, byKills: wider[1].size })
  }
  return { bailed: false, findings }
}
