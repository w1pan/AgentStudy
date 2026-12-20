// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Box3, DoubleSide, Mesh, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { layers, pasta, riceBowl } from '../landing/poses'

function bytes(file: string) {
  return new Uint8Array(readFileSync(resolve('src/landing/models', file))).buffer
}

async function scene(name: string) {
  return (await new GLTFLoader().parseAsync(bytes(name + '-Web.glb'), '')).scene
}

it('keeps the cheese and leaves apart and anchors the growing sauce to the actual coil', async () => {
  const model = await scene('Dinner')
  const open = layers(model, 'dinner')
  const pose = pasta(open, layers(await scene('Dinner-plated'), 'dinner'), bytes('pasta.bin'))
  const [sauce, stream] = open[4]!.children as Mesh[]
  const garnish = open[5]!.children.filter((m) => !m.name.includes('flecks'))
  expect(garnish).toHaveLength(5)
  const fromAbove = new Raycaster(new Vector3(0.35, 4, 0.25), new Vector3(0, -1, 0))
  const material = sauce!.material
  if (Array.isArray(material)) throw Error('Expected a single sauce surface')
  material.side = DoubleSide

  for (const p of [0.65, 0.67, 0.68, 0.7, 0.72, 0.76, 0.8, 1, 0.8, 0.7, 0.67, 0.65]) {
    pose({ p, t: 6 * p, reduced: false })
    model.updateMatrixWorld(true)
    expect(stream!.visible).toBe(p > 0.65 && p < 0.8)
    expect(sauce!.visible).toBe(p >= 0.67)
    if (p <= 0.72) {
      const boxes = garnish.map((o) => new Box3().setFromObject(o, true))
      for (let i = 0; i < 3; i++) {
        for (const other of boxes.slice(i + 1)) expect(boxes[i]!.intersectsBox(other)).toBe(false)
      }
    }
    if (!sauce!.visible) continue
    const noodle = fromAbove.intersectObjects(open[1]!.children)[0]!.point.y
    const [top, bottom] = fromAbove.intersectObject(sauce!)
    expect(top!.point.y).toBeGreaterThanOrEqual(noodle)
    expect(bottom!.point.y).toBeLessThanOrEqual(noodle)
  }
})

it('lands all four scallions while sesame fades, then restores their original positions', async () => {
  const model = await scene('Lunch')
  const groups = layers(model, 'lunch')
  const pose = riceBowl(groups)
  const [seeds, ...slices] = groups[7]!.children
  expect(slices).toHaveLength(4)
  const positions = (p: number) => {
    pose({ p, t: 0, reduced: true })
    return slices.map((o) => o.position.clone())
  }
  const start = positions(0)
  const finish = positions(1)
  expect(seeds!.visible).toBe(false)
  expect(slices.every((s) => s.visible && s.castShadow)).toBe(true)
  expect(finish.every((v, i) => v.y < start[i]!.y && v.y > 1.7)).toBe(true)
  expect(positions(0)).toEqual(start)
  expect(seeds!.visible).toBe(true)
})
