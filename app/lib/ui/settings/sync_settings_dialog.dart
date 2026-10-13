/// 同步设置界面：填端点/桶/凭据，并触发上传、拉取、恢复。
///
/// 校验与错误态是**自己设计的**（设计参考资料明确没覆盖表单错误态，见 docs/design/README.md）。
/// 安全上的一条硬规矩：凭据只存本机安全存储，界面上**不显示完整值以外的任何东西**
/// （掩码只用于状态描述，输入框里是用户自己输入的内容）。
library;

import 'package:flutter/material.dart';

import '../../data/sync/sync_config.dart';
import '../../data/sync/sync_coordinator.dart';
import '../../data/sync/sync_service.dart';
import '../../styles/tokens.dart';

class SyncSettingsDialog extends StatefulWidget {
  const SyncSettingsDialog({super.key, required this.coordinator});

  final SyncCoordinator coordinator;

  static Future<void> show(BuildContext context, SyncCoordinator coordinator) {
    return showDialog<void>(
      context: context,
      builder: (_) => SyncSettingsDialog(coordinator: coordinator),
    );
  }

  @override
  State<SyncSettingsDialog> createState() => _SyncSettingsDialogState();
}

class _SyncSettingsDialogState extends State<SyncSettingsDialog> {
  final _endpoint = TextEditingController();
  final _bucket = TextEditingController();
  final _objectKey = TextEditingController();
  final _region = TextEditingController();
  final _accessKey = TextEditingController();
  final _secretKey = TextEditingController();

