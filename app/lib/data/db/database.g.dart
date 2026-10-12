// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'database.dart';

// ignore_for_file: type=lint
class $AreasTable extends Areas with TableInfo<$AreasTable, AreaRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $AreasTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtUsMeta = const VerificationMeta(
    'createdAtUs',
  );
  @override
  late final GeneratedColumn<int> createdAtUs = GeneratedColumn<int>(
    'created_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _updatedAtUsMeta = const VerificationMeta(
    'updatedAtUs',
  );
  @override
  late final GeneratedColumn<int> updatedAtUs = GeneratedColumn<int>(
    'updated_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtUsMeta = const VerificationMeta(
    'deletedAtUs',
  );
  @override
  late final GeneratedColumn<int> deletedAtUs = GeneratedColumn<int>(
    'deleted_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _nameMeta = const VerificationMeta('name');
  @override
  late final GeneratedColumn<String> name = GeneratedColumn<String>(
    'name',
    aliasedName,
    false,
    additionalChecks: GeneratedColumn.checkTextLength(
      minTextLength: 1,
      maxTextLength: 64,
    ),
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _colorArgbMeta = const VerificationMeta(
    'colorArgb',
  );
  @override
  late final GeneratedColumn<int> colorArgb = GeneratedColumn<int>(
    'color_argb',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sortKeyMeta = const VerificationMeta(
    'sortKey',
  );
  @override
  late final GeneratedColumn<int> sortKey = GeneratedColumn<int>(
    'sort_key',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _isDefaultMeta = const VerificationMeta(
    'isDefault',
  );
  @override
  late final GeneratedColumn<bool> isDefault = GeneratedColumn<bool>(
    'is_default',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("is_default" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    name,
    colorArgb,
    sortKey,
    isDefault,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'areas';
  @override
  VerificationContext validateIntegrity(
    Insertable<AreaRow> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('created_at_us')) {
      context.handle(
        _createdAtUsMeta,
        createdAtUs.isAcceptableOrUnknown(
          data['created_at_us']!,
          _createdAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_createdAtUsMeta);
    }
    if (data.containsKey('updated_at_us')) {
      context.handle(
        _updatedAtUsMeta,
        updatedAtUs.isAcceptableOrUnknown(
          data['updated_at_us']!,
          _updatedAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_updatedAtUsMeta);
    }
    if (data.containsKey('deleted_at_us')) {
      context.handle(
        _deletedAtUsMeta,
        deletedAtUs.isAcceptableOrUnknown(
          data['deleted_at_us']!,
          _deletedAtUsMeta,
        ),
      );
    }
    if (data.containsKey('name')) {
      context.handle(
        _nameMeta,
        name.isAcceptableOrUnknown(data['name']!, _nameMeta),
      );
    } else if (isInserting) {
      context.missing(_nameMeta);
    }
    if (data.containsKey('color_argb')) {
      context.handle(
        _colorArgbMeta,
        colorArgb.isAcceptableOrUnknown(data['color_argb']!, _colorArgbMeta),
      );
    }
    if (data.containsKey('sort_key')) {
      context.handle(
        _sortKeyMeta,
        sortKey.isAcceptableOrUnknown(data['sort_key']!, _sortKeyMeta),
      );
    }
    if (data.containsKey('is_default')) {
      context.handle(
        _isDefaultMeta,
        isDefault.isAcceptableOrUnknown(data['is_default']!, _isDefaultMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  AreaRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return AreaRow(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      createdAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}created_at_us'],
      )!,
      updatedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}updated_at_us'],
      )!,
      deletedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}deleted_at_us'],
      ),
      name: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name'],
      )!,
      colorArgb: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}color_argb'],
      ),
      sortKey: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}sort_key'],
      )!,
      isDefault: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_default'],
      )!,
    );
  }

  @override
  $AreasTable createAlias(String alias) {
    return $AreasTable(attachedDatabase, alias);
  }
}

class AreaRow extends DataClass implements Insertable<AreaRow> {
  final String id;
  final int createdAtUs;
  final int updatedAtUs;
  final int? deletedAtUs;
  final String name;

  /// 领域色 `0xAARRGGBB`。**颜色是语义不是装饰**（规格 §18.3 V-2）。
  final int? colorArgb;
  final int sortKey;

  /// 是否出厂默认建议项（用户可全部改掉，D-2②）。
  final bool isDefault;
  const AreaRow({
    required this.id,
    required this.createdAtUs,
    required this.updatedAtUs,
    this.deletedAtUs,
    required this.name,
    this.colorArgb,
    required this.sortKey,
    required this.isDefault,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['created_at_us'] = Variable<int>(createdAtUs);
    map['updated_at_us'] = Variable<int>(updatedAtUs);
    if (!nullToAbsent || deletedAtUs != null) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs);
    }
    map['name'] = Variable<String>(name);
    if (!nullToAbsent || colorArgb != null) {
      map['color_argb'] = Variable<int>(colorArgb);
    }
    map['sort_key'] = Variable<int>(sortKey);
    map['is_default'] = Variable<bool>(isDefault);
    return map;
  }

  AreasCompanion toCompanion(bool nullToAbsent) {
    return AreasCompanion(
      id: Value(id),
      createdAtUs: Value(createdAtUs),
      updatedAtUs: Value(updatedAtUs),
      deletedAtUs: deletedAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAtUs),
      name: Value(name),
      colorArgb: colorArgb == null && nullToAbsent
          ? const Value.absent()
          : Value(colorArgb),
      sortKey: Value(sortKey),
      isDefault: Value(isDefault),
    );
  }

  factory AreaRow.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return AreaRow(
      id: serializer.fromJson<String>(json['id']),
      createdAtUs: serializer.fromJson<int>(json['createdAtUs']),
      updatedAtUs: serializer.fromJson<int>(json['updatedAtUs']),
      deletedAtUs: serializer.fromJson<int?>(json['deletedAtUs']),
      name: serializer.fromJson<String>(json['name']),
      colorArgb: serializer.fromJson<int?>(json['colorArgb']),
      sortKey: serializer.fromJson<int>(json['sortKey']),
      isDefault: serializer.fromJson<bool>(json['isDefault']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'createdAtUs': serializer.toJson<int>(createdAtUs),
      'updatedAtUs': serializer.toJson<int>(updatedAtUs),
      'deletedAtUs': serializer.toJson<int?>(deletedAtUs),
      'name': serializer.toJson<String>(name),
      'colorArgb': serializer.toJson<int?>(colorArgb),
      'sortKey': serializer.toJson<int>(sortKey),
      'isDefault': serializer.toJson<bool>(isDefault),
    };
  }

  AreaRow copyWith({
    String? id,
    int? createdAtUs,
    int? updatedAtUs,
    Value<int?> deletedAtUs = const Value.absent(),
    String? name,
    Value<int?> colorArgb = const Value.absent(),
    int? sortKey,
    bool? isDefault,
  }) => AreaRow(
    id: id ?? this.id,
    createdAtUs: createdAtUs ?? this.createdAtUs,
    updatedAtUs: updatedAtUs ?? this.updatedAtUs,
    deletedAtUs: deletedAtUs.present ? deletedAtUs.value : this.deletedAtUs,
    name: name ?? this.name,
    colorArgb: colorArgb.present ? colorArgb.value : this.colorArgb,
    sortKey: sortKey ?? this.sortKey,
    isDefault: isDefault ?? this.isDefault,
  );
  AreaRow copyWithCompanion(AreasCompanion data) {
    return AreaRow(
      id: data.id.present ? data.id.value : this.id,
      createdAtUs: data.createdAtUs.present
          ? data.createdAtUs.value
          : this.createdAtUs,
      updatedAtUs: data.updatedAtUs.present
          ? data.updatedAtUs.value
          : this.updatedAtUs,
      deletedAtUs: data.deletedAtUs.present
          ? data.deletedAtUs.value
          : this.deletedAtUs,
      name: data.name.present ? data.name.value : this.name,
      colorArgb: data.colorArgb.present ? data.colorArgb.value : this.colorArgb,
      sortKey: data.sortKey.present ? data.sortKey.value : this.sortKey,
      isDefault: data.isDefault.present ? data.isDefault.value : this.isDefault,
    );
  }

  @override
  String toString() {
    return (StringBuffer('AreaRow(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('name: $name, ')
          ..write('colorArgb: $colorArgb, ')
          ..write('sortKey: $sortKey, ')
          ..write('isDefault: $isDefault')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    name,
    colorArgb,
    sortKey,
    isDefault,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is AreaRow &&
          other.id == this.id &&
          other.createdAtUs == this.createdAtUs &&
          other.updatedAtUs == this.updatedAtUs &&
          other.deletedAtUs == this.deletedAtUs &&
          other.name == this.name &&
          other.colorArgb == this.colorArgb &&
          other.sortKey == this.sortKey &&
          other.isDefault == this.isDefault);
}

class AreasCompanion extends UpdateCompanion<AreaRow> {
  final Value<String> id;
  final Value<int> createdAtUs;
  final Value<int> updatedAtUs;
  final Value<int?> deletedAtUs;
  final Value<String> name;
  final Value<int?> colorArgb;
  final Value<int> sortKey;
  final Value<bool> isDefault;
  final Value<int> rowid;
  const AreasCompanion({
    this.id = const Value.absent(),
    this.createdAtUs = const Value.absent(),
    this.updatedAtUs = const Value.absent(),
    this.deletedAtUs = const Value.absent(),
    this.name = const Value.absent(),
    this.colorArgb = const Value.absent(),
    this.sortKey = const Value.absent(),
    this.isDefault = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  AreasCompanion.insert({
    required String id,
    required int createdAtUs,
    required int updatedAtUs,
    this.deletedAtUs = const Value.absent(),
    required String name,
    this.colorArgb = const Value.absent(),
    this.sortKey = const Value.absent(),
    this.isDefault = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       createdAtUs = Value(createdAtUs),
       updatedAtUs = Value(updatedAtUs),
       name = Value(name);
  static Insertable<AreaRow> custom({
    Expression<String>? id,
    Expression<int>? createdAtUs,
    Expression<int>? updatedAtUs,
    Expression<int>? deletedAtUs,
    Expression<String>? name,
    Expression<int>? colorArgb,
    Expression<int>? sortKey,
    Expression<bool>? isDefault,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (createdAtUs != null) 'created_at_us': createdAtUs,
      if (updatedAtUs != null) 'updated_at_us': updatedAtUs,
      if (deletedAtUs != null) 'deleted_at_us': deletedAtUs,
      if (name != null) 'name': name,
      if (colorArgb != null) 'color_argb': colorArgb,
      if (sortKey != null) 'sort_key': sortKey,
      if (isDefault != null) 'is_default': isDefault,
      if (rowid != null) 'rowid': rowid,
    });
  }

  AreasCompanion copyWith({
    Value<String>? id,
    Value<int>? createdAtUs,
    Value<int>? updatedAtUs,
    Value<int?>? deletedAtUs,
    Value<String>? name,
    Value<int?>? colorArgb,
    Value<int>? sortKey,
    Value<bool>? isDefault,
    Value<int>? rowid,
  }) {
    return AreasCompanion(
      id: id ?? this.id,
      createdAtUs: createdAtUs ?? this.createdAtUs,
      updatedAtUs: updatedAtUs ?? this.updatedAtUs,
      deletedAtUs: deletedAtUs ?? this.deletedAtUs,
      name: name ?? this.name,
      colorArgb: colorArgb ?? this.colorArgb,
      sortKey: sortKey ?? this.sortKey,
      isDefault: isDefault ?? this.isDefault,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (createdAtUs.present) {
      map['created_at_us'] = Variable<int>(createdAtUs.value);
    }
    if (updatedAtUs.present) {
      map['updated_at_us'] = Variable<int>(updatedAtUs.value);
    }
    if (deletedAtUs.present) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs.value);
    }
    if (name.present) {
      map['name'] = Variable<String>(name.value);
    }
    if (colorArgb.present) {
      map['color_argb'] = Variable<int>(colorArgb.value);
    }
    if (sortKey.present) {
      map['sort_key'] = Variable<int>(sortKey.value);
    }
    if (isDefault.present) {
      map['is_default'] = Variable<bool>(isDefault.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('AreasCompanion(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('name: $name, ')
          ..write('colorArgb: $colorArgb, ')
          ..write('sortKey: $sortKey, ')
          ..write('isDefault: $isDefault, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $TasksTable extends Tasks with TableInfo<$TasksTable, TaskRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $TasksTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtUsMeta = const VerificationMeta(
    'createdAtUs',
  );
  @override
  late final GeneratedColumn<int> createdAtUs = GeneratedColumn<int>(
    'created_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _updatedAtUsMeta = const VerificationMeta(
    'updatedAtUs',
  );
  @override
  late final GeneratedColumn<int> updatedAtUs = GeneratedColumn<int>(
    'updated_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtUsMeta = const VerificationMeta(
    'deletedAtUs',
  );
  @override
  late final GeneratedColumn<int> deletedAtUs = GeneratedColumn<int>(
    'deleted_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _titleMeta = const VerificationMeta('title');
  @override
  late final GeneratedColumn<String> title = GeneratedColumn<String>(
    'title',
    aliasedName,
    false,
    additionalChecks: GeneratedColumn.checkTextLength(
      minTextLength: 1,
      maxTextLength: 512,
    ),
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _areaIdMeta = const VerificationMeta('areaId');
  @override
  late final GeneratedColumn<String> areaId = GeneratedColumn<String>(
    'area_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _dueAtUsMeta = const VerificationMeta(
    'dueAtUs',
  );
  @override
  late final GeneratedColumn<int> dueAtUs = GeneratedColumn<int>(
    'due_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _estimateMinMeta = const VerificationMeta(
    'estimateMin',
  );
  @override
  late final GeneratedColumn<int> estimateMin = GeneratedColumn<int>(
    'estimate_min',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _isHardMeta = const VerificationMeta('isHard');
  @override
  late final GeneratedColumn<bool> isHard = GeneratedColumn<bool>(
    'is_hard',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("is_hard" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _priorityMeta = const VerificationMeta(
    'priority',
  );
  @override
  late final GeneratedColumn<int> priority = GeneratedColumn<int>(
    'priority',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _completedAtUsMeta = const VerificationMeta(
    'completedAtUs',
  );
  @override
  late final GeneratedColumn<int> completedAtUs = GeneratedColumn<int>(
    'completed_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
    'note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _sortKeyMeta = const VerificationMeta(
    'sortKey',
  );
  @override
  late final GeneratedColumn<int> sortKey = GeneratedColumn<int>(
    'sort_key',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    title,
    areaId,
    dueAtUs,
    estimateMin,
    isHard,
    priority,
    completedAtUs,
    note,
    sortKey,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'tasks';
  @override
  VerificationContext validateIntegrity(
    Insertable<TaskRow> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('created_at_us')) {
      context.handle(
        _createdAtUsMeta,
        createdAtUs.isAcceptableOrUnknown(
          data['created_at_us']!,
          _createdAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_createdAtUsMeta);
    }
    if (data.containsKey('updated_at_us')) {
      context.handle(
        _updatedAtUsMeta,
        updatedAtUs.isAcceptableOrUnknown(
          data['updated_at_us']!,
          _updatedAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_updatedAtUsMeta);
    }
    if (data.containsKey('deleted_at_us')) {
      context.handle(
        _deletedAtUsMeta,
        deletedAtUs.isAcceptableOrUnknown(
          data['deleted_at_us']!,
          _deletedAtUsMeta,
        ),
      );
    }
    if (data.containsKey('title')) {
      context.handle(
        _titleMeta,
        title.isAcceptableOrUnknown(data['title']!, _titleMeta),
      );
    } else if (isInserting) {
      context.missing(_titleMeta);
    }
    if (data.containsKey('area_id')) {
      context.handle(
        _areaIdMeta,
        areaId.isAcceptableOrUnknown(data['area_id']!, _areaIdMeta),
      );
    }
    if (data.containsKey('due_at_us')) {
      context.handle(
        _dueAtUsMeta,
        dueAtUs.isAcceptableOrUnknown(data['due_at_us']!, _dueAtUsMeta),
      );
    }
    if (data.containsKey('estimate_min')) {
      context.handle(
        _estimateMinMeta,
        estimateMin.isAcceptableOrUnknown(
          data['estimate_min']!,
          _estimateMinMeta,
        ),
      );
    }
    if (data.containsKey('is_hard')) {
      context.handle(
        _isHardMeta,
        isHard.isAcceptableOrUnknown(data['is_hard']!, _isHardMeta),
      );
    }
    if (data.containsKey('priority')) {
      context.handle(
        _priorityMeta,
        priority.isAcceptableOrUnknown(data['priority']!, _priorityMeta),
      );
    }
    if (data.containsKey('completed_at_us')) {
      context.handle(
        _completedAtUsMeta,
        completedAtUs.isAcceptableOrUnknown(
          data['completed_at_us']!,
          _completedAtUsMeta,
        ),
      );
    }
    if (data.containsKey('note')) {
      context.handle(
        _noteMeta,
        note.isAcceptableOrUnknown(data['note']!, _noteMeta),
      );
    }
    if (data.containsKey('sort_key')) {
      context.handle(
        _sortKeyMeta,
        sortKey.isAcceptableOrUnknown(data['sort_key']!, _sortKeyMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  TaskRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return TaskRow(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      createdAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}created_at_us'],
      )!,
      updatedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}updated_at_us'],
      )!,
      deletedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}deleted_at_us'],
      ),
      title: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}title'],
      )!,
      areaId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}area_id'],
      ),
      dueAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}due_at_us'],
      ),
      estimateMin: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}estimate_min'],
      ),
      isHard: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_hard'],
      )!,
      priority: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}priority'],
      )!,
      completedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}completed_at_us'],
      ),
      note: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}note'],
      ),
      sortKey: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}sort_key'],
      )!,
    );
  }

  @override
  $TasksTable createAlias(String alias) {
    return $TasksTable(attachedDatabase, alias);
  }
}

