/// 工作区布局模型（**纯 Dart，可单测**）。
///
/// 结构（方案见 docs/design/M2-UI重构方案.md §3）：
///
/// ```
/// Workspace
/// └── DockNode（树）
///     ├── SplitNode(axis: row|column, fractions, children) —— 可拖拽的分割
///     └── TabsNode(panes: [paneId], activeIndex)         —— 面板堆叠成标签页
/// ```
///
/// 设计取舍：
/// - **不可变 + 按路径寻址**：所有结构操作返回新对象，路径是一串子节点下标
///   （`[0, 1]` = 根的第 0 个孩子里的第 1 个孩子）。可序列化、好测、无隐藏状态。
/// - **读不懂就回退默认**：布局是"偏好"不是"数据"，坏掉的布局绝不能让应用打不开。
/// - **不是插件系统**（D-9）：paneId 只是字符串，面板注册表在编译期写死，
///   不加载外部代码、没有权限与沙箱。
library;

import 'dart:math' as math;


/// 分割方向（**领域自己的类型**，不引 Flutter 的 Axis——领域层必须纯 Dart）。
enum SplitAxis { horizontal, vertical }

/// 布局格式版本。将来改结构就 +1，老数据直接回退默认。
const int kWorkspaceFormatVersion = 1;

/// 布局数据不认识（版本不符 / 结构损坏 / 引用的面板全都不存在）。
class WorkspaceFormatException implements Exception {
  WorkspaceFormatException(this.message);

  final String message;

  @override
  String toString() => 'WorkspaceFormatException: $message';
}

/// 树节点。
sealed class DockNode {
  const DockNode();

  Map<String, Object?> toJson();
}

/// 分割节点：`fractions` 是每个孩子的占比（顺序与 [children] 一致，和为 1）。
///
/// 为什么不用"一个 ratio + 其余均分"：默认布局是三栏（左|中|右），
/// 用户应当能分别拖左/右两条分隔条——那需要任意比例，不是只能等分。
class SplitNode extends DockNode {
  SplitNode({
    required this.axis,
    required this.children,
    required List<double> fractions,
  })  : assert(children.length >= 2, '分割至少要有两个孩子'),
        fractions = _normalizeFractions(fractions, children.length);

  final SplitAxis axis;
  final List<DockNode> children;
  final List<double> fractions;

  @override
  Map<String, Object?> toJson() => {
        't': 'split',
        'axis': axis == SplitAxis.horizontal ? 'row' : 'column',
        'fractions': fractions,
        'children': [for (final c in children) c.toJson()],
      };
}

/// 标签页节点：一组面板堆在同一格里（浏览器式）。
class TabsNode extends DockNode {
  const TabsNode({required this.panes, this.activeIndex = 0})
      : assert(panes.length >= 1, '标签页节点至少要有一个面板');

  /// 单面板的标签页（不可 const：参数不能进常量列表）。
  TabsNode.single(String paneId) : this(panes: [paneId]);

  final List<String> panes;
  final int activeIndex;

  String get activePane => panes[activeIndex.clamp(0, panes.length - 1)];

  @override
  Map<String, Object?> toJson() => {
        't': 'tabs',
        'panes': panes,
        'active': activeIndex,
      };
}

/// 工作区：一棵树 + 左侧图标栏的当前选择。
class Workspace {
  const Workspace({required this.root, required this.railSelection});

  final DockNode root;

  /// 左侧图标功能栏当前选中的面板 id（决定左栏显示什么）。
  final String railSelection;

  /// 默认布局（按用户 2026-10-13 的描述）：
  /// 左=总待办；中上=日历/时间网格、中下=对应列表；右=功能面板堆叠。
  static Workspace defaultLayout({
    String rail = 'left.todos',
    String centerTop = 'today.timeline',
    String centerBottom = 'today.tasks',
    List<String> rightPanes = const ['right.quickadd', 'right.ai'],
  }) {
    return Workspace(
      railSelection: rail,
      root: SplitNode(
        axis: SplitAxis.horizontal,
        children: [
          TabsNode.single(rail),
          SplitNode(
            axis: SplitAxis.vertical,
            children: [
              TabsNode.single(centerTop),
              TabsNode.single(centerBottom),
            ],
            fractions: const [0.62, 0.38],
          ),
          TabsNode(panes: rightPanes, activeIndex: 0),
        ],
        fractions: const [0.2, 0.6, 0.2],
      ),
    );
  }

