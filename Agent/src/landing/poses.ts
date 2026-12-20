import * as T from 'three'
import { animatedPasta } from './spaghetti'
import { clamp, ease, menu, mix, type Meal } from './timeline'

type XYZ = [number, number, number]
type Pose = { p: number; t: number; reduced: boolean }
export type Frame = Pose & { angle: number; x: number; y: number }
export type Motion = (frame: Pose) => void

export function layers(scene: T.Object3D, type: Meal) {
  const root = scene.children[0]
  if (!root?.userData.design) throw Error('缺少餐食分组')
  const groups = root.children.slice().sort((a, b) => parseInt(a.name) - parseInt(b.name))
  const times = menu[type].levels
  for (const [i, value] of times.entries()) {
    const group = groups[i]
    if (!group || parseInt(group.name) !== i || (i > 0 && group.userData.landAt !== value))
      throw Error('食材与落位点不匹配')
  }
  return groups
}
function beat(meal: Meal, n: number, p: number) {
  const levels = menu[meal].levels
  return ease(levels[n - 1]!, levels[n]!, p)
}
function bob(frame: Pose, i: number) {
  return frame.reduced ? 0 : 0.028 * Math.sin(frame.t * 1.43 + i * 1.89)
}
function moveTo(node: T.Object3D, position: XYZ, angles: XYZ, scale?: XYZ) {
  const start = node.position.clone(),
    rotation = node.quaternion.clone(),
    size = node.scale.clone()
  const end = new T.Vector3(...position),
    spin = new T.Quaternion().setFromEuler(new T.Euler(...angles))
  const finalSize = scale ? new T.Vector3(...scale) : size
  return (q: number, y = 0, arc = 0) => {
    node.position.lerpVectors(start, end, q)
    node.position.y += y + arc * q * (1 - q) * 4
    node.quaternion.slerpQuaternions(rotation, spin, q)
    node.scale.lerpVectors(size, finalSize, q)
  }
}

// Bring all remaining food down by exactly the air gap that has just closed.
// An ingredient travelling to its own seat inherits movement of every lower layer.
function column(nodes: T.Object3D[], goals: number[]) {
  const air = nodes.map((layer, i) => layer.position.y - goals[i]!)
  return (steps: number[]) => {
    let carry = 0
    for (let i = 1; i < nodes.length; i++) {
      carry += (air[i]! - air[i - 1]!) * (1 - steps[i]!)
      nodes[i]!.position.y = goals[i]! + carry
    }
  }
}
function crumbs(group: T.Object3D, range: number, gain: number) {
  group.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.castShadow = false
      // Some garnish primitives share the colour material of the cucumber.
      o.material = o.material.clone()
      o.material.transparent = true
      o.material.depthWrite = false
    }
  })
  return (frame: Pose) => {
    const { p } = frame
    const q = ease(0, 1, p)
    group.scale.set(1 - q * 0.22, 1 - q * range, 1 - q * 0.12)
    group.position.y = bob(frame, 7) + q * gain
    group.visible = p < 0.94
    group.traverse((o) => {
      if (o instanceof T.Mesh) o.material.opacity = 1 - ease(0.58, 0.94, p)
    })
  }
}

