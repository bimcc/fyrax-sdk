import 'package:flutter/foundation.dart';

import 'copilot_models.dart';

/// Deterministic local execution plan produced by [LocalIntentRouter].
@immutable
class LocalIntentPlan {
  const LocalIntentPlan({
    required this.replyText,
    required this.spokenSummary,
    required this.actions,
    this.toolSteps = const <String>[],
    this.reasoning,
  });

  final String replyText;
  final String spokenSummary;
  final List<MobileClientAction> actions;
  final List<String> toolSteps;
  final String? reasoning;
}

/// Offline-capable natural-language router for FyraX-Mobile voice & text
/// commands, supporting compound sentences, Chinese/Arabic numerals, and
/// mandatory confirmation gating on external write actions.
class LocalIntentRouter {
  const LocalIntentRouter();

  LocalIntentPlan plan(
    String rawInput, {
    required MobileScreenContext context,
    required CopilotPresetRole role,
  }) {
    final String input = rawInput.trim();
    if (input.isEmpty) {
      return _buildStatusBrief(context: context, role: role);
    }

    final List<MobileClientAction> actions = <MobileClientAction>[];
    final List<String> toolSteps = <String>[];
    int seq = 0;

    String nextId(String tag) {
      seq += 1;
      return 'local_${tag}_$seq';
    }

    // 1. High-risk external dispatch / broadcast (ALWAYS requiresConfirmation).
    final MobileClientAction? dispatchAction = _parseHighRiskDispatch(
      input,
      nextId: nextId,
    );
    if (dispatchAction != null) {
      actions.add(dispatchAction);
      toolSteps.add('检测到外发/派单写操作，已启用人工 1 键确认拦截');
    }

    // 2. AR launch / model open.
    final MobileClientAction? modelAction = _parseOpenModel(
      input,
      nextId: nextId,
    );
    if (modelAction != null) {
      actions.add(modelAction);
      toolSteps.add('匹配 AR 模型加载指令');
    } else if (_matchesOpenArCamera(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('ar_open'),
          type: 'ar.openCamera',
          label: '开启 AR 实景核验',
        ),
      );
      toolSteps.add('启动 Guava AR 实景核验');
    }

    // 3. AR visual mode.
    final MobileClientAction? visualModeAction = _parseVisualMode(
      input,
      nextId: nextId,
    );
    if (visualModeAction != null) {
      actions.add(visualModeAction);
      toolSteps.add('切换 AR 视觉渲染模式');
    }

    // 4. AR opacity.
    final MobileClientAction? opacityAction = _parseOpacity(
      input,
      context: context,
      nextId: nextId,
    );
    if (opacityAction != null) {
      actions.add(opacityAction);
      toolSteps.add('调节 AR 模型透明度');
    }

    // 5. AR depth occlusion.
    final MobileClientAction? depthAction = _parseDepthOcclusion(
      input,
      nextId: nextId,
    );
    if (depthAction != null) {
      actions.add(depthAction);
      toolSteps.add('切换 AR 深度遮挡');
    }

    // 6. Torch / flashlight.
    final MobileClientAction? torchAction = _parseTorch(
      input,
      nextId: nextId,
    );
    if (torchAction != null) {
      actions.add(torchAction);
      toolSteps.add('控制补光手电筒');
    }

    // 6b. AR camera passthrough / pure 3D roaming toggle.
    final MobileClientAction? passthroughAction = _parseCameraPassthrough(
      input,
      nextId: nextId,
    );
    if (passthroughAction != null) {
      actions.add(passthroughAction);
      toolSteps.add('切换 AR 实景背景 / 纯三维漫游');
    }

    // 6c. Fit / recenter 3D model view.
    final MobileClientAction? fitModelAction = _parseFitModel(
      input,
      nextId: nextId,
    );
    if (fitModelAction != null) {
      actions.add(fitModelAction);
      toolSteps.add('重置并居中适配模型视角');
    }

    // 7. 4-DoF nudge (translation + yaw rotation).
    final MobileClientAction? nudgeAction = _parseNudge(
      input,
      nextId: nextId,
    );
    if (nudgeAction != null) {
      actions.add(nudgeAction);
      toolSteps.add('执行 AR 4-DoF 精细微调');
    }