  Map<String, Object?> toJson() => {
        'version': kWorkspaceFormatVersion,
        'rail': railSelection,
        'root': root.toJson(),
      };

  /// 解析布局；任何一种看不懂的情况都抛 [WorkspaceFormatException]，
  /// 由调用方回退默认（UI 绝不因此崩掉）。
  ///
  /// [knownPanes] 之外的面板会被剔除（例如以后删掉了某个面板、老布局还引用着它），
  /// 剔除后空掉的标签页与单孩子的分割会被清理。
  static Workspace fromJson(Object? json, {required Set<String> knownPanes}) {
    if (json is! Map) {
      throw WorkspaceFormatException('根节点不是对象');
    }
    final version = json['version'];
    if (version is! int || version > kWorkspaceFormatVersion) {
      throw WorkspaceFormatException('布局版本不认识：$version');
    }
    final rail = json['rail'];
    if (rail is! String) {
      throw WorkspaceFormatException('缺少 rail');
    }
    final root = _nodeFromJson(json['root'], knownPanes, <String>{});
    if (root == null) {
      throw WorkspaceFormatException('root 无效（或引用的面板都不存在）');
    }
    return Workspace(
      root: root,
      railSelection: knownPanes.contains(rail) ? rail : (root.firstPaneId ?? rail),
    );
  }

  Workspace _withRoot(DockNode newRoot) =>
      Workspace(root: newRoot, railSelection: railSelection);

  /// 切换左侧图标栏的选择，并让左栏那个标签页显示它。
  Workspace selectRail(String paneId) => Workspace(
        root: showPane(root, paneId) ?? root,
        railSelection: paneId,
      );

  /// 让某个面板在其所在标签页里处于选中态；不在树里返回 null。
  DockNode? showPane(DockNode node, String paneId) {
    switch (node) {
      case SplitNode(:final axis, :final fractions, :final children):
        final out = <DockNode>[];
        var changed = false;
        for (final child in children) {
          final updated = showPane(child, paneId);
          if (updated != null) {
            changed = true;
            out.add(updated);
          } else {
            out.add(child);
          }
        }
        return changed
            ? SplitNode(axis: axis, children: out, fractions: fractions)
            : null;
      case TabsNode(:final panes):
        final index = panes.indexOf(paneId);
        return index < 0
            ? null
            : TabsNode(panes: panes, activeIndex: index);
    }
  }

  /// 切换某个标签页的活动面板。
  Workspace activateTabAt(List<int> path, int index) =>
      _withRoot(_mapNode(root, path, (node) {
        if (node is! TabsNode) {
          return node;
        }
        return TabsNode(
          panes: node.panes,
          activeIndex: index.clamp(0, node.panes.length - 1),
        );
      }));

  /// 设置某个分割的占比（拖拽分隔条时调用）。
  ///
  /// [fractions] 长度不对时按"尽量沿用旧值"处理，不抛异常——
  /// 布局调整是交互动作，不能因为一次计算失误把界面搞崩。
  Workspace setFractionsAt(List<int> path, List<double> fractions) =>
      _withRoot(_mapNode(root, path, (node) {
        if (node is! SplitNode || fractions.length != node.children.length) {
          return node;
        }
        return SplitNode(
          axis: node.axis,
          children: node.children,
          fractions: fractions,
        );
      }));

