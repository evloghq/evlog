<script setup lang="ts">
const props = defineProps<{ name: string, alt?: string }>()

useHead({ link: [{ rel: 'preload', as: 'image', href: `/now/${props.name}-start.webp`, fetchpriority: 'high' }] })
</script>

<template>
  <div class="cover" :role="alt ? 'img' : undefined" :aria-label="alt" :aria-hidden="!alt">
    <video
      autoplay
      muted
      playsinline
      disablepictureinpicture
      :src="`/now/${name}.mp4`"
      :poster="`/now/${name}-start.webp`"
      width="900"
      height="1134"
    />
    <img :src="`/now/${name}.webp`" alt="" width="1000" height="1260" loading="lazy">
  </div>
</template>

<style scoped>
/* The film is encoded on black, which only the page's own background is lighter than. */
.cover {
  aspect-ratio: 1000 / 1260;
  mix-blend-mode: lighten;
  pointer-events: none;
  user-select: none;
}

.cover > * {
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* Fades along the cable, not across it. The second mask only guards the edges of the film. */
  mask-image:
    linear-gradient(29deg, #0000 7%, #0002 13%, #0006 19%, #000b 25%, #000e 31%, #000 36%, #000 66%, #000e 71%, #000b 76%, #0006 82%, #0002 88%, #0000 94%),
    linear-gradient(#0000, #000 9%, #000 91%, #0000);
  mask-composite: intersect;
}

.cover > img {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .cover > video {
    display: none;
  }

  .cover > img {
    display: block;
  }
}
</style>
