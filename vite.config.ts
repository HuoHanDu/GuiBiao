import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 依据 Tauri 官方 Vite 指南：https://v2.tauri.app/start/frontend/vite/
// 关键点：端口必须与 src-tauri/tauri.conf.json 的 build.devUrl 一致，且不允许换端口。
const host = process.env.TAURI_DEV_HOST

export default defineConfig({
  plugins: [react()],

  // 别让 Vite 清屏——Rust 的编译错误要留在终端里能看见
  clearScreen: false,

  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // src-tauri 由 Cargo 自己盯着，Vite 不要跟着重载
      ignored: ['**/src-tauri/**'],
    },
  },

  // 只有这些前缀的环境变量会暴露给前端代码
  envPrefix: ['VITE_', 'TAURI_ENV_*'],

  build: {
    // Windows 上 Tauri 用 Chromium（WebView2），其余平台是 WebKit
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
})
