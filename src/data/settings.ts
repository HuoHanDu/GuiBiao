import type { Appearance, Theme } from '../core/theme'
import { APPEARANCE_SETTING_KEY, THEME_SETTING_KEY, parseTheme, serializeTheme } from '../core/theme'
import * as shell from '../shell/tauri'

/**
 * 设置读写（`data` 层：这里才碰命令与数据库）。
 *
 * 为什么主题存 `setting` 表而不是 localStorage：
 * `setting` 是**要同步的那六张表**之一（D-110），所以换台机器主题也跟着回来；
 * localStorage 只在本机的这个 WebView 里，换机就丢。
 */

export const THEME_KEY = THEME_SETTING_KEY

export async function loadTheme(): Promise<Theme> {
  const all = await shell.readSettings()
  return parseTheme(all[THEME_KEY] ?? null)
}

export async function saveTheme(theme: Theme): Promise<void> {
  await shell.writeSetting(THEME_KEY, serializeTheme(theme))
}

export const APPEARANCE_KEY = APPEARANCE_SETTING_KEY

/** 读外观；没存过 / 值不认识就跟随系统。 */
export async function loadAppearance(): Promise<Appearance> {
  const all = await shell.readSettings()
  const raw = (all[APPEARANCE_KEY] ?? '').trim()
  return raw === 'light' || raw === 'dark' ? raw : 'system'
}

export async function saveAppearance(appearance: Appearance): Promise<void> {
  await shell.writeSetting(APPEARANCE_KEY, appearance)
}