<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue'
import LeafMark from '../components/LeafMark.vue'
import {
  Timeline,
  keyPosition,
  localMeal,
  meals,
  menu,
  nearest,
  readProgress,
  wheelPixels,
  type Meal,
} from './timeline'
import type { Stage } from './stage'

const meal = ref<Meal>(localMeal(new Date().getHours()))
const selected = ref(meal.value)
const dish = computed(() => menu[meal.value])
const status = ref<'loading' | 'ready' | 'static'>('loading')
const screen = ref<HTMLElement>()
const track = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const progress = ref(0)
const complete = computed(() => progress.value === 1)
const reading = computed(() => readProgress(dish.value.levels, progress.value))
const current = computed(() => reading.value.current)
const two = (i: number) => String(i).padStart(2, '0')
const step = computed(
  () =>
    two(Math.min(current.value + 1, dish.value.actions.length)) +
    '/' +
    two(dish.value.actions.length),
)
const caption = computed(() =>
  complete.value ? dish.value.title : dish.value.actions[current.value],
)
const percent = computed(() => reading.value.percent)
const contextLost = ref(false)
const showStill = ref(false)
let transition: ViewTransition | undefined
const fallback = computed(() => new URL(`./models/${meal.value}.webp`, import.meta.url).href)
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
const simple = ref(reduced.matches)
const celebrating = ref(false)
const clock = new Timeline()
const aim = { x: 0, y: 0 },
  view = { x: 0, y: 0 }
let stage: Stage | undefined
let pending: AbortController | undefined
let disposed = false
let raf = 0,
  previous = 0
let drag: { id: number; kind: 'rail' | 'stage'; start: number; y: number } | undefined
const now = () => performance.now()
const ready = () => status.value === 'ready'
function schedule() {
  if (!raf && !disposed && ready() && !document.hidden) raf = requestAnimationFrame(tick)
}
function tick(stamp: number) {
  raf = 0
  if (!stage || !ready()) return
  if (
    previous &&
    stamp - previous < 30 &&
    !clock.running &&
    !drag &&
    !simple.value &&
    !complete.value &&
    Math.abs(aim.x - view.x) + Math.abs(aim.y - view.y) < 0.001
  ) {
    schedule()
    return
  }
  const dt = previous ? Math.min(100, Math.max(0, stamp - previous)) : 16
  previous = stamp
  const angle = clock.advance(stamp, dt, simple.value)
  progress.value = clock.value
  celebrating.value = clock.celebrating
  const follow = 1 - Math.exp(-dt / 130)
  if (simple.value) {
    view.x = view.y = 0
  } else if (!drag) {
    view.x += (aim.x - view.x) * follow
    view.y += (aim.y - view.y) * follow
  }
  const shifting =
    !simple.value && !drag && Math.abs(aim.x - view.x) + Math.abs(aim.y - view.y) > 0.001
  try {
    stage.render({
      p: clock.value,
      t: stamp * 0.001,
      angle,
      x: view.x,
      y: view.y,
      reduced: simple.value,
    })
  } catch (error) {
    unavailable(error)
    return
  }
  if (clock.running || shifting || (!simple.value && !complete.value && !drag)) schedule()
}
function seek(p: number) {
  clock.seek(p, now(), simple.value)
  progress.value = clock.value
  schedule()
}
function reset() {
  drag = undefined
  clock.seek(0, now())
  progress.value = previous = view.x = view.y = aim.x = aim.y = 0
  celebrating.value = false
}
const hasFrame = ref(false)
function unavailable(error?: unknown) {
  if (disposed) return
  pending?.abort()
  transition?.skipTransition()
  if (error) console.warn('当前无法展示实时模型', error)
  status.value = 'static'
  meal.value = selected.value
  hasFrame.value = false
  showStill.value = true
  reset()
}

