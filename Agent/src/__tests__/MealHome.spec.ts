import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MealHome from '../landing/MealHome.vue'

const stage = vi.hoisted(() => ({
  load: vi.fn(async (_meal: string, _signal: AbortSignal) => {}),
  render: vi.fn(),
  dispose: vi.fn(),
}))
vi.mock('../landing/stage', () => ({ createStage: () => stage }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(Date.prototype, 'getHours').mockReturnValue(7)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function open() {
  const home = mount(MealHome)
  await vi.dynamicImportSettled()
  await flushPromises()
  expect(home.classes()).toContain('ready')
  return home
}

it('holds the current picture and disables controls until the next frame can be drawn', async () => {
  const home = await open()
  try {
    let finish!: () => void
    stage.load.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    await home.findAll('nav button')[1]!.trigger('click')
    expect(home.classes()).toContain('has-frame')
    expect(home.classes()).toContain('breakfast')
    expect(home.get('[role="slider"]').attributes('aria-disabled')).toBe('true')
    expect(home.get('.replay').attributes('disabled')).toBeDefined()
    finish()
    await flushPromises()
    expect(home.classes()).toContain('lunch')
    expect(stage.render).toHaveBeenCalledTimes(2)
    await home.get('.replay').trigger('click')
    await home.get('.replay').trigger('keydown', { key: 'ArrowRight' })
    expect(home.get('[role="slider"]').attributes('aria-valuenow')).toBe('18')
  } finally {
    home.unmount()
  }
})

it('uses stills while the GPU is unavailable and restores only the latest choice', async () => {
  const home = await open()
  try {
    await home.get('canvas').trigger('webglcontextlost')
    await home.findAll('nav button')[1]!.trigger('click')
    await home.findAll('nav button')[2]!.trigger('click')
    expect(stage.load).toHaveBeenCalledTimes(1)
    expect(home.find('[role="slider"]').exists()).toBe(false)
    expect(home.get('.still').attributes('alt')).toBe('番茄意大利面')
    expect(home.get('.journal').attributes('href')).toBe('#/today')
    await home.get('canvas').trigger('webglcontextrestored')
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(stage.dispose).toHaveBeenCalledWith(false)
    expect(stage.load).toHaveBeenLastCalledWith('dinner', expect.any(AbortSignal))
    expect(home.classes()).toContain('ready')
    expect(home.find('.still').exists()).toBe(false)
  } finally {
    home.unmount()
  }
})

it('keeps a failed first draw out of ready state and allows retry on the same meal', async () => {
  const home = await open()
  try {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stage.render.mockImplementationOnce(() => {
      throw Error('frame failed')
    })
    await home.findAll('nav button')[1]!.trigger('click')
    await flushPromises()
    expect(home.classes()).toContain('static')
    await home.get('.retry').trigger('click')
    await flushPromises()
    expect(home.classes()).toContain('ready')
    expect(home.classes()).toContain('lunch')
  } finally {
    home.unmount()
  }
})
