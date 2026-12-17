import type { LogsSource } from '../../commands/logs'

const SHELL = 'com.superlogical.terminal.shell'

interface BlockNode { block: { flavor: string, label: string, options: { cwd: string, command: string[] } } }
interface SplitNode { split: { direction: 'horizontal', ratio: number, before: LayoutNode, after: LayoutNode } }
export type LayoutNode = BlockNode | SplitNode

/**
 * One `evlog logs --follow` pane per source, side by side in equal widths: each
 * split gives its left pane `1/n` of what is left, so the last split is 1/2.
 */
export function followLayout(sources: LogsSource[], options: { node: string, entry: string, cwd: string }): LayoutNode {
  const leaves: BlockNode[] = sources.map(source => ({
    block: {
      flavor: SHELL,
      label: source.name ? `evlog · ${source.name}` : 'evlog',
      options: { cwd: options.cwd, command: [options.node, options.entry, 'logs', '--follow', '--no-header', '--dir', source.dir] },
    },
  }))
  const chain = (index: number): LayoutNode => index === leaves.length - 1
    ? leaves[index]!
    : { split: { direction: 'horizontal', ratio: 1 / (leaves.length - index), before: leaves[index]!, after: chain(index + 1) } }
  return chain(0)
}

/** The arguments `rex api call session.new_split` takes to put the panes under the terminal `anchor`. */
export function panesRequest(anchor: string, layout: LayoutNode): Record<string, unknown> {
  return { anchor_id: anchor, direction: 'vertical', side: 'after', ratio: 0.4, focus: false, layout }
}