async function change(next: Meal, first = false) {
  if (!first && next === selected.value && status.value !== 'static') return
  selected.value = next
  if (contextLost.value) {
    unavailable()
    return
  }

  pending?.abort()
  transition?.skipTransition()
  const fetcher = (pending = new AbortController())
  const { signal } = fetcher
  // Hold the last rendered frame and its reading until the replacement is drawn.
  const switching = hasFrame.value
  status.value = 'loading'
  drag = undefined
  celebrating.value = false
  const timer = window.setTimeout(() => {
    if (!signal.aborted) unavailable()
  }, 18000)

  try {
    if (!stage) {
      const { createStage } = await import('./stage')
      if (signal.aborted || !canvas.value) return
      stage = createStage(canvas.value)
    }
    const renderer = stage
    await renderer.load(next, signal)
    if (signal.aborted) return
    const reveal = async () => {
      if (signal.aborted || contextLost.value) return
      renderer.render({ p: 0, t: now() * 0.001, x: 0, y: 0, angle: 0, reduced: simple.value })
      reset()
      meal.value = next
      hasFrame.value = true
      showStill.value = false
      status.value = 'ready'
      await nextTick()
      schedule()
    }
    if (switching && !simple.value && document.startViewTransition && !document.hidden) {
      const wipe = document.startViewTransition(reveal)
      transition = wipe
      void wipe.finished
        .catch(() => {})
        .then(() => {
          if (transition === wipe) transition = undefined
        })
      await wipe.updateCallbackDone
    } else {
      await reveal()
    }
  } catch (error) {
    if (!signal.aborted) unavailable(error)
  } finally {
    clearTimeout(timer)
  }
}
function wheel(e: WheelEvent) {
  if (
    !ready() ||
    drag ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    !e.deltaY ||
    Math.abs(e.deltaX) > Math.abs(e.deltaY)
  )
    return
  e.preventDefault()
  clock.scroll(wheelPixels(e.deltaY, e.deltaMode, window.innerHeight), now(), simple.value)
  schedule()
}
function move(e: PointerEvent) {
  if (drag) {
    if (e.pointerId !== drag.id) return
    if (drag.kind === 'rail') seek(railValue(e))
    else seek(drag.start + (e.clientY - drag.y) / (innerHeight * 0.63))
  } else if (!simple.value && e.pointerType !== 'touch') {
    aim.x = (2 * e.clientX) / innerWidth - 1
    aim.y = 1 - (2 * e.clientY) / innerHeight
    schedule()
  }
}
function railValue(e: PointerEvent) {
  const { left, width } = track.value!.getBoundingClientRect()
  return (e.clientX - left) / width
}
function grab(e: PointerEvent, kind: 'stage' | 'rail') {
  if (!ready() || drag || e.button !== 0 || !e.isPrimary) return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  drag = { kind, id: e.pointerId, start: clock.value, y: e.clientY }
  if (kind === 'rail') {
    el.focus({ preventScroll: true })
    const width = el.getBoundingClientRect().width
    seek(nearest(dish.value.levels, railValue(e), Math.min(0.03, 6 / width)))
  } else seek(clock.value)
}
function release(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  if (drag.kind === 'rail') seek(nearest(dish.value.levels, clock.value, 0.03))
  drag = undefined
  schedule()
}
function leave() {
  if (!drag) {
    aim.x = aim.y = 0
    schedule()
  }
}
function stepKey(e: KeyboardEvent) {
  if (!ready() || e.altKey || e.ctrlKey || e.metaKey) return
  const target = keyPosition(e.key, dish.value.levels, clock.value)
  if (target === undefined) return
  e.preventDefault()
  seek(target)
}
function replay() {
  if (!ready()) return
  clock.replay(now(), simple.value)
  celebrating.value = false
  schedule()
}
function motionChanged() {
  simple.value = reduced.matches
  aim.x = aim.y = 0
  schedule()
}
function visibility() {
  if (document.hidden) {
    cancelAnimationFrame(raf)
    raf = 0
  } else {
    previous = 0
    schedule()
  }
}
function lost(e: Event) {
  e.preventDefault()
  contextLost.value = true
  unavailable()
}
function restored() {
  if (disposed || !contextLost.value) return
  // Rebuild environment maps and shaders against the restored context.
  stage?.dispose(false)
  stage = undefined
  contextLost.value = false
  void change(selected.value, true)
}
onMounted(() => {
  screen.value?.addEventListener('wheel', wheel, { passive: false })
  canvas.value?.addEventListener('webglcontextlost', lost)
  canvas.value?.addEventListener('webglcontextrestored', restored)
  window.addEventListener('resize', schedule)
  document.addEventListener('visibilitychange', visibility)
  reduced.addEventListener('change', motionChanged)
  void change(meal.value, true)
})
onBeforeUnmount(() => {
  disposed = true
  pending?.abort()
  transition?.skipTransition()
  cancelAnimationFrame(raf)
  screen.value?.removeEventListener('wheel', wheel)
  canvas.value?.removeEventListener('webglcontextlost', lost)
  canvas.value?.removeEventListener('webglcontextrestored', restored)
  window.removeEventListener('resize', schedule)
  document.removeEventListener('visibilitychange', visibility)
  reduced.removeEventListener('change', motionChanged)
  stage?.dispose()
})
</script>

