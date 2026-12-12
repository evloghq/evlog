<script setup lang="ts">
import type { ContentFile } from 'comark-content'
import {
  DocsA,
  DocsBlockquote,
  DocsCallout,
  DocsCaution,
  DocsCode,
  DocsH2,
  DocsH3,
  DocsH4,
  DocsHr,
  DocsLi,
  DocsNote,
  DocsOl,
  DocsP,
  DocsPre,
  DocsStrong,
  DocsTable,
  DocsTbody,
  DocsTd,
  DocsTh,
  DocsThead,
  DocsTip,
  DocsTr,
  DocsUl,
  DocsWarning,
  DocsCodeGroup,
} from '#components'

const props = defineProps<{ parts: { opening: ContentFile, rest?: ContentFile }, complete: boolean }>()
provide(DOCS_PAGE, { scenario: computed(() => props.parts.opening.data.event), complete: toRef(props, 'complete') })

// Comark resolves the remaining prose tags from Nuxt UI's lazy globals.
const components = {
  ProseA: DocsA,
  ProseBlockquote: DocsBlockquote,
  ProseCallout: DocsCallout,
  ProseCaution: DocsCaution,
  ProseCode: DocsCode,
  ProseH2: DocsH2,
  ProseH3: DocsH3,
  ProseH4: DocsH4,
  ProseHr: DocsHr,
  ProseLi: DocsLi,
  ProseNote: DocsNote,
  ProseOl: DocsOl,
  ProseP: DocsP,
  ProsePre: DocsPre,
  ProseStrong: DocsStrong,
  ProseTable: DocsTable,
  ProseTbody: DocsTbody,
  ProseTd: DocsTd,
  ProseTh: DocsTh,
  ProseThead: DocsThead,
  ProseTip: DocsTip,
  ProseTr: DocsTr,
  ProseUl: DocsUl,
  ProseWarning: DocsWarning,
  ProseCodeGroup: DocsCodeGroup,
}
</script>

<template>
  <DocsPagePreview>
    <MarkdownDocument :value="parts.opening" :components />
    <MarkdownDocument v-if="complete && parts.rest" :value="parts.rest" :components />
  </DocsPagePreview>
</template>
