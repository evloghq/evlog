import { describe, expect, it } from 'vitest'
import { parseSource } from '../../src/lib/map/parse'

describe('parseSource', () => {
  it('reads a Vue script block whatever form its closing tag takes', () => {
    for (const close of ['</script>', '</SCRIPT>', '</script >', '</script\n>', '</script foo>']) {
      for (const open of ['<script setup lang="ts">', '<script lang="ts">']) {
        const result = parseSource('page.vue', `<template><div /></template>\n${open}\nconst answer = 42\n${close}\n`)
        expect(result.errors, `${open} ${close}`).toEqual([])
        expect(result.source, `${open} ${close}`).toBe('\n\nconst answer = 42\n')
      }
    }
  })

  it('reads the instance script of a Svelte component, not its module script', () => {
    const result = parseSource('+page.svelte', '<script module>\nexport const prerender = true\n</script>\n<script lang="ts">\nconst answer = 42\n</script>\n<h1>{answer}</h1>\n')
    expect(result.errors).toEqual([])
    expect(result.source).toBe('\n\n\n\nconst answer = 42\n')
  })

  it('reads past a > in a script attribute and skips a script that is not JavaScript', () => {
    const result = parseSource('+page.svelte', '<script type="application/ld+json">{"@type": "Thing"}</script>\n<script lang="ts" generics="T extends Record<string, unknown>">\nconst answer = 42\n</script>\n')
    expect(result.errors).toEqual([])
    expect(result.source).toBe('\n\nconst answer = 42\n')
  })

  it.each(['<script module>', '<script context="module">', '<script context=\'module\'>'])('skips a module script opened as %s', (open) => {
    const result = parseSource('+page.svelte', `${open}\nexport const prerender = true\n</script>\n<script lang="ts">\nconst answer = 42\n</script>\n`)
    expect(result.source).toBe('\n\n\n\nconst answer = 42\n')
  })

  it('reads an instance script whose attribute value mentions module', () => {
    const result = parseSource('+page.svelte', '<script lang="ts" generics="T extends { module: string }">\nconst answer = 42\n</script>\n')
    expect(result.errors).toEqual([])
    expect(result.source).toBe('\nconst answer = 42\n')
  })

  it('keeps line numbers past a multi-line script tag with a > in an attribute value', () => {
    const result = parseSource('+page.svelte', '<script lang="ts"\n  generics="T extends Record<string, unknown>"\n>\nconst answer = 42\n</script>\n')
    expect(result.errors).toEqual([])
    expect(result.source).toBe('\n\n\nconst answer = 42\n')
  })

  it('skips a script tag inside an HTML comment and keeps the real one on its line', () => {
    const result = parseSource('+page.svelte', '<!-- <script>const old = 1</script> -->\n<script lang="ts">\nconst answer = 42\n</script>\n')
    expect(result.errors).toEqual([])
    expect(result.source).toBe('\n\nconst answer = 42\n')
  })

  // A component without a script has no code to judge, not code that failed to parse.
  it.each(['page.vue', '+page.svelte'])('reads a %s with no script as an empty module', (file) => {
    const result = parseSource(file, '<h1>Hi</h1>\n')
    expect(result.errors).toEqual([])
    expect(result.program.body).toEqual([])
  })

  it('reads JSX in a .js file', () => {
    const result = parseSource('app/page.js', 'export default function Page() { return <main>hi</main> }\n')
    expect(result.errors).toEqual([])
    expect(result.program.body).toHaveLength(1)
  })
})
