/// 「今天」数据流测试：三条流合成一份看板，任一变化都要重新推送。
library;

import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/domain/day_boundary.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/today_feed.dart';
import 'package:guibiao/domain/today_board.dart';

import '../support/fake_repositories.dart';

const _today = DayKey(2026, 10, 13);

void main() {
  test('三条流都到达后推出一份看板，并且内容正确', () async {
    final tasks = FakeTaskRepository();
    final events = FakeEventRepository();
    final areas = FakeAreaRepository();
    final area = await areas.create(name: '学业', colorArgb: 0xFF4C6EF5);

    await tasks.create(title: '随手记');
    await tasks.create(
      title: '今天到期',
      dueAt: DateTime.parse('2026-10-13T18:00:00+08:00').toUtc(),
    );
    await events.create(
      title: '组会',
      startAt: DateTime.parse('2026-10-13T14:00:00+08:00').toUtc(),
      endAt: DateTime.parse('2026-10-13T16:00:00+08:00').toUtc(),
      areaId: area.id,
    );

    final feed = TodayFeed(tasks: tasks, events: events, areas: areas);
    final board = await feed.watch(_today).first;

    expect(board, isA<TodayBoard>());
    expect(board.timeline.map((e) => e.title), ['组会']);
    expect(board.dueToday.map((e) => e.title), ['今天到期']);
    expect(board.inbox.map((e) => e.title), ['随手记']);
    expect(board.timeline.single.areaColorArgb, 0xFF4C6EF5,
        reason: '领域色要解析到投影上（颜色即语义）');
  });

  test('新增任务后，同一条订阅会收到更新（响应式）', () async {
    final tasks = FakeTaskRepository();
    final events = FakeEventRepository();
    final areas = FakeAreaRepository();
    final feed = TodayFeed(tasks: tasks, events: events, areas: areas);

    final boards = <TodayBoard>[];
    final sub = feed.watch(_today).listen(boards.add);
    addTearDown(sub.cancel);

    await Future<void>.delayed(const Duration(milliseconds: 30));
    expect(boards, hasLength(1), reason: '先推一份初始看板');
    expect(boards.last.inbox, isEmpty);

    await tasks.create(title: '刚记的事');
    await Future<void>.delayed(const Duration(milliseconds: 30));

    expect(boards.length, greaterThanOrEqualTo(2));
    expect(boards.last.inbox.map((e) => e.title), ['刚记的事']);
  });

  test('固定时钟下「今天」是确定的（测试可复现）', () {
    final clock = FixedClock(DateTime.utc(2026, 10, 13, 0, 46));
    expect(DayKey.of(clock.nowUtc()), _today);
  });
}
