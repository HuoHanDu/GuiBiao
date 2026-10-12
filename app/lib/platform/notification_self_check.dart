/// 通知自检（**M0 的一次性验证工具，不是产品功能**）。
///
/// 验的是规格 §7.2 的坑，插件 README 原文确认过：
///
/// > Windows only allows apps with package identity to retrieve previously shown notifications.
/// > This means that on an app that was not packaged as an MSIX installer, `cancel` does nothing
/// > and `getActiveNotifications` will return an empty list.
///
/// 所以自检做的是**对比实验**，而不是"看看能不能弹"：
///   ① 排一条通知 → ② 查待发列表 → ③ cancel → ④ 再查待发列表 → ⑤ 查已发列表
/// 若第 ④ 步列表还非空（或第 ⑤ 步为空但明明弹过），就说明**没有包身份**，MSIX 没生效。
///
/// 结果写进 `%APPDATA%\cn.guibiao\guibiao\notification-selfcheck.log`——
/// 打包后的应用没有控制台可看，日志文件是唯一可靠的观测面。
///
/// 触发方式两种（打包/未打包都能用）：
/// 1. 启动参数 `--notification-selfcheck`（未打包的 exe 直接加参数最快）；
/// 2. 在应用数据目录放一个名为 `run-notification-selfcheck` 的标记文件，下次启动即运行并自动删除它
///    （MSIX 安装后从开始菜单启动时用这条，因为给打包应用传命令行参数很别扭）。
library;

import 'dart:io';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:path_provider/path_provider.dart';
import 'package:timezone/data/latest_all.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

/// 与 `windows/runner/Runner.rc` 的应用标识保持一致。
const String kWindowsAppUserModelId = 'cn.guibiao.GuiBiao';

/// 通知的稳定 GUID（插件要求；写死不变，改了会被系统当成另一个应用）。
const String kWindowsNotificationGuid = '8f1b0c9e-3a44-4d2f-9c6b-2f0a5d7e11a3';

/// 自检用的通知 id（固定值，避免污染其它通知）。
const int kSelfCheckNotificationId = 4242;

const String kSelfCheckMarkerFile = 'run-notification-selfcheck';
const String kSelfCheckLogFile = 'notification-selfcheck.log';

/// 是否需要跑自检（命令行参数 或 标记文件）。
Future<bool> shouldRunNotificationSelfCheck(List<String> args) async {
  if (args.contains('--notification-selfcheck')) {
    return true;
  }
  final marker = await _markerFile();
  return marker.existsSync();
}