  /// 把面板搬到目标标签页（拖动松手"合并堆叠"就是它）。
  ///
  /// 移除会改变路径，所以这里先用**锚点面板**记住目标标签页，移除后再按锚点定位。
  Workspace movePane({
    required String paneId,
    required List<int> targetPath,
    int? atIndex,
  }) {
    if (!allPaneIds().contains(paneId)) {
      return this;
    }
    final target = tabsAt(root, targetPath);
    if (target == null) {
      return this;
    }
    final anchor = target.panes.firstWhere(
      (p) => p != paneId,
      orElse: () => target.panes.first,
    );

    final newRoot = _removePane(root, paneId).root;
    if (newRoot == null) {
      return this; // 整棵树空了：调用方应回退默认布局
    }
    final resolved = _findTabsContaining(newRoot, anchor) ?? _firstTabsPath(newRoot);
    if (resolved == null) {
      return this;
    }
    final inserted = _mapNode(newRoot, resolved, (node) {
      final tabs = node as TabsNode;
      final panes = [...tabs.panes];
      final index = (atIndex ?? panes.length).clamp(0, panes.length);
      panes.insert(index, paneId);
      return TabsNode(panes: panes, activeIndex: index);
    });
    return Workspace(root: inserted, railSelection: railSelection);
  }

  /// 移除面板（给"面板已下线"兜底；界面上不允许把面板拖没）。
  Workspace removePane(String paneId) {
    final newRoot = _removePane(root, paneId).root;
    if (newRoot == null) {
      return this;
    }
    return Workspace(
      root: newRoot,
      railSelection: railSelection == paneId
          ? (newRoot.firstPaneId ?? railSelection)
          : railSelection,
    );
  }

  /// 某个标签页的节点（按路径取）。
  TabsNode? tabsAt(DockNode node, List<int> path) {
    var current = node;
    for (final index in path) {
      if (current is! SplitNode || index < 0 || index >= current.children.length) {
        return null;
      }
      current = current.children[index];
    }
    return current is TabsNode ? current : null;
  }

  /// 树里全部面板 id（按出现顺序）。
  List<String> allPaneIds() {
    final out = <String>[];
    void walk(DockNode node) {
      switch (node) {
        case SplitNode(:final children):
          for (final c in children) {
            walk(c);
          }
        case TabsNode(:final panes):
          out.addAll(panes);
      }
    }

    walk(root);
    return out;
  }

  /// 面板所在标签页的路径；不在树里返回 null。
  List<int>? pathOfPane(String paneId) {
    List<int>? walk(DockNode node, List<int> path) {
      switch (node) {
        case SplitNode(:final children):
          for (var i = 0; i < children.length; i++) {
            final found = walk(children[i], [...path, i]);
            if (found != null) {
              return found;
            }
          }
          return null;
        case TabsNode(:final panes):
          return panes.contains(paneId) ? path : null;
      }
    }

    return walk(root, const []);
  }
}

// ───────────────────────── 树操作的工具函数 ─────────────────────────

/// 占比的合法性处理：长度不对就用等分；每一项夹到 `[0.05, 0.95]`（拖不到零）。
///
/// 注意这里是**权重**语义：渲染按相对值分配（`Expanded(flex:)`），
/// **不要求**和恰好为 1——强求和为 1 会在夹取之后又把值挤到边界外，
/// 反而让"某栏不会消失"这条保证失效。
List<double> _normalizeFractions(List<double> raw, int count) {
  if (raw.length != count || count == 0) {
    return List<double>.filled(count, 1 / count);
  }
  return [
    for (final f in raw)
      (f.isFinite && f > 0 ? f : 1 / count).clamp(0.05, 0.95),
  ];
}

