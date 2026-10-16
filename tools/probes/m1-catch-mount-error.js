// 开发期探针：重新 import 一次入口，把挂载时的异常抓出来（页面白屏时用）。
(async () => {
  const errors = []
  window.addEventListener('error', (event) => errors.push(`error: ${event.error?.stack ?? event.message}`))
  window.addEventListener('unhandledrejection', (event) =>
    errors.push(`rejection: ${event.reason?.stack ?? String(event.reason)}`),
  )

  try {
    // 加个 query 让它成为"另一个模块实例"，从而真的重新执行一遍
    await import('/src/main.tsx?probe=1')
  } catch (error) {
    errors.push(`import: ${error?.stack ?? String(error)}`)
  }

  await new Promise((resolve) => setTimeout(resolve, 800))
  return JSON.stringify({ errors, rootChildren: document.getElementById('root')?.children.length ?? null })
})()