/// 跑自检并把结果写进日志文件；同时返回结果文本（便于控制台输出）。
///
/// [notificationDelay] 是排程的提前量：默认 10 秒，足够看到一条真通知弹出来。
Future<String> runNotificationSelfCheck({
  Duration notificationDelay = const Duration(seconds: 10),
}) async {
  final lines = <String>[];
  void log(String line) => lines.add(line);

  log('=== 圭表通知自检 ${DateTime.now().toIso8601String()} ===');
  log('平台: ${Platform.operatingSystem} ${Platform.operatingSystemVersion}');

  tz_data.initializeTimeZones();
  tz.setLocalLocation(tz.getLocation('Asia/Shanghai'));
  log('时区: ${tz.local.name}');

  final plugin = FlutterLocalNotificationsPlugin();

  try {
    await plugin.initialize(
      settings: const InitializationSettings(
        windows: WindowsInitializationSettings(
          appName: '圭表',
          appUserModelId: kWindowsAppUserModelId,
          guid: kWindowsNotificationGuid,
        ),
      ),
    );
    log('initialize: 成功');
  } catch (e) {
    log('initialize: 失败 → $e');
    log('结论：通知初始化都没成，先看是不是 MSIX 没装或 GUID/AUMID 不对。');
    return _finish(lines);
  }

  try {
    final pendingBefore = await plugin.pendingNotificationRequests();
    log('① 排程前 待发列表 = ${pendingBefore.length} 条');

    final when = tz.TZDateTime.now(tz.local).add(notificationDelay);
    await plugin.zonedSchedule(
      id: kSelfCheckNotificationId,
      title: '圭表通知自检',
      body: '看到这条说明本地通知能送达。这是 M0 的自检通知，不会重复。',
      scheduledDate: when,
      notificationDetails: const NotificationDetails(),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
    );
    log('② 已排程：${when.toIso8601String()}（约 ${notificationDelay.inSeconds} 秒后）');

    final pendingAfterSchedule = await plugin.pendingNotificationRequests();
    final idsAfterSchedule = pendingAfterSchedule.map((p) => p.id).toList();
    log('③ 排程后 待发列表 = ${pendingAfterSchedule.length} 条 ids=$idsAfterSchedule');

    await plugin.cancel(id: kSelfCheckNotificationId);
    final pendingAfterCancel = await plugin.pendingNotificationRequests();
    final idsAfterCancel = pendingAfterCancel.map((p) => p.id).toList();
    log('④ cancel 后 待发列表 = ${pendingAfterCancel.length} 条 ids=$idsAfterCancel');

    final active = await plugin.getActiveNotifications();
    log('⑤ 已发列表（通知中心里还留着的）= ${active.length} 条');

    // ── 第二阶段：排一条**不取消**的通知，等它真的弹，再看能不能被查到 ──────
    // 这一步才是区分"有没有包身份"的关键：
    //   pendingNotificationRequests 是插件自己的簿记，**未打包时也可能工作**（实测如此）；
    //   而"读取已经显示过的通知"是必须要有包身份的能力（插件 README 原文）。
    // 注意：若系统开了"专注助手/勿扰"，通知会被抑制，本项判定为"不确定"，不要当成失败。
    const deliveryProbeId = kSelfCheckNotificationId + 1;
    final deliverAt = tz.TZDateTime.now(tz.local).add(const Duration(seconds: 5));
    await plugin.zonedSchedule(
      id: deliveryProbeId,
      title: '圭表自检通知（会真的弹出来）',
      body: '看到这条说明本地通知能送达。请留意屏幕右下角。',
      scheduledDate: deliverAt,
      notificationDetails: const NotificationDetails(),
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
    );
    log('⑥ 又排了一条**不取消**的通知：${deliverAt.toIso8601String()}（5 秒后应弹出，请留意屏幕右下角）');

    await Future<void>.delayed(const Duration(seconds: 8));
    final activeAfterDelivery = await plugin.getActiveNotifications();
    log('⑦ 等 8 秒后，能读到的"已显示通知" = ${activeAfterDelivery.length} 条');

    // ── 判定 ────────────────────────────────────────────────────────────
    final scheduledIsVisible = idsAfterSchedule.contains(kSelfCheckNotificationId);
    final cancelWorked = !idsAfterCancel.contains(kSelfCheckNotificationId);

    log('');
    log('【本地簿记层面】排程后能看到 = $scheduledIsVisible；cancel 后消失 = $cancelWorked');
    log('【能力层面】能读到已显示的通知 = ${activeAfterDelivery.isNotEmpty}');

    if (cancelWorked && activeAfterDelivery.isNotEmpty) {
      log('结论：✅ 有包身份：cancel 生效，且能读回已显示的通知。规格 §7.2 的坑已避开。');
    } else if (cancelWorked && activeAfterDelivery.isEmpty) {
      log('结论：⚠️ 不确定 —— 本地簿记层面 cancel 生效，但读不到已显示通知。');
      log('      两种可能：(a) 没有包身份（未以 MSIX 安装）；(b) 系统开了勿扰/专注助手。');
      log('      请肉眼看一眼屏幕右下角：若刚才那条通知确实弹过，则是 (b)；没弹过则是 (a)。');
    } else {
      log('结论：❌ cancel 在插件簿记层面就没生效 —— 规格 §7.2 描述的现象，必须用 MSIX。');
    }
  } catch (e, st) {
    log('自检过程出错 → $e');
    log('$st');
  }

  return _finish(lines);
}

Future<String> _finish(List<String> lines) async {
  final text = lines.join('\n');
  try {
    final dir = await getApplicationSupportDirectory();
    await File('${dir.path}${Platform.pathSeparator}$kSelfCheckLogFile')
        .writeAsString('$text\n');
    lines.add('');
    lines.add('日志已写入: ${dir.path}${Platform.pathSeparator}$kSelfCheckLogFile');
  } catch (e) {
    lines.add('日志写入失败: $e');
  }
  return lines.join('\n');
}

/// 自检跑完后删掉标记文件，避免每次启动都跑。
Future<void> clearNotificationSelfCheckMarker() async {
  final marker = await _markerFile();
  if (marker.existsSync()) {
    marker.deleteSync();
  }
}

Future<File> _markerFile() async {
  final dir = await getApplicationSupportDirectory();
  return File('${dir.path}${Platform.pathSeparator}$kSelfCheckMarkerFile');
}
