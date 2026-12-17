export default defineAppConfig({
  seo: {
    siteName: 'evlog',
  },
  // Docs sidebar: how to start, the path one event takes in the order evlog runs it, what is built on
  // events, then what you look up. A group with one section lists that section's pages; a group with
  // several lists one entry per section, with its pages nested under it while they are read. A catalogue
  // section (Integrations) nests only the page being read and the reader's framework: its own page links
  // the rest. Drains lists every drain with its logo, grouped by where it sends.
  sidebar: [
    { sections: ['start'] },
    {
      sections: ['integrations', 'events', 'errors', 'drains'],
      steps: ['integrations', 'events', 'errors', 'events/sampling', 'events/redaction', 'events/enrichers', 'drains'],
      catalogs: ['integrations'],
      icons: ['drains'],
    },
    { sections: ['audit', 'map', 'signals', 'skills', 'telemetry', 'extend'] },
    { sections: ['cli', 'reference', 'compare'], links: { cli: [{ section: 'map', title: 'evlog map' }] } },
  ],
  footer: {
    owner: 'Hugo Richard',
    links: [
      { icon: 'i-simple-icons-github', to: 'https://github.com/evloghq/evlog', target: '_blank', 'aria-label': 'GitHub' },
      { icon: 'i-simple-icons-npm', to: 'https://www.npmjs.com/package/evlog', target: '_blank', 'aria-label': 'npm' },
    ],
  },
  ui: {
    colors: {
      primary: 'blue',
      neutral: 'zinc',
    },
    modal: {
      variants: {
        overlay: { true: { overlay: 'bg-black/55' } },
        transition: {
          true: {
            overlay: 'data-[state=open]:animate-[fade-in_120ms_cubic-bezier(0.23,1,0.32,1)] data-[state=closed]:animate-[fade-out_90ms_ease-out]',
            content: 'data-[state=open]:animate-[d-modal-in_150ms_cubic-bezier(0.23,1,0.32,1)] data-[state=closed]:animate-[d-modal-out_100ms_ease-out]',
          },
        },
      },
    },
    contentSearch: {
      slots: {
        modal: 'd-float rounded-(--d-r-lg) divide-(--d-line) bg-[#101013] shadow-none ring-0 [--d-float-shadow:0_24px_60px_-16px_rgb(0_0_0/0.85)] will-change-transform',
      },
      variants: {
        fullscreen: { false: { modal: 'sm:max-w-2xl' } },
      },
    },
    commandPalette: {
      slots: {
        root: 'flex-1 divide-(--d-line)',
        input: '[&_input]:h-12 [&_input]:text-[14px]',
        content: 'flex-1',
        empty: 'm-auto text-pretty text-[13px] text-dimmed',
        footer: 'shrink-0 bg-(--d-raised)/60',
        close: 'rounded-(--d-r-md) text-dimmed hover:bg-(--d-raised-strong) hover:text-highlighted',
        label: 'font-normal text-dimmed',
        item: 'before:rounded-(--d-r-md) before:transition-colors before:duration-100 data-highlighted:not-data-disabled:before:bg-(--d-raised-strong)',
        itemLeadingIcon: 'text-dimmed transition-colors duration-100 group-data-highlighted:text-highlighted',
        itemLabelSuffix: 'text-dimmed',
      },
      variants: {
        virtualize: { false: { viewport: 'divide-y divide-(--d-line)' } },
        size: {
          md: {
            label: 'px-2 pt-2 pb-1 text-[12px]/4',
            item: 'items-center gap-2.5 px-2 py-1.5 text-[13.5px]/5',
            itemLeadingIcon: 'size-4',
          },
        },
      },
    },
    prose: {
      codeGroup: {
        slots: {
          list: 'border-white/[0.075] bg-transparent rounded-t-[12px] px-2 py-1.5',
          indicator: 'bg-white/[0.06] shadow-none rounded-[8px] inset-y-1.5',
          trigger: 'font-mono text-[12.5px] px-2.5 py-1 text-dimmed data-[state=active]:text-highlighted hover:bg-transparent hover:text-highlighted',
          triggerIcon: 'hidden',
        },
      },
    },
  },
})
