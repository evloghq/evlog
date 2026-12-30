import ts from 'typescript'

const TEST_CALLEES = new Set(['it', 'test'])
const SKIPPED = new Set(['skip', 'todo'])
const ASSERTION_CALLEES = new Set(['expect', 'expectTypeOf', 'assertType', 'assert'])
const ASSERTION_HELPER = /^(?:expect|assert)[A-Z]/
// Matchers that pass for almost any value the code under test could return.
const WEAK_MATCHERS = new Set(['toBeDefined', 'toBeTruthy'])
const WEAK_NEGATED = new Set(['toBeUndefined', 'toBeNull', 'toBeFalsy'])

function calleeRoot(expression) {
  let node = expression
  const path = []
  while (true) {
    if (ts.isCallExpression(node)) node = node.expression
    else if (ts.isPropertyAccessExpression(node)) {
      path.unshift(node.name.text)
      node = node.expression
    } else break
  }
  return ts.isIdentifier(node) ? { root: node.text, path } : null
}

function testName(call, source) {
  const [first] = call.arguments
  if (!first) return ''
  if (ts.isStringLiteralLike(first)) return first.text
  return first.getText(source)
}

/** The assertions in a test body: one entry per `expect(...)` chain, with its matcher. */
function assertionsIn(body) {
  const found = []
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = calleeRoot(node.expression)
      if (callee && ASSERTION_CALLEES.has(callee.root) && callee.path.length > 0) {
        const negated = callee.path.includes('not')
        found.push({ matcher: callee.path.at(-1), negated })
        return
      }
      // `expect(x)` alone, or `await expect(p).rejects...` nested in another call.
      if (callee && ASSERTION_CALLEES.has(callee.root) && callee.path.length === 0 && !ts.isPropertyAccessExpression(node.parent)) {
        found.push({ matcher: null, negated: false })
      }
      // Assertion helpers (`expectLinearTime`, `assertNoNodeBuiltins`) and supertest's `.expect(200)`.
      if (callee && (ASSERTION_HELPER.test(callee.root) || callee.path.at(-1) === 'expect')) {
        found.push({ matcher: null, negated: false })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return found
}

function isWeak({ matcher, negated }) {
  if (matcher === null) return false
  return negated ? WEAK_NEGATED.has(matcher) : WEAK_MATCHERS.has(matcher)
}

/**
 * The body with every literal value replaced, so two tests that differ only in
 * the strings or numbers they pass compare equal.
 */
export function shape(body, source) {
  const parts = []
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) || ts.isTemplateExpression(node) || ts.isRegularExpressionLiteral(node)) {
      parts.push('L')
      return
    }
    if (node.getChildCount(source) === 0) {
      parts.push(node.getText(source))
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return parts.join(' ')
}

/** Every `it`/`test` call in a test file, with what it asserts and its literal-free shape. */
export function collectTests(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const tests = []
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = calleeRoot(node.expression)
      if (callee && TEST_CALLEES.has(callee.root) && !callee.path.some(p => SKIPPED.has(p))) {
        const body = node.arguments.at(-1)
        if (body && (ts.isArrowFunction(body) || ts.isFunctionExpression(body))) {
          tests.push({
            file,
            line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
            name: testName(node, source),
            parameterized: callee.path.includes('each') || ts.isCallExpression(node.expression),
            assertions: assertionsIn(body.body),
            shape: shape(body.body, source),
          })
          return
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return tests
}

/** Bodies with fewer identifiers and literals than this are too small for a shared shape to mean anything. */
const MIN_SHAPE_TOKENS = 12

/**
 * Findings over a set of collected tests:
 * - `no-assertion`: the test cannot fail on a wrong result, only on a throw.
 * - `weak-assertions`: every assertion is `toBeDefined`/`toBeTruthy` or their negations.
 * - `duplicate-shape`: tests in one file with the same body once literals are removed;
 *   candidates for one `it.each`, not for deletion.
 */
export function testFindings(tests) {
  const findings = []
  for (const t of tests) {
    if (t.assertions.length === 0) {
      findings.push({ kind: 'no-assertion', file: t.file, line: t.line, name: t.name })
    } else if (t.assertions.every(isWeak)) {
      findings.push({ kind: 'weak-assertions', file: t.file, line: t.line, name: t.name, matchers: t.assertions.map(a => (a.negated ? `not.${a.matcher}` : a.matcher)) })
    }
  }
  const groups = new Map()
  for (const t of tests) {
    if (t.parameterized || t.shape.split(' ').length < MIN_SHAPE_TOKENS) continue
    const key = `${t.file}\u0000${t.shape}`
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    findings.push({
      kind: 'duplicate-shape',
      file: group[0].file,
      line: group[0].line,
      tests: group.map(t => ({ line: t.line, name: t.name })),
    })
  }
  return findings
}
