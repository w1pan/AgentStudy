import './assets/main.css'
import { createApp, type App } from 'vue'
import { showLanding } from './entry'

const desktop = window.matchMedia(
  '(min-width: 900px) and (min-height: 520px) and (hover: hover) and (pointer: fine)',
).matches
const title = document.title
let showingLanding: boolean | undefined
let mounted: App | undefined
let request = 0

async function visit() {
  const home = showLanding(location.hash, desktop, navigator.userAgent)
  if (home === showingLanding) return
  showingLanding = home
  const current = ++request
  mounted?.unmount()
  mounted = undefined
  document.title = home ? '轻衡 · 一日三餐' : title
  const container = document.getElementById('app')!
  if (home) {
    // Stay navigable while the lazy component is in flight, including on a failed chunk.
    const link = document.createElement('a')
    link.href = '#/today'
    link.textContent = '进入饮食记录 ↗'
    link.style.cssText = 'position:absolute;right:4vw;top:5vh;color:#9a1436;font-weight:700'
    container.replaceChildren(link)
  }
  try {
    const app = home
      ? createApp((await import('./landing/MealHome.vue')).default)
      : (await import('./journal')).createJournal()
    if (current !== request) return
    mounted = app
    app.mount(container)
  } catch (error) {
    if (current !== request) return
    console.error(error)
    const retry = document.createElement('button')
    retry.textContent = home ? '互动首页加载失败，点击重试' : '暂时无法打开轻衡，点击重新加载'
    retry.style.cssText =
      'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);padding:.8em 1.4em;border:0;border-radius:2em;background:#9a1436;color:#fffaf0;cursor:pointer'
    retry.onclick = () => location.reload()
    if (home) container.append(retry)
    else container.replaceChildren(retry)
  }
}
window.addEventListener('hashchange', visit)
void visit()
