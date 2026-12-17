/**
 * The docs figure composables, answered for the lab.
 *
 * The docs figures call `useFigure` and `useFigureSteps` without importing them,
 * relying on the docs app's auto-imports. A figure staged here is compiled by
 * this app, so the names have to resolve here too: this file is the answer.
 * Its `useTimedSequence` call goes through the lab's own sequencer, which is
 * what reports each figure's length to the clip it is staged in.
 */

export { FIGURE_PACE, useFigure, useFigureSteps } from '../../../docs/app/composables/useFigure'
export type { UseFigureOptions } from '../../../docs/app/composables/useFigure'