class TaskRow extends DataClass implements Insertable<TaskRow> {
  final String id;
  final int createdAtUs;
  final int updatedAtUs;
  final int? deletedAtUs;
  final String title;

  /// **允许为空**：空 = 未归类（收集箱），不强迫分类（D-2③）。
  final String? areaId;

  /// 截止时刻（UTC 微秒）。为空 = 没有截止时间。
  final int? dueAtUs;

  /// 预估工时（分钟）。
  final int? estimateMin;

  /// `true` = 必须做（硬约束）；`false` = 想做（软目标）。
  final bool isHard;
  final int priority;

  /// 完成时刻（UTC 微秒）。为空 = 未完成。
  final int? completedAtUs;
  final String? note;
  final int sortKey;
  const TaskRow({
    required this.id,
    required this.createdAtUs,
    required this.updatedAtUs,
    this.deletedAtUs,
    required this.title,
    this.areaId,
    this.dueAtUs,
    this.estimateMin,
    required this.isHard,
    required this.priority,
    this.completedAtUs,
    this.note,
    required this.sortKey,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['created_at_us'] = Variable<int>(createdAtUs);
    map['updated_at_us'] = Variable<int>(updatedAtUs);
    if (!nullToAbsent || deletedAtUs != null) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs);
    }
    map['title'] = Variable<String>(title);
    if (!nullToAbsent || areaId != null) {
      map['area_id'] = Variable<String>(areaId);
    }
    if (!nullToAbsent || dueAtUs != null) {
      map['due_at_us'] = Variable<int>(dueAtUs);
    }
    if (!nullToAbsent || estimateMin != null) {
      map['estimate_min'] = Variable<int>(estimateMin);
    }
    map['is_hard'] = Variable<bool>(isHard);
    map['priority'] = Variable<int>(priority);
    if (!nullToAbsent || completedAtUs != null) {
      map['completed_at_us'] = Variable<int>(completedAtUs);
    }
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    map['sort_key'] = Variable<int>(sortKey);
    return map;
  }

  TasksCompanion toCompanion(bool nullToAbsent) {
    return TasksCompanion(
      id: Value(id),
      createdAtUs: Value(createdAtUs),
      updatedAtUs: Value(updatedAtUs),
      deletedAtUs: deletedAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAtUs),
      title: Value(title),
      areaId: areaId == null && nullToAbsent
          ? const Value.absent()
          : Value(areaId),
      dueAtUs: dueAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(dueAtUs),
      estimateMin: estimateMin == null && nullToAbsent
          ? const Value.absent()
          : Value(estimateMin),
      isHard: Value(isHard),
      priority: Value(priority),
      completedAtUs: completedAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(completedAtUs),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
      sortKey: Value(sortKey),
    );
  }

  factory TaskRow.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return TaskRow(
      id: serializer.fromJson<String>(json['id']),
      createdAtUs: serializer.fromJson<int>(json['createdAtUs']),
      updatedAtUs: serializer.fromJson<int>(json['updatedAtUs']),
      deletedAtUs: serializer.fromJson<int?>(json['deletedAtUs']),
      title: serializer.fromJson<String>(json['title']),
      areaId: serializer.fromJson<String?>(json['areaId']),
      dueAtUs: serializer.fromJson<int?>(json['dueAtUs']),
      estimateMin: serializer.fromJson<int?>(json['estimateMin']),
      isHard: serializer.fromJson<bool>(json['isHard']),
      priority: serializer.fromJson<int>(json['priority']),
      completedAtUs: serializer.fromJson<int?>(json['completedAtUs']),
      note: serializer.fromJson<String?>(json['note']),
      sortKey: serializer.fromJson<int>(json['sortKey']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'createdAtUs': serializer.toJson<int>(createdAtUs),
      'updatedAtUs': serializer.toJson<int>(updatedAtUs),
      'deletedAtUs': serializer.toJson<int?>(deletedAtUs),
      'title': serializer.toJson<String>(title),
      'areaId': serializer.toJson<String?>(areaId),
      'dueAtUs': serializer.toJson<int?>(dueAtUs),
      'estimateMin': serializer.toJson<int?>(estimateMin),
      'isHard': serializer.toJson<bool>(isHard),
      'priority': serializer.toJson<int>(priority),
      'completedAtUs': serializer.toJson<int?>(completedAtUs),
      'note': serializer.toJson<String?>(note),
      'sortKey': serializer.toJson<int>(sortKey),
    };
  }

  TaskRow copyWith({
    String? id,
    int? createdAtUs,
    int? updatedAtUs,
    Value<int?> deletedAtUs = const Value.absent(),
    String? title,
    Value<String?> areaId = const Value.absent(),
    Value<int?> dueAtUs = const Value.absent(),
    Value<int?> estimateMin = const Value.absent(),
    bool? isHard,
    int? priority,
    Value<int?> completedAtUs = const Value.absent(),
    Value<String?> note = const Value.absent(),
    int? sortKey,
  }) => TaskRow(
    id: id ?? this.id,
    createdAtUs: createdAtUs ?? this.createdAtUs,
    updatedAtUs: updatedAtUs ?? this.updatedAtUs,
    deletedAtUs: deletedAtUs.present ? deletedAtUs.value : this.deletedAtUs,
    title: title ?? this.title,
    areaId: areaId.present ? areaId.value : this.areaId,
    dueAtUs: dueAtUs.present ? dueAtUs.value : this.dueAtUs,
    estimateMin: estimateMin.present ? estimateMin.value : this.estimateMin,
    isHard: isHard ?? this.isHard,
    priority: priority ?? this.priority,
    completedAtUs: completedAtUs.present
        ? completedAtUs.value
        : this.completedAtUs,
    note: note.present ? note.value : this.note,
    sortKey: sortKey ?? this.sortKey,
  );
  TaskRow copyWithCompanion(TasksCompanion data) {
    return TaskRow(
      id: data.id.present ? data.id.value : this.id,
      createdAtUs: data.createdAtUs.present
          ? data.createdAtUs.value
          : this.createdAtUs,
      updatedAtUs: data.updatedAtUs.present
          ? data.updatedAtUs.value
          : this.updatedAtUs,
      deletedAtUs: data.deletedAtUs.present
          ? data.deletedAtUs.value
          : this.deletedAtUs,
      title: data.title.present ? data.title.value : this.title,
      areaId: data.areaId.present ? data.areaId.value : this.areaId,
      dueAtUs: data.dueAtUs.present ? data.dueAtUs.value : this.dueAtUs,
      estimateMin: data.estimateMin.present
          ? data.estimateMin.value
          : this.estimateMin,
      isHard: data.isHard.present ? data.isHard.value : this.isHard,
      priority: data.priority.present ? data.priority.value : this.priority,
      completedAtUs: data.completedAtUs.present
          ? data.completedAtUs.value
          : this.completedAtUs,
      note: data.note.present ? data.note.value : this.note,
      sortKey: data.sortKey.present ? data.sortKey.value : this.sortKey,
    );
  }

  @override
  String toString() {
    return (StringBuffer('TaskRow(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('title: $title, ')
          ..write('areaId: $areaId, ')
          ..write('dueAtUs: $dueAtUs, ')
          ..write('estimateMin: $estimateMin, ')
          ..write('isHard: $isHard, ')
          ..write('priority: $priority, ')
          ..write('completedAtUs: $completedAtUs, ')
          ..write('note: $note, ')
          ..write('sortKey: $sortKey')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    title,
    areaId,
    dueAtUs,
    estimateMin,
    isHard,
    priority,
    completedAtUs,
    note,
    sortKey,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is TaskRow &&
          other.id == this.id &&
          other.createdAtUs == this.createdAtUs &&
          other.updatedAtUs == this.updatedAtUs &&
          other.deletedAtUs == this.deletedAtUs &&
          other.title == this.title &&
          other.areaId == this.areaId &&
          other.dueAtUs == this.dueAtUs &&
          other.estimateMin == this.estimateMin &&
          other.isHard == this.isHard &&
          other.priority == this.priority &&
          other.completedAtUs == this.completedAtUs &&
          other.note == this.note &&
          other.sortKey == this.sortKey);
}

class TasksCompanion extends UpdateCompanion<TaskRow> {
  final Value<String> id;
  final Value<int> createdAtUs;
  final Value<int> updatedAtUs;
  final Value<int?> deletedAtUs;
  final Value<String> title;
  final Value<String?> areaId;
  final Value<int?> dueAtUs;
  final Value<int?> estimateMin;
  final Value<bool> isHard;
  final Value<int> priority;
  final Value<int?> completedAtUs;
  final Value<String?> note;
  final Value<int> sortKey;
  final Value<int> rowid;
  const TasksCompanion({
    this.id = const Value.absent(),
    this.createdAtUs = const Value.absent(),
    this.updatedAtUs = const Value.absent(),
    this.deletedAtUs = const Value.absent(),
    this.title = const Value.absent(),
    this.areaId = const Value.absent(),
    this.dueAtUs = const Value.absent(),
    this.estimateMin = const Value.absent(),
    this.isHard = const Value.absent(),
    this.priority = const Value.absent(),
    this.completedAtUs = const Value.absent(),
    this.note = const Value.absent(),
    this.sortKey = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  TasksCompanion.insert({
    required String id,
    required int createdAtUs,
    required int updatedAtUs,
    this.deletedAtUs = const Value.absent(),
    required String title,
    this.areaId = const Value.absent(),
    this.dueAtUs = const Value.absent(),
    this.estimateMin = const Value.absent(),
    this.isHard = const Value.absent(),
    this.priority = const Value.absent(),
    this.completedAtUs = const Value.absent(),
    this.note = const Value.absent(),
    this.sortKey = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       createdAtUs = Value(createdAtUs),
       updatedAtUs = Value(updatedAtUs),
       title = Value(title);
  static Insertable<TaskRow> custom({
    Expression<String>? id,
    Expression<int>? createdAtUs,
    Expression<int>? updatedAtUs,
    Expression<int>? deletedAtUs,
    Expression<String>? title,
    Expression<String>? areaId,
    Expression<int>? dueAtUs,
    Expression<int>? estimateMin,
    Expression<bool>? isHard,
    Expression<int>? priority,
    Expression<int>? completedAtUs,
    Expression<String>? note,
    Expression<int>? sortKey,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (createdAtUs != null) 'created_at_us': createdAtUs,
      if (updatedAtUs != null) 'updated_at_us': updatedAtUs,
      if (deletedAtUs != null) 'deleted_at_us': deletedAtUs,
      if (title != null) 'title': title,
      if (areaId != null) 'area_id': areaId,
      if (dueAtUs != null) 'due_at_us': dueAtUs,
      if (estimateMin != null) 'estimate_min': estimateMin,
      if (isHard != null) 'is_hard': isHard,
      if (priority != null) 'priority': priority,
      if (completedAtUs != null) 'completed_at_us': completedAtUs,
      if (note != null) 'note': note,
      if (sortKey != null) 'sort_key': sortKey,
      if (rowid != null) 'rowid': rowid,
    });
  }

  TasksCompanion copyWith({
    Value<String>? id,
    Value<int>? createdAtUs,
    Value<int>? updatedAtUs,
    Value<int?>? deletedAtUs,
    Value<String>? title,
    Value<String?>? areaId,
    Value<int?>? dueAtUs,
    Value<int?>? estimateMin,
    Value<bool>? isHard,
    Value<int>? priority,
    Value<int?>? completedAtUs,
    Value<String?>? note,
    Value<int>? sortKey,
    Value<int>? rowid,
  }) {
    return TasksCompanion(
      id: id ?? this.id,
      createdAtUs: createdAtUs ?? this.createdAtUs,
      updatedAtUs: updatedAtUs ?? this.updatedAtUs,
      deletedAtUs: deletedAtUs ?? this.deletedAtUs,
      title: title ?? this.title,
      areaId: areaId ?? this.areaId,
      dueAtUs: dueAtUs ?? this.dueAtUs,
      estimateMin: estimateMin ?? this.estimateMin,
      isHard: isHard ?? this.isHard,
      priority: priority ?? this.priority,
      completedAtUs: completedAtUs ?? this.completedAtUs,
      note: note ?? this.note,
      sortKey: sortKey ?? this.sortKey,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (createdAtUs.present) {
      map['created_at_us'] = Variable<int>(createdAtUs.value);
    }
    if (updatedAtUs.present) {
      map['updated_at_us'] = Variable<int>(updatedAtUs.value);
    }
    if (deletedAtUs.present) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs.value);
    }
    if (title.present) {
      map['title'] = Variable<String>(title.value);
    }
    if (areaId.present) {
      map['area_id'] = Variable<String>(areaId.value);
    }
    if (dueAtUs.present) {
      map['due_at_us'] = Variable<int>(dueAtUs.value);
    }
    if (estimateMin.present) {
      map['estimate_min'] = Variable<int>(estimateMin.value);
    }
    if (isHard.present) {
      map['is_hard'] = Variable<bool>(isHard.value);
    }
    if (priority.present) {
      map['priority'] = Variable<int>(priority.value);
    }
    if (completedAtUs.present) {
      map['completed_at_us'] = Variable<int>(completedAtUs.value);
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (sortKey.present) {
      map['sort_key'] = Variable<int>(sortKey.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('TasksCompanion(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('title: $title, ')
          ..write('areaId: $areaId, ')
          ..write('dueAtUs: $dueAtUs, ')
          ..write('estimateMin: $estimateMin, ')
          ..write('isHard: $isHard, ')
          ..write('priority: $priority, ')
          ..write('completedAtUs: $completedAtUs, ')
          ..write('note: $note, ')
          ..write('sortKey: $sortKey, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $EventsTable extends Events with TableInfo<$EventsTable, EventRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $EventsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _createdAtUsMeta = const VerificationMeta(
    'createdAtUs',
  );
  @override
  late final GeneratedColumn<int> createdAtUs = GeneratedColumn<int>(
    'created_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _updatedAtUsMeta = const VerificationMeta(
    'updatedAtUs',
  );
  @override
  late final GeneratedColumn<int> updatedAtUs = GeneratedColumn<int>(
    'updated_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deletedAtUsMeta = const VerificationMeta(
    'deletedAtUs',
  );
  @override
  late final GeneratedColumn<int> deletedAtUs = GeneratedColumn<int>(
    'deleted_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _titleMeta = const VerificationMeta('title');
  @override
  late final GeneratedColumn<String> title = GeneratedColumn<String>(
    'title',
    aliasedName,
    false,
    additionalChecks: GeneratedColumn.checkTextLength(
      minTextLength: 1,
      maxTextLength: 512,
    ),
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _startAtUsMeta = const VerificationMeta(
    'startAtUs',
  );
  @override
  late final GeneratedColumn<int> startAtUs = GeneratedColumn<int>(
    'start_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _endAtUsMeta = const VerificationMeta(
    'endAtUs',
  );
  @override
  late final GeneratedColumn<int> endAtUs = GeneratedColumn<int>(
    'end_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _areaIdMeta = const VerificationMeta('areaId');
  @override
  late final GeneratedColumn<String> areaId = GeneratedColumn<String>(
    'area_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _locationMeta = const VerificationMeta(
    'location',
  );
  @override
  late final GeneratedColumn<String> location = GeneratedColumn<String>(
    'location',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _isHardMeta = const VerificationMeta('isHard');
  @override
  late final GeneratedColumn<bool> isHard = GeneratedColumn<bool>(
    'is_hard',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("is_hard" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
    'note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    title,
    startAtUs,
    endAtUs,
    areaId,
    location,
    isHard,
    note,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'events';
  @override
  VerificationContext validateIntegrity(
    Insertable<EventRow> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('created_at_us')) {
      context.handle(
        _createdAtUsMeta,
        createdAtUs.isAcceptableOrUnknown(
          data['created_at_us']!,
          _createdAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_createdAtUsMeta);
    }
    if (data.containsKey('updated_at_us')) {
      context.handle(
        _updatedAtUsMeta,
        updatedAtUs.isAcceptableOrUnknown(
          data['updated_at_us']!,
          _updatedAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_updatedAtUsMeta);
    }
    if (data.containsKey('deleted_at_us')) {
      context.handle(
        _deletedAtUsMeta,
        deletedAtUs.isAcceptableOrUnknown(
          data['deleted_at_us']!,
          _deletedAtUsMeta,
        ),
      );
    }
    if (data.containsKey('title')) {
      context.handle(
        _titleMeta,
        title.isAcceptableOrUnknown(data['title']!, _titleMeta),
      );
    } else if (isInserting) {
      context.missing(_titleMeta);
    }
    if (data.containsKey('start_at_us')) {
      context.handle(
        _startAtUsMeta,
        startAtUs.isAcceptableOrUnknown(data['start_at_us']!, _startAtUsMeta),
      );
    } else if (isInserting) {
      context.missing(_startAtUsMeta);
    }
    if (data.containsKey('end_at_us')) {
      context.handle(
        _endAtUsMeta,
        endAtUs.isAcceptableOrUnknown(data['end_at_us']!, _endAtUsMeta),
      );
    } else if (isInserting) {
      context.missing(_endAtUsMeta);
    }
    if (data.containsKey('area_id')) {
      context.handle(
        _areaIdMeta,
        areaId.isAcceptableOrUnknown(data['area_id']!, _areaIdMeta),
      );
    }
    if (data.containsKey('location')) {
      context.handle(
        _locationMeta,
        location.isAcceptableOrUnknown(data['location']!, _locationMeta),
      );
    }
    if (data.containsKey('is_hard')) {
      context.handle(
        _isHardMeta,
        isHard.isAcceptableOrUnknown(data['is_hard']!, _isHardMeta),
      );
    }
    if (data.containsKey('note')) {
      context.handle(
        _noteMeta,
        note.isAcceptableOrUnknown(data['note']!, _noteMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  EventRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return EventRow(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      createdAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}created_at_us'],
      )!,
      updatedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}updated_at_us'],
      )!,
      deletedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}deleted_at_us'],
      ),
      title: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}title'],
      )!,
      startAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}start_at_us'],
      )!,
      endAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}end_at_us'],
      )!,
      areaId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}area_id'],
      ),
      location: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}location'],
      ),
      isHard: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_hard'],
      )!,
      note: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}note'],
      ),
    );
  }

  @override
  $EventsTable createAlias(String alias) {
    return $EventsTable(attachedDatabase, alias);
  }
}