export function sandwich(group: T.Object3D[]): Motion {
  const stack = group.slice(0, 8)
  const goals = [0, 0.387, 0.659, 0.786, 1.017, 1.265, 1.491, 1.908]
  const close = column(stack, goals)
  const land = [
    () => {},
    moveTo(group[1]!, [0, 0, 0], [0, -0.17, 0], [0.95, 1, 0.955]),
    moveTo(group[2]!, [0.015, 0, 0.092], [0, 0.45, 0], [1.06, 0.89, 1.05]),
    moveTo(group[3]!, [-0.045, 0, 0.07], [0, -0.26, 0], [1, 0.55, 1]),
    moveTo(group[4]!, [0, 0, 0.15], [0, 0, 0]),
    moveTo(group[5]!, [0.07, 0, 0.12], [0, -0.07, 0]),
    moveTo(group[6]!, [-0.025, 0, 0.125], [0, 0.01, 0], [1, 1, 1]),
    moveTo(group[7]!, [-0.025, 0, -0.055], [0, 0.095, 0.007], [0.965, 1, 0.96]),
  ]
  const tomatoes = group[4]!.children.map((node, i) =>
    moveTo(
      node,
      i ? [0.782, 0, -0.02] : [-0.776, -0.016, 0.08],
      [0, i ? 0.38 : -0.31, 0],
      [0.972, 1, 0.972],
    ),
  )
  const avocado = group[5]!.children.map((node, i) =>
    moveTo(
      node,
      [(i - 1) * 0.866, -i * 0.0004, (i - 1) * 0.085],
      [0, 1.34 + (i - 1) * 0.105, 0],
      [1, 0.93, 0.92],
    ),
  )
  const dust = crumbs(group[8]!, 0.62, -0.2)
  // The curled cheese relaxes over the toast; its centre makes contact first.
  const cheese = group[2]!.children[0] as T.Mesh<T.BufferGeometry>
  const base = cheese.geometry.getAttribute('position')
  const fold = new T.BufferAttribute(new Float32Array(base.count * 3), 3)
  for (let i = 0; i < base.count; i++) {
    const x = base.getX(i),
      y = base.getY(i),
      z = base.getZ(i)
    const edge = ease(1.18, 1.5, Math.hypot(x, z))
    fold.setXYZ(i, x, y * 0.58 + 0.023 - edge * 0.063, z)
  }
  cheese.geometry.morphAttributes.position = [fold]
  cheese.updateMorphTargets()
  return (frame) => {
    const steps = stack.map((_, i) => (i === 0 ? 1 : beat('breakfast', i, frame.p)))
    for (let i = 1; i < stack.length; i++) land[i]!(steps[i]!)
    close(steps)
    for (let i = 1; i < stack.length; i++) stack[i]!.position.y += bob(frame, i) * (1 - steps[i]!)
    cheese.morphTargetInfluences![0] = ease(0.285, 0.36, frame.p)
    tomatoes.forEach((pose, i) => pose(steps[4]!, 0, i * 0.052))
    avocado.forEach((pose, i) => pose(steps[5]!, 0, i * 0.027))
    const squash = ease(0.94, 1, frame.p)
    group[6]!.children[1]!.scale.y = 1 - 0.5 * squash
    group[6]!.children[0]!.scale.set(
      1 + 0.036 * steps[6]!,
      1 - 0.055 * steps[6]!,
      1 + 0.065 * steps[6]!,
    )
    dust(frame)
  }
}

