/// id 生成（数据层）。
///
/// 领域只关心"有条目就有 id"，不关心 id 怎么来，所以生成器放在这里，
/// 用 `package:uuid` 的 v4——将来同步合并时 id 只要全局唯一即可（规格 §11）。
library;

import 'package:uuid/uuid.dart';

/// 可注入的 id 生成器，便于测试里产出确定性的 id。
typedef IdGenerator = String Function();

const Uuid _uuid = Uuid();

/// 默认实现：随机 UUID v4。
String newId() => _uuid.v4();