class EventRow extends DataClass implements Insertable<EventRow> {
  final String id;
  final int createdAtUs;
  final int updatedAtUs;
  final int? deletedAtUs;
  final String title;
  final int startAtUs;
  final int endAtUs;
  final String? areaId;
  final String? location;
  final bool isHard;
  final String? note;
  const EventRow({
    required this.id,
    required this.createdAtUs,
    required this.updatedAtUs,
    this.deletedAtUs,
    required this.title,
    required this.startAtUs,
    required this.endAtUs,
    this.areaId,
    this.location,
    required this.isHard,
    this.note,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['created_at_us'] = Variable<int>(createdAtUs);
    map['updated_at_us'] = Variable<int>(updatedAtUs);
    if (!nullToAbsent || deletedAtUs != null) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs);
    }
    map['title'] = Variable<String>(title);
    map['start_at_us'] = Variable<int>(startAtUs);
    map['end_at_us'] = Variable<int>(endAtUs);
    if (!nullToAbsent || areaId != null) {
      map['area_id'] = Variable<String>(areaId);
    }
    if (!nullToAbsent || location != null) {
      map['location'] = Variable<String>(location);
    }
    map['is_hard'] = Variable<bool>(isHard);
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    return map;
  }

  EventsCompanion toCompanion(bool nullToAbsent) {
    return EventsCompanion(
      id: Value(id),
      createdAtUs: Value(createdAtUs),
      updatedAtUs: Value(updatedAtUs),
      deletedAtUs: deletedAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(deletedAtUs),
      title: Value(title),
      startAtUs: Value(startAtUs),
      endAtUs: Value(endAtUs),
      areaId: areaId == null && nullToAbsent
          ? const Value.absent()
          : Value(areaId),
      location: location == null && nullToAbsent
          ? const Value.absent()
          : Value(location),
      isHard: Value(isHard),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
    );
  }

  factory EventRow.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return EventRow(
      id: serializer.fromJson<String>(json['id']),
      createdAtUs: serializer.fromJson<int>(json['createdAtUs']),
      updatedAtUs: serializer.fromJson<int>(json['updatedAtUs']),
      deletedAtUs: serializer.fromJson<int?>(json['deletedAtUs']),
      title: serializer.fromJson<String>(json['title']),
      startAtUs: serializer.fromJson<int>(json['startAtUs']),
      endAtUs: serializer.fromJson<int>(json['endAtUs']),
      areaId: serializer.fromJson<String?>(json['areaId']),
      location: serializer.fromJson<String?>(json['location']),
      isHard: serializer.fromJson<bool>(json['isHard']),
      note: serializer.fromJson<String?>(json['note']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'createdAtUs': serializer.toJson<int>(createdAtUs),
      'updatedAtUs': serializer.toJson<int>(updatedAtUs),
      'deletedAtUs': serializer.toJson<int?>(deletedAtUs),
      'title': serializer.toJson<String>(title),
      'startAtUs': serializer.toJson<int>(startAtUs),
      'endAtUs': serializer.toJson<int>(endAtUs),
      'areaId': serializer.toJson<String?>(areaId),
      'location': serializer.toJson<String?>(location),
      'isHard': serializer.toJson<bool>(isHard),
      'note': serializer.toJson<String?>(note),
    };
  }

  EventRow copyWith({
    String? id,
    int? createdAtUs,
    int? updatedAtUs,
    Value<int?> deletedAtUs = const Value.absent(),
    String? title,
    int? startAtUs,
    int? endAtUs,
    Value<String?> areaId = const Value.absent(),
    Value<String?> location = const Value.absent(),
    bool? isHard,
    Value<String?> note = const Value.absent(),
  }) => EventRow(
    id: id ?? this.id,
    createdAtUs: createdAtUs ?? this.createdAtUs,
    updatedAtUs: updatedAtUs ?? this.updatedAtUs,
    deletedAtUs: deletedAtUs.present ? deletedAtUs.value : this.deletedAtUs,
    title: title ?? this.title,
    startAtUs: startAtUs ?? this.startAtUs,
    endAtUs: endAtUs ?? this.endAtUs,
    areaId: areaId.present ? areaId.value : this.areaId,
    location: location.present ? location.value : this.location,
    isHard: isHard ?? this.isHard,
    note: note.present ? note.value : this.note,
  );
  EventRow copyWithCompanion(EventsCompanion data) {
    return EventRow(
      id: data.id.present ? data.id.value : this.id,
      createdAtUs: data.createdAtUs.present
          ? data.createdAtUs.value
          : this.createdAtUs,
      updatedAtUs: data.updatedAtUs.present
          ? data.updatedAtUs.value
          : this.updatedAtUs,
      deletedAtUs: data.deletedAtUs.present
          ? data.deletedAtUs.value
          : this.deletedAtUs,
      title: data.title.present ? data.title.value : this.title,
      startAtUs: data.startAtUs.present ? data.startAtUs.value : this.startAtUs,
      endAtUs: data.endAtUs.present ? data.endAtUs.value : this.endAtUs,
      areaId: data.areaId.present ? data.areaId.value : this.areaId,
      location: data.location.present ? data.location.value : this.location,
      isHard: data.isHard.present ? data.isHard.value : this.isHard,
      note: data.note.present ? data.note.value : this.note,
    );
  }

  @override
  String toString() {
    return (StringBuffer('EventRow(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('title: $title, ')
          ..write('startAtUs: $startAtUs, ')
          ..write('endAtUs: $endAtUs, ')
          ..write('areaId: $areaId, ')
          ..write('location: $location, ')
          ..write('isHard: $isHard, ')
          ..write('note: $note')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    createdAtUs,
    updatedAtUs,
    deletedAtUs,
    title,
    startAtUs,
    endAtUs,
    areaId,
    location,
    isHard,
    note,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is EventRow &&
          other.id == this.id &&
          other.createdAtUs == this.createdAtUs &&
          other.updatedAtUs == this.updatedAtUs &&
          other.deletedAtUs == this.deletedAtUs &&
          other.title == this.title &&
          other.startAtUs == this.startAtUs &&
          other.endAtUs == this.endAtUs &&
          other.areaId == this.areaId &&
          other.location == this.location &&
          other.isHard == this.isHard &&
          other.note == this.note);
}

class EventsCompanion extends UpdateCompanion<EventRow> {
  final Value<String> id;
  final Value<int> createdAtUs;
  final Value<int> updatedAtUs;
  final Value<int?> deletedAtUs;
  final Value<String> title;
  final Value<int> startAtUs;
  final Value<int> endAtUs;
  final Value<String?> areaId;
  final Value<String?> location;
  final Value<bool> isHard;
  final Value<String?> note;
  final Value<int> rowid;
  const EventsCompanion({
    this.id = const Value.absent(),
    this.createdAtUs = const Value.absent(),
    this.updatedAtUs = const Value.absent(),
    this.deletedAtUs = const Value.absent(),
    this.title = const Value.absent(),
    this.startAtUs = const Value.absent(),
    this.endAtUs = const Value.absent(),
    this.areaId = const Value.absent(),
    this.location = const Value.absent(),
    this.isHard = const Value.absent(),
    this.note = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  EventsCompanion.insert({
    required String id,
    required int createdAtUs,
    required int updatedAtUs,
    this.deletedAtUs = const Value.absent(),
    required String title,
    required int startAtUs,
    required int endAtUs,
    this.areaId = const Value.absent(),
    this.location = const Value.absent(),
    this.isHard = const Value.absent(),
    this.note = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       createdAtUs = Value(createdAtUs),
       updatedAtUs = Value(updatedAtUs),
       title = Value(title),
       startAtUs = Value(startAtUs),
       endAtUs = Value(endAtUs);
  static Insertable<EventRow> custom({
    Expression<String>? id,
    Expression<int>? createdAtUs,
    Expression<int>? updatedAtUs,
    Expression<int>? deletedAtUs,
    Expression<String>? title,
    Expression<int>? startAtUs,
    Expression<int>? endAtUs,
    Expression<String>? areaId,
    Expression<String>? location,
    Expression<bool>? isHard,
    Expression<String>? note,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (createdAtUs != null) 'created_at_us': createdAtUs,
      if (updatedAtUs != null) 'updated_at_us': updatedAtUs,
      if (deletedAtUs != null) 'deleted_at_us': deletedAtUs,
      if (title != null) 'title': title,
      if (startAtUs != null) 'start_at_us': startAtUs,
      if (endAtUs != null) 'end_at_us': endAtUs,
      if (areaId != null) 'area_id': areaId,
      if (location != null) 'location': location,
      if (isHard != null) 'is_hard': isHard,
      if (note != null) 'note': note,
      if (rowid != null) 'rowid': rowid,
    });
  }

  EventsCompanion copyWith({
    Value<String>? id,
    Value<int>? createdAtUs,
    Value<int>? updatedAtUs,
    Value<int?>? deletedAtUs,
    Value<String>? title,
    Value<int>? startAtUs,
    Value<int>? endAtUs,
    Value<String?>? areaId,
    Value<String?>? location,
    Value<bool>? isHard,
    Value<String?>? note,
    Value<int>? rowid,
  }) {
    return EventsCompanion(
      id: id ?? this.id,
      createdAtUs: createdAtUs ?? this.createdAtUs,
      updatedAtUs: updatedAtUs ?? this.updatedAtUs,
      deletedAtUs: deletedAtUs ?? this.deletedAtUs,
      title: title ?? this.title,
      startAtUs: startAtUs ?? this.startAtUs,
      endAtUs: endAtUs ?? this.endAtUs,
      areaId: areaId ?? this.areaId,
      location: location ?? this.location,
      isHard: isHard ?? this.isHard,
      note: note ?? this.note,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (createdAtUs.present) {
      map['created_at_us'] = Variable<int>(createdAtUs.value);
    }
    if (updatedAtUs.present) {
      map['updated_at_us'] = Variable<int>(updatedAtUs.value);
    }
    if (deletedAtUs.present) {
      map['deleted_at_us'] = Variable<int>(deletedAtUs.value);
    }
    if (title.present) {
      map['title'] = Variable<String>(title.value);
    }
    if (startAtUs.present) {
      map['start_at_us'] = Variable<int>(startAtUs.value);
    }
    if (endAtUs.present) {
      map['end_at_us'] = Variable<int>(endAtUs.value);
    }
    if (areaId.present) {
      map['area_id'] = Variable<String>(areaId.value);
    }
    if (location.present) {
      map['location'] = Variable<String>(location.value);
    }
    if (isHard.present) {
      map['is_hard'] = Variable<bool>(isHard.value);
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('EventsCompanion(')
          ..write('id: $id, ')
          ..write('createdAtUs: $createdAtUs, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('deletedAtUs: $deletedAtUs, ')
          ..write('title: $title, ')
          ..write('startAtUs: $startAtUs, ')
          ..write('endAtUs: $endAtUs, ')
          ..write('areaId: $areaId, ')
          ..write('location: $location, ')
          ..write('isHard: $isHard, ')
          ..write('note: $note, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $SyncStatesTable extends SyncStates
    with TableInfo<$SyncStatesTable, SyncStateRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SyncStatesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _localVersionMeta = const VerificationMeta(
    'localVersion',
  );
  @override
  late final GeneratedColumn<int> localVersion = GeneratedColumn<int>(
    'local_version',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _remoteVersionMeta = const VerificationMeta(
    'remoteVersion',
  );
  @override
  late final GeneratedColumn<int> remoteVersion = GeneratedColumn<int>(
    'remote_version',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _remoteEtagMeta = const VerificationMeta(
    'remoteEtag',
  );
  @override
  late final GeneratedColumn<String> remoteEtag = GeneratedColumn<String>(
    'remote_etag',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _dirtyMeta = const VerificationMeta('dirty');
  @override
  late final GeneratedColumn<bool> dirty = GeneratedColumn<bool>(
    'dirty',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("dirty" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _lastSyncedAtUsMeta = const VerificationMeta(
    'lastSyncedAtUs',
  );
  @override
  late final GeneratedColumn<int> lastSyncedAtUs = GeneratedColumn<int>(
    'last_synced_at_us',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _deviceIdMeta = const VerificationMeta(
    'deviceId',
  );
  @override
  late final GeneratedColumn<String> deviceId = GeneratedColumn<String>(
    'device_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    localVersion,
    remoteVersion,
    remoteEtag,
    dirty,
    lastSyncedAtUs,
    deviceId,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'sync_states';
  @override
  VerificationContext validateIntegrity(
    Insertable<SyncStateRow> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('local_version')) {
      context.handle(
        _localVersionMeta,
        localVersion.isAcceptableOrUnknown(
          data['local_version']!,
          _localVersionMeta,
        ),
      );
    }
    if (data.containsKey('remote_version')) {
      context.handle(
        _remoteVersionMeta,
        remoteVersion.isAcceptableOrUnknown(
          data['remote_version']!,
          _remoteVersionMeta,
        ),
      );
    }
    if (data.containsKey('remote_etag')) {
      context.handle(
        _remoteEtagMeta,
        remoteEtag.isAcceptableOrUnknown(data['remote_etag']!, _remoteEtagMeta),
      );
    }
    if (data.containsKey('dirty')) {
      context.handle(
        _dirtyMeta,
        dirty.isAcceptableOrUnknown(data['dirty']!, _dirtyMeta),
      );
    }
    if (data.containsKey('last_synced_at_us')) {
      context.handle(
        _lastSyncedAtUsMeta,
        lastSyncedAtUs.isAcceptableOrUnknown(
          data['last_synced_at_us']!,
          _lastSyncedAtUsMeta,
        ),
      );
    }
    if (data.containsKey('device_id')) {
      context.handle(
        _deviceIdMeta,
        deviceId.isAcceptableOrUnknown(data['device_id']!, _deviceIdMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  SyncStateRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SyncStateRow(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      localVersion: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}local_version'],
      )!,
      remoteVersion: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}remote_version'],
      ),
      remoteEtag: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}remote_etag'],
      ),
      dirty: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}dirty'],
      )!,
      lastSyncedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}last_synced_at_us'],
      ),
      deviceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}device_id'],
      ),
    );
  }

  @override
  $SyncStatesTable createAlias(String alias) {
    return $SyncStatesTable(attachedDatabase, alias);
  }
}

class SyncStateRow extends DataClass implements Insertable<SyncStateRow> {
  final String id;
  final int localVersion;
  final int? remoteVersion;

  /// 上次拿到的远端 ETag，用于 `If-Match` 条件写（D-6）。
  final String? remoteEtag;
  final bool dirty;
  final int? lastSyncedAtUs;

  /// 本机设备标识（数据包里带，便于将来合并时区分来源）。
  final String? deviceId;
  const SyncStateRow({
    required this.id,
    required this.localVersion,
    this.remoteVersion,
    this.remoteEtag,
    required this.dirty,
    this.lastSyncedAtUs,
    this.deviceId,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['local_version'] = Variable<int>(localVersion);
    if (!nullToAbsent || remoteVersion != null) {
      map['remote_version'] = Variable<int>(remoteVersion);
    }
    if (!nullToAbsent || remoteEtag != null) {
      map['remote_etag'] = Variable<String>(remoteEtag);
    }
    map['dirty'] = Variable<bool>(dirty);
    if (!nullToAbsent || lastSyncedAtUs != null) {
      map['last_synced_at_us'] = Variable<int>(lastSyncedAtUs);
    }
    if (!nullToAbsent || deviceId != null) {
      map['device_id'] = Variable<String>(deviceId);
    }
    return map;
  }

  SyncStatesCompanion toCompanion(bool nullToAbsent) {
    return SyncStatesCompanion(
      id: Value(id),
      localVersion: Value(localVersion),
      remoteVersion: remoteVersion == null && nullToAbsent
          ? const Value.absent()
          : Value(remoteVersion),
      remoteEtag: remoteEtag == null && nullToAbsent
          ? const Value.absent()
          : Value(remoteEtag),
      dirty: Value(dirty),
      lastSyncedAtUs: lastSyncedAtUs == null && nullToAbsent
          ? const Value.absent()
          : Value(lastSyncedAtUs),
      deviceId: deviceId == null && nullToAbsent
          ? const Value.absent()
          : Value(deviceId),
    );
  }

  factory SyncStateRow.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SyncStateRow(
      id: serializer.fromJson<String>(json['id']),
      localVersion: serializer.fromJson<int>(json['localVersion']),
      remoteVersion: serializer.fromJson<int?>(json['remoteVersion']),
      remoteEtag: serializer.fromJson<String?>(json['remoteEtag']),
      dirty: serializer.fromJson<bool>(json['dirty']),
      lastSyncedAtUs: serializer.fromJson<int?>(json['lastSyncedAtUs']),
      deviceId: serializer.fromJson<String?>(json['deviceId']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'localVersion': serializer.toJson<int>(localVersion),
      'remoteVersion': serializer.toJson<int?>(remoteVersion),
      'remoteEtag': serializer.toJson<String?>(remoteEtag),
      'dirty': serializer.toJson<bool>(dirty),
      'lastSyncedAtUs': serializer.toJson<int?>(lastSyncedAtUs),
      'deviceId': serializer.toJson<String?>(deviceId),
    };
  }

  SyncStateRow copyWith({
    String? id,
    int? localVersion,
    Value<int?> remoteVersion = const Value.absent(),
    Value<String?> remoteEtag = const Value.absent(),
    bool? dirty,
    Value<int?> lastSyncedAtUs = const Value.absent(),
    Value<String?> deviceId = const Value.absent(),
  }) => SyncStateRow(
    id: id ?? this.id,
    localVersion: localVersion ?? this.localVersion,
    remoteVersion: remoteVersion.present
        ? remoteVersion.value
        : this.remoteVersion,
    remoteEtag: remoteEtag.present ? remoteEtag.value : this.remoteEtag,
    dirty: dirty ?? this.dirty,
    lastSyncedAtUs: lastSyncedAtUs.present
        ? lastSyncedAtUs.value
        : this.lastSyncedAtUs,
    deviceId: deviceId.present ? deviceId.value : this.deviceId,
  );
  SyncStateRow copyWithCompanion(SyncStatesCompanion data) {
    return SyncStateRow(
      id: data.id.present ? data.id.value : this.id,
      localVersion: data.localVersion.present
          ? data.localVersion.value
          : this.localVersion,
      remoteVersion: data.remoteVersion.present
          ? data.remoteVersion.value
          : this.remoteVersion,
      remoteEtag: data.remoteEtag.present
          ? data.remoteEtag.value
          : this.remoteEtag,
      dirty: data.dirty.present ? data.dirty.value : this.dirty,
      lastSyncedAtUs: data.lastSyncedAtUs.present
          ? data.lastSyncedAtUs.value
          : this.lastSyncedAtUs,
      deviceId: data.deviceId.present ? data.deviceId.value : this.deviceId,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SyncStateRow(')
          ..write('id: $id, ')
          ..write('localVersion: $localVersion, ')
          ..write('remoteVersion: $remoteVersion, ')
          ..write('remoteEtag: $remoteEtag, ')
          ..write('dirty: $dirty, ')
          ..write('lastSyncedAtUs: $lastSyncedAtUs, ')
          ..write('deviceId: $deviceId')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    localVersion,
    remoteVersion,
    remoteEtag,
    dirty,
    lastSyncedAtUs,
    deviceId,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SyncStateRow &&
          other.id == this.id &&
          other.localVersion == this.localVersion &&
          other.remoteVersion == this.remoteVersion &&
          other.remoteEtag == this.remoteEtag &&
          other.dirty == this.dirty &&
          other.lastSyncedAtUs == this.lastSyncedAtUs &&
          other.deviceId == this.deviceId);
}

class SyncStatesCompanion extends UpdateCompanion<SyncStateRow> {
  final Value<String> id;
  final Value<int> localVersion;
  final Value<int?> remoteVersion;
  final Value<String?> remoteEtag;
  final Value<bool> dirty;
  final Value<int?> lastSyncedAtUs;
  final Value<String?> deviceId;
  final Value<int> rowid;
  const SyncStatesCompanion({
    this.id = const Value.absent(),
    this.localVersion = const Value.absent(),
    this.remoteVersion = const Value.absent(),
    this.remoteEtag = const Value.absent(),
    this.dirty = const Value.absent(),
    this.lastSyncedAtUs = const Value.absent(),
    this.deviceId = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SyncStatesCompanion.insert({
    required String id,
    this.localVersion = const Value.absent(),
    this.remoteVersion = const Value.absent(),
    this.remoteEtag = const Value.absent(),
    this.dirty = const Value.absent(),
    this.lastSyncedAtUs = const Value.absent(),
    this.deviceId = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id);
  static Insertable<SyncStateRow> custom({
    Expression<String>? id,
    Expression<int>? localVersion,
    Expression<int>? remoteVersion,
    Expression<String>? remoteEtag,
    Expression<bool>? dirty,
    Expression<int>? lastSyncedAtUs,
    Expression<String>? deviceId,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (localVersion != null) 'local_version': localVersion,
      if (remoteVersion != null) 'remote_version': remoteVersion,
      if (remoteEtag != null) 'remote_etag': remoteEtag,
      if (dirty != null) 'dirty': dirty,
      if (lastSyncedAtUs != null) 'last_synced_at_us': lastSyncedAtUs,
      if (deviceId != null) 'device_id': deviceId,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SyncStatesCompanion copyWith({
    Value<String>? id,
    Value<int>? localVersion,
    Value<int?>? remoteVersion,
    Value<String?>? remoteEtag,
    Value<bool>? dirty,
    Value<int?>? lastSyncedAtUs,
    Value<String?>? deviceId,
    Value<int>? rowid,
  }) {
    return SyncStatesCompanion(
      id: id ?? this.id,
      localVersion: localVersion ?? this.localVersion,
      remoteVersion: remoteVersion ?? this.remoteVersion,
      remoteEtag: remoteEtag ?? this.remoteEtag,
      dirty: dirty ?? this.dirty,
      lastSyncedAtUs: lastSyncedAtUs ?? this.lastSyncedAtUs,
      deviceId: deviceId ?? this.deviceId,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (localVersion.present) {
      map['local_version'] = Variable<int>(localVersion.value);
    }
    if (remoteVersion.present) {
      map['remote_version'] = Variable<int>(remoteVersion.value);
    }
    if (remoteEtag.present) {
      map['remote_etag'] = Variable<String>(remoteEtag.value);
    }
    if (dirty.present) {
      map['dirty'] = Variable<bool>(dirty.value);
    }
    if (lastSyncedAtUs.present) {
      map['last_synced_at_us'] = Variable<int>(lastSyncedAtUs.value);
    }
    if (deviceId.present) {
      map['device_id'] = Variable<String>(deviceId.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SyncStatesCompanion(')
          ..write('id: $id, ')
          ..write('localVersion: $localVersion, ')
          ..write('remoteVersion: $remoteVersion, ')
          ..write('remoteEtag: $remoteEtag, ')
          ..write('dirty: $dirty, ')
          ..write('lastSyncedAtUs: $lastSyncedAtUs, ')
          ..write('deviceId: $deviceId, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $SettingsTable extends Settings
    with TableInfo<$SettingsTable, SettingRow> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SettingsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _keyMeta = const VerificationMeta('key');
  @override
  late final GeneratedColumn<String> key = GeneratedColumn<String>(
    'key',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _valueMeta = const VerificationMeta('value');
  @override
  late final GeneratedColumn<String> value = GeneratedColumn<String>(
    'value',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _updatedAtUsMeta = const VerificationMeta(
    'updatedAtUs',
  );
  @override
  late final GeneratedColumn<int> updatedAtUs = GeneratedColumn<int>(
    'updated_at_us',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [key, value, updatedAtUs];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'settings';
  @override
  VerificationContext validateIntegrity(
    Insertable<SettingRow> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('key')) {
      context.handle(
        _keyMeta,
        key.isAcceptableOrUnknown(data['key']!, _keyMeta),
      );
    } else if (isInserting) {
      context.missing(_keyMeta);
    }
    if (data.containsKey('value')) {
      context.handle(
        _valueMeta,
        value.isAcceptableOrUnknown(data['value']!, _valueMeta),
      );
    } else if (isInserting) {
      context.missing(_valueMeta);
    }
    if (data.containsKey('updated_at_us')) {
      context.handle(
        _updatedAtUsMeta,
        updatedAtUs.isAcceptableOrUnknown(
          data['updated_at_us']!,
          _updatedAtUsMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_updatedAtUsMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {key};
  @override
  SettingRow map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SettingRow(
      key: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}key'],
      )!,
      value: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}value'],
      )!,
      updatedAtUs: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}updated_at_us'],
      )!,
    );
  }

  @override
  $SettingsTable createAlias(String alias) {
    return $SettingsTable(attachedDatabase, alias);
  }
}

class SettingRow extends DataClass implements Insertable<SettingRow> {
  final String key;
  final String value;
  final int updatedAtUs;
  const SettingRow({
    required this.key,
    required this.value,
    required this.updatedAtUs,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['key'] = Variable<String>(key);
    map['value'] = Variable<String>(value);
    map['updated_at_us'] = Variable<int>(updatedAtUs);
    return map;
  }

  SettingsCompanion toCompanion(bool nullToAbsent) {
    return SettingsCompanion(
      key: Value(key),
      value: Value(value),
      updatedAtUs: Value(updatedAtUs),
    );
  }

  factory SettingRow.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SettingRow(
      key: serializer.fromJson<String>(json['key']),
      value: serializer.fromJson<String>(json['value']),
      updatedAtUs: serializer.fromJson<int>(json['updatedAtUs']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'key': serializer.toJson<String>(key),
      'value': serializer.toJson<String>(value),
      'updatedAtUs': serializer.toJson<int>(updatedAtUs),
    };
  }

  SettingRow copyWith({String? key, String? value, int? updatedAtUs}) =>
      SettingRow(
        key: key ?? this.key,
        value: value ?? this.value,
        updatedAtUs: updatedAtUs ?? this.updatedAtUs,
      );
  SettingRow copyWithCompanion(SettingsCompanion data) {
    return SettingRow(
      key: data.key.present ? data.key.value : this.key,
      value: data.value.present ? data.value.value : this.value,
      updatedAtUs: data.updatedAtUs.present
          ? data.updatedAtUs.value
          : this.updatedAtUs,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SettingRow(')
          ..write('key: $key, ')
          ..write('value: $value, ')
          ..write('updatedAtUs: $updatedAtUs')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(key, value, updatedAtUs);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SettingRow &&
          other.key == this.key &&
          other.value == this.value &&
          other.updatedAtUs == this.updatedAtUs);
}

class SettingsCompanion extends UpdateCompanion<SettingRow> {
  final Value<String> key;
  final Value<String> value;
  final Value<int> updatedAtUs;
  final Value<int> rowid;
  const SettingsCompanion({
    this.key = const Value.absent(),
    this.value = const Value.absent(),
    this.updatedAtUs = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SettingsCompanion.insert({
    required String key,
    required String value,
    required int updatedAtUs,
    this.rowid = const Value.absent(),
  }) : key = Value(key),
       value = Value(value),
       updatedAtUs = Value(updatedAtUs);
  static Insertable<SettingRow> custom({
    Expression<String>? key,
    Expression<String>? value,
    Expression<int>? updatedAtUs,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (key != null) 'key': key,
      if (value != null) 'value': value,
      if (updatedAtUs != null) 'updated_at_us': updatedAtUs,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SettingsCompanion copyWith({
    Value<String>? key,
    Value<String>? value,
    Value<int>? updatedAtUs,
    Value<int>? rowid,
  }) {
    return SettingsCompanion(
      key: key ?? this.key,
      value: value ?? this.value,
      updatedAtUs: updatedAtUs ?? this.updatedAtUs,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (key.present) {
      map['key'] = Variable<String>(key.value);
    }
    if (value.present) {
      map['value'] = Variable<String>(value.value);
    }
    if (updatedAtUs.present) {
      map['updated_at_us'] = Variable<int>(updatedAtUs.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SettingsCompanion(')
          ..write('key: $key, ')
          ..write('value: $value, ')
          ..write('updatedAtUs: $updatedAtUs, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$GuiBiaoDatabase extends GeneratedDatabase {
  _$GuiBiaoDatabase(QueryExecutor e) : super(e);
  $GuiBiaoDatabaseManager get managers => $GuiBiaoDatabaseManager(this);
  late final $AreasTable areas = $AreasTable(this);
  late final $TasksTable tasks = $TasksTable(this);
  late final $EventsTable events = $EventsTable(this);
  late final $SyncStatesTable syncStates = $SyncStatesTable(this);
  late final $SettingsTable settings = $SettingsTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    areas,
    tasks,
    events,
    syncStates,
    settings,
  ];
}

typedef $$AreasTableCreateCompanionBuilder = AreasCompanion Function({
  required String id,
  required int createdAtUs,
  required int updatedAtUs,
  Value<int?> deletedAtUs,
  required String name,
  Value<int?> colorArgb,
  Value<int> sortKey,
  Value<bool> isDefault,
  Value<int> rowid,
});
typedef $$AreasTableUpdateCompanionBuilder = AreasCompanion Function({
  Value<String> id,
  Value<int> createdAtUs,
  Value<int> updatedAtUs,
  Value<int?> deletedAtUs,
  Value<String> name,
  Value<int?> colorArgb,
  Value<int> sortKey,
  Value<bool> isDefault,
  Value<int> rowid,
});

class $$AreasTableFilterComposer
    extends Composer<_$GuiBiaoDatabase, $AreasTable> {
  $$AreasTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get colorArgb => $composableBuilder(
    column: $table.colorArgb,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get sortKey => $composableBuilder(
    column: $table.sortKey,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get isDefault => $composableBuilder(
    column: $table.isDefault,
    builder: (column) => ColumnFilters(column),
  );
}

class $$AreasTableOrderingComposer
    extends Composer<_$GuiBiaoDatabase, $AreasTable> {
  $$AreasTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get colorArgb => $composableBuilder(
    column: $table.colorArgb,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get sortKey => $composableBuilder(
    column: $table.sortKey,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get isDefault => $composableBuilder(
    column: $table.isDefault,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$AreasTableAnnotationComposer
    extends Composer<_$GuiBiaoDatabase, $AreasTable> {
  $$AreasTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => column);

  GeneratedColumn<int> get colorArgb =>
      $composableBuilder(column: $table.colorArgb, builder: (column) => column);

  GeneratedColumn<int> get sortKey =>
      $composableBuilder(column: $table.sortKey, builder: (column) => column);

  GeneratedColumn<bool> get isDefault =>
      $composableBuilder(column: $table.isDefault, builder: (column) => column);
}

class $$AreasTableTableManager
    extends
        RootTableManager<
          _$GuiBiaoDatabase,
          $AreasTable,
          AreaRow,
          $$AreasTableFilterComposer,
          $$AreasTableOrderingComposer,
          $$AreasTableAnnotationComposer,
          $$AreasTableCreateCompanionBuilder,
          $$AreasTableUpdateCompanionBuilder,
          (AreaRow, BaseReferences<_$GuiBiaoDatabase, $AreasTable, AreaRow>),
          AreaRow,
          PrefetchHooks Function()
        > {
  $$AreasTableTableManager(_$GuiBiaoDatabase db, $AreasTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$AreasTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$AreasTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$AreasTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<int> createdAtUs = const Value.absent(),
                Value<int> updatedAtUs = const Value.absent(),
                Value<int?> deletedAtUs = const Value.absent(),
                Value<String> name = const Value.absent(),
                Value<int?> colorArgb = const Value.absent(),
                Value<int> sortKey = const Value.absent(),
                Value<bool> isDefault = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => AreasCompanion(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                name: name,
                colorArgb: colorArgb,
                sortKey: sortKey,
                isDefault: isDefault,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required int createdAtUs,
                required int updatedAtUs,
                Value<int?> deletedAtUs = const Value.absent(),
                required String name,
                Value<int?> colorArgb = const Value.absent(),
                Value<int> sortKey = const Value.absent(),
                Value<bool> isDefault = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => AreasCompanion.insert(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                name: name,
                colorArgb: colorArgb,
                sortKey: sortKey,
                isDefault: isDefault,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$AreasTable, AreaRow>(table),
                  BaseReferences<_$GuiBiaoDatabase, $AreasTable, AreaRow>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$AreasTableProcessedTableManager =
    ProcessedTableManager<
      _$GuiBiaoDatabase,
      $AreasTable,
      AreaRow,
      $$AreasTableFilterComposer,
      $$AreasTableOrderingComposer,
      $$AreasTableAnnotationComposer,
      $$AreasTableCreateCompanionBuilder,
      $$AreasTableUpdateCompanionBuilder,
      (AreaRow, BaseReferences<_$GuiBiaoDatabase, $AreasTable, AreaRow>),
      AreaRow,
      PrefetchHooks Function()
    >;
typedef $$TasksTableCreateCompanionBuilder = TasksCompanion Function({
  required String id,
  required int createdAtUs,
  required int updatedAtUs,
  Value<int?> deletedAtUs,
  required String title,
  Value<String?> areaId,
  Value<int?> dueAtUs,
  Value<int?> estimateMin,
  Value<bool> isHard,
  Value<int> priority,
  Value<int?> completedAtUs,
  Value<String?> note,
  Value<int> sortKey,
  Value<int> rowid,
});
typedef $$TasksTableUpdateCompanionBuilder = TasksCompanion Function({
  Value<String> id,
  Value<int> createdAtUs,
  Value<int> updatedAtUs,
  Value<int?> deletedAtUs,
  Value<String> title,
  Value<String?> areaId,
  Value<int?> dueAtUs,
  Value<int?> estimateMin,
  Value<bool> isHard,
  Value<int> priority,
  Value<int?> completedAtUs,
  Value<String?> note,
  Value<int> sortKey,
  Value<int> rowid,
});

class $$TasksTableFilterComposer
    extends Composer<_$GuiBiaoDatabase, $TasksTable> {
  $$TasksTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get areaId => $composableBuilder(
    column: $table.areaId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get dueAtUs => $composableBuilder(
    column: $table.dueAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get estimateMin => $composableBuilder(
    column: $table.estimateMin,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get isHard => $composableBuilder(
    column: $table.isHard,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get priority => $composableBuilder(
    column: $table.priority,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get completedAtUs => $composableBuilder(
    column: $table.completedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get sortKey => $composableBuilder(
    column: $table.sortKey,
    builder: (column) => ColumnFilters(column),
  );
}

class $$TasksTableOrderingComposer
    extends Composer<_$GuiBiaoDatabase, $TasksTable> {
  $$TasksTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get areaId => $composableBuilder(
    column: $table.areaId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get dueAtUs => $composableBuilder(
    column: $table.dueAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get estimateMin => $composableBuilder(
    column: $table.estimateMin,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get isHard => $composableBuilder(
    column: $table.isHard,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get priority => $composableBuilder(
    column: $table.priority,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get completedAtUs => $composableBuilder(
    column: $table.completedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get sortKey => $composableBuilder(
    column: $table.sortKey,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$TasksTableAnnotationComposer
    extends Composer<_$GuiBiaoDatabase, $TasksTable> {
  $$TasksTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<String> get title =>
      $composableBuilder(column: $table.title, builder: (column) => column);

  GeneratedColumn<String> get areaId =>
      $composableBuilder(column: $table.areaId, builder: (column) => column);

  GeneratedColumn<int> get dueAtUs =>
      $composableBuilder(column: $table.dueAtUs, builder: (column) => column);

  GeneratedColumn<int> get estimateMin => $composableBuilder(
    column: $table.estimateMin,
    builder: (column) => column,
  );

  GeneratedColumn<bool> get isHard =>
      $composableBuilder(column: $table.isHard, builder: (column) => column);

  GeneratedColumn<int> get priority =>
      $composableBuilder(column: $table.priority, builder: (column) => column);

  GeneratedColumn<int> get completedAtUs => $composableBuilder(
    column: $table.completedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => column);

  GeneratedColumn<int> get sortKey =>
      $composableBuilder(column: $table.sortKey, builder: (column) => column);
}

class $$TasksTableTableManager
    extends
        RootTableManager<
          _$GuiBiaoDatabase,
          $TasksTable,
          TaskRow,
          $$TasksTableFilterComposer,
          $$TasksTableOrderingComposer,
          $$TasksTableAnnotationComposer,
          $$TasksTableCreateCompanionBuilder,
          $$TasksTableUpdateCompanionBuilder,
          (TaskRow, BaseReferences<_$GuiBiaoDatabase, $TasksTable, TaskRow>),
          TaskRow,
          PrefetchHooks Function()
        > {
  $$TasksTableTableManager(_$GuiBiaoDatabase db, $TasksTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$TasksTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$TasksTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$TasksTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<int> createdAtUs = const Value.absent(),
                Value<int> updatedAtUs = const Value.absent(),
                Value<int?> deletedAtUs = const Value.absent(),
                Value<String> title = const Value.absent(),
                Value<String?> areaId = const Value.absent(),
                Value<int?> dueAtUs = const Value.absent(),
                Value<int?> estimateMin = const Value.absent(),
                Value<bool> isHard = const Value.absent(),
                Value<int> priority = const Value.absent(),
                Value<int?> completedAtUs = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> sortKey = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TasksCompanion(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                title: title,
                areaId: areaId,
                dueAtUs: dueAtUs,
                estimateMin: estimateMin,
                isHard: isHard,
                priority: priority,
                completedAtUs: completedAtUs,
                note: note,
                sortKey: sortKey,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required int createdAtUs,
                required int updatedAtUs,
                Value<int?> deletedAtUs = const Value.absent(),
                required String title,
                Value<String?> areaId = const Value.absent(),
                Value<int?> dueAtUs = const Value.absent(),
                Value<int?> estimateMin = const Value.absent(),
                Value<bool> isHard = const Value.absent(),
                Value<int> priority = const Value.absent(),
                Value<int?> completedAtUs = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> sortKey = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => TasksCompanion.insert(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                title: title,
                areaId: areaId,
                dueAtUs: dueAtUs,
                estimateMin: estimateMin,
                isHard: isHard,
                priority: priority,
                completedAtUs: completedAtUs,
                note: note,
                sortKey: sortKey,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$TasksTable, TaskRow>(table),
                  BaseReferences<_$GuiBiaoDatabase, $TasksTable, TaskRow>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$TasksTableProcessedTableManager =
    ProcessedTableManager<
      _$GuiBiaoDatabase,
      $TasksTable,
      TaskRow,
      $$TasksTableFilterComposer,
      $$TasksTableOrderingComposer,
      $$TasksTableAnnotationComposer,
      $$TasksTableCreateCompanionBuilder,
      $$TasksTableUpdateCompanionBuilder,
      (TaskRow, BaseReferences<_$GuiBiaoDatabase, $TasksTable, TaskRow>),
      TaskRow,
      PrefetchHooks Function()
    >;
typedef $$EventsTableCreateCompanionBuilder = EventsCompanion Function({
  required String id,
  required int createdAtUs,
  required int updatedAtUs,
  Value<int?> deletedAtUs,
  required String title,
  required int startAtUs,
  required int endAtUs,
  Value<String?> areaId,
  Value<String?> location,
  Value<bool> isHard,
  Value<String?> note,
  Value<int> rowid,
});
typedef $$EventsTableUpdateCompanionBuilder = EventsCompanion Function({
  Value<String> id,
  Value<int> createdAtUs,
  Value<int> updatedAtUs,
  Value<int?> deletedAtUs,
  Value<String> title,
  Value<int> startAtUs,
  Value<int> endAtUs,
  Value<String?> areaId,
  Value<String?> location,
  Value<bool> isHard,
  Value<String?> note,
  Value<int> rowid,
});

class $$EventsTableFilterComposer
    extends Composer<_$GuiBiaoDatabase, $EventsTable> {
  $$EventsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get startAtUs => $composableBuilder(
    column: $table.startAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get endAtUs => $composableBuilder(
    column: $table.endAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get areaId => $composableBuilder(
    column: $table.areaId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get location => $composableBuilder(
    column: $table.location,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get isHard => $composableBuilder(
    column: $table.isHard,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnFilters(column),
  );
}

class $$EventsTableOrderingComposer
    extends Composer<_$GuiBiaoDatabase, $EventsTable> {
  $$EventsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get title => $composableBuilder(
    column: $table.title,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get startAtUs => $composableBuilder(
    column: $table.startAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get endAtUs => $composableBuilder(
    column: $table.endAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get areaId => $composableBuilder(
    column: $table.areaId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get location => $composableBuilder(
    column: $table.location,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get isHard => $composableBuilder(
    column: $table.isHard,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get note => $composableBuilder(
    column: $table.note,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$EventsTableAnnotationComposer
    extends Composer<_$GuiBiaoDatabase, $EventsTable> {
  $$EventsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<int> get createdAtUs => $composableBuilder(
    column: $table.createdAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<int> get deletedAtUs => $composableBuilder(
    column: $table.deletedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<String> get title =>
      $composableBuilder(column: $table.title, builder: (column) => column);

  GeneratedColumn<int> get startAtUs =>
      $composableBuilder(column: $table.startAtUs, builder: (column) => column);

  GeneratedColumn<int> get endAtUs =>
      $composableBuilder(column: $table.endAtUs, builder: (column) => column);

  GeneratedColumn<String> get areaId =>
      $composableBuilder(column: $table.areaId, builder: (column) => column);

  GeneratedColumn<String> get location =>
      $composableBuilder(column: $table.location, builder: (column) => column);

  GeneratedColumn<bool> get isHard =>
      $composableBuilder(column: $table.isHard, builder: (column) => column);

  GeneratedColumn<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => column);
}

class $$EventsTableTableManager
    extends
        RootTableManager<
          _$GuiBiaoDatabase,
          $EventsTable,
          EventRow,
          $$EventsTableFilterComposer,
          $$EventsTableOrderingComposer,
          $$EventsTableAnnotationComposer,
          $$EventsTableCreateCompanionBuilder,
          $$EventsTableUpdateCompanionBuilder,
          (EventRow, BaseReferences<_$GuiBiaoDatabase, $EventsTable, EventRow>),
          EventRow,
          PrefetchHooks Function()
        > {
  $$EventsTableTableManager(_$GuiBiaoDatabase db, $EventsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$EventsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$EventsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$EventsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<int> createdAtUs = const Value.absent(),
                Value<int> updatedAtUs = const Value.absent(),
                Value<int?> deletedAtUs = const Value.absent(),
                Value<String> title = const Value.absent(),
                Value<int> startAtUs = const Value.absent(),
                Value<int> endAtUs = const Value.absent(),
                Value<String?> areaId = const Value.absent(),
                Value<String?> location = const Value.absent(),
                Value<bool> isHard = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => EventsCompanion(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                title: title,
                startAtUs: startAtUs,
                endAtUs: endAtUs,
                areaId: areaId,
                location: location,
                isHard: isHard,
                note: note,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required int createdAtUs,
                required int updatedAtUs,
                Value<int?> deletedAtUs = const Value.absent(),
                required String title,
                required int startAtUs,
                required int endAtUs,
                Value<String?> areaId = const Value.absent(),
                Value<String?> location = const Value.absent(),
                Value<bool> isHard = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => EventsCompanion.insert(
                id: id,
                createdAtUs: createdAtUs,
                updatedAtUs: updatedAtUs,
                deletedAtUs: deletedAtUs,
                title: title,
                startAtUs: startAtUs,
                endAtUs: endAtUs,
                areaId: areaId,
                location: location,
                isHard: isHard,
                note: note,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$EventsTable, EventRow>(table),
                  BaseReferences<_$GuiBiaoDatabase, $EventsTable, EventRow>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$EventsTableProcessedTableManager =
    ProcessedTableManager<
      _$GuiBiaoDatabase,
      $EventsTable,
      EventRow,
      $$EventsTableFilterComposer,
      $$EventsTableOrderingComposer,
      $$EventsTableAnnotationComposer,
      $$EventsTableCreateCompanionBuilder,
      $$EventsTableUpdateCompanionBuilder,
      (EventRow, BaseReferences<_$GuiBiaoDatabase, $EventsTable, EventRow>),
      EventRow,
      PrefetchHooks Function()
    >;
typedef $$SyncStatesTableCreateCompanionBuilder = SyncStatesCompanion Function({
  required String id,
  Value<int> localVersion,
  Value<int?> remoteVersion,
  Value<String?> remoteEtag,
  Value<bool> dirty,
  Value<int?> lastSyncedAtUs,
  Value<String?> deviceId,
  Value<int> rowid,
});
typedef $$SyncStatesTableUpdateCompanionBuilder = SyncStatesCompanion Function({
  Value<String> id,
  Value<int> localVersion,
  Value<int?> remoteVersion,
  Value<String?> remoteEtag,
  Value<bool> dirty,
  Value<int?> lastSyncedAtUs,
  Value<String?> deviceId,
  Value<int> rowid,
});

class $$SyncStatesTableFilterComposer
    extends Composer<_$GuiBiaoDatabase, $SyncStatesTable> {
  $$SyncStatesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get localVersion => $composableBuilder(
    column: $table.localVersion,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get remoteVersion => $composableBuilder(
    column: $table.remoteVersion,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get remoteEtag => $composableBuilder(
    column: $table.remoteEtag,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get dirty => $composableBuilder(
    column: $table.dirty,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get lastSyncedAtUs => $composableBuilder(
    column: $table.lastSyncedAtUs,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SyncStatesTableOrderingComposer
    extends Composer<_$GuiBiaoDatabase, $SyncStatesTable> {
  $$SyncStatesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get localVersion => $composableBuilder(
    column: $table.localVersion,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get remoteVersion => $composableBuilder(
    column: $table.remoteVersion,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get remoteEtag => $composableBuilder(
    column: $table.remoteEtag,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get dirty => $composableBuilder(
    column: $table.dirty,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get lastSyncedAtUs => $composableBuilder(
    column: $table.lastSyncedAtUs,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SyncStatesTableAnnotationComposer
    extends Composer<_$GuiBiaoDatabase, $SyncStatesTable> {
  $$SyncStatesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<int> get localVersion => $composableBuilder(
    column: $table.localVersion,
    builder: (column) => column,
  );

  GeneratedColumn<int> get remoteVersion => $composableBuilder(
    column: $table.remoteVersion,
    builder: (column) => column,
  );

  GeneratedColumn<String> get remoteEtag => $composableBuilder(
    column: $table.remoteEtag,
    builder: (column) => column,
  );

  GeneratedColumn<bool> get dirty =>
      $composableBuilder(column: $table.dirty, builder: (column) => column);

  GeneratedColumn<int> get lastSyncedAtUs => $composableBuilder(
    column: $table.lastSyncedAtUs,
    builder: (column) => column,
  );

  GeneratedColumn<String> get deviceId =>
      $composableBuilder(column: $table.deviceId, builder: (column) => column);
}

class $$SyncStatesTableTableManager
    extends
        RootTableManager<
          _$GuiBiaoDatabase,
          $SyncStatesTable,
          SyncStateRow,
          $$SyncStatesTableFilterComposer,
          $$SyncStatesTableOrderingComposer,
          $$SyncStatesTableAnnotationComposer,
          $$SyncStatesTableCreateCompanionBuilder,
          $$SyncStatesTableUpdateCompanionBuilder,
          (
            SyncStateRow,
            BaseReferences<_$GuiBiaoDatabase, $SyncStatesTable, SyncStateRow>,
          ),
          SyncStateRow,
          PrefetchHooks Function()
        > {
  $$SyncStatesTableTableManager(_$GuiBiaoDatabase db, $SyncStatesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SyncStatesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SyncStatesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SyncStatesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<int> localVersion = const Value.absent(),
                Value<int?> remoteVersion = const Value.absent(),
                Value<String?> remoteEtag = const Value.absent(),
                Value<bool> dirty = const Value.absent(),
                Value<int?> lastSyncedAtUs = const Value.absent(),
                Value<String?> deviceId = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SyncStatesCompanion(
                id: id,
                localVersion: localVersion,
                remoteVersion: remoteVersion,
                remoteEtag: remoteEtag,
                dirty: dirty,
                lastSyncedAtUs: lastSyncedAtUs,
                deviceId: deviceId,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                Value<int> localVersion = const Value.absent(),
                Value<int?> remoteVersion = const Value.absent(),
                Value<String?> remoteEtag = const Value.absent(),
                Value<bool> dirty = const Value.absent(),
                Value<int?> lastSyncedAtUs = const Value.absent(),
                Value<String?> deviceId = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SyncStatesCompanion.insert(
                id: id,
                localVersion: localVersion,
                remoteVersion: remoteVersion,
                remoteEtag: remoteEtag,
                dirty: dirty,
                lastSyncedAtUs: lastSyncedAtUs,
                deviceId: deviceId,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SyncStatesTable, SyncStateRow>(table),
                  BaseReferences<
                    _$GuiBiaoDatabase,
                    $SyncStatesTable,
                    SyncStateRow
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SyncStatesTableProcessedTableManager =
    ProcessedTableManager<
      _$GuiBiaoDatabase,
      $SyncStatesTable,
      SyncStateRow,
      $$SyncStatesTableFilterComposer,
      $$SyncStatesTableOrderingComposer,
      $$SyncStatesTableAnnotationComposer,
      $$SyncStatesTableCreateCompanionBuilder,
      $$SyncStatesTableUpdateCompanionBuilder,
      (
        SyncStateRow,
        BaseReferences<_$GuiBiaoDatabase, $SyncStatesTable, SyncStateRow>,
      ),
      SyncStateRow,
      PrefetchHooks Function()
    >;
typedef $$SettingsTableCreateCompanionBuilder = SettingsCompanion Function({
  required String key,
  required String value,
  required int updatedAtUs,
  Value<int> rowid,
});
typedef $$SettingsTableUpdateCompanionBuilder = SettingsCompanion Function({
  Value<String> key,
  Value<String> value,
  Value<int> updatedAtUs,
  Value<int> rowid,
});

class $$SettingsTableFilterComposer
    extends Composer<_$GuiBiaoDatabase, $SettingsTable> {
  $$SettingsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get value => $composableBuilder(
    column: $table.value,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SettingsTableOrderingComposer
    extends Composer<_$GuiBiaoDatabase, $SettingsTable> {
  $$SettingsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get value => $composableBuilder(
    column: $table.value,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SettingsTableAnnotationComposer
    extends Composer<_$GuiBiaoDatabase, $SettingsTable> {
  $$SettingsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get key =>
      $composableBuilder(column: $table.key, builder: (column) => column);

  GeneratedColumn<String> get value =>
      $composableBuilder(column: $table.value, builder: (column) => column);

  GeneratedColumn<int> get updatedAtUs => $composableBuilder(
    column: $table.updatedAtUs,
    builder: (column) => column,
  );
}

class $$SettingsTableTableManager
    extends
        RootTableManager<
          _$GuiBiaoDatabase,
          $SettingsTable,
          SettingRow,
          $$SettingsTableFilterComposer,
          $$SettingsTableOrderingComposer,
          $$SettingsTableAnnotationComposer,
          $$SettingsTableCreateCompanionBuilder,
          $$SettingsTableUpdateCompanionBuilder,
          (
            SettingRow,
            BaseReferences<_$GuiBiaoDatabase, $SettingsTable, SettingRow>,
          ),
          SettingRow,
          PrefetchHooks Function()
        > {
  $$SettingsTableTableManager(_$GuiBiaoDatabase db, $SettingsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SettingsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SettingsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SettingsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> key = const Value.absent(),
                Value<String> value = const Value.absent(),
                Value<int> updatedAtUs = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SettingsCompanion(
                key: key,
                value: value,
                updatedAtUs: updatedAtUs,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String key,
                required String value,
                required int updatedAtUs,
                Value<int> rowid = const Value.absent(),
              }) => SettingsCompanion.insert(
                key: key,
                value: value,
                updatedAtUs: updatedAtUs,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SettingsTable, SettingRow>(table),
                  BaseReferences<_$GuiBiaoDatabase, $SettingsTable, SettingRow>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SettingsTableProcessedTableManager =
    ProcessedTableManager<
      _$GuiBiaoDatabase,
      $SettingsTable,
      SettingRow,
      $$SettingsTableFilterComposer,
      $$SettingsTableOrderingComposer,
      $$SettingsTableAnnotationComposer,
      $$SettingsTableCreateCompanionBuilder,
      $$SettingsTableUpdateCompanionBuilder,
      (
        SettingRow,
        BaseReferences<_$GuiBiaoDatabase, $SettingsTable, SettingRow>,
      ),
      SettingRow,
      PrefetchHooks Function()
    >;

class $GuiBiaoDatabaseManager {
  final _$GuiBiaoDatabase _db;
  $GuiBiaoDatabaseManager(this._db);
  $$AreasTableTableManager get areas =>
      $$AreasTableTableManager(_db, _db.areas);
  $$TasksTableTableManager get tasks =>
      $$TasksTableTableManager(_db, _db.tasks);
  $$EventsTableTableManager get events =>
      $$EventsTableTableManager(_db, _db.events);
  $$SyncStatesTableTableManager get syncStates =>
      $$SyncStatesTableTableManager(_db, _db.syncStates);
  $$SettingsTableTableManager get settings =>
      $$SettingsTableTableManager(_db, _db.settings);
}