type Destination = [XYZ, XYZ, number?]
// The lunch GLB packs four scallion slices followed by sesame in one primitive.
// Separate the slices once so only the seeds fade as the bowl comes together.
function lunchGarnish(layer: T.Object3D) {
  const seeds = layer.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  const flat = seeds.geometry.toNonIndexed()
  const perSlice = 168 * 3
  const paths: [XYZ, XYZ, XYZ][] = [
    [
      [-1.22, 3.48, 1.38],
      [-0.68, 1.981, 1.06],
      [0.3, 0.8, -0.28],
    ],
    [
      [1.06, 3.63, 0.68],
      [0.85, 2.658, 0.29],
      [0.24, -0.43, 0.14],
    ],
    [
      [-1.99, 2.82, 1.09],
      [-1.43, 2.09, 0.69],
      [0.63, 0.08, -0.25],
    ],
    [
      [1.91, 2.58, 1.42],
      [0.81, 1.958, 0.96],
      [0.35, -0.65, 0.2],
    ],
  ]
  const slices = paths.map(([via, end, spin], i) => {
    const geo = new T.BufferGeometry()
    for (const [key, attr] of Object.entries(flat.attributes)) {
      const offset = perSlice * attr.itemSize
      geo.setAttribute(
        key,
        new T.BufferAttribute(
          attr.array.slice(i * offset, (i + 1) * offset),
          attr.itemSize,
          attr.normalized,
        ),
      )
    }
    geo.computeBoundingBox()
    const origin = geo.boundingBox!.getCenter(new T.Vector3())
    geo.center()
    const piece = new T.Mesh(geo, seeds.material)
    piece.name = 'Spring_onion_' + (i + 1)
    piece.receiveShadow = piece.castShadow = true
    layer.add(piece)
    const pivot = new T.Vector3(...via)
    const goal = new T.Vector3(...end)
    return (frame: Pose) => {
      const drift = ease(0.04, 0.84, frame.p)
      const land = ease(0.85 + i * 0.012, 0.965 + i * 0.01, frame.p)
      piece.position.lerpVectors(origin, pivot, drift).lerp(goal, land)
      if (i === 0) piece.position.x -= 0.8 * Math.sin(Math.PI * drift)
      if (i >= 2) piece.position.y += 0.22 * Math.sin(Math.PI * land)
      piece.position.y += (1 - land) * bob(frame, i + 7)
      piece.rotation.set(spin[0] * land, spin[1] * land, spin[2] * land)
      piece.scale.setScalar(1 - 0.28 * drift)
    }
  })
  flat.dispose()
  seeds.geometry.setDrawRange(paths.length * perSlice, Infinity)
  const dust = crumbs(seeds, 0.57, 0.44)
  return (frame: Pose) => {
    dust(frame)
    for (const update of slices) update(frame)
  }
}
export function riceBowl(group: T.Object3D[]): Motion {
  const goals: Destination[][] = [
    [],
    [
      [[-0.97, 1.989, 1.17], [0.41, -0.78, 0.18], 0.88],
      [[-0.44, 1.976, 1.46], [0.45, 0.35, 0.14], 0.92],
      [[0.095, 2.074, 1.14], [0.24, -0.24, -0.19], 0.9],
      [[0.58, 1.996, 1.49], [0.42, 0.65, -0.23], 0.9],
      [[-1.57, 1.897, 0.62], [0.41, -0.19, 0.4], 0.8],
      [[1.22, 1.83, 1.24], [0.48, 0.12, -0.28], 0.79],
    ],
    [
      [[-1.575, 2.18, -0.09], [0.59, -0.16, 0.23], 0.78],
      [[-1.41, 2.164, -0.56], [0.63, -0.2, 0.21], 0.78],
      [[-1.19, 2.134, -1.025], [0.63, -0.24, 0.18], 0.78],
      [[-0.83, 2.087, -1.36], [0.6, -0.28, 0.18], 0.78],
    ],
    [[[-0.024, 2.412, 0.21], [0.127, 0.14, -0.032], 0.661]],
    [
      [[0.12, 2.319, -1.29], [-0.2, -0.11, 0.13], 0.74],
      [[1.081, 2.282, -1.08], [-0.25, 0.14, -0.19], 0.737],
    ],
    [
      [[1.591, 2.179, 0.58], [0.8, -0.18, -0.34], 0.788],
      [[1.578, 2.185, -0.29], [0.8, 0.12, -0.34], 0.785],
    ],
    [
      [[-0.818, 2.875, 0.091], [0.055, 1.18, 0.2], 0.655],
      [[-0.245, 2.964, 0.026], [0.09, 1.31, 0.115], 0.655],
      [[0.34, 2.892, -0.074], [0.13, 1.44, 0.012], 0.655],
    ],
  ]
  const destinations = goals.map((set, i) =>
    set.map(([point, spin, scale = 1], j) => {
      // Keep the shingled order when the row turns toward the left rim.
      const node = group[i]!.children[i === 2 ? set.length - 1 - j : j]!
      const origin = group[i]!.position
      const to = moveTo(
        node,
        [point[0], point[1] - origin.y, point[2]],
        spin,
        node.scale.clone().multiplyScalar(scale).toArray(),
      )
      return (u: number, offset: number) => {
        const stagger = i === 2 ? (3 - j) * 0.107 : i === 1 && j % 2 && j < 4 ? 0.29 : 0
        to(u, offset * (1 - u), 0.036 + j * 0.008 + stagger)
        node.position.x += Math.sin(Math.PI * u) * (i === 2 ? -0.24 : i === 5 ? 0.485 : 0.078)
        if (i === 2) node.position.y += 0.132 * Math.sin(Math.PI * u)
        if (i === 4 && j === 0) node.position.y += 0.15 * Math.sin(Math.PI * u)
        if (i === 5 && j === 0) {
          node.position.x += 0.46 * Math.sin(Math.PI * u)
          node.position.z += 0.66 * Math.sin(Math.PI * u)
        }
      }
    }),
  )
  const garnish = lunchGarnish(group[7]!)
  // A soft local shadow under the low vegetables follows their real coordinates.
  // Radius and height of the elliptical receiver are expressed in model units.
  const kernels = [
    ...group[1]!.children,
    ...group[2]!.children,
    ...group[3]!.children,
    ...group[4]!.children,
    ...group[5]!.children,
  ]
  const spots = kernels.map(() => new T.Vector4())
  const sizes = kernels.map((_, n) =>
    n < 4
      ? [0.3, 0.18, 0.11]
      : n < 10
        ? [0.37, 0.34, 0.08]
        : n === 10
          ? [1.21, 0.56, 0.29]
          : n < 13
            ? [0.41, 0.4, 0.4]
            : [0.36, 0.36, 0.32],
  )
  group[0]!.traverse((o) => {
    if (!(o instanceof T.Mesh) || !/Steamed rice|Translucent grains/.test(o.material.name)) return
    const mat = o.material as T.MeshStandardMaterial
    const gain = mat.name.includes('Steamed') ? '0.54' : '0.64'
    mat.customProgramCacheKey = () => 'rice-' + gain
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.contacts = { value: spots }
      shader.uniforms.sizes = { value: sizes.flat() }
      shader.vertexShader =
        'varying vec3 grain;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ngrain=position;',
        )
      shader.fragmentShader =
        `varying vec3 grain;
   uniform vec4 contacts[${kernels.length}];
   uniform vec3 sizes[${kernels.length}];
   ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
    float shade=0.;
    for(int k=0;k<${kernels.length};k++){
      vec3 d=contacts[k].xyz-grain;
      float gap=max(0.,d.y-sizes[k].z);
      vec2 uv=d.xz/(sizes[k].xy+.35*gap);
      shade+=exp(-1.45*dot(uv,uv)-4.8*gap);
    }
    outgoingLight *= ${gain} * (1.-min(.57,.63*shade));
    #include <opaque_fragment>`,
        )
    }
  })
  return (frame) => {
    const p = frame.p
    // Update contact centres after all vegetable transforms.
    // Shared descent keeps all six tiers visible as the camera tilts over the bowl.
    const shift = [
      0,
      0,
      0.42 * beat('lunch', 1, p),
      0.65 * ease(0.075, 0.34, p),
      1.8 * ease(0.24, 0.55, p),
      1.8 * ease(0.24, 0.55, p),
      1.94 * ease(0.245, 0.66, p) + 0.8 * ease(0.74, 0.85, p),
    ]
    for (let i = 1; i < goals.length; i++) {
      const u = beat('lunch', i, p)
      for (const pose of destinations[i]!) pose(u, bob(frame, i) - shift[i]!)
    }
    for (let i = 0; i < kernels.length; i++) {
      const node = kernels[i]!,
        v = node.position
      spots[i]!.set(v.x, v.y + node.parent!.position.y, v.z, 1)
    }
    garnish(frame)
  }
}

