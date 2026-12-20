import * as T from 'three'
import { clamp, mix } from './timeline'

// Sweep a constant circular cross-section around Blender's animated centre lines.
// Rebuild only the vertex buffers while the coil changes, in either direction.
export function animatedPasta(layer: T.Object3D, buffer: ArrayBuffer) {
  const rows = new Int16Array(buffer)
  const bridge = rows[0]!,
    count = rows[1]!,
    samples = rows[2]!
  const length = 2 * samples + bridge
  if (
    samples < 2 ||
    count !== 4 ||
    layer.children.length !== count ||
    rows.length !== 3 + length * count * 3
  )
    throw Error('意面曲线与网格不匹配')
  const radii = [0.1156, 0.109, 0.118, 0.112],
    sides = 16
  const cos = Array.from({ length: sides }, (_, i) => Math.cos((2 * Math.PI * i) / sides))
  const sin = Array.from({ length: sides }, (_, i) => Math.sin((2 * Math.PI * i) / sides))
  const caps = 4,
    n = samples + 2 * caps
  const triangles: number[] = []
  for (let j = 1; j < n; j++)
    for (let k = 0; k < sides; k++) {
      const a = (j - 1) * sides + k,
        b = (j - 1) * sides + ((k + 1) % sides)
      triangles.push(a, b, a + sides, b, b + sides, a + sides)
    }
  layer.position.set(0, 0, 0)
  const parts = layer.children.map((o) => {
    const mesh = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    const tint = mesh.geometry.getAttribute('color')
    const color = new T.Color().fromBufferAttribute(tint, 0)
    const geo = new T.BufferGeometry()
    const position = new T.BufferAttribute(new Float32Array(n * sides * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )
    const normal = new T.BufferAttribute(new Float32Array(n * sides * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )
    geo.setIndex(triangles)
    geo.setAttribute('position', position)
    geo.setAttribute('normal', normal)
    mesh.geometry.dispose()
    mesh.geometry = geo
    mesh.frustumCulled = false
    mesh.material = mesh.material.clone()
    mesh.material.vertexColors = false
    mesh.material.color.multiply(color)
    return { position, normal }
  })
  const centers = Array.from({ length: samples }, () => new T.Vector3())
  const tangent = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3(),
    normalVec = new T.Vector3()
  const stride = 3
  let last = -1
  return (value: number) => {
    if (last === value) return
    last = value
    const t = clamp(value)
    for (let i = 0; i < count; i++) {
      // Feed a window along one continuous path. The bottom end leads the tip.
      let j = 0
      for (const c of centers) {
        const at = j + (samples + bridge) * (t + 0.42 * t * (1 - t) * (j / (samples - 1) - 0.5))
        const base = Math.min(length - 2, Math.floor(at)),
          f = at - base
        const pos = 3 + (i * length + base) * 3
        c.set(
          mix(rows[pos]!, rows[pos + stride]!, f),
          mix(rows[pos + 1]!, rows[pos + stride + 1]!, f),
          mix(rows[pos + 2]!, rows[pos + stride + 2]!, f),
        ).multiplyScalar(1 / 4000)
        j++
      }
      const radius = radii[i]!,
        { position, normal } = parts[i]!
      u.set(0, 1, 0)
      for (let j = 0; j < n; j++) {
        const index = Math.max(0, Math.min(samples - 1, j - caps))
        const point = centers[index]!
        tangent
          .subVectors(centers[Math.min(index + 1, samples - 1)]!, centers[Math.max(index - 1, 0)]!)
          .normalize()
        if (Math.abs(tangent.dot(u)) > 0.999) u.set(1, 0, 0)
        v.crossVectors(tangent, u).normalize()
        u.crossVectors(v, tangent).normalize()
        const theta = ((j - caps - index) * Math.PI) / (caps * 2)
        const width = Math.cos(theta),
          length = Math.sin(theta)
        for (let k = 0; k < sides; k++) {
          normalVec
            .copy(u)
            .multiplyScalar(width * cos[k]!)
            .addScaledVector(v, width * sin[k]!)
            .addScaledVector(tangent, length)
          const idx = j * sides + k
          normal.setXYZ(idx, normalVec.x, normalVec.y, normalVec.z)
          normalVec.multiplyScalar(radius).add(point)
          position.setXYZ(idx, normalVec.x, normalVec.y, normalVec.z)
        }
      }
      position.needsUpdate = normal.needsUpdate = true
    }
  }
}
