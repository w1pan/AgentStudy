import { describe, expect, it } from 'vitest'
import { showLanding } from '../entry'
import {
  Timeline,
  keyPosition,
  localMeal,
  meals,
  menu,
  nearest,
  plateAngle,
  readProgress,
  wheelPixels,
} from '../landing/timeline'

describe('entry without journal initialization', () => {
  it('keeps phone, ambiguous pointers and direct links out of 3D', () => {
    expect(showLanding('', true, 'Windows')).toBe(true)
    expect(showLanding('', false, 'Windows')).toBe(false)
    for (const ua of ['iPhone', 'Android', 'iPad', 'Mobile Safari'])
      expect(showLanding('', true, ua)).toBe(false)
    for (const route of ['#/today', '#/records', '#/profile'])
      expect(showLanding(route, true, 'Windows')).toBe(false)
  })
  it('selects from device time at the three boundaries', () => {
    expect([4, 5, 10, 11, 16, 17, 23].map(localMeal)).toEqual([
      'dinner',
      'breakfast',
      'breakfast',
      'lunch',
      'lunch',
      'dinner',
      'dinner',
    ])
  })
})
describe('meal timeline', () => {
  it.each(meals)('keeps %s labels and stops in sync after segmented wheel input', (id) => {
    const { levels } = menu[id]
    const timeline = new Timeline()
    let prev = 0
    for (const stop of [...levels, ...levels.slice(0, -1).reverse()]) {
      timeline.scroll(Math.round((stop - prev) * 1200), 0)
      timeline.advance(1200, 1200, false)
      expect(readProgress(levels, timeline.value)).toEqual({
        percent: Math.round(stop * 1000) / 10,
        current: levels.indexOf(stop),
      })
      prev = stop
    }
  })
  it('does not announce a step or completion just before reaching it', () => {
    const { levels } = menu.lunch
    expect(readProgress(levels, 0.339999)).toEqual({ current: 1, percent: 33.9 })
    expect(readProgress(levels, 0.18 + 0.16)).toEqual({ current: 2, percent: 34 })
    expect(readProgress(levels, 0.999999999999)).toEqual({ current: 5, percent: 99.9 })
  })
  it.each(meals)('supports every stop in both directions for %s', (id) => {
    const { levels, actions } = menu[id]
    expect(levels.length).toBe(actions.length + 1)
    expect(keyPosition('Home', levels, 1)).toBe(0)
    expect(keyPosition('End', levels, 0)).toBe(1)
    levels.forEach((p, i) => {
      expect(keyPosition('ArrowUp', levels, p)).toBe(levels[i + 1] ?? 1)
      expect(keyPosition('ArrowLeft', levels, p)).toBe(levels[i - 1] ?? 0)
    })
  })
  it('keeps fractional deltas and maps line and page inputs to CSS pixels', () => {
    expect(wheelPixels(0.25, 0, 800)).toBe(0.25)
    expect(wheelPixels(3, 1, 800)).toBe(48)
    expect(wheelPixels(1, 2, 800)).toBe(800)
    const t = new Timeline()
    for (let i = 0; i < 1200; i++) t.scroll(0.25, 0)
    t.advance(1000, 1000, false)
    expect(t.value).toBeCloseTo(0.25)
    expect(nearest(menu.breakfast.levels, 0.22, 0.03)).toBe(0.25)
    expect(nearest(menu.breakfast.levels, 0.219, 0.03)).toBe(0.219)
  })
  it('damps by elapsed time and reverses at the displayed position immediately', () => {
    const t = new Timeline()
    t.scroll(1200, 0)
    t.advance(100, 100, false)
    expect(t.value).toBeCloseTo(1 - Math.exp(-1))
    const before = t.value
    t.scroll(-20, 100)
    t.advance(116, 16, false)
    expect(t.value).toBeLessThan(before)
  })
  it('holds at the end and re-arms only below 95%', () => {
    const t = new Timeline()
    t.seek(1, 0)
    t.scroll(3000, 100)
    expect(t.advance(140, 140, false)).toBe(1.5)
    expect(t.advance(320, 180, false)).toBeCloseTo(-0.6)
    expect(t.advance(600, 280, false)).toBe(0)
    expect(t.running).toBe(false)
    t.scroll(-12, 601)
    t.advance(1200, 599, false)
    expect(t.value).toBeCloseTo(0.99)
    t.seek(1, 1201)
    expect(t.celebrating).toBe(false)
    t.seek(0.94, 1202)
    t.seek(1, 1203)
    expect(t.celebrating).toBe(true)
    t.scroll(-80, 1204)
    expect(t.celebrating).toBe(false)
    expect(plateAngle(601)).toBe(0)
  })
  it('yields replay to manual input and disables motion on request', () => {
    const t = new Timeline()
    t.replay(0, false)
    t.advance(3000, 16, false)
    expect(t.value).toBe(0.5)
    t.scroll(120, 3001)
    t.advance(6800, 3700, false)
    expect(t.value).toBe(0.6)
    expect(t.playing).toBe(false)
    t.replay(7000, true)
    expect(t.running).toBe(false)
    expect(t.value).toBe(0)
    t.scroll(1200, 7001, true)
    expect(t.value).toBe(1)
    expect(t.celebrating).toBe(false)
  })
})