<template>
  <main
    ref="screen"
    class="meal-home"
    :class="[meal, status, { celebrating, 'has-frame': hasFrame }]"
    aria-label="轻衡互动首页"
    @pointermove="move"
    @pointerup="release"
    @pointercancel="release"
    @lostpointercapture="release"
    @pointerleave="leave"
  >
    <canvas
      ref="canvas"
      :aria-label="dish.title"
      :aria-hidden="!hasFrame"
      role="img"
      @pointerdown="grab($event, 'stage')"
    ></canvas>
    <img v-if="showStill" class="still" :src="fallback" :alt="dish.title" />
    <header>
      <h1><LeafMark />轻衡</h1>
      <a class="journal" href="#/today"
        >进入饮食记录
        <svg viewBox="0 0 24 24"><path d="M5 19 19 5M5 5h14v14" /></svg>
      </a>
    </header>
    <section
      class="next"
      aria-live="polite"
      aria-atomic="true"
      :class="{ done: complete || !hasFrame }"
    >
      <template v-if="hasFrame">
        <p>
          {{ complete ? '已装盘' : '下一步' }} <span>{{ step }}</span>
        </p>
        <h2 :key="caption">{{ caption }}</h2>
      </template>
      <template v-else-if="status === 'static'">
        <p>静态预览</p>
        <h2>{{ dish.title }}</h2>
      </template>
    </section>
    <p v-if="ready()" class="hint">
      <svg viewBox="0 0 26 38" aria-hidden="true">
        <rect x="2" y="2" width="22" height="34" rx="11" />
        <path v-if="complete" d="m8 16 5-5 5 5m-5-5v14" />
        <path v-else class="scroll" d="M13 10v6" />
      </svg>
      {{ complete ? '已完成 · 向上滚动展开' : '滚动或拖动，组合这一餐' }}
    </p>
    <p
      v-else-if="status === 'loading'"
      class="loading-note"
      :class="{ side: hasFrame || showStill }"
      role="status"
    >
      <LeafMark />正在准备{{ menu[selected].name }}…
    </p>
    <p v-else-if="contextLost" class="hint" role="status">3D 恢复后将自动继续</p>
    <button v-else class="retry" @click="change(selected)">重试 3D ↻</button>
    <footer>
      <nav aria-label="切换餐次">
        <button
          v-for="item in meals"
          :key="item"
          :aria-pressed="selected === item"
          @click="change(item)"
        >
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path
              v-if="item === 'breakfast'"
              d="M2 23h28M6 28h20M7 20a9 9 0 0 1 18 0M16 3v4M6 7l3 3m17-3-3 3M1 15l3 1m27-1-3 1"
            />
            <g v-else-if="item === 'lunch'">
              <circle cx="16" cy="16" r="8" />
              <path
                d="M16 1v4m0 22v4M1 16h4m22 0h4M5.4 5.4l3 3m15.2 15.2 3 3M5.4 26.6l3-3m15.2-15.2 3-3"
              />
            </g>
            <path
              v-else
              d="M27.5 20.5A12.3 12.3 0 0 1 12.5 4a12.7 12.7 0 1 0 15 16.5ZM22 2v10m-5-5h10"
            />
          </svg>
          {{ menu[item].name }}
        </button>
      </nav>
      <div v-if="hasFrame" class="controls" @keydown="stepKey">
        <span class="percent">{{ percent }}%</span>
        <div
          ref="track"
          role="slider"
          :tabindex="ready() ? 0 : -1"
          :aria-disabled="!ready()"
          class="rail"
          :style="{ '--progress': progress * 100 + '%' }"
          :aria-label="dish.name + '装盘进度'"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="percent"
          :aria-valuetext="percent + '%，' + (complete ? '已装盘' : '下一步') + '，' + caption"
          @pointerdown="grab($event, 'rail')"
        >
          <i
            v-for="(k, i) in dish.levels"
            :key="k"
            :style="{ left: k * 100 + '%' }"
            :class="{ reached: i <= current }"
          ></i>
          <b></b>
        </div>
        <button
          class="replay"
          :disabled="!ready()"
          :aria-label="simple ? '重新开始' : '重播'"
          :title="simple ? '重新开始' : '重播'"
          @click="replay"
        >
          <svg viewBox="0 0 32 32"><path d="M4 4v8h8M4.6 12a12 12 0 1 1 .6 9" /></svg>
        </button>
      </div>
    </footer>
  </main>
