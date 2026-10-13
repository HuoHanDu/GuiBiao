/// 密钥存储自检（**M0 一次性验证工具，不是产品功能**）。
///
/// 验的是：**Windows DPAPI 这条通路在真机上真的能用**。
///
/// 为什么必须单独验：单元测试与组件测试用的都是内存假实现（`FakeSecretStore`），
/// `flutter_secure_storage` 的真实实现**一次都没被跑过**。如果插件在真机上注册失败或
/// DPAPI 不可用，症状会是"点保存同步设置报错"，而那正好发生在你第一次配同步的时候。
///
/// 做四件事并逐条报告：写入 → 读回比对 → 删除 → 确认已删除。
///
/// 触发：启动参数 `--selfcheck-secrets`
/// 结果同时打印到控制台与 `%APPDATA%\cn.guibiao\guibiao\secret-store-selfcheck.log`。
library;

import 'dart:io';

import 'package:path_provider/path_provider.dart';

import '../data/sync/secret_store.dart';

const String kSecretSelfCheckLogFile = 'secret-store-selfcheck.log';

/// 自检用的键（与真实凭据键区分开，且用完即删）。
const String kSelfCheckSecretKey = 'selfcheck.probe';

Future<String> runSecretStoreSelfCheck() async {
  final lines = <String>[];
  void log(String s) => lines.add(s);

  log('=== 圭表密钥存储自检 ${DateTime.now().toIso8601String()} ===');
  log('平台: ${Platform.operatingSystem}');
  log('实现: SecureSecretStore（Windows 走 DPAPI，macOS 走 Keychain，Android 走 Keystore）');
  log('');

  final store = SecureSecretStore();
  final probe = 'guibiao-probe-${DateTime.now().microsecondsSinceEpoch}';

  var failures = 0;
  void check(String label, bool ok, String detail) {
    log('${ok ? '✅' : '❌'} $label —— $detail');
    if (!ok) {
      failures++;
    }
  }

  // 0) 先清掉可能的残留
  try {
    await store.delete(kSelfCheckSecretKey);
  } catch (e) {
    log('（清理残留时出错，继续）: $e');
  }

  // 1) 写入
  try {
    await store.write(kSelfCheckSecretKey, probe);
    check('1. 写入密钥', true, '已写入（值不回显）');
  } catch (e) {
    check('1. 写入密钥', false, '$e');
    log('');
    log('结论：❌ 密钥存储不可用。同步设置里保存凭据会失败。');
    return _finish(lines);
  }

  // 2) 读回比对
  String? readBack;
  try {
    readBack = await store.read(kSelfCheckSecretKey);
    check('2. 读回并比对', readBack == probe,
        readBack == null ? '读回 null' : (readBack == probe ? '一致' : '不一致！'));
  } catch (e) {
    check('2. 读回并比对', false, '$e');
  }

  // 3) 删除
  try {
    await store.delete(kSelfCheckSecretKey);
    check('3. 删除密钥', true, '已删除');
  } catch (e) {
    check('3. 删除密钥', false, '$e');
  }

  // 4) 确认已删除
  try {
    final afterDelete = await store.read(kSelfCheckSecretKey);
    check('4. 删除后读回为空', afterDelete == null,
        afterDelete == null ? '确认为空' : '居然还能读到！');
  } catch (e) {
    check('4. 删除后读回为空', false, '$e');
  }

  log('');
  log(failures == 0
      ? '结论：✅ 密钥存储可用（写入/读回/删除都对）。同步设置里保存 AK/SK 这条路是通的。'
      : '结论：❌ 有 $failures 项失败，同步凭据保存会有问题，把上面日志发我。');

  return _finish(lines);
}

Future<String> _finish(List<String> lines) async {
  try {
    final dir = await getApplicationSupportDirectory();
    final path = '${dir.path}${Platform.pathSeparator}$kSecretSelfCheckLogFile';
    await File(path).writeAsString('${lines.join('\n')}\n');
    lines
      ..add('')
      ..add('日志已写入: $path');
  } catch (e) {
    lines.add('日志写入失败: $e');
  }
  return lines.join('\n');
}
