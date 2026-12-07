import 'package:flutter_test/flutter_test.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';

void main() {
  const LocalIntentRouter router = LocalIntentRouter();

  const MobileScreenContext arActiveCtx = MobileScreenContext(
    activeTab: 'ar',
    tenantName: '川藏铁路隧道标段',
    arSessionActive: true,
    arVisualMode: 'standard',
    arOpacity: 0.8,
    arStationing: 'K12+340',
    arDeviationCount: 2,
    fileBoxEntryCount: 18,
    cachedOfflineCount: 6,
    unreadChatCount: 4,
    unreadNotificationCount: 1,
    collectedInsightCount: 5,
  );

  const MobileScreenContext workbenchCtx = MobileScreenContext(
    activeTab: 'workbench',
    tenantName: '川藏铁路隧道标段',
    arSessionActive: false,
    arOpacity: 0.85,
  );

  group('LocalIntentRouter', () {
    test('splits single compound AR sentence into 3 ordered actions', () {
      final LocalIntentPlan plan = router.plan(
        '切透视模式，透明度 60%，把手电筒打开',
        context: arActiveCtx,
        role: CopilotPresetRole.chief,
      );

      expect(plan.actions.length, 3);
      expect(plan.actions[0].type, 'ar.setVisualMode');
      expect(plan.actions[0].params['mode'], 'xray');
      expect(plan.actions[1].type, 'ar.setOpacity');
      expect((plan.actions[1].params['opacity'] as double), closeTo(0.6, 0.001));
      expect(plan.actions[2].type, 'ar.toggleTorch');
      expect(plan.actions[2].params['enabled'], isTrue);
      expect(plan.actions.every((MobileClientAction a) => !a.requiresConfirmation), isTrue);
    });

    test('auto-prepends ar.openCamera when AR visual command runs outside AR', () {
      final LocalIntentPlan plan = router.plan(
        '切边棱模式，透明度百分之六十',
        context: workbenchCtx,
        role: CopilotPresetRole.quality,
      );

      expect(plan.actions.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.openCamera',
        'ar.setVisualMode',
        'ar.setOpacity',
      ]);
      expect(plan.actions[1].params['mode'], 'edge-check');
      expect((plan.actions[2].params['opacity'] as double), closeTo(0.6, 0.001));
    });

    test('parses 4-DoF nudges with Chinese & Arabic numerals and units', () {
      final LocalIntentPlan plan = router.plan(
        '向左两厘米，向上 15 毫米，顺时针五度',
        context: arActiveCtx,
        role: CopilotPresetRole.chief,
      );

      expect(plan.actions.single.type, 'ar.nudge');
      expect(plan.actions.single.params['dxMm'], closeTo(-20.0, 0.001));
      expect(plan.actions.single.params['dyMm'], closeTo(15.0, 0.001));
      expect(plan.actions.single.params['yawDeg'], closeTo(5.0, 0.001));
    });

    test('parses depth occlusion, AprilTag, micro-scan, and model open', () {
      final LocalIntentPlan plan = router.plan(
        '加载机电模型，关闭深度遮挡，执行标靶对位和微扫',
        context: workbenchCtx,
        role: CopilotPresetRole.chief,
      );

      expect(plan.actions.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.openModel',
        'ar.toggleDepthOcclusion',
        'ar.alignAprilTag',
        'ar.microScan',
      ]);
      expect(plan.actions[0].params['query'], '机电');
      expect(plan.actions[1].params['enabled'], isFalse);
    });

    test('parses voice deviation recording with severity, deltaMm, share & archive', () {
      final LocalIntentPlan plan = router.plan(
        '记录严重偏差 25 毫米，左拱腰超挖，发群归档',
        context: arActiveCtx,
        role: CopilotPresetRole.quality,
      );

      expect(plan.actions.single.type, 'ar.recordDeviation');
      final Map<String, Object?> p = plan.actions.single.params;
      expect(p['severity'], 'critical');
      expect(p['deltaMm'], closeTo(25.0, 0.001));
      expect(p['shareToChat'], isTrue);
      expect(p['archiveToFileBox'], isTrue);
      expect(p['stationing'], 'K12+340');
      expect((p['note'] as String), contains('左拱腰超挖'));
    });

    test('routes chat summary, collection hub, FileBox search, and navigation', () {
      final LocalIntentPlan chatPlan = router.plan(
        '总结今日事项并打开信息收集区',
        context: workbenchCtx,
        role: CopilotPresetRole.chief,
      );
      expect(
        chatPlan.actions.map((MobileClientAction a) => a.type).toSet(),
        containsAll(<String>['chat.openCollectionHub', 'chat.summarizeAllGroups']),
      );

      final LocalIntentPlan searchPlan = router.plan(
        '找网盘里的机电施工图纸',
        context: workbenchCtx,
        role: CopilotPresetRole.chief,
      );
      expect(searchPlan.actions.single.type, 'filebox.search');
      expect(searchPlan.actions.single.params['query'], '机电施工图纸');

      final LocalIntentPlan navPlan = router.plan(
        '打开视频监控，切换深色模式，看看未读提醒',
        context: workbenchCtx,
        role: CopilotPresetRole.safety,
      );
      expect(
        navPlan.actions.map((MobileClientAction a) => a.type).toList(),
        <String>['nav.openSubsystem', 'system.toggleTheme', 'portal.checkNotifications'],
      );
      expect(navPlan.actions[0].params['subsystemId'], 'ext:fyravms:wall');
      expect(navPlan.actions[1].params['theme'], 'dark');

      for (final String importPhrase in const <String>[
        '上传文件',
        '导入模型',
        '导入本地GVA模型',
      ]) {
        final LocalIntentPlan importPlan = router.plan(
          importPhrase,
          context: workbenchCtx,
          role: CopilotPresetRole.chief,
        );
        expect(importPlan.actions, hasLength(1));
        expect(importPlan.actions.single.type, 'nav.switchTab');
        expect(importPlan.actions.single.params['tab'], 'filebox');
        expect(importPlan.actions.single.params['tabIndex'], 1);
        expect(importPlan.actions.single.params['intent'], 'import');
      }
    });

    test('enforces requiresConfirmation=true on rectification orders and broadcasts', () {
      final LocalIntentPlan orderPlan = router.plan(
        '派发整改单到质量群：K12+340 拱腰超挖立即复测',
        context: arActiveCtx,
        role: CopilotPresetRole.quality,
      );

      expect(orderPlan.actions.single.type, 'chat.sendMessage');
      expect(orderPlan.actions.single.requiresConfirmation, isTrue);
      expect(orderPlan.actions.single.confirmationSummary, isNotEmpty);

      final LocalIntentPlan broadcastPlan = router.plan(
        '给安全群发消息提醒今日雨天防滑',
        context: workbenchCtx,
        role: CopilotPresetRole.safety,
      );
      expect(broadcastPlan.actions.single.type, 'chat.sendMessage');
      expect(broadcastPlan.actions.single.requiresConfirmation, isTrue);
      expect(broadcastPlan.actions.single.params['targetGroup'], '安全群');
    });

    test('parses ar.setCameraPassthrough and ar.fitModel cleanly without false visual-mode matches', () {
      for (final String offPhrase in const <String>[
        '切换纯三维',
        '进入3D漫游',
        '关摄像头看模型',
      ]) {
        final LocalIntentPlan plan = router.plan(
          offPhrase,
          context: arActiveCtx,
          role: CopilotPresetRole.chief,
        );
        expect(
          plan.actions.map((MobileClientAction a) => a.type).toList(),
          <String>['ar.setCameraPassthrough'],
          reason: 'Phrase "$offPhrase" should map cleanly to ar.setCameraPassthrough',
        );
        expect(plan.actions.single.params['enabled'], isFalse);
      }

      for (final String onPhrase in const <String>[
        '开启实景',
        '开启AR透视背景',
        '开摄像头',
      ]) {
        final LocalIntentPlan plan = router.plan(
          onPhrase,
          context: arActiveCtx,
          role: CopilotPresetRole.chief,
        );
        expect(
          plan.actions.map((MobileClientAction a) => a.type).toList(),
          <String>['ar.setCameraPassthrough'],
          reason: 'Phrase "$onPhrase" should map cleanly to ar.setCameraPassthrough',
        );
        expect(plan.actions.single.params['enabled'], isTrue);
      }

      for (final String fitPhrase in const <String>[
        '居中模型',
        '重置视角',
        '适配模型',
      ]) {
        final LocalIntentPlan plan = router.plan(
          fitPhrase,
          context: arActiveCtx,
          role: CopilotPresetRole.chief,
        );
        expect(
          plan.actions.map((MobileClientAction a) => a.type).toList(),
          <String>['ar.fitModel'],
          reason: 'Phrase "$fitPhrase" should map cleanly to ar.fitModel',
        );
      }
    });

    test('returns contextual status brief when no action matches', () {
      final LocalIntentPlan brief = router.plan(
        '汇报一下当前现场情况',
        context: arActiveCtx,
        role: CopilotPresetRole.schedule,
      );

      expect(brief.actions, isEmpty);
      expect(brief.replyText, contains('川藏铁路隧道标段'));
      expect(brief.replyText, contains('K12+340'));
      expect(brief.replyText, contains('进度计划助理'));
    });
  });
}
