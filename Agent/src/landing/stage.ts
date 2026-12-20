import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { layers, pasta, sandwich, riceBowl, type Frame, type Motion } from './poses'
import { ease, mix, type Meal } from './timeline'

const files = {
  breakfast: new URL('./models/Breakfast-Web.glb', import.meta.url),
  lunch: new URL('./models/Lunch-Web.glb', import.meta.url),
  dinner: new URL('./models/Dinner-Web.glb', import.meta.url),
  plated: new URL('./models/Dinner-plated-Web.glb', import.meta.url),
  path: new URL('./models/pasta.bin', import.meta.url),
}
const layouts = {
  breakfast: { angle: 10.3, finish: 21, span: 11.666, center: 4.35, diameter: 4.19 },
  lunch: { angle: 10.4, finish: 33, span: 11.025, center: 4.076, diameter: 4.482 },
  dinner: { angle: 8.75, finish: 26, span: 11.207, center: 4.101, diameter: 5.3 },
}
type Dish = {
  root: T.Group
  pose: Motion
  meal: Meal
  contact: ReturnType<typeof lightScene>
  parts: T.Mesh[]
}

function shadowSpot(width: number, depth: number, opacity: number) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { weight: { value: opacity } },
    vertexShader:
      'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 v;uniform float weight;void main(){float d=dot(v,v);gl_FragColor=vec4(.14,.056,.035,weight*exp(-2.75*d)*(1.-smoothstep(.54,1.,d)));}',
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(width, depth), material)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

