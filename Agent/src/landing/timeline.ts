export const menu = {
  breakfast: {
    name: '早餐',
    title: '牛油果鸡蛋三明治',
    levels: [0, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
    actions: ['底层吐司', '芝士', '生菜', '番茄', '牛油果', '煎蛋', '顶层吐司'],
  },
  lunch: {
    name: '午餐',
    title: '三文鱼饭碗',
    levels: [0, 0.18, 0.34, 0.55, 0.7, 0.85, 1],
    actions: ['毛豆和萝卜片', '黄瓜', '三文鱼', '西兰花', '小番茄', '牛油果'],
  },
  dinner: {
    name: '晚餐',
    title: '番茄意大利面',
    levels: [0, 0.35, 0.5, 0.65, 0.8, 1],
    actions: ['意面收拢', '蘑菇落位', '番茄落位', '淋番茄酱', '芝士和罗勒'],
  },
}
export type Meal = keyof typeof menu
export const meals = Object.keys(menu) as Meal[]
export function localMeal(hour: number): Meal {
  return hour < 5 || hour >= 17 ? 'dinner' : hour < 11 ? 'breakfast' : 'lunch'
}
export const clamp = (x: number) => Math.max(0, Math.min(1, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function ease(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function nearest(levels: number[], value: number, tolerance: number) {
  const hit = levels.reduce((best, k) => (Math.abs(k - value) < Math.abs(best - value) ? k : best))
  return Math.abs(hit - value) <= tolerance + 1e-9 ? hit : clamp(value)
}
// All menu stops are exact tenths of a percent. Use one reading for the
// caption, ticks and screen reader, even after many subpixel wheel deltas.
export function readProgress(levels: number[], value: number) {
  const tenths = value === 1 ? 1000 : Math.min(999, Math.floor(value * 1000 + 1e-7))
  const current = levels.filter((k) => Math.round(k * 1000) <= tenths).length - 1
  return { current, percent: tenths / 10 }
}
export function keyPosition(key: string, levels: number[], value: number) {
  if (key === 'Home') return 0
  if (key === 'End') return 1
  if (key === 'ArrowUp' || key === 'ArrowRight') return levels.find((k) => k > value + 1e-7) ?? 1
  if (key === 'ArrowLeft' || key === 'ArrowDown')
    return levels.reduce((prev, k) => (k < value - 1e-7 ? k : prev), 0)
}
export function wheelPixels(delta: number, mode: number, height: number) {
  return delta * (mode === 1 ? 16 : mode === 2 ? height : 1)
}
export function plateAngle(elapsed: number) {
  if (elapsed < 0 || elapsed >= 600) return 0
  if (elapsed < 140) return 1.5 * ease(0, 140, elapsed)
  if (elapsed < 320) return mix(1.5, -0.6, ease(140, 320, elapsed))
  return mix(-0.6, 0, ease(320, 600, elapsed))
}

// Input, clock and motion are separate from rendering. All views use value, never target.
export class Timeline {
  value = 0
  private target = 0
  private replayAt: number | null = null
  private armed = true
  private finishedAt: number | null = null
  get playing() {
    return this.replayAt !== null
  }
  get running() {
    return this.playing || this.value !== this.target || this.finishedAt !== null
  }
  get celebrating() {
    return this.finishedAt !== null
  }
  private display(p: number, now: number, reduced: boolean) {
    if (p < 1) this.finishedAt = null
    if (p < 0.95) this.armed = true
    if (p === 1 && this.value < 1 && this.armed) {
      if (!reduced) this.finishedAt = now
      this.armed = false
    }
    this.value = p
  }
  seek(p: number, now: number, reduced = false) {
    this.replayAt = null
    this.target = clamp(p)
    this.display(this.target, now, reduced)
  }
  replay(now: number, reduced: boolean) {
    this.seek(0, now, reduced)
    if (!reduced) this.replayAt = now
  }
  scroll(pixels: number, now: number, reduced = false) {
    if (!pixels) return
    if (this.playing || (this.target - this.value) * pixels < 0) this.target = this.value
    this.replayAt = null
    const next = clamp(this.target + pixels / 1200)
    this.target = next < 1e-10 ? 0 : next > 1 - 1e-10 ? 1 : next
    if (this.target < 1) this.finishedAt = null
    if (reduced) this.seek(this.target, now, true)
  }
  advance(now: number, dt: number, reduced: boolean) {
    if (reduced) {
      this.finishedAt = null
      this.seek(this.playing ? this.value : this.target, now, true)
    } else if (this.replayAt !== null) {
      this.target = clamp((now - this.replayAt) / 6000)
      this.display(this.target, now, false)
      if (this.value === 1) this.replayAt = null
    } else if (this.value !== this.target) {
      const rest = (this.value - this.target) * Math.exp(-dt / 100)
      this.display(Math.abs(rest) < 0.001 ? this.target : this.target + rest, now, false)
    }
    if (this.finishedAt === null) return 0
    const elapsed = now - this.finishedAt
    if (elapsed >= 600) this.finishedAt = null
    return plateAngle(elapsed)
  }
}
