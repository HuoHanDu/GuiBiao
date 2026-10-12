/// 任务仓储测试：CRUD、收集箱语义、软删除过滤、勾选完成。
library;

// drift 也导出 isNull / isNotNull（表达式），会和 matcher 的同名匹配器冲突，故隐藏。
import 'package:drift/drift.dart' hide isNull, isNotNull;
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/repository/drift_task_repository.dart';

import '../support/test_env.dart';

void main() {
  late GuiBiaoDatabase db;
  late DriftTaskRepository tasks;

  setUp(() {
    db = newTestDb();
    tasks = DriftTaskRepository(db, newTestWriteClock(), idGenerator: sequentialIds('t'));
  });

  tearDown(() async => db.close());

  test('新建任务：领域可空（收集箱）、截止、预估工时、is_hard 都能落库', () async {
    final task = await tasks.create(
      title: '  数据库作业  ',
      dueAt: DateTime.parse('2026-10-21T23:59:00+08:00'),
      estimateMin: 120,
      isHard: true,
    );

    expect(task.title, '数据库作业');
    expect(task.areaId, isNull, reason: 'D-2③：area_id 允许为空');
    expect(task.estimateMin, 120);
    expect(task.isHard, isTrue);
    expect(task.completedAt, isNull);
    expect(task.dueAt!.isUtc, isTrue, reason: '库里一律存 UTC（§9.3）');
    expect(task.dueAt, DateTime.parse('2026-10-21T23:59:00+08:00').toUtc());

    final readBack = await tasks.findById(task.id);
    expect(readBack!.title, '数据库作业');
    expect(readBack.isHard, isTrue);
    expect(readBack.estimateMin, 120);
  });

  test('标题为空被拒绝；预估工时必须为正', () async {
    expect(() => tasks.create(title: '  '), throwsA(isA<ArgumentError>()));
    expect(() => tasks.create(title: 'A', estimateMin: 0), throwsA(isA<ArgumentError>()));
    expect(() => tasks.create(title: 'A', estimateMin: -5), throwsA(isA<ArgumentError>()));
  });

  test('软删除后：findById 为空、listAll 不含它，但库里仍留着墓碑（§11.2）', () async {
    final task = await tasks.create(title: '买教材');
    await tasks.softDelete(task.id);

    expect(await tasks.findById(task.id), isNull);
    expect(await tasks.listAll(), isEmpty);

    // 墓碑必须真实存在：否则同步时已删记录会"复活"
    final raw = await db
        .customSelect(
            'SELECT deleted_at_us FROM tasks WHERE id = ?',
            variables: [Variable.withString(task.id)])
        .getSingle();
    expect(raw.data['deleted_at_us'], isNotNull);
  });

  test('勾选完成 / 取消完成', () async {
    final task = await tasks.create(title: '背单词');

    await tasks.setCompleted(task.id, completed: true);
    var readBack = await tasks.findById(task.id);
    expect(readBack!.isCompleted, isTrue);
    expect(readBack.completedAt, isNotNull);

    await tasks.setCompleted(task.id, completed: false);
    readBack = await tasks.findById(task.id);
    expect(readBack!.isCompleted, isFalse);
    expect(readBack.completedAt, isNull);
  });

  test('连续写入的 updated_at 严格递增（§11.2）', () async {
    final a = await tasks.create(title: 'A');
    await tasks.setCompleted(a.id, completed: true);
    final after = await tasks.findById(a.id);
    expect(after!.updatedAt.isAfter(a.updatedAt), isTrue);
  });

  test('watchAll 是响应式的：新增后订阅会再次推送', () async {
    final stream = tasks.watchAll();
    final emissions = <int>[];
    final sub = stream.listen((rows) => emissions.add(rows.length));
    addTearDown(sub.cancel);

    await tasks.create(title: 'A');
    await Future<void>.delayed(const Duration(milliseconds: 50));
    await tasks.create(title: 'B');
    await Future<void>.delayed(const Duration(milliseconds: 50));

    expect(emissions.last, 2, reason: '订阅应当看到两行');
  });
}
