# 轻衡 Web

Vue 3、Pinia 和 Vite 实现的本地单用户界面，主导航为“今日 / 记录 / 档案”。页面采用区间卡片而非趋势图，建议与追问只保留在当前浏览器会话。

```powershell
npm install
npm run dev
npm run test:unit -- --run
npm run type-check
npm run build
```

Vite 将 `/api` 代理到 `http://127.0.0.1:8001`。拍照上传使用原始二进制请求体；服务端不会保留照片。

## 三餐互动首页

桌面端打开 `/` 体验三餐。滚动或上下拖动画面可以装盘和展开。按 Tab 选中右下角的进度条后，方向键逐步定位，Home 和 End 到达两端。访问 `/#/today`、`/#/records` 或 `/#/profile` 直接进入轻衡。 重播时可以直接按方向键接管。切餐期间保留旧画面，新的第一帧渲染成功后才开放交互。

`src/main.ts` 在加载页面前分流。仅空哈希、视口至少 900 × 520、主指针精确且支持悬停的非移动设备会请求首页。手机和其他设备加载原应用。首页只请求当前餐次的资源，不初始化档案。

`src/landing/timeline.ts` 定义步骤和输入，`poses.ts` 控制食材的位置，`spaghetti.ts` 沿各股意面的中心线生成网格。模型和预先计算的曲线在 `src/landing/models/` 中。日常启动与打包无需安装 Blender。

模型请求失败时可在首页重试。WebGL 上下文丢失时使用当前餐次的 WebP，恢复后重新构建选中场景。替换模型时同步导出透明静态预览。午餐的装饰网格按四段葱花在前、芝麻在后导出，每段葱花 168 个三角面。更新该网格后请核对 `lunchGarnish` 的拆分位置。

在 `Agent/` 下运行 `npm run test:unit -- --run` 可复测入口分流、进度读数、重播接管、加载与恢复，以及真实 GLB 上的芝士避让、酱面接触和葱花落位。

若替换晚餐模型的意面网格，先核对 `tools/bake_pasta.py` 中的股数、截面分段和半径，再在 `Agent/` 目录运行以下命令，重新生成 `pasta.bin`。

```powershell
blender --background --factory-startup --python tools/bake_pasta.py
```
