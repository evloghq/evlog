<script setup lang="ts">
interface Answer { message: string, why?: string, fix?: string, button: string, response: string, log: string }

/** hono 4, sharp and evlog 2.41.0. The responses are whole. The logs are shortened. */
const failures: { file: string, size: string, what: string, answers: [Answer, Answer] }[] = [
  {
    file: 'IMG_4127.HEIC', size: '1 MB', what: 'An iPhone photo',
    answers: [
      {
        message: 'Something went wrong', button: 'Try again',
        response: '500\n{ "message": "Something went wrong" }',
        log: 'Upload failed Error: source: bad seek to 984393\nheif: Error while loading plugin: Support for this\ncompression format has not been built in: HEVC',
      },
      {
        message: 'We can\'t open this photo', why: 'It is a HEIC file, the format iPhones save photos in.', fix: 'Take a screenshot of the photo and upload that.', button: 'Choose another photo',
        response: '415\n{\n  "message": "We can\'t open this photo",\n  "data": { "code": "PHOTO_FORMAT", … }\n}',
        log: 'POST /photo 415\nuser   id=user_12\nphoto  name=IMG_4127.HEIC bytes=984361\nerror  code=PHOTO_FORMAT',
      },
    ],
  },
  {
    file: 'camera.jpg', size: '24 MB', what: 'A photo that is too big',
    answers: [
      {
        message: 'Something went wrong', button: 'Try again',
        response: '500\n{ "message": "Something went wrong" }',
        log: 'Upload failed Error: File too large',
      },
      {
        message: 'This photo is too big', why: 'It is 24 MB and the limit is 10 MB.', fix: 'Pick a smaller photo, or send a screenshot of this one.', button: 'Choose another photo',
        response: '413\n{\n  "message": "This photo is too big",\n  "data": { "code": "PHOTO_TOO_LARGE", … }\n}',
        log: 'POST /photo 413\nuser   id=user_12\nphoto  name=camera.jpg bytes=24377384\nerror  code=PHOTO_TOO_LARGE',
      },
    ],
  },
  {
    file: 'portrait.jpg', size: '0.6 MB', what: 'Our storage is down',
    answers: [
      {
        message: 'Something went wrong', button: 'Try again',
        response: '500\n{ "message": "Something went wrong" }',
        log: 'Upload failed [TypeError: fetch failed] {\n  [cause]: Error: connect ECONNREFUSED 127.0.0.1:59999',
      },
      {
        message: 'We couldn\'t save your photo', why: 'The problem is on our side. Your photo is fine.', fix: 'Try again in a few minutes.', button: 'Try again',
        response: '503\n{\n  "message": "We couldn\'t save your photo",\n  "data": { "code": "STORAGE_DOWN", … }\n}',
        log: 'POST /photo 503\nuser   id=user_12\nphoto  name=portrait.jpg bytes=605510\nerror  code=STORAGE_DOWN\ncause  connect ECONNREFUSED 127.0.0.1:59999',
      },
    ],
  },
]

const explained = ref(0)
const picked = ref(0)
const views = [{ key: 'response', label: 'What the browser receives' }, { key: 'log', label: 'What you find in the logs' }] as const
</script>

<template>
  <DocsFigure
    data-section="same-photo-error"
    caption="Three uploads that failed in our test app. The responses and logs are real, shortened where you see dots. The cards show how an app could display them."
    still
  >
    <div class="border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="explained" :options="['One error for everything', 'Errors that explain']" label="How the app reports a failed upload" />
    </div>

    <div class="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
      <button
        v-for="(failure, i) in failures"
        :key="failure.file"
        type="button"
        class="card flex flex-col p-4 text-left"
        :aria-pressed="picked === i"
        @click="picked = i"
      >
        <span class="text-[13px]/5 text-dimmed">{{ failure.what }}</span>
        <span class="mt-0.5 font-mono text-[12px]/5 text-dimmed">{{ failure.file }}, {{ failure.size }}</span>
        <span class="mt-4 grid flex-1">
          <span v-for="(answer, n) in failure.answers" :key="n" class="pane flex flex-col" :class="{ off: explained !== n }">
            <span class="text-[15.5px]/6 text-balance text-highlighted">{{ answer.message }}</span>
            <span v-if="answer.why" class="mt-1.5 text-[13.5px]/5 text-pretty text-muted">{{ answer.why }}</span>
            <span v-if="answer.fix" class="mt-1.5 text-[13.5px]/5 text-pretty text-default">{{ answer.fix }}</span>
            <span class="mt-auto pt-4"><span class="action inline-block px-3 py-1 text-[13px]/5">{{ answer.button }}</span></span>
          </span>
        </span>
      </button>
    </div>

    <div class="grid border-t border-(--d-line) lg:grid-cols-2" aria-live="polite">
      <div v-for="view in views" :key="view.key" class="min-w-0 p-4 not-last:border-b not-last:border-(--d-line) sm:p-5 lg:not-last:border-r lg:not-last:border-b-0">
        <p class="text-[13px] text-dimmed">
          {{ view.label }}
        </p>
        <div class="mt-2 grid font-mono text-[12.5px]/6 text-default">
          <template v-for="(failure, i) in failures" :key="failure.file">
            <p v-for="(answer, n) in failure.answers" :key="n" class="pane break-words whitespace-pre-wrap" :class="{ off: picked !== i || explained !== n }">
              {{ answer[view.key] }}
            </p>
          </template>
        </div>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.card { box-shadow: inset 0 0 0 1px var(--d-line); transition: background-color 150ms, box-shadow 150ms; }
.card:hover { background: var(--d-raised-strong); }
.card[aria-pressed='true'] { background: var(--d-raised-strong); box-shadow: inset 0 0 0 1px var(--d-signal-text); }
.card:focus-visible { outline: 2px solid var(--d-signal-text); outline-offset: 2px; }
.action { box-shadow: inset 0 0 0 1px var(--d-rail); color: var(--ui-text-highlighted); }

.pane { grid-area: 1 / 1; min-width: 0; transition: opacity 220ms; }
.pane.off { visibility: hidden; opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .card, .pane { transition: none; }
}
</style>