/// 解析一个节点。[used] 记录已经出现过的面板 id，保证**同一面板在整棵树里只出现一次**
/// （出现两次会渲染两份、并且"拖到哪"会变得含糊）。
DockNode? _nodeFromJson(
  Object? json,
  Set<String> knownPanes,
  Set<String> used,
) {
  if (json is! Map) {
    return null;
  }
  switch (json['t']) {
    case 'split':
      final axis = switch (json['axis']) {
        'row' => SplitAxis.horizontal,
        'column' => SplitAxis.vertical,
        _ => null,
      };
      final rawChildren = json['children'];
      if (axis == null || rawChildren is! List) {
        return null;
      }
      final children = <DockNode>[];
      for (final raw in rawChildren) {
        final child = _nodeFromJson(raw, knownPanes, used);
        if (child != null) {
          children.add(child);
        }
      }
      if (children.isEmpty) {
        return null;
      }
      if (children.length == 1) {
        return children.first; // 压平只有一个孩子的分割
      }
      final rawFractions = json['fractions'];
      return SplitNode(
        axis: axis,
        children: children,
        fractions: rawFractions is List
            ? [
                for (final f in rawFractions)
                  if (f is num) f.toDouble(),
              ]
            : const [],
      );
    case 'tabs':
      final rawPanes = json['panes'];
      if (rawPanes is! List) {
        return null;
      }
      final kept = <String>[];
      for (final p in rawPanes) {
        if (p is String && knownPanes.contains(p) && !used.contains(p)) {
          kept.add(p);
          used.add(p);
        }
      }
      if (kept.isEmpty) {
        return null;
      }
      final active = json['active'];
      return TabsNode(
        panes: kept,
        activeIndex: active is int ? active.clamp(0, kept.length - 1) : 0,
      );
    default:
      return null;
  }
}

/// 把 `path` 处的节点替换成 `transform(node)` 的结果（不可变重建）。
DockNode _mapNode(
  DockNode node,
  List<int> path,
  DockNode Function(DockNode) transform,
) {
  if (path.isEmpty) {
    return transform(node);
  }
  if (node is! SplitNode) {
    return node;
  }
  final index = path.first;
  if (index < 0 || index >= node.children.length) {
    return node;
  }
  final children = [...node.children];
  children[index] = _mapNode(children[index], path.sublist(1), transform);
  return SplitNode(axis: node.axis, children: children, fractions: node.fractions);
}

/// 移除某个面板；空掉的标签页与只剩一个孩子的分割一并清理。
/// `root == null` 表示整棵树都空了。
({DockNode? root}) _removePane(DockNode node, String paneId) {
  switch (node) {
    case SplitNode(:final children, :final axis, :final fractions):
      final kept = <DockNode>[];
      for (final child in children) {
        final removed = _removePane(child, paneId).root;
        if (removed != null) {
          kept.add(removed);
        }
      }
      if (kept.isEmpty) {
        return (root: null);
      }
      if (kept.length == 1) {
        return (root: kept.first);
      }
      return (root: SplitNode(axis: axis, children: kept, fractions: fractions));
    case TabsNode(:final panes, :final activeIndex):
      if (!panes.contains(paneId)) {
        return (root: node);
      }
      final remaining = [...panes]..remove(paneId);
      if (remaining.isEmpty) {
        return (root: null);
      }
      return (
        root: TabsNode(
          panes: remaining,
          activeIndex: math.min(activeIndex, remaining.length - 1),
        )
      );
  }
}

/// 找到包含指定面板的标签页路径。
List<int>? _findTabsContaining(DockNode node, String paneId) {
  List<int>? walk(DockNode n, List<int> path) {
    switch (n) {
      case SplitNode(:final children):
        for (var i = 0; i < children.length; i++) {
          final found = walk(children[i], [...path, i]);
          if (found != null) {
            return found;
          }
        }
        return null;
      case TabsNode(:final panes):
        return panes.contains(paneId) ? path : null;
    }
  }

  return walk(node, const []);
}

/// 树里第一个标签页的路径。
List<int>? _firstTabsPath(DockNode node) {
  List<int>? walk(DockNode n, List<int> path) {
    switch (n) {
      case SplitNode(:final children):
        for (var i = 0; i < children.length; i++) {
          final found = walk(children[i], [...path, i]);
          if (found != null) {
            return found;
          }
        }
        return null;
      case TabsNode():
        return path;
    }
  }

  return walk(node, const []);
}

extension on DockNode {
  /// 树里第一个面板 id（用于左栏回退选择）。
  String? get firstPaneId {
    switch (this) {
      case TabsNode(:final panes):
        return panes.isEmpty ? null : panes.first;
      case SplitNode(:final children):
        for (final c in children) {
          final id = c.firstPaneId;
          if (id != null) {
            return id;
          }
        }
        return null;
    }
  }
}
