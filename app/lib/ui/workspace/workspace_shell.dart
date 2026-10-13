/// 工作区外壳：把 [Workspace] 布局渲染成界面，并处理拖拽。
///
/// 三个交互（按用户 2026-10-13 的确认）：
/// 1. **拖分隔条**改各栏比例；
/// 2. **拖标签页到别的堆叠**（松手即合并，**不做**可脱出的浮动窗）；
/// 3. 左侧**图标功能栏**切换左栏显示哪个面板。
library;

import 'package:flutter/material.dart';

import '../../domain/workspace.dart';
import '../../styles/tokens.dart';
import 'panes.dart';

class WorkspaceShell extends StatelessWidget {
  const WorkspaceShell({
    super.key,
    required this.workspace,
    required this.deps,
    required this.registry,
    required this.railPaneIds,
    required this.onChanged,
  });

  final Workspace workspace;
  final PaneDeps deps;
  final List<PaneSpec> registry;

  /// 左侧图标栏显示哪些面板（顺序即排列顺序）。
  final List<String> railPaneIds;

  final ValueChanged<Workspace> onChanged;

  PaneSpec? specOf(String id) {
    for (final s in registry) {
      if (s.id == id) {
        return s;
      }
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        // 窄窗口（V-7）：收起图标栏与左右两栏，只留中间内容——
        // 与参考稿"窄屏隐藏侧栏"的做法一致，避免三栏挤成一团。
        final narrow = constraints.maxWidth < AppBreakpoints.collapseSideColumns;
        if (narrow) {
          final center = _middleChild(workspace.root);
          return _buildNode(context, center, _middlePath(workspace.root));
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _IconRail(
              paneIds: railPaneIds,
              selected: workspace.railSelection,
              specOf: specOf,
              onSelect: (id) => onChanged(workspace.selectRail(id)),
            ),
            VerticalDivider(width: AppLayout.hairlineWidth, color: t.border),
            Expanded(child: _buildNode(context, workspace.root, const [])),
          ],
        );
      },
    );
  }

  /// 窄窗口下要显示的那一块：最外层横向分割的中间孩子（即"中栏"）。
  /// 结构不符合预期时退回整棵树（宁可挤，也不要空白）。
  DockNode _middleChild(DockNode root) {
    if (root is SplitNode &&
        root.axis == SplitAxis.horizontal &&
        root.children.length >= 3) {
      return root.children[1];
    }
    return root;
  }

  List<int> _middlePath(DockNode root) =>
      root is SplitNode && root.axis == SplitAxis.horizontal && root.children.length >= 3
          ? const [1]
          : const [];

  Widget _buildNode(BuildContext context, DockNode node, List<int> path) {
    switch (node) {
      case TabsNode():
        return _TabStack(
          node: node,
          path: path,
          workspace: workspace,
          deps: deps,
          specOf: specOf,
          onChanged: onChanged,
        );
      case SplitNode(:final axis, :final children, :final fractions):
        final isRow = axis == SplitAxis.horizontal;
        return LayoutBuilder(
          builder: (context, constraints) {

            final total = isRow ? constraints.maxWidth : constraints.maxHeight;
            final items = <Widget>[];
            for (var i = 0; i < children.length; i++) {
              items.add(
                Expanded(
                  // fractions 是权重，换算成 flex 整数
                  flex: (fractions[i] * 1000).round().clamp(1, 100000),
                  child: _buildNode(context, children[i], [...path, i]),
                ),
              );
              if (i < children.length - 1) {
                items.add(
                  _SplitHandle(
                    axis: axis,
                    onDelta: (deltaPx) {
                      if (total <= 0) {
                        return;
                      }
                      final delta = deltaPx / total;
                      final next = [...fractions];
                      next[i] = next[i] + delta;
                      next[i + 1] = next[i + 1] - delta;
                      onChanged(workspace.setFractionsAt(path, next));
                    },
                  ),
                );
              }
            }
            return isRow ? Row(children: items) : Column(children: items);
          },
        );
    }
  }
}

/// 左侧图标功能栏（只有图标，靠 tooltip 说名字）。
class _IconRail extends StatelessWidget {
  const _IconRail({
    required this.paneIds,
    required this.selected,
    required this.specOf,
    required this.onSelect,
  });

  final List<String> paneIds;
  final String selected;
  final PaneSpec? Function(String) specOf;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    return Container(
      width: AppLayout.railWidth,
      color: t.sidebar,
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Column(
        children: [
          for (final id in paneIds) _RailButton(
            spec: specOf(id),
            selected: id == selected,
            onTap: () => onSelect(id),
          ),
        ],
      ),
    );
  }
}

class _RailButton extends StatelessWidget {
  const _RailButton({
    required this.spec,
    required this.selected,
    required this.onTap,
  });

  final PaneSpec? spec;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    final s = spec;
    if (s == null) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.xs,
        vertical: AppSpacing.xxs,
      ),
      child: Tooltip(
        message: s.title,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppRadius.sm),
          child: Container(
            width: AppType.display,
            height: AppType.display,
            decoration: BoxDecoration(
              color: selected ? t.primary.withValues(alpha: 0.14) : null,
              borderRadius: BorderRadius.circular(AppRadius.sm),
            ),
            child: Icon(
              s.icon,
              size: AppType.title,
              color: selected ? t.primary : t.inkSecondary,
            ),
          ),
        ),
      ),
    );
  }
}

/// 一个标签页堆叠：标题栏 + 当前面板；本身就是拖放目标（松手即合并）。
class _TabStack extends StatelessWidget {
  const _TabStack({
    required this.node,
    required this.path,
    required this.workspace,
    required this.deps,
    required this.specOf,
    required this.onChanged,
  });