  bool _loading = true;
  bool _busy = false;
  String? _endpointError;
  String? _status;
  bool _statusIsError = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final config = await widget.coordinator.loadConfig();
    if (!mounted) {
      return;
    }
    setState(() {
      _endpoint.text = config.endpoint ?? '';
      _bucket.text = config.bucket;
      _objectKey.text = config.objectKey;
      _region.text = config.region;
      // 凭据来自安全存储；留空保存 = 清除。
      _accessKey.text = config.accessKeyId ?? '';
      _secretKey.text = config.secretAccessKey ?? '';
      _loading = false;
      _status = config.isComplete
          ? '已配置（AK ${config.maskedAccessKey}）'
          : '还没配置完：填齐端点、桶名与凭据后才能同步';
      _statusIsError = false;
    });
  }

  SyncConfig _currentConfig() => SyncConfig(
        endpoint: _endpoint.text.trim(),
        bucket: _bucket.text.trim(),
        objectKey: _objectKey.text.trim(),
        region: _region.text.trim().isEmpty
            ? kDefaultSyncRegion
            : _region.text.trim(),
        accessKeyId: _accessKey.text.trim(),
        secretAccessKey: _secretKey.text.trim(),
      );

  Future<void> _save({bool quiet = false}) async {
    final config = _currentConfig();
    final error = config.validateEndpoint();
    setState(() => _endpointError = error);
    if (error != null) {
      setState(() {
        _status = error;
        _statusIsError = true;
      });
      return;
    }
    await widget.coordinator.saveConfig(config);
    if (!mounted) {
      return;
    }
    setState(() {
      if (!quiet) {
        _status = '已保存。凭据存在本机安全存储（Windows DPAPI），不进仓库也不进本地库明文表。';
        _statusIsError = false;
      }
    });
  }

  Future<void> _run(
    Future<SyncOutcome> Function() action, {
    required String busyLabel,
  }) async {
    setState(() {
      _busy = true;
      _status = busyLabel;
      _statusIsError = false;
    });
    final outcome = await action();
    if (!mounted) {
      return;
    }
    setState(() {
      _busy = false;
      _status = _describe(outcome);
      _statusIsError = !outcome.isOk;
    });
  }

  static String _describe(SyncOutcome outcome) {
    final message = outcome.message ?? '';
    switch (outcome.kind) {
      case SyncOutcomeKind.upToDate:
        return '本地与远端一致，没有需要同步的内容。';
      case SyncOutcomeKind.uploaded:
        return '已上传。$message';
      case SyncOutcomeKind.downloaded:
        return '已从远端恢复。$message';
      case SyncOutcomeKind.noRemoteObject:
        return '远端还没有数据包（先在旧电脑上点一次"上传"）。';
      case SyncOutcomeKind.diverged:
        return '发现分叉：$message';
      case SyncOutcomeKind.failed:
        return message.isEmpty ? '操作失败。' : message;
    }
  }

  Future<void> _restore() async {
    await _save(quiet: true);
    if (!mounted) {
      return;
    }
    // 危险操作必须二次确认：恢复会**替换**本地全部数据。
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('从远端恢复？'),
        content: const Text(
          '这会用远端的数据包**替换本机现有全部数据**（任务、日程、领域、设置）。\n'
          '本机多出来的内容会被清掉，且无法撤销。\n\n'
          '只有"换了新电脑"或"本地数据已损坏"时才该这么做。',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('取消'),
          ),
          FilledButton(
            key: const Key('sync-restore-confirm'),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('确认恢复'),
          ),
        ],
      ),
    );
    if (confirmed != true) {
      return;
    }
    await _run(widget.coordinator.restoreFromRemote, busyLabel: '正在从远端恢复…');
  }

  @override
  void dispose() {
    _endpoint.dispose();
    _bucket.dispose();
    _objectKey.dispose();
    _region.dispose();
    _accessKey.dispose();
    _secretKey.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final statusColor = _statusIsError ? AppTokens.of(context).overdue : null;

    return AlertDialog(
      title: const Text('同步设置'),
      content: SizedBox(
        width: AppLayout.settingsDialogWidth,
        child: _loading
            ? const Padding(
                padding: EdgeInsets.all(AppSpacing.xl),
                child: Center(child: CircularProgressIndicator()),
              )
            : SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '同步走对象存储 + ETag 条件写，服务端零代码（D-6）。'
                      '凭据只存本机，服务器看不懂你的数据包以外的东西。',
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    TextField(
                      key: const Key('sync-endpoint'),
                      controller: _endpoint,
                      decoration: InputDecoration(
                        labelText: '端点',
                        hintText: 'https://guibiao.example.com',
                        errorText: _endpointError,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            key: const Key('sync-bucket'),
                            controller: _bucket,
                            decoration: const InputDecoration(labelText: '桶名'),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: TextField(
                            key: const Key('sync-object-key'),
                            controller: _objectKey,
                            decoration: const InputDecoration(labelText: '对象键'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    TextField(
                      key: const Key('sync-region'),
                      controller: _region,
                      decoration: const InputDecoration(
                        labelText: '区域',
                        helperText: 'MinIO 不校验区域，但要前后一致（默认 us-east-1）',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            key: const Key('sync-access-key'),
                            controller: _accessKey,
                            decoration: const InputDecoration(
                              labelText: 'Access Key',
                              helperText: '留空保存 = 清除凭据',
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: TextField(
                            key: const Key('sync-secret-key'),
                            controller: _secretKey,
                            obscureText: true,
                            decoration: const InputDecoration(
                              labelText: 'Secret Key',
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (_status != null) ...[
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        _status!,
                        key: const Key('sync-status'),
                        style: theme.textTheme.bodySmall?.copyWith(color: statusColor),
                      ),
                    ],
                  ],
                ),
              ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('关闭'),
        ),
        TextButton(
          key: const Key('sync-pull'),
          onPressed: _busy ? null : () => _run(widget.coordinator.pull, busyLabel: '正在比对远端…'),
          child: const Text('拉取'),
        ),
        TextButton(
          key: const Key('sync-restore'),
          onPressed: _busy ? null : _restore,
          child: const Text('从远端恢复'),
        ),
        TextButton(
          key: const Key('sync-save'),
          onPressed: _busy ? null : () => _save(),
          child: const Text('保存'),
        ),
        FilledButton(
          key: const Key('sync-upload'),
          onPressed: _busy
              ? null
              : () async {
                  await _save(quiet: false);
                  if (!mounted || _endpointError != null) {
                    return;
                  }
                  await _run(widget.coordinator.upload, busyLabel: '正在上传…');
                },
          child: const Text('上传'),
        ),
      ],
    );
  }
}