function relocate(node: T.Object3D, rest: T.Object3D, via: XYZ) {
  const pos = node.position.clone(),
    rotation = node.quaternion.clone(),
    size = node.scale.clone()
  const midway = new T.Vector3(...via)
  const turn = rotation.clone().slerp(rest.quaternion, 0.24)
  return (drift: number, land: number) => {
    node.position.lerpVectors(pos, midway, drift).lerp(rest.position, land)
    node.quaternion.slerpQuaternions(rotation, turn, drift).slerp(rest.quaternion, land)
    node.scale.lerpVectors(size, rest.scale, 0.24 * drift + 0.76 * land)
  }
}

function tomatoSauce(layer: T.Object3D, sauce: T.Mesh) {
  // The exact centre of the nest is hollow. This point on the first strand lies
  // inside the final sauce mesh, so the footprint can grow about it in place.
  const contact = new T.Vector3(0.35, 1.4474, 0.25)
  const tube = new T.CylinderGeometry(1, 1, 1, 16, 20)
  const vertices = tube.getAttribute('position')
  const unit = vertices.clone()
  const stream = new T.Mesh(tube, new T.MeshStandardMaterial({ color: 0xc93814, roughness: 0.54 }))
  stream.position.copy(contact)
  stream.frustumCulled = false
  sauce.receiveShadow = true
  layer.position.y = 0
  layer.add(sauce, stream)
  let previous = -1
  return (p: number) => {
    if (previous === p) return
    previous = p
    const spread = ease(0.67, 0.794, p)
    const r = mix(0.035, 1, spread)
    const thickness = r * (0.32 + 0.68 * r)
    sauce.visible = p >= 0.67
    sauce.scale.set(r, thickness, r)
    sauce.position.copy(contact).multiply(sauce.scale).negate().add(contact)

    stream.visible = p > 0.65 && p < 0.8
    if (!stream.visible) return
    // Feed the head and tail along a single arc, also when scrubbing backwards.
    const head = 1 - ease(0.65, 0.67, p)
    const tail = 1 - ease(0.744, 0.8, p)
    const width = ease(0.65, 0.66, p) * (1 - ease(0.765, 0.8, p))
    for (let i = 0; i < vertices.count; i++) {
      const t = mix(head, tail, unit.getY(i) + 0.5)
      const radius = width * mix(0.063, 0.033, t)
      vertices.setXYZ(
        i,
        t * t * 0.25 + radius * unit.getX(i),
        t * 1.19 - 0.009,
        radius * unit.getZ(i) - 0.065 * t,
      )
    }
    vertices.needsUpdate = true
    tube.computeVertexNormals()
  }
}