  final TabsNode node;
  final List<int> path;
  final Workspace workspace;
  final PaneDeps deps;
  final PaneSpec? Function(String) specOf;
  final ValueChanged<Workspace> onChanged;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    final active = specOf(node.activePane);
    return DragTarget<String>(
      onWillAcceptWithDetails: (details) =>
          details.data != node.activePane && node.panes.isNotEmpty,
      onAcceptWithDetails: (details) => onChanged(
        workspace.movePane(paneId: details.data, targetPath: path),
      ),
      builder: (context, candidates, rejected) {
        final hovering = candidates.isNotEmpty;
        return DecoratedBox(
          decoration: BoxDecoration(
            color: t.surfaceRaised,
            border: Border.all(
              color: hovering ? t.primary : t.border,
              width: hovering ? 2 : AppLayout.hairlineWidth,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _TabBar(
                node: node,
                path: path,
                workspace: workspace,
                specOf: specOf,
                onChanged: onChanged,
              ),
              Expanded(
                child: active == null
                    ? Center(
                        child: Text('面板不存在', style: Theme.of(context).textTheme.bodySmall),
                      )
                    : active.builder(context, deps),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// 标签栏：每个面板一个标签，可拖动；单面板时也能拖（搬到别处）。
class _TabBar extends StatelessWidget {
  const _TabBar({
    required this.node,
    required this.path,
    required this.workspace,
    required this.specOf,
    required this.onChanged,
  });

  final TabsNode node;
  final List<int> path;
  final Workspace workspace;
  final PaneSpec? Function(String) specOf;
  final ValueChanged<Workspace> onChanged;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    return Container(
      height: AppLayout.panelHeaderHeight,
      decoration: BoxDecoration(
        color: t.surfaceSunken,
        border: Border(bottom: BorderSide(color: t.border)),
      ),
      child: Row(
        children: [
          for (var i = 0; i < node.panes.length; i++)
            _Tab(
              spec: specOf(node.panes[i]),
              paneId: node.panes[i],
              selected: i == node.activeIndex,
              onTap: () => onChanged(workspace.activateTabAt(path, i)),
            ),
        ],
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({
    required this.spec,
    required this.paneId,
    required this.selected,
    required this.onTap,
  });

  final PaneSpec? spec;
  final String paneId;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    final theme = Theme.of(context);
    final s = spec;
    final title = s?.title ?? paneId;

    final content = MouseRegion(
      cursor: SystemMouseCursors.click,
      child: InkWell(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
          height: AppLayout.panelHeaderHeight,
          decoration: BoxDecoration(
            color: selected ? t.surfaceRaised : null,
            border: Border(
              bottom: BorderSide(
                // 未选中时用"面板下沉色"画一条等宽线：视觉上不可见，
                // 但不需要 Colors.transparent（那是写死的颜色）
                color: selected ? t.primary : t.surfaceSunken,
                width: AppLayout.tabIndicatorWidth,
              ),
            ),
          ),
          child: Row(
            children: [
              if (s != null) ...[
                Icon(s.icon,
                    size: AppType.body,
                    color: selected ? t.primary : t.inkTertiary),
                const SizedBox(width: AppSpacing.xs),
              ],
              Text(
                title,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: selected ? t.ink : t.inkSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );

    // 拖动松手即合并到目标堆叠（不做可脱出的浮动窗）
    return Draggable<String>(
      data: paneId,
      feedback: Material(
        type: MaterialType.transparency,
        child: Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.sm,
          ),
          decoration: BoxDecoration(
            color: t.surfaceRaised,
            border: Border.all(color: t.primary),
            borderRadius: BorderRadius.circular(AppRadius.sm),
          ),
          child: Text(title, style: theme.textTheme.bodySmall?.copyWith(color: t.ink)),
        ),
      ),
      childWhenDragging: Opacity(opacity: 0.4, child: content),
      child: content,
    );
  }
}

/// 分隔条的拖拽把手：视觉上是一条 hairline，命中区更宽（好抓）。
class _SplitHandle extends StatefulWidget {
  const _SplitHandle({required this.axis, required this.onDelta});

  final SplitAxis axis;

  /// 拖动增量（逻辑像素）。正数表示"往右/往下"。
  final ValueChanged<double> onDelta;

  @override
  State<_SplitHandle> createState() => _SplitHandleState();
}

class _SplitHandleState extends State<_SplitHandle> {
  bool _hovering = false;

  @override
  Widget build(BuildContext context) {
    final t = AppTokens.of(context);
    final isRow = widget.axis == SplitAxis.horizontal;
    return MouseRegion(
      cursor: isRow
          ? SystemMouseCursors.resizeLeftRight
          : SystemMouseCursors.resizeUpDown,
      onEnter: (_) => setState(() => _hovering = true),
      onExit: (_) => setState(() => _hovering = false),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragUpdate:
            isRow ? (d) => widget.onDelta(d.delta.dx) : null,
        onVerticalDragUpdate:
            isRow ? null : (d) => widget.onDelta(d.delta.dy),
        child: SizedBox(
          width: isRow ? AppLayout.dividerHitWidth : null,
          height: isRow ? null : AppLayout.dividerHitWidth,
          child: Center(
            child: Container(
              width: isRow ? AppLayout.dividerWidth : double.infinity,
              height: isRow ? double.infinity : AppLayout.dividerWidth,
              color: _hovering ? t.primary : t.border,
            ),
          ),
        ),
      ),
    );
  }
}