</template>

<style scoped>
.meal-home {
  --ink: #9a1436;
  --paper: #fffaf0;
  --track: #a96e76;
  --edge: clamp(32px, 4.25vw, 112px);
  --inset: clamp(18px, 5.1vh, 78px);
  --body: clamp(15px, 1.24vw, 24px);
  position: relative;
  isolation: isolate;
  height: 100dvh;
  overflow: hidden;
  user-select: none;
  background-color: var(--paper);
  color: var(--ink);
  font-size: var(--body);
  line-height: 1.4;
}
.meal-home.lunch {
  --ink: #701931;
  --paper: #e9f4e6;
  --track: #956b75;
}
.meal-home.dinner {
  --ink: #fffaf0;
  --paper: #4a071c;
  --track: #be8796;
}
.meal-home:before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.breakfast:before {
  background:
    radial-gradient(ellipse at 35% 13%, #fff0ce80, transparent 40%),
    linear-gradient(
      19deg,
      transparent 14%,
      #f8dfbb33 32%,
      transparent 43% 56%,
      #f0dbb737 75%,
      transparent 94%
    );
}
.lunch:before {
  background:
    radial-gradient(ellipse at 48% 34%, #ffffee9c, transparent 55%),
    linear-gradient(178deg, #e3f3df00 57%, #b7d4b034 95%);
}
.dinner:before {
  background:
    radial-gradient(ellipse at 50% 44%, #7c173559 0%, transparent 58%),
    linear-gradient(0deg, #29000e7a, transparent 38%);
}
canvas,
.still {
  display: block;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: pinch-zoom;
}
canvas {
  cursor: grab;
}
canvas:active {
  cursor: grabbing;
}
.meal-home:not(.has-frame) canvas {
  visibility: hidden;
}
.loading canvas,
.loading .controls {
  pointer-events: none;
}
.loading .controls * {
  pointer-events: none;
  opacity: 1;
  color: inherit;
}
.still {
  margin: auto;
  object-fit: contain;
  pointer-events: none;
}
header,
footer {
  position: absolute;
  left: var(--edge);
  right: var(--edge);
  display: flex;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
}
header {
  top: var(--inset);
}
h1,
h2,
p {
  margin: 0;
}
h1,
.journal,
.hint,
.controls,
nav,
button,
.loading-note {
  display: flex;
  align-items: center;
}
h1 {
  font-weight: 700;
  line-height: 1;
  font-size: clamp(29px, min(2.3vw, 4.6vh), 50px);
  letter-spacing: 0.015em;
  gap: 0.3em;
}
h1 :deep(.leaf-mark) {
  width: 1.38em;
  height: 1.1em;
}
button,
a,
.rail {
  pointer-events: auto;
  touch-action: manipulation;
  cursor: pointer;
}
button:focus-visible,
a:focus-visible,
.rail:focus-visible {
  outline: 3px solid var(--ink);
  outline-offset: 6px;
}
.journal {
  background: var(--ink);
  border-radius: 99px;
  padding: 0.68em 1.23em;
  font-weight: 700;
  line-height: 1.38;
  color: var(--paper);
  text-decoration: none;
  gap: 0.82em;
  transition:
    transform 0.24s,
    box-shadow 0.24s;
}
.journal:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px #4b032722;
}
.journal:active {
  transform: scale(0.98);
}
svg:not(.leaf-mark) {
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linejoin: round;
  stroke-linecap: round;
  width: 1.52em;
  height: 1.52em;
}
.journal svg {
  width: 1.3em;
  height: 1.3em;
}
.celebrating .journal {
  animation: balance 0.6s ease-out;
}
.next,
.hint,
.loading-note {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}
.next {
  left: calc(var(--edge) + 1.2vw);
  max-width: 24vw;
}
.next p {
  display: flex;
  align-items: baseline;
  gap: 0.69em;
  font-size: 0.96em;
  letter-spacing: 0.035em;
}
.next span,
.percent {
  font-family: Consolas, ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  font-weight: 400;
  letter-spacing: -0.02em;
}
h2 {
  font-size: clamp(25px, 2.05vw, 42px);
  margin-top: 0.32em;
  animation: appear 0.19s ease-out;
  text-wrap: balance;
}
.done h2 {
  font-size: clamp(21px, 1.76vw, 40px);
}
.hint {
  right: calc(var(--edge) + 0.8vw);
  gap: 0.62em;
  font-weight: 500;
  white-space: nowrap;
}
.hint svg {
  width: 1.26em;
  height: 1.89em;
  stroke-width: 2;
}
.scroll {
  animation: guide 2s ease-in-out infinite;
}
.loading-note {
  left: 50%;
  transform: translate(-50%, -50%);
  gap: 0.7em;
  animation: wait 1.4s ease-in-out infinite;
}
.loading-note :deep(.leaf-mark) {
  width: 1.65em;
  height: 1.4em;
}
.loading-note.side,
.retry {
  position: absolute;
  left: auto;
  top: 50%;
  right: var(--edge);
  transform: translateY(-50%);
}
.retry {
  border-bottom: 2px solid;
  font-weight: 600;
}
footer {
  bottom: var(--inset);
}
button {
  border: 0;
  background: transparent;
  padding: 0;
  justify-content: center;
  gap: 0.36em;
  min-height: 44px;
}
nav {
  gap: clamp(20px, 2.72vw, 68px);
  font-size: 1.06em;
}
nav button {
  position: relative;
  padding: 0.4em 0;
  transition: transform 0.18s;
}
nav button:hover {
  transform: translateY(-2px);
}
nav button:after {
  position: absolute;
  content: '';
  bottom: -0.32em;
  left: 2%;
  width: 96%;
  height: 2px;
  background: currentColor;
  transform: scaleX(0);
  transition: transform 0.26s;
}
nav button[aria-pressed='true'] {
  font-weight: 700;
}
nav [aria-pressed='true']:after {
  transform: scaleX(1);
}
.controls {
  gap: 1.2em;
}
.rail {
  width: clamp(160px, 15.8vw, 430px);
  height: 44px;
  position: relative;
  touch-action: none;
  border-radius: 24px;
}
.rail:focus-visible {
  outline: none;
}
.rail:focus-visible b {
  outline-offset: 4px;
  outline: 2px solid var(--ink);
}
.rail:before,
.rail:after,
.rail b,
.rail i {
  content: '';
  position: absolute;
  top: 50%;
  pointer-events: none;
}
.rail:before,
.rail:after {
  width: 100%;
  height: 3px;
  transform: translateY(-50%);
  background: var(--track);
  border-radius: 5px;
}
.rail:after {
  background: var(--ink);
  width: var(--progress);
}
.rail i {
  width: 2px;
  height: 0.66em;
  transform: translate(-50%, -50%);
  border-radius: 5px;
  background: var(--track);
}
.rail i.reached {
  background: var(--ink);
}
.rail b {
  left: var(--progress);
  width: 1.1em;
  height: 1.1em;
  border: 0.36em solid var(--ink);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: var(--paper);
  z-index: 1;
  transition: box-shadow 0.16s;
}
.rail:hover b,
.rail:active b {
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--ink) 14%, transparent);
}
.replay {
  width: 44px;
  margin-right: -0.6em;
  border-radius: 50%;
}
.replay svg {
  transition: transform 0.4s;
}
.replay:hover svg {
  transform: rotate(-65deg);
}
@keyframes balance {
  0%,
  100% {
    box-shadow: 0 0 0 0 #f5bc5400;
  }
  50% {
    box-shadow:
      0 0 0 6px #f1bf6270,
      0 0 34px #ffc15b73;
  }
}
@keyframes appear {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes guide {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(6px);
  }
}
@keyframes wait {
  50% {
    opacity: 0.5;
  }
}
@media (max-width: 1100px), (max-height: 660px) {
  .meal-home {
    --edge: 3.45vw;
    --body: 14px;
    --inset: 3.5vh;
  }
  .hint {
    right: var(--edge);
  }
  nav button:after {
    bottom: 0;
  }
}
@media (max-width: 780px) {
  .next {
    left: 3vw;
  }
  .hint {
    max-width: 21vw;
    white-space: normal;
  }
  .hint svg {
    flex-shrink: 0;
  }
  nav {
    gap: 14px;
  }
  .controls {
    gap: 12px;
  }
  .rail {
    width: 20vw;
  }
  h2,
  .done h2 {
    font-size: 19px;
  }
  nav svg {
    display: none;
  }
}
@media (max-width: 540px) {
  .hint {
    display: none;
  }
  .next {
    top: 17%;
    max-width: 42vw;
  }
  .next h2 {
    font-size: 15px;
  }
  .controls {
    position: absolute;
    bottom: 48px;
    right: 0;
  }
  .rail {
    width: 41vw;
  }
  .journal {
    font-size: 12px;
  }
  h1 {
    font-size: 22px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .meal-home,
  .meal-home *,
  .meal-home *:after {
    transition: none !important;
    animation: none !important;
  }
}
</style>

<style>
/* Each side of the reveal keeps its own background, type and progress rail. */
html:has(.meal-home)::view-transition {
  pointer-events: none;
}
html:has(.meal-home)::view-transition-old(root),
html:has(.meal-home)::view-transition-new(root) {
  mix-blend-mode: normal;
  animation: none;
}
html:has(.meal-home)::view-transition-new(root) {
  animation: qh-reveal 440ms cubic-bezier(0.4, 0, 0.2, 1) both;
}
@keyframes qh-reveal {
  /* Straighten the edges before they reach the text and the horizontal rail. */
  from {
    clip-path: inset(50% 50% round 50%);
  }
  42% {
    clip-path: inset(-24% 34% round 0%);
  }
  to {
    clip-path: inset(-24% 0% round 0%);
  }
}
</style>
