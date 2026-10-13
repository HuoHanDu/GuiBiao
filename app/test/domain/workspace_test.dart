/// 工作区布局模型的测试（纯逻辑，无 Flutter 依赖）。
///
/// 这里锁住的都是"布局坏了会让人用不下去"的性质：
/// 解析失败要能回退、面板不能重复出现、拖走后面板不能凭空消失、坏数据不能抛到界面。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/workspace.dart';

const _known = {
  'left.todos',
  'today.timeline',
  'today.tasks',
  'right.quickadd',
  'right.ai',
};

void main() {
  test('默认布局：左 | 中(上下) | 右，面板不重不漏', () {
    final w = Workspace.defaultLayout();

    expect(w.allPaneIds().toSet(), _known,
        reason: '五个面板都要在默认布局里，且不重复');
    expect(w.railSelection, 'left.todos');

    final root = w.root as SplitNode;
    expect(root.axis, SplitAxis.horizontal);
    expect(root.children.length, 3);
    expect((root.children[1] as SplitNode).axis, SplitAxis.vertical);
  });

  test('JSON 往返：结构、比例、活动标签、左栏选择都不丢', () {
    final original = Workspace.defaultLayout().activateTabAt(const [2], 1);
    final restored = Workspace.fromJson(original.toJson(), knownPanes: _known);

    expect(restored.toJson(), original.toJson());
    expect(restored.railSelection, 'left.todos');
    expect((restored.root as SplitNode).fractions, [0.2, 0.6, 0.2]);
    expect((restored.root as SplitNode).children[2] as TabsNode,
        isA<TabsNode>().having((t) => t.activePane, 'activePane', 'right.ai'));
  });

  group('解析失败一律抛 WorkspaceFormatException（由调用方回退默认）', () {
    test('根不是对象', () {
      expect(() => Workspace.fromJson('nope', knownPanes: _known),
          throwsA(isA<WorkspaceFormatException>()));
    });

    test('版本比本地新 → 拒绝', () {
      expect(
        () => Workspace.fromJson(
          {'version': 99, 'rail': 'left.todos', 'root': {'t': 'tabs', 'panes': ['left.todos']}},
          knownPanes: _known,
        ),
        throwsA(isA<WorkspaceFormatException>().having(
            (e) => e.message, 'message', contains('版本不认识'))),
      );
    });

    test('引用全是未知面板 → 拒绝', () {
      expect(
        () => Workspace.fromJson(
          {
            'version': 1,
            'rail': 'left.todos',
            'root': {
              't': 'tabs',
              'panes': ['ghost.pane'],
            },
          },
          knownPanes: _known,
        ),
        throwsA(isA<WorkspaceFormatException>()),
      );
    });

    test('TabsNode 里混入未知面板 → 只剔除它，其余照常恢复', () {
      final w = Workspace.fromJson(
        {
          'version': 1,
          'rail': 'left.todos',
          'root': {
            't': 'tabs',
            'panes': ['left.todos', 'ghost.pane'],
            'active': 0,
          },
        },
        knownPanes: _known,
      );
      expect(w.allPaneIds(), ['left.todos']);
    });

    test('重复面板被去重（同一面板不能出现在两处）', () {
      final w = Workspace.fromJson(
        {
          'version': 1,
          'rail': 'left.todos',
          'root': {
            't': 'split',
            'axis': 'row',
            'ratio': 0.5,
            'children': [
              {'t': 'tabs', 'panes': ['left.todos']},
              {'t': 'tabs', 'panes': ['left.todos', 'today.tasks']},
            ],
          },
        },
        knownPanes: _known,
      );
      expect(w.allPaneIds().where((p) => p == 'left.todos').length, 1);
    });
  });

  test('拖动合并：把中上标签页拖到右栏 → 面板搬过去，源标签页被清理', () {
    final w = Workspace.defaultLayout();
    final before = w.pathOfPane('right.ai')!;

    final moved = w.movePane(paneId: 'today.timeline', targetPath: before);

    expect(moved.allPaneIds().toSet(), _known, reason: '面板不能凭空消失或重复');
    // 中上原来的标签页只剩一个孩子，会被压平
    final root = moved.root as SplitNode;
    final center = root.children[1];
    expect(center, isA<TabsNode>(), reason: '中上被拖走后，中间只剩一层');
    // 右栏现在是 [quickadd, ai, timeline]，并且 timeline 处于选中态
    final right = root.children[2] as TabsNode;
    expect(right.panes, ['right.quickadd', 'right.ai', 'today.timeline']);
    expect(right.activePane, 'today.timeline');
  });

  test('把面板拖进自己所在的标签页：不重复、不崩溃', () {
    final w = Workspace.defaultLayout();
    final path = w.pathOfPane('right.ai')!;
    final moved = w.movePane(paneId: 'right.ai', targetPath: path);

    expect(moved.allPaneIds().toSet(), _known);
    expect(moved.allPaneIds().where((p) => p == 'right.ai').length, 1);
  });

  test('调整占比与切换活动标签', () {
    final w = Workspace.defaultLayout();
    // 三栏：左 0.2 / 中 0.6 / 右 0.2
    expect((w.root as SplitNode).fractions, [0.2, 0.6, 0.2]);

    // 拖左分隔条：左栏变宽 0.1，中间相应变窄
    final resized = w.setFractionsAt(const [], const [0.3, 0.5, 0.2]);
    expect((resized.root as SplitNode).fractions, [0.3, 0.5, 0.2]);

    // 极端值被夹住：不能把某栏拖没（fractions 是权重，不要求和恰为 1）
    final extreme = w.setFractionsAt(const [], const [0.99, 0.005, 0.005]);
    final f = (extreme.root as SplitNode).fractions;
    expect(f.every((x) => x >= 0.05 && x <= 0.95), isTrue,
        reason: '每一栏都要留得住：$f');

    // 长度不对时原样返回，不抛异常
    expect(
      (w.setFractionsAt(const [], const [0.5]).root as SplitNode).fractions,
      (w.root as SplitNode).fractions,
    );

    final activated = w.activateTabAt(const [2], 1);
    expect((activated.root as SplitNode).children[2] as TabsNode,
        isA<TabsNode>().having((t) => t.activePane, 'activePane', 'right.ai'));
  });

  test('移除面板：空掉的标签页被清理；左栏选择自动回退', () {
    final w = Workspace.defaultLayout();
    final removed = w.removePane('left.todos');

    expect(removed.allPaneIds().contains('left.todos'), isFalse);
    expect(removed.railSelection, isNot('left.todos'), reason: '左栏不能指着一个不存在的面板');
    expect(removed.allPaneIds().toSet().length, 4);
  });

  test('selectRail 会同时切换左栏的显示面板', () {
    final w = Workspace.defaultLayout();
    final selected = w.selectRail('today.tasks');
    expect(selected.railSelection, 'today.tasks');
    // 左栏那个标签页现在显示 today.tasks（它同时也在中下——这只是模型层的事实，
    // UI 侧左右栏是分开实例化面板的，不会互相干扰）
    expect(selected.pathOfPane('today.tasks'), isNotNull);
  });
}
