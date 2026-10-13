/// 工作区布局的持久化（存进 `settings` 表，键 `ui.workspace`）。
///
/// 铁律：**布局是"偏好"，不是"数据"**——读不懂就回退默认布局，
/// 绝不允许因为布局数据坏了导致应用打不开（这是自绘停靠系统最常见的坑）。
library;

import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../domain/calendar_view.dart';
import '../domain/workspace.dart';
import 'sync/settings_store.dart';

const String kWorkspaceSettingKey = 'ui.workspace';

/// 设置键：上次使用的日历视图。
const String kCalendarViewSettingKey = 'ui.calendarView';

class WorkspaceStore {
  WorkspaceStore(this._settings);

  final SettingsStore _settings;

  /// 读回布局。[knownPanes] 由 UI 侧的面板注册表提供（数据层不认识 UI）。
  /// 任何异常都回退默认布局，并把原因打到调试输出。
  Future<Workspace> load({required Set<String> knownPanes}) async {
    final raw = await _settings.get(kWorkspaceSettingKey);
    if (raw == null || raw.isEmpty) {
      return Workspace.defaultLayout();
    }
    try {
      return Workspace.fromJson(jsonDecode(raw), knownPanes: knownPanes);
    } catch (e) {
      debugPrint('工作区布局读不懂，回退默认布局：$e');
      return Workspace.defaultLayout();
    }
  }

  Future<void> save(Workspace workspace) =>
      _settings.set(kWorkspaceSettingKey, jsonEncode(workspace.toJson()));

  /// 恢复默认布局（设置里应有这个入口）。
  Future<void> reset() => _settings.remove(kWorkspaceSettingKey);

  /// 读回上次用的日历视图（日/三日/周/月/年/课程表）。
  ///
  /// 记不住的话，每次打开都要重新切一次——月视图是高频用法，这个记忆很值。
  Future<CalendarView?> loadCalendarView() async {
    final raw = await _settings.get(kCalendarViewSettingKey);
    if (raw == null) {
      return null;
    }
    for (final view in CalendarView.values) {
      if (view.name == raw) {
        return view;
      }
    }
    return null; // 认不出来就当没存过
  }

  Future<void> saveCalendarView(CalendarView view) =>
      _settings.set(kCalendarViewSettingKey, view.name);
}