function lightScene(root: T.Group, model: T.Group, meal: Meal) {
  const late = meal === 'dinner',
    early = meal === 'breakfast'
  const hemi = new T.HemisphereLight(
    late ? 0xffecd6 : 0xfffbf1,
    late ? 0xffbf88 : 0xffe6c6,
    late ? 0.42 : 0.64,
  )
  root.add(hemi)
  function light(color: number, energy: number, x: number, y: number, z: number) {
    const source = new T.DirectionalLight(color, energy)
    source.target.position.y = 3.65
    source.position.set(x, y + 3.65, z)
    root.add(source, source.target)
    return source
  }
  let key: T.DirectionalLight
  if (early) {
    key = light(0xffe4c1, 2.33, -11, 8, 5)
    light(0xfff5d5, 1.61, 5, 7, -6)
    light(0xf7f7ff, 0.72, 3, 3, 7)
  } else if (late) {
    key = light(0xffe3c7, 1.63, -4, 5, 6)
    light(0xffbc65, 4.72, 4, 1.84, -7)
    light(0xffe0c6, 0.91, 3, 1.4, 6)
  } else {
    key = light(0xfffbf3, 3.42, -0.96, 12, -7.32)
    light(0xfffaff, 1.12, -6, 7, 6)
    light(0xfffbe9, 0.73, 5, 4, 7)
  }
  key.castShadow = true
  const map = key.shadow
  Object.assign(map.camera, {
    left: -5.35,
    right: 5.35,
    top: 5.35,
    bottom: -5.35,
    near: 0.32,
    far: 46,
  })
  map.camera.updateProjectionMatrix()
  map.mapSize.set(1536, 1536)
  map.normalBias = 0.014
  map.bias = -0.00027
  // Soft peripheral crumbs, sesame, scallion and cheese. Keep the centre opaque
  // and blur the edge so small slices never turn into empty rings.
  const accents = (
    early
      ? [
          [-3.03, 5.47, 0.36, 0xe8a645],
          [2.96, 3.54, 0.255, 0xe6a650],
          [-2.58, 3.05, 0.131, 0xe9b353],
        ]
      : late
        ? [
            [-3.16, 5.25, 0.24, 0xffce78],
            [3.16, 3.66, 0.3, 0xffba52],
            [-2.74, 2.73, 0.137, 0xffdc92],
          ]
        : [
            [-2.97, 2.5, 0.348, 0x77a544],
            [2.86, 5.66, 0.312, 0x56902e],
            [3.04, 3.14, 0.154, 0xe2bc61],
          ]
  ).map(([x, y, size, tint], i) => {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new T.Color(tint!) }, amount: { value: 0.75 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;
     uniform vec3 tint;
     uniform float amount;
     void main(){
       float d=dot(v,v);
       gl_FragColor=vec4(tint,amount*exp(-3.4*d)*(1.-smoothstep(.5,1.,d)));
       #include <colorspace_fragment>
     }`,
    })
    const particle = new T.Mesh(
      new T.PlaneGeometry(size!, size! * (i === 1 && early ? 0.61 : 1)),
      material,
    )
    particle.position.set(x!, y!, i === 0 ? 1.03 : -1.38)
    particle.rotation.z = i === 1 ? 0.68 : -0.25
    root.add(particle)
    return { particle, x: x!, y: y! }
  })
  const foot = shadowSpot(late ? 5.5 : 4.52, late ? 4.53 : 3.72, late ? 0.96 : 0.72)
  const pool = shadowSpot(
    early ? 8.64 : late ? 7.98 : 5.62,
    late ? 5.4 : early ? 3.32 : 4.2,
    late ? 0.78 : early ? 0.32 : 0.48,
  )
  pool.position.set(early ? 1.57 : late ? -0.24 : 0.13, -0.006, early ? -0.28 : 0.09)
  foot.position.y = -0.001
  root.add(foot, pool)
  // Two soft contacts: the table stays still while the plate and its inner shadow balance.
  const contact = shadowSpot(late ? 3.75 : 3.56, 3.29, 0.17)
  if (!early && !late) {
    contact.visible = false
  }
  contact.position.y = late ? 0.205 : 0.174
  model.add(contact)
  return (p: number, tilt: number, t: number) => {
    const dissolve = ease(0.04, 0.55, p)
    accents.forEach(({ particle, x, y }, i) => {
      particle.visible = dissolve < 1
      particle.material.uniforms.amount!.value = (1 - dissolve) * (i === 2 ? 0.42 : 0.56)
      particle.position.x = x * (1 - 0.24 * dissolve) + 0.033 * Math.sin(t * 1.07 + i)
      particle.position.y = y + 0.044 * Math.sin(t * 1.37 + i * 1.9) - dissolve * 1.45
    })
    const landed = ease(0, late ? 0.35 : early ? 0.25 : 0.18, p)
    map.radius = mix(early ? 11 : 18, 4.2, landed)
    map.intensity = late ? 0.67 : early ? mix(0.85, 0.94, landed) : mix(0.46, 0.7, ease(0.25, 1, p))
    contact.scale.setScalar(mix(1.09, 0.82, landed))
    contact.material.uniforms.weight!.value = mix(0.16, 0.69, landed)
    foot.position.x = -tilt * 0.106
    foot.scale.x = 1 - Math.abs(tilt) * 0.046
  }
}
function configure(mesh: T.Mesh) {
  mesh.castShadow = mesh.receiveShadow = true
  const mat = mesh.material as T.MeshStandardMaterial
  for (const map of [mat.map, mat.normalMap]) if (map) map.anisotropy = 8
}

function release(root: T.Object3D) {
  const images = new Set<T.Texture>()
  root.traverse((o) => {
    if (o instanceof T.DirectionalLight) o.shadow.dispose()
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const item of Object.values(material)) if (item instanceof T.Texture) images.add(item)
        material.dispose()
      }
    }
  })
  for (const tex of images) {
    tex.dispose()
    if (typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) tex.image.close()
  }
}

// Bound the visible projection of the moving meal. Sample in local space without
// allocating transformed vertices per frame. The camera never follows a garnish.
function projection(parts: T.Mesh[], pitch: number, yaw: number) {
  let lo = Infinity,
    hi = -Infinity
  const x = -Math.sin(yaw) * Math.sin(pitch),
    y = Math.cos(pitch),
    z = -Math.cos(yaw) * Math.sin(pitch)
  for (const mesh of parts) {
    if (!mesh.visible) continue
    const v = mesh.geometry.getAttribute('position')
    const m = mesh.matrixWorld.elements
    const a = x * m[0] + y * m[1] + z * m[2],
      b = x * m[4] + y * m[5] + z * m[6],
      c = x * m[8] + y * m[9] + z * m[10],
      d = x * m[12] + y * m[13] + z * m[14]
    for (let i = 0; i < v.count; i += 3) {
      const h = a * v.getX(i) + b * v.getY(i) + c * v.getZ(i) + d
      if (h > hi) hi = h
      if (h < lo) lo = h
    }
  }
  return [hi - lo, ((hi + lo) * 0.5) / y] as const
}
function pointCamera(camera: T.OrthographicCamera, dish: Dish, frame: Frame, w: number, h: number) {
  const preset = layouts[dish.meal],
    aspect = w / h
  const travel = frame.reduced
    ? 0
    : ease(dish.meal === 'breakfast' ? 0.67 : 0.13, dish.meal === 'dinner' ? 0.83 : 1, frame.p)
  const pitch = T.MathUtils.degToRad(mix(preset.angle, preset.finish, travel) + frame.y * 2)
  const yaw = T.MathUtils.degToRad(frame.x * 2.5)
  const [extent, mid] = projection(dish.parts, pitch, yaw)
  const maxWidth = Math.min(0.46, Math.max(0.36, 0.615 - 244 / w))
  const minSpan = preset.diameter / (aspect * maxWidth)
  const safe = Math.min(0.762, Math.max(0.52, 1 - 146 / h))
  const tall = dish.meal === 'dinner' ? 6.6 : 5.05
  const span = frame.reduced ? (preset.span * 0.762) / safe : Math.max(extent / safe, tall, minSpan)
  const target = frame.reduced ? preset.center : mid
  camera.position.set(
    Math.sin(yaw) * Math.cos(pitch) * 29,
    target + Math.sin(pitch) * 29,
    Math.cos(yaw) * Math.cos(pitch) * 29,
  )
  camera.lookAt(0, target, 0)
  camera.left = (-span * aspect) / 2
  camera.right = -camera.left
  camera.top = span / 2
  camera.bottom = -camera.top
  camera.updateProjectionMatrix()
}

export type Stage = ReturnType<typeof createStage>

export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.03, 110)
  const pm = new T.PMREMGenerator(renderer),
    studio = new RoomEnvironment()
  const env = pm.fromScene(studio, 0.038)
  studio.dispose()
  pm.dispose()
  scene.environment = env.texture
  const loader = new GLTFLoader()
  let active: Dish | undefined,
    w = 0,
    h = 0,
    dpr = 0
  function cleanup() {
    if (!active) return
    scene.remove(active.root)
    release(active.root)
    active = undefined
  }
  async function load(meal: Meal, signal: AbortSignal) {
    const fetchFile = async (url: URL) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw Error('无法加载 ' + url.pathname)
      return response.arrayBuffer()
    }
    const [file, plate, path] = await Promise.all([
      fetchFile(files[meal]),
      meal === 'dinner' ? fetchFile(files.plated) : null,
      meal === 'dinner' ? fetchFile(files.path) : null,
    ])
    signal.throwIfAborted()
    const root = new T.Group()
    try {
      const model = (await loader.parseAsync(file, '')).scene
      root.add(model)
      signal.throwIfAborted()
      const groups = layers(model, meal)
      const parts: T.Mesh[] = []
      model.traverse((o) => {
        if (o instanceof T.Mesh) {
          configure(o)
          if (!/garnish|crumbs|spring_onion|flecks/i.test(o.name)) parts.push(o)
        }
      })
      let pose: Motion
      if (meal === 'dinner' && plate && path) {
        const rest = (await loader.parseAsync(plate, '')).scene
        try {
          signal.throwIfAborted()
          pose = pasta(groups, layers(rest, meal), path)
        } finally {
          release(rest)
        }
      } else if (meal === 'lunch') {
        pose = riceBowl(groups)
      } else pose = sandwich(groups)
      const contact = lightScene(root, model, meal)
      cleanup()
      scene.environmentIntensity = meal === 'dinner' ? 0.32 : meal === 'breakfast' ? 0.53 : 0.45
      renderer.toneMappingExposure = meal === 'dinner' ? 0.88 : meal === 'breakfast' ? 1 : 0.947
      scene.add(root)
      // Compile the sauce and stream too, before the initial pose hides them.
      if (meal === 'dinner') renderer.compile(scene, camera)
      active = { root, pose, meal, contact, parts }
    } catch (error) {
      scene.remove(root)
      release(root)
      throw error
    }
  }
  function render(frame: Frame) {
    if (!active || renderer.getContext().isContextLost()) throw Error('3D 场景不可用')
    const ratio = Math.min(
      2,
      devicePixelRatio,
      Math.sqrt(3400000 / Math.max(1, canvas.clientHeight * canvas.clientWidth)),
    )
    if (w !== canvas.clientWidth || h !== canvas.clientHeight || ratio !== dpr) {
      w = canvas.clientWidth || 1
      h = canvas.clientHeight || 1
      dpr = ratio
      renderer.setPixelRatio(dpr)
      renderer.setSize(w, h, false)
    }
    active.pose(frame)
    active.root.children[0]!.rotation.z = T.MathUtils.degToRad(frame.angle)
    active.contact(frame.p, frame.angle, frame.reduced ? 0 : frame.t)
    active.root.updateMatrixWorld(true)
    pointCamera(camera, active, frame, w, h)
    renderer.render(scene, camera)
    if (renderer.getContext().isContextLost()) throw Error('3D 渲染中断')
  }
  function dispose(releaseContext = true) {
    cleanup()
    env.dispose()
    renderer.dispose()
    if (releaseContext && !renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  return { load, render, dispose }
}
