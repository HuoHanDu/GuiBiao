/**
 * 主题与外观的 DOM 适配器（浏览器/WebView 运行时层）。
 *
 * 负责将 `src/core/theme.ts` 中的纯数据模型应用至文档根节点，
 * 以及读取当前生效的色彩方案与计算后令牌值，保证 `src/core` 层不依赖 DOM/window。
 */

import { THEME_TOKENS, isValidTokenValue } from '../core/theme'
import type { Appearance, Theme } from '../core/theme'

/**
 * 将主题令牌覆盖应用至目标元素（通常为 `document.documentElement`）。
 * 同时清除未覆盖或无效的旧内联属性，确保恢复默认配置时不会残留旧值。
 */
export function applyTheme(element: HTMLElement, theme: Theme, scheme: 'light' | 'dark'): void {
  const values = scheme === 'light' ? theme.light : theme.dark
  for (const token of THEME_TOKENS) {
    const value = values[token.name]
    if (value === undefined || !isValidTokenValue(token.kind, value)) {
      element.style.removeProperty(token.name)
    } else {
      element.style.setProperty(token.name, value.trim())
    }
  }
}

/** 读取操作系统当前的色彩偏好（基于 `prefers-color-scheme`）。 */
export function systemScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * 读取当前生效的色彩方案。
 * 优先以 `<html data-appearance>` 为唯一事实来源，否则回退至系统偏好。
 */
export function currentScheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    const forced = document.documentElement.dataset.appearance
    if (forced === 'light' || forced === 'dark') return forced
  }
  return systemScheme()
}

/** 将外观模式（跟随系统 / 浅色 / 深色）写入目标元素的 `data-appearance` 属性并返回最终方案。 */
export function applyAppearance(element: HTMLElement, appearance: Appearance): 'light' | 'dark' {
  const scheme = appearance === 'system' ? systemScheme() : appearance
  element.dataset.appearance = scheme
  return scheme
}

/** 读取指定 CSS 设计令牌在当前文档上的计算值（用于主题编辑器回显默认值）。 */
export function readTokenValue(name: string): string {
  if (typeof window === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
