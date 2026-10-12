/// 同步设置界面的组件测试：**验收门要求"输入凭据后数据能回来"，所以这一步必须可用**。
library;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guibiao/data/db/database.dart';
import 'package:guibiao/data/sync/secret_store.dart';
import 'package:guibiao/data/sync/sync_config.dart';
import 'package:guibiao/data/sync/sync_coordinator.dart';
import 'package:guibiao/domain/clock.dart';
import 'package:guibiao/domain/today_feed.dart';
import 'package:guibiao/ui/today/today_view.dart';

import '../support/fake_object_store.dart';
import '../support/fake_repositories.dart';
import '../support/fake_secret_store.dart';
import '../support/test_env.dart';

final _clock = FixedClock(DateTime.utc(2026, 10, 13, 0, 46));

class _Rig {
  _Rig()
      : db = newTestDb(),
        tasks = FakeTaskRepository(),
        events = FakeEventRepository(),
        areas = FakeAreaRepository(),
        secrets = FakeSecretStore(),
        store = FakeObjectStore();

  final GuiBiaoDatabase db;
  final FakeTaskRepository tasks;
  final FakeEventRepository events;
  final FakeAreaRepository areas;
  final FakeSecretStore secrets;
  final FakeObjectStore store;
  late final SyncConfigRepository configs = SyncConfigRepository(secrets, db: db,
    writeClock: newTestWriteClock(),
  );
  late final SyncCoordinator coordinator = SyncCoordinator(db, configs,
    clock: _clock,
    storeFactory: (_) => store,
  );
}

Future<_Rig> _pumpWithSyncDialog(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1280, 900));
  addTearDown(() => tester.binding.setSurfaceSize(null));

  final rig = _Rig();
  addTearDown(rig.db.close);
  await tester.pumpWidget(
    MaterialApp(
      home: TodayView(
        feed: TodayFeed(
          tasks: rig.tasks,
          events: rig.events,
          areas: rig.areas,
        ),
        tasks: rig.tasks,
        events: rig.events,
        areas: rig.areas,
        clock: _clock,
        sync: rig.coordinator,
      ),
    ),
  );
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }

  await tester.tap(find.byKey(const Key('open-sync-settings')));
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
  expect(find.text('同步设置'), findsOneWidget);
  return rig;
}

void main() {
  testWidgets('从界面填凭据并保存：非敏感值进库，凭据进安全存储', (tester) async {
    final rig = await _pumpWithSyncDialog(tester);

    await tester.enterText(
        find.byKey(const Key('sync-endpoint')), 'https://guibiao.example.com');
    await tester.enterText(find.byKey(const Key('sync-bucket')), 'guibiao');
    await tester.enterText(find.byKey(const Key('sync-access-key')), 'AK-FROM-UI');
    await tester.enterText(find.byKey(const Key('sync-secret-key')), 'SK-FROM-UI');
    await tester.tap(find.byKey(const Key('sync-save')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    final loaded = await rig.configs.load();
    expect(loaded.endpoint, 'https://guibiao.example.com');
    expect(loaded.bucket, 'guibiao');
    expect(loaded.accessKeyId, 'AK-FROM-UI');
    expect(rig.secrets.values[SecretKeys.accessKeyId], 'AK-FROM-UI');
    expect(rig.secrets.values[SecretKeys.secretAccessKey], 'SK-FROM-UI');

    // 界面上给出"已保存"的反馈，而不是静默
    expect(find.byKey(const Key('sync-status')), findsOneWidget);
    expect(find.textContaining('已保存'), findsOneWidget);
  });

  testWidgets('点"上传"：先保存再上传，并把结果显示出来', (tester) async {
    final rig = await _pumpWithSyncDialog(tester);

    await tester.enterText(
        find.byKey(const Key('sync-endpoint')), 'https://guibiao.example.com');
    await tester.enterText(find.byKey(const Key('sync-access-key')), 'AK-UI');
    await tester.enterText(find.byKey(const Key('sync-secret-key')), 'SK-UI');
    await tester.tap(find.byKey(const Key('sync-upload')));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(rig.store.rawBytes, isNotNull, reason: '上传必须真的发生');
    expect(find.textContaining('已上传'), findsOneWidget);
  });

  testWidgets('端点写成明文 http 时：界面当场指出错误，且不发起请求', (tester) async {
    final rig = await _pumpWithSyncDialog(tester);

    await tester.enterText(
        find.byKey(const Key('sync-endpoint')), 'http://guibiao.example.com');
    await tester.enterText(find.byKey(const Key('sync-access-key')), 'AK-UI');
    await tester.enterText(find.byKey(const Key('sync-secret-key')), 'SK-UI');
    await tester.tap(find.byKey(const Key('sync-upload')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(find.textContaining('必须用 https'), findsWidgets);
    expect(rig.store.uploadCalls, 0, reason: '校验不过就不该发请求');
  });

  testWidgets('"从远端恢复"必须二次确认（它会替换本地全部数据）', (tester) async {
    final rig = await _pumpWithSyncDialog(tester);

    await tester.tap(find.byKey(const Key('sync-restore')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }

    expect(find.text('从远端恢复？'), findsOneWidget);
    expect(find.textContaining('替换本机现有全部数据'), findsOneWidget);

    // 取消后不应发生任何下载（多推几帧，让对话框的退场动画走完）
    await tester.tap(find.text('取消'));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.text('从远端恢复？'), findsNothing);
    expect(rig.store.downloadCalls, 0, reason: '取消就不该下载');
  });
}