    // 8. AprilTag & micro-scan alignment.
    if (_matchesAprilTag(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('ar_apriltag'),
          type: 'ar.alignAprilTag',
          label: '标靶对位校准',
        ),
      );
      toolSteps.add('触发 AprilTag 标靶对位');
    }
    if (_matchesMicroScan(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('ar_microscan'),
          type: 'ar.microScan',
          label: '微扫点云对齐',
        ),
      );
      toolSteps.add('触发局部微扫对齐');
    }

    // 9. Voice deviation recording.
    final MobileClientAction? deviationAction = _parseRecordDeviation(
      input,
      context: context,
      nextId: nextId,
    );
    if (deviationAction != null) {
      actions.add(deviationAction);
      toolSteps.add('生成现场 AR 偏差记录');
    }

    // 10. Auto-prepend ar.openCamera when an AR scene command is invoked outside AR.
    final bool hasArVisualOrControl = actions.any(
      (MobileClientAction a) =>
          a.type == 'ar.setVisualMode' ||
          a.type == 'ar.setOpacity' ||
          a.type == 'ar.toggleDepthOcclusion' ||
          a.type == 'ar.setCameraPassthrough' ||
          a.type == 'ar.fitModel' ||
          a.type == 'ar.nudge' ||
          a.type == 'ar.alignAprilTag' ||
          a.type == 'ar.microScan',
    );
    final bool hasArLaunch = actions.any(
      (MobileClientAction a) =>
          a.type == 'ar.openCamera' || a.type == 'ar.openModel',
    );
    if (hasArVisualOrControl && !context.arSessionActive && !hasArLaunch) {
      actions.insert(
        0,
        MobileClientAction(
          actionId: nextId('ar_auto_open'),
          type: 'ar.openCamera',
          label: '自动开启 AR 核验视图',
        ),
      );
      toolSteps.insert(0, '当前未在 AR 会话中，自动前置启动 AR 相机');
    }

    // 11. Chat collection hub & cross-group summary.
    if (_matchesCollectionHub(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('chat_hub'),
          type: 'chat.openCollectionHub',
          label: '打开信息收集区',
        ),
      );
      toolSteps.add('打开 FyraChat 信息收集区');
    }
    if (_matchesSummarizeGroups(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('chat_summary'),
          type: 'chat.summarizeAllGroups',
          label: '跨群汇总今日事项',
          params: <String, Object?>{'scope': 'today', 'role': role.name},
        ),
      );
      toolSteps.add('聚合跨群待办与风险事项');
    }

    // 12. FileBox search.
    final MobileClientAction? searchAction = _parseFileBoxSearch(
      input,
      nextId: nextId,
    );
    if (searchAction != null) {
      actions.add(searchAction);
      toolSteps.add('检索 FyraFileBox 网盘资产');
    }

    // 13. Subsystems, tabs, theme, and notifications.
    if (dispatchAction == null) {
      final MobileClientAction? navAction = _parseNavigation(
        input,
        nextId: nextId,
      );
      if (navAction != null) {
        actions.add(navAction);
        toolSteps.add('执行工作台模块导航');
      }
    }

    final MobileClientAction? themeAction = _parseTheme(input, nextId: nextId);
    if (themeAction != null) {
      actions.add(themeAction);
      toolSteps.add('切换应用外观主题');
    }

    if (_matchesNotifications(input)) {
      actions.add(
        MobileClientAction(
          actionId: nextId('portal_notif'),
          type: 'portal.checkNotifications',
          label: '查看未读提醒与通知',
        ),
      );
      toolSteps.add('检查门户未读提醒');
    }

    if (actions.isEmpty) {
      return _buildStatusBrief(context: context, role: role, userQuery: input);
    }

    final List<MobileClientAction> instantActions = actions
        .where((MobileClientAction a) => !a.requiresConfirmation)
        .toList(growable: false);
    final List<MobileClientAction> confirmActions = actions
        .where((MobileClientAction a) => a.requiresConfirmation)
        .toList(growable: false);

    final StringBuffer reply = StringBuffer();
    if (instantActions.isNotEmpty) {
      final String labels =
          instantActions.map((MobileClientAction a) => a.label).join('、');
      reply.write('已为您执行：$labels。');
    }
    if (confirmActions.isNotEmpty) {
      if (reply.isNotEmpty) {
        reply.write('\n');
      }
      final String labels =
          confirmActions.map((MobileClientAction a) => a.label).join('、');
      reply.write('以下外发写操作需要您 1 键确认后再发出：$labels。');
    }

    final String spoken = confirmActions.isNotEmpty && instantActions.isEmpty
        ? '已准备好${confirmActions.first.label}，请确认后发出。'
        : '已完成${actions.map((MobileClientAction a) => a.label).take(3).join('、')}。';

    return LocalIntentPlan(
      replyText: reply.toString(),
      spokenSummary: spoken,
      actions: List<MobileClientAction>.unmodifiable(actions),
      toolSteps: List<String>.unmodifiable(toolSteps),
      reasoning: '端侧即时路由（${role.displayName}）：解析出 ${actions.length} 项移动端动作。',
    );
  }

  static MobileClientAction? _parseHighRiskDispatch(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final bool isRectification = RegExp(
      r'(派发|下发|发送|发个|发一张|开具|推送)\s*.*?(整改单|整改通知|质量整改|安全整改)',
    ).hasMatch(input);
    final bool isGroupBroadcast = RegExp(
      r'(群发|给.{1,16}群发|给.{1,16}(群|班组|项目部)发(消息|通知)|通知项目群|广播到群)',
    ).hasMatch(input);

    if (!isRectification && !isGroupBroadcast) {
      return null;
    }

    final RegExpMatch? groupMatch =
        RegExp(r'给\s*([^，,。；;\s]{1,16}?群)').firstMatch(input);
    final String targetGroup = groupMatch?.group(1) ?? '项目协同群';
    final String label = isRectification ? '派发整改单至$targetGroup' : '群发消息至$targetGroup';
    final String prefix = isRectification ? '【整改单】' : '【群发通知】';

    return MobileClientAction(
      actionId: nextId('chat_send'),
      type: 'chat.sendMessage',
      label: label,
      params: <String, Object?>{
        'targetGroup': targetGroup,
        'text': '$prefix$input',
        'kind': isRectification ? 'rectification_order' : 'group_broadcast',
      },
      requiresConfirmation: true,
      confirmationSummary: '将向「$targetGroup」发送正式消息并同步留痕，请核对内容后 1 键确认。',
    );
  }

  static MobileClientAction? _parseOpenModel(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final RegExpMatch? match = RegExp(
      r'(加载|打开|切换|载入)\s*([A-Za-z0-9\u4e00-\u9fa5\-_]{1,16}?)\s*模型',
    ).firstMatch(input);
    if (match == null) {
      return null;
    }
    final String modelHint = (match.group(2) ?? '').trim();
    if (modelHint.isEmpty ||
        RegExp(r'(三维|3[Dd]|摄像头|相机|实景|居中|适配|视角)').hasMatch(modelHint)) {
      return null;
    }
    return MobileClientAction(
      actionId: nextId('ar_model'),
      type: 'ar.openModel',
      label: '加载$modelHint模型',
      params: <String, Object?>{
        'query': modelHint,
        'modelHint': modelHint,
      },
    );
  }

  static bool _matchesOpenArCamera(String input) {
    final String cleaned = input.replaceAll(
      RegExp(r'(?:AR|ar)?透视背景'),
      '',
    );
    return RegExp(
      r'(打开|启动|开启|进入|切到)\s*(AR|ar|实景核验|AR核验|AR相机)',
    ).hasMatch(cleaned);
  }

  static MobileClientAction? _parseVisualMode(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final String cleaned = input.replaceAll('透视背景', '');
    final String lower = cleaned.toLowerCase();
    if (lower.contains('x-ray') ||
        lower.contains('xray') ||
        cleaned.contains('透视')) {
      return MobileClientAction(
        actionId: nextId('ar_mode'),
        type: 'ar.setVisualMode',
        label: '切换 X-Ray 透视模式',
        params: const <String, Object?>{'mode': 'xray'},
      );
    }
    if (input.contains('边棱') ||
        input.contains('线框') ||
        lower.contains('edge-check') ||
        lower.contains('edge')) {
      return MobileClientAction(
        actionId: nextId('ar_mode'),
        type: 'ar.setVisualMode',
        label: '切换边棱核验模式',
        params: const <String, Object?>{'mode': 'edge-check'},
      );
    }
    if (RegExp(r'(标准模式|切回标准|切标准|恢复标准|正常模式)').hasMatch(input) ||
        (input.contains('标准') && input.contains('模式'))) {
      return MobileClientAction(
        actionId: nextId('ar_mode'),
        type: 'ar.setVisualMode',
        label: '切换标准渲染模式',
        params: const <String, Object?>{'mode': 'standard'},
      );
    }
    return null;
  }

  static MobileClientAction? _parseOpacity(
    String input, {
    required MobileScreenContext context,
    required String Function(String tag) nextId,
  }) {
    final RegExpMatch? explicitMatch = RegExp(
      r'透明度(?:调到|设为|调至|设置为|改为|为)?\s*(?:百分之)?\s*([0-9]+(?:\.[0-9]+)?|[零一二两三四五六七八九十百点半]+)\s*%?',
    ).firstMatch(input);
    if (explicitMatch != null) {
      final double? parsed = _parseNumberToken(explicitMatch.group(1) ?? '');
      if (parsed != null) {
        final double normalized =
            (parsed > 1.0 ? parsed / 100.0 : parsed).clamp(0.1, 1.0);
        final int pct = (normalized * 100).round();
        return MobileClientAction(
          actionId: nextId('ar_opacity'),
          type: 'ar.setOpacity',
          label: '设置透明度 $pct%',
          params: <String, Object?>{'opacity': normalized},
        );
      }
    }

    if (input.contains('半透明')) {
      return MobileClientAction(
        actionId: nextId('ar_opacity'),
        type: 'ar.setOpacity',
        label: '设置透明度 50%',
        params: const <String, Object?>{'opacity': 0.5},
      );
    }
    if (RegExp(r'(透明度调低|调低透明度|淡一点|透明一点|透明度降)').hasMatch(input)) {
      final double next = (context.arOpacity - 0.15).clamp(0.15, 1.0);
      return MobileClientAction(
        actionId: nextId('ar_opacity'),
        type: 'ar.setOpacity',
        label: '调低透明度至 ${(next * 100).round()}%',
        params: <String, Object?>{'opacity': next},
      );
    }
    if (RegExp(r'(透明度调高|调高透明度|实一点|浓一点|透明度升|不透明)').hasMatch(input)) {
      final double next = (context.arOpacity + 0.15).clamp(0.15, 1.0);
      return MobileClientAction(
        actionId: nextId('ar_opacity'),
        type: 'ar.setOpacity',
        label: '调高透明度至 ${(next * 100).round()}%',
        params: <String, Object?>{'opacity': next},
      );
    }
    return null;
  }

  static MobileClientAction? _parseDepthOcclusion(
    String input, {
    required String Function(String tag) nextId,
  }) {
    if (!input.contains('深度遮挡') && !input.contains('遮挡')) {
      return null;
    }
    final bool disable = RegExp(r'(关闭|关掉|取消|禁用).*?遮挡|遮挡.*?(关闭|关掉)').hasMatch(input);
    final bool enable = RegExp(r'(开启|打开|启用).*?遮挡|遮挡.*?(开启|打开)').hasMatch(input);
    if (!disable && !enable) {
      return null;
    }
    final bool enabled = !disable;
    return MobileClientAction(
      actionId: nextId('ar_depth'),
      type: 'ar.toggleDepthOcclusion',
      label: enabled ? '开启深度遮挡' : '关闭深度遮挡',
      params: <String, Object?>{'enabled': enabled},
    );
  }

  static MobileClientAction? _parseTorch(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final bool disable = RegExp(
      r'(关闭|关掉|关上)\s*(手电筒|闪光灯|补光灯|手电|灯)|(?:把)?(手电筒|闪光灯|补光灯|灯)\s*(关闭|关掉|关上)|关灯',
    ).hasMatch(input);
    final bool enable = RegExp(
      r'(打开|开启|点亮)\s*(手电筒|闪光灯|补光灯|手电|灯)|(?:把)?(手电筒|闪光灯|补光灯|灯)\s*(打开|开启)|开灯',
    ).hasMatch(input);

    if (!disable && !enable) {
      return null;
    }
    final bool enabled = !disable;
    return MobileClientAction(
      actionId: nextId('ar_torch'),
      type: 'ar.toggleTorch',
      label: enabled ? '打开补光手电筒' : '关闭补光手电筒',
      params: <String, Object?>{'enabled': enabled},
    );
  }

  static MobileClientAction? _parseCameraPassthrough(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final bool disable = RegExp(
      r'纯三维|纯\s*3[Dd]|3[Dd]漫游|三维漫游|纯模型(模式|视角)|(?:关闭|关掉|关上|关)\s*(?:摄像头|相机|实景背景|AR背景|ar背景|透视背景|实景(?!核验))',
    ).hasMatch(input);
    final bool enable = RegExp(
      r'(?:开启|打开|切回|恢复|启用|开)\s*(?:实景(?!核验)|实景背景|(?:AR|ar)?透视背景|摄像头|实景相机)|(?:AR|ar)透视背景',
    ).hasMatch(input);

    if (!disable && !enable) {
      return null;
    }
    final bool enabled = !disable;
    return MobileClientAction(
      actionId: nextId('ar_passthrough'),
      type: 'ar.setCameraPassthrough',
      label: enabled ? '开启实景透视背景' : '切换纯三维漫游模式',
      params: <String, Object?>{'enabled': enabled},
    );
  }

  static MobileClientAction? _parseFitModel(
    String input, {
    required String Function(String tag) nextId,
  }) {
    if (!RegExp(
      r'(居中模型|模型居中|重置视角|视角重置|恢复视角|适配模型|模型适配|居中适配|一键居中|模型复位|复位视角)',
    ).hasMatch(input)) {
      return null;
    }
    return MobileClientAction(
      actionId: nextId('ar_fit_model'),
      type: 'ar.fitModel',
      label: '居中适配模型视角',
    );
  }

  static MobileClientAction? _parseNudge(
    String input, {
    required String Function(String tag) nextId,
  }) {
    double dxMm = 0;
    double dyMm = 0;
    double yawDeg = 0;
    final List<String> parts = <String>[];

    final Iterable<RegExpMatch> moveMatches = RegExp(
      r'(向左|向右|向上|向下|左移|右移|上移|下移)\s*(?:移动|微调|偏移|调)?\s*([0-9]+(?:\.[0-9]+)?|[零一二两三四五六七八九十百点半]+)?\s*(厘米|公分|cm|毫米|mm|米|m)?',
      caseSensitive: false,
    ).allMatches(input);

    for (final RegExpMatch m in moveMatches) {
      final String dir = m.group(1) ?? '';
      final double rawVal = _parseNumberToken(m.group(2) ?? '') ?? 10.0;
      final String unit = (m.group(3) ?? 'mm').toLowerCase();
      final double factor = (unit == '厘米' || unit == '公分' || unit == 'cm')
          ? 10.0
          : (unit == '米' || unit == 'm')
              ? 1000.0
              : 1.0;
      final double mm = rawVal * factor;

      if (dir.contains('左')) {
        dxMm -= mm;
        parts.add('左移 ${_fmtNum(mm)}mm');
      } else if (dir.contains('右')) {
        dxMm += mm;
        parts.add('右移 ${_fmtNum(mm)}mm');
      } else if (dir.contains('上')) {
        dyMm += mm;
        parts.add('上移 ${_fmtNum(mm)}mm');
      } else if (dir.contains('下')) {
        dyMm -= mm;
        parts.add('下移 ${_fmtNum(mm)}mm');
      }
    }

    final Iterable<RegExpMatch> rotMatches = RegExp(
      r'(顺时针|逆时针|左旋|右旋)\s*(?:旋转|转动|微调)?\s*([0-9]+(?:\.[0-9]+)?|[零一二两三四五六七八九十百点半]+)?\s*(度|°)?',
    ).allMatches(input);

    for (final RegExpMatch m in rotMatches) {
      final String dir = m.group(1) ?? '';
      final double deg = _parseNumberToken(m.group(2) ?? '') ?? 2.0;
      if (dir == '顺时针' || dir == '右旋') {
        yawDeg += deg;
        parts.add('顺时针 ${_fmtNum(deg)}°');
      } else {
        yawDeg -= deg;
        parts.add('逆时针 ${_fmtNum(deg)}°');
      }
    }

    if (parts.isEmpty) {
      return null;
    }

    return MobileClientAction(
      actionId: nextId('ar_nudge'),
      type: 'ar.nudge',
      label: '微调 ${parts.join(' ')}',
      params: <String, Object?>{
        'dxMm': dxMm,
        'dyMm': dyMm,
        'yawDeg': yawDeg,
      },
    );
  }

  static bool _matchesAprilTag(String input) {
    final String lower = input.toLowerCase();
    return input.contains('标靶对位') ||
        input.contains('标靶对齐') ||
        input.contains('扫码对位') ||
        lower.contains('apriltag');
  }

  static bool _matchesMicroScan(String input) {
    return input.contains('微扫') ||
        input.contains('扫描对齐') ||
        input.contains('点云对齐');
  }

  static MobileClientAction? _parseRecordDeviation(
    String input, {
    required MobileScreenContext context,
    required String Function(String tag) nextId,
  }) {
    final RegExpMatch? match = RegExp(
      r'(记录|记一条|记下|记|上报)(严重|重大|警告|预警|提示)?(?:AR)?偏差(.*)$',
    ).firstMatch(input);
    if (match == null) {
      return null;
    }

    final String explicitSev = (match.group(2) ?? '').trim();
    final String tail = (match.group(3) ?? '').trim();

    double? deltaMm;
    final RegExpMatch? numMatch = RegExp(
      r'([0-9]+(?:\.[0-9]+)?|[零一二两三四五六七八九十百点半]+)\s*(厘米|公分|cm|毫米|mm)',
      caseSensitive: false,
    ).firstMatch(input);
    if (numMatch != null) {
      final double? v = _parseNumberToken(numMatch.group(1) ?? '');
      if (v != null) {
        final String u = (numMatch.group(2) ?? 'mm').toLowerCase();
        deltaMm = (u == '厘米' || u == '公分' || u == 'cm') ? v * 10.0 : v;
      }
    }

    String severity = 'info';
    if (explicitSev == '严重' || explicitSev == '重大' || input.contains('严重')) {
      severity = 'critical';
    } else if (explicitSev == '警告' ||
        explicitSev == '预警' ||
        input.contains('警告') ||
        input.contains('预警')) {
      severity = 'warning';
    } else if (deltaMm != null && deltaMm >= 30) {
      severity = 'critical';
    } else if (deltaMm != null && deltaMm >= 15) {
      severity = 'warning';
    }

    final bool shareToChat =
        RegExp(r'(发群|同步到群|通知群|发到群|分享到群)').hasMatch(input);
    final bool archiveToFileBox =
        RegExp(r'(归档|存网盘|保存到网盘|留档)').hasMatch(input);

    final String cleanedNote = tail
        .replaceAll(RegExp(r'[，,。；;\s]*(并|同时)?(发群|同步到群|通知群|发到群|分享到群|归档|存网盘|保存到网盘|留档)'), '')
        .replaceAll(RegExp(r'^[，,：:\s]+'), '')
        .trim();

    return MobileClientAction(
      actionId: nextId('ar_deviation'),
      type: 'ar.recordDeviation',
      label: '记录${severity == 'critical' ? '严重' : severity == 'warning' ? '预警' : ''}偏差',
      params: <String, Object?>{
        'severity': severity,
        if (deltaMm != null) 'deltaMm': deltaMm,
        'note': cleanedNote.isEmpty ? input : cleanedNote,
        'shareToChat': shareToChat,
        'archiveToFileBox': archiveToFileBox,
        if (context.arStationing != null) 'stationing': context.arStationing,
      },
    );
  }

  static bool _matchesCollectionHub(String input) {
    return input.contains('信息收集区') ||
        input.contains('收集区') ||
        input.contains('打开收集');
  }

  static bool _matchesSummarizeGroups(String input) {
    return input.contains('总结今日事项') ||
        input.contains('跨群汇总') ||
        input.contains('汇总群') ||
        input.contains('群聊总结') ||
        input.contains('今日事项');
  }

  static MobileClientAction? _parseFileBoxSearch(
    String input, {
    required String Function(String tag) nextId,
  }) {
    final RegExpMatch? match = RegExp(
      r'(?:搜|搜索|找|查找|查一下)\s*(?:网盘|文件盒|云盘)(?:里|中)?(?:的)?\s*([^，,。；;]+)',
    ).firstMatch(input);
    if (match == null) {
      return null;
    }
    final String query = (match.group(1) ?? '').trim();
    if (query.isEmpty) {
      return null;
    }
    return MobileClientAction(
      actionId: nextId('filebox_search'),
      type: 'filebox.search',
      label: '搜索网盘「$query」',
      params: <String, Object?>{'query': query},
    );
  }

  static final List<(RegExp, String, String)> _subsystemRoutes =
      <(RegExp, String, String)>[
    (RegExp(r'视频监控|看监控'), 'ext:fyravms:wall', '视频监控'),
    (RegExp(r'数字工地|三维孪生'), 'ext:cubesite:twin', '数字工地'),
    (RegExp(r'工程进度|进度计划|看进度'), 'ext:fyrachron:schedule', '工程进度'),
    (RegExp(r'质检工单|整改工单'), 'ext:fyraxcode:inspection', '质检工单'),
  ];

  static MobileClientAction? _parseNavigation(
    String input, {
    required String Function(String tag) nextId,
  }) {
    for (final (RegExp pattern, String id, String name) in _subsystemRoutes) {
      if (pattern.hasMatch(input)) {
        return MobileClientAction(
          actionId: nextId('nav_sub'),
          type: 'nav.openSubsystem',
          label: '打开$name',
          params: <String, Object?>{'subsystemId': id, 'name': name},
        );
      }
    }

    if (RegExp(
      r'(上传|导入)\s*(?:本地)?\s*(?:(?:GVA|gva|GLB|glb)\s*)?(文件|图纸|资料|模型)|(上传|导入)\s*(?:本地)?\s*(?:GVA|gva|GLB|glb)',
    ).hasMatch(input)) {
      final bool isModel = RegExp(r'模型|GVA|gva|GLB|glb').hasMatch(input);
      return MobileClientAction(
        actionId: nextId('nav_tab'),
        type: 'nav.switchTab',
        label: isModel ? '前往网盘导入模型' : '前往网盘上传文件',
        params: const <String, Object?>{
          'tab': 'filebox',
          'tabIndex': 1,
          'intent': 'import',
        },
      );
    }

    if (RegExp(r'(打开|去|切到|进入)\s*网盘').hasMatch(input)) {
      return MobileClientAction(
        actionId: nextId('nav_tab'),
        type: 'nav.switchTab',
        label: '切换到网盘',
        params: const <String, Object?>{'tab': 'filebox', 'tabIndex': 1},
      );
    }
    if (RegExp(r'(打开|去|切到|进入)\s*(协同|群聊|聊天)').hasMatch(input)) {
      return MobileClientAction(
        actionId: nextId('nav_tab'),
        type: 'nav.switchTab',
        label: '切换到协同群聊',
        params: const <String, Object?>{'tab': 'chat', 'tabIndex': 2},
      );
    }
    if (RegExp(r'(打开|回到|切到)\s*(工作台|首页)').hasMatch(input)) {
      return MobileClientAction(
        actionId: nextId('nav_tab'),
        type: 'nav.switchTab',
        label: '返回工作台',
        params: const <String, Object?>{'tab': 'workbench', 'tabIndex': 0},
      );
    }
    return null;
  }

  static MobileClientAction? _parseTheme(
    String input, {
    required String Function(String tag) nextId,
  }) {
    if (input.contains('深色模式') || input.contains('暗黑模式') || input.contains('夜间模式')) {
      return MobileClientAction(
        actionId: nextId('sys_theme'),
        type: 'system.toggleTheme',
        label: '切换深色模式',
        params: const <String, Object?>{'theme': 'dark'},
      );
    }
    if (input.contains('浅色模式') || input.contains('亮色模式') || input.contains('日间模式')) {
      return MobileClientAction(
        actionId: nextId('sys_theme'),
        type: 'system.toggleTheme',
        label: '切换浅色模式',
        params: const <String, Object?>{'theme': 'light'},
      );
    }
    if (input.contains('切换主题')) {
      return MobileClientAction(
        actionId: nextId('sys_theme'),
        type: 'system.toggleTheme',
        label: '切换外观主题',
        params: const <String, Object?>{'theme': 'toggle'},
      );
    }
    return null;
  }

  static bool _matchesNotifications(String input) {
    if (input.contains('通知群') ||
        input.contains('通知项目群') ||
        input.contains('整改通知') ||
        input.contains('发通知') ||
        input.contains('群发')) {
      return false;
    }
    return RegExp(r'(未读|提醒|通知|告警消息)').hasMatch(input) &&
        !input.contains('发消息');
  }

  static LocalIntentPlan _buildStatusBrief({
    required MobileScreenContext context,
    required CopilotPresetRole role,
    String? userQuery,
  }) {
    final String projectLabel =
        context.tenantName.isNotEmpty ? context.tenantName : '当前工程空间';
    final String arBrief = context.arSessionActive
        ? 'AR 核验进行中（${context.arVisualMode} · 透明度 ${(context.arOpacity * 100).round()}% · 偏差 ${context.arDeviationCount} 条${context.arStationing != null ? ' · 桩号 ${context.arStationing}' : ''}）'
        : 'AR 核验待命（已记录偏差 ${context.arDeviationCount} 条）';

    final String reply = '【${role.displayName} · $projectLabel】\n'
        '• $arBrief\n'
        '• 网盘资产 ${context.fileBoxEntryCount} 项（离线缓存 ${context.cachedOfflineCount} 项）\n'
        '• 未读协同 ${context.unreadChatCount} 条，提醒 ${context.unreadNotificationCount} 条，信息收集区 ${context.collectedInsightCount} 条';

    return LocalIntentPlan(
      replyText: reply,
      spokenSummary:
          '$projectLabel当前有${context.unreadChatCount}条未读协同、${context.arDeviationCount}条偏差记录。',
      actions: const <MobileClientAction>[],
      toolSteps: const <String>['汇总当前移动端态势上下文'],
      reasoning: userQuery == null
          ? '默认状态汇报（${role.displayName}）。'
          : '未匹配精确端侧工具，返回基于当前上下文的态势简报。',
    );
  }

  static double? _parseNumberToken(String raw) {
    final String s = raw.trim();
    if (s.isEmpty) {
      return null;
    }
    final double? arabic = double.tryParse(s);
    if (arabic != null) {
      return arabic;
    }
    if (s == '半') {
      return 0.5;
    }

    const Map<String, int> digits = <String, int>{
      '零': 0,
      '一': 1,
      '二': 2,
      '两': 2,
      '三': 3,
      '四': 4,
      '五': 5,
      '六': 6,
      '七': 7,
      '八': 8,
      '九': 9,
    };

    final List<String> decimalParts = s.split('点');
    final int? intPart = _parseChineseInt(decimalParts[0], digits);
    if (intPart == null) {
      return null;
    }
    if (decimalParts.length == 1) {
      return intPart.toDouble();
    }
    final String fracRaw = decimalParts[1];
    double frac = 0;
    double scale = 0.1;
    for (int i = 0; i < fracRaw.length; i++) {
      final int? d = digits[fracRaw[i]];
      if (d == null) {
        return null;
      }
      frac += d * scale;
      scale *= 0.1;
    }
    return intPart + frac;
  }

  static int? _parseChineseInt(String s, Map<String, int> digits) {
    if (s.isEmpty) {
      return 0;
    }
    int total = 0;
    int current = 0;
    bool seen = false;
    for (int i = 0; i < s.length; i++) {
      final String ch = s[i];
      if (digits.containsKey(ch)) {
        current = digits[ch]!;
        seen = true;
      } else if (ch == '十') {
        total += (current == 0 ? 1 : current) * 10;
        current = 0;
        seen = true;
      } else if (ch == '百') {
        total += (current == 0 ? 1 : current) * 100;
        current = 0;
        seen = true;
      } else {
        return null;
      }
    }
    return seen ? total + current : null;
  }

  static String _fmtNum(double value) {
    return value == value.roundToDouble()
        ? value.round().toString()
        : value.toStringAsFixed(1);
  }
}