export function pasta(open: T.Object3D[], plated: T.Object3D[], path: ArrayBuffer): Motion {
  const coil = animatedPasta(open[1]!, path)
  const pour = tomatoSauce(open[4]!, plated[4]!.children[0] as T.Mesh)
  const flecks = plated[5]!.children.find((o) => o.name.includes('flecks'))!
  const originFlecks = open[5]!.children.find((o) => o.name.includes('flecks'))!
  const positions: { [key: string]: XYZ[] } = {
    '2': [
      [1.74, 2.74, 1.51],
      [-1.48, 2.88, 1.23],
      [0.02, 3.15, -1.54],
    ],
    '3': [
      [-1.83, 3.98, 0.87],
      [1.7, 4.07, 0.67],
      [-0.56, 4.12, -0.86],
    ],
    '5': [
      [0.91, 5.06, 0.87],
      [-0.36, 5.13, 0.71],
      [-1.52, 5.19, 0.13],
      [0, 5.87, 0.03],
      [0.01, 5.9, -0.03],
    ],
  }
  // Move the accessories clear of the winding path first. Match by name, not child order.
  // Rest on the re-sampled coil. The still model seats its toppings slightly into the surface.
  const seating: Record<number, number[]> = { 2: [0.014, 0.062, 0.015], 3: [0.043, -0.006, 0.04] }
  const tracks = [2, 3, 5].map((i) => {
    const parents = open[i]!
    const list = parents.children
      .filter((o) => o !== originFlecks)
      .map((o, j) => {
        o.position.add(parents.position)
        const end = plated[i]!.children.find((obj) => obj.name === o.name)!
        end.position.y += seating[i]?.[j] ?? 0
        return { o, end, go: relocate(o, end, positions[i]![j]!) }
      })
    parents.position.y = 0
    return list
  })
  open[5]!.add(flecks)
  return (frame) => {
    const { p } = frame
    const winding = ease(0.065, 0.35, p)
    coil(winding)
    const drift = ease(0.062, 0.35, p)
    const clear = ease(0, 0.064, p) * (1 - ease(0.19, 0.35, p))
    for (const [i, items] of tracks.entries()) {
      items.forEach(({ o, go, end }, j) => {
        if (i === 2) {
          const settle = j >= 3 ? ease(0.9 + (j - 3) * 0.006, 1, p) : ease(0.8 + j * 0.013, 0.94, p)
          const lift = ease(0.52, 0.79, p)
          go(drift, lift)
          // The cheese changes left-to-right order before it lands. Route the
          // two outer curls below and above the middle curl as they pass.
          const crossing = Math.sin(Math.PI * lift)
          if (j < 3) {
            o.position.z += clear * 2.56 + (2 - j) * 0.28 * crossing
            o.position.y += (j - 1) * 0.52 * crossing
          } else {
            o.position.y += 0.54 * crossing + 0.34 * lift * (1 - settle)
          }
          o.position.y += lift * (1 - settle) * 1.417
          o.position.y += bob(frame, j + 3) * (1 - ease(0.57, 0.8, p))
          if (j >= 3) o.rotation.y += (j === 3 ? 1 : -1) * 0.225 * Math.sin(settle * Math.PI)
          return
        }
        const land = beat('dinner', i + 2, p)
        go(drift, land)
        o.position.y += bob(frame, j + i) * (1 - land)
        // The mushroom caps approach the viewer before the spaghetti starts to wind.
        if (i === 0) {
          o.position.z += clear * (j === 0 ? 1.2 : 1.48)
          o.position.y += (j === 2 ? 0.24 : 0.136) * Math.sin(Math.PI * land)
        } else {
          o.position.z += clear * 2.39
          if (j === 2) o.position.x -= 0.34 * Math.sin(Math.PI * land)
        }
        if (land === 1) o.position.copy(end.position)
      })
    }
    originFlecks.visible = p < 0.58
    originFlecks.position.y = 0.191 - 1.12 * drift
    originFlecks.scale.setScalar(1 - ease(0.2, 0.58, p))
    flecks.visible = p > 0.64
    flecks.position.y = 1.417 * (1 - ease(0.8, 0.965, p))
    flecks.scale.setScalar(ease(0.64, 0.78, p))
    pour(p)
  }
}
