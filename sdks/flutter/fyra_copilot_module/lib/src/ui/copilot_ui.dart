import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';

import '../copilot_controller.dart';
import '../copilot_models.dart';

const Color _kBrandStart = Color(0xFF4F46E5);
const Color _kBrandEnd = Color(0xFF0EA5E9);
const Color _kSuccessGreen = Color(0xFF10B981);
const Color _kWarningAmber = Color(0xFFF59E0B);

/// User choice returned by [showCopilotSessionDeleteDialog].
enum CopilotSessionDeleteAction {
  cancel,
  archive,
  permanentDelete,
}

/// Shows the canonical Archive vs Permanent Delete confirmation dialog so mobile
/// sessions are never silently destroyed on an accidental delete tap.
Future<CopilotSessionDeleteAction> showCopilotSessionDeleteDialog(
  BuildContext context, {
  String sessionTitle = '当前会话',
}) async {
  final CopilotSessionDeleteAction? result =
      await showDialog<CopilotSessionDeleteAction>(
    context: context,
    builder: (BuildContext dialogContext) {
      return AlertDialog(
        key: const Key('copilot_session_delete_dialog'),
        title: const Text('归档还是彻底删除会话？'),
        content: Text(
          '「$sessionTitle」归档后仍可在已归档列表中随时恢复；彻底删除将永久清除该会话记录且不可恢复。',
        ),
        actions: <Widget>[
          TextButton(
            key: const Key('copilot_delete_cancel_btn'),
            onPressed: () => Navigator.of(dialogContext)
                .pop(CopilotSessionDeleteAction.cancel),
            child: const Text('取消'),
          ),
          FilledButton.tonal(
            key: const Key('copilot_delete_archive_btn'),
            onPressed: () => Navigator.of(dialogContext)
                .pop(CopilotSessionDeleteAction.archive),
            child: const Text('归档会话'),
          ),
          FilledButton(
            key: const Key('copilot_delete_permanent_btn'),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFDC2626),
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(dialogContext)
                .pop(CopilotSessionDeleteAction.permanentDelete),
            child: const Text('彻底删除'),
          ),
        ],
      );
    },
  );
  return result ?? CopilotSessionDeleteAction.cancel;
}

/// Compact gradient floating AI trigger button for global FyraX-Mobile pages.
class CopilotVoiceFab extends StatelessWidget {
  const CopilotVoiceFab({
    super.key = const Key('copilot_voice_fab'),
    required this.controller,
    required this.onPressed,
    this.onLongPress,
  });

  final CopilotController controller;
  final VoidCallback onPressed;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (BuildContext context, _) {
        final bool listening = controller.isListening;
        final bool hasPending = controller.latestPendingApproval != null;
        return Material(
          color: Colors.transparent,
          elevation: listening ? 8 : 5,
          shadowColor: _kBrandStart.withAlpha(110),
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onPressed,
            onLongPress: onLongPress,
            child: Ink(
              width: 54,
              height: 54,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: listening
                      ? const <Color>[Color(0xFFEF4444), Color(0xFFF97316)]
                      : const <Color>[_kBrandStart, _kBrandEnd],
                ),
              ),
              child: Stack(
                alignment: Alignment.center,
                children: <Widget>[
                  Icon(
                    listening
                        ? Icons.graphic_eq_rounded
                        : Icons.auto_awesome_rounded,
                    color: Colors.white,
                    size: 24,
                  ),
                  if (hasPending)
                    Positioned(
                      top: 9,
                      right: 9,
                      child: Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          color: _kWarningAmber,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 1.5),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Ultra-light frosted voice strip overlaid inside full-screen AR verification
/// views without obscuring camera sightlines.
class ArVoiceQuickBar extends StatelessWidget {
  const ArVoiceQuickBar({
    super.key = const Key('ar_voice_quick_bar'),
    required this.controller,
    this.onOpenSheet,
  });

  final CopilotController controller;
  final VoidCallback? onOpenSheet;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (BuildContext context, _) {
        final ({String messageId, MobileClientAction action})? pending =
            controller.latestPendingApproval;
        final String statusText = _resolveStatusText();

        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (pending != null) ...<Widget>[
              _PendingApprovalCard(
                action: pending.action,
                darkOverlay: true,
                onApprove: () => unawaited(
                  controller.approvePendingAction(
                    pending.messageId,
                    pending.action.actionId,
                  ),
                ),
                onReject: () => unawaited(
                  controller.rejectPendingAction(
                    pending.messageId,
                    pending.action.actionId,
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
            ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 14, sigmaY: 14),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xCC0F172A),
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(
                      color: controller.isListening
                          ? const Color(0xFF38BDF8)
                          : Colors.white.withAlpha(38),
                    ),
                  ),
                  child: Row(
                    children: <Widget>[
                      _CompactMicButton(
                        isListening: controller.isListening,
                        darkOverlay: true,
                        onTap: () => unawaited(controller.toggleVoiceListening()),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          statusText,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      _ArQuickChip(
                        label: 'X-Ray',
                        onTap: () => unawaited(
                          controller.submitPrompt('切换 X-Ray 透视模式'),
                        ),
                      ),
                      const SizedBox(width: 4),
                      _ArQuickChip(
                        label: '开灯',
                        onTap: () => unawaited(
                          controller.submitPrompt('打开手电筒'),
                        ),
                      ),
                      const SizedBox(width: 4),
                      _ArQuickChip(
                        label: '记偏差',
                        onTap: () => unawaited(
                          controller.submitPrompt('记录偏差'),
                        ),
                      ),
                      if (onOpenSheet != null) ...<Widget>[
                        const SizedBox(width: 4),
                        InkWell(
                          onTap: onOpenSheet,
                          borderRadius: BorderRadius.circular(14),
                          child: const Padding(
                            padding: EdgeInsets.all(4),
                            child: Icon(
                              Icons.open_in_full_rounded,
                              color: Colors.white70,
                              size: 16,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  String _resolveStatusText() {
    if (controller.liveTranscript.isNotEmpty) {
      return controller.liveTranscript;
    }
    if (controller.isListening) {
      return '聆听中…';
    }
    if (controller.voiceError != null) {
      return controller.voiceError!;
    }
    final CopilotTurnMessage? last = controller.latestMessage;
    if (last != null && !last.isUser && last.text.isNotEmpty) {
      return last.spokenSummary ?? last.text;
    }
    return '语音 · ${controller.activeRole.shortLabel}';
  }
}

/// Minimal modern AI copilot bottom sheet with 5 preset roles, TTS mute toggle,
/// timeline with execution checkmarks, 1-tap approval cards, and voice composer.
class CopilotSheet extends StatefulWidget {
  const CopilotSheet({
    super.key = const Key('copilot_sheet'),
    required this.controller,
  });

  final CopilotController controller;

  static Future<void> show(
    BuildContext context, {
    required CopilotController controller,
  }) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (BuildContext sheetContext) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.viewInsetsOf(sheetContext).bottom,
          ),
          child: CopilotSheet(controller: controller),
        );
      },
    );
  }

  @override
  State<CopilotSheet> createState() => _CopilotSheetState();
}

class _CopilotSheetState extends State<CopilotSheet> {
  final TextEditingController _inputController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  static const List<(String, String)> _quickPrompts = <(String, String)>[
    ('纯 3D 模式', '切换纯 3D 模式'),
    ('切透视+60%', '切透视模式，透明度 60%'),
    ('总结今日事项', '总结今日事项'),
    ('打开网盘', '打开网盘'),
  ];

  @override
  void dispose() {
    _inputController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _handleSend([String? presetText]) {
    final String text = (presetText ?? _inputController.text).trim();
    if (text.isEmpty) {
      return;
    }
    if (presetText == null) {
      _inputController.clear();
    }
    unawaited(widget.controller.submitPrompt(text));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        unawaited(
          _scrollController.animateTo(
            _scrollController.position.maxScrollExtent + 120,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOut,
          ),
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final ThemeData theme = Theme.of(context);
    final ColorScheme scheme = theme.colorScheme;
    final double maxHeight = MediaQuery.sizeOf(context).height * 0.78;

    return ListenableBuilder(
      listenable: widget.controller,
      builder: (BuildContext context, _) {
        final CopilotController ctrl = widget.controller;
        return Container(
          constraints: BoxConstraints(maxHeight: maxHeight, minHeight: 360),
          decoration: BoxDecoration(
            color: scheme.surface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const SizedBox(height: 8),
              Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: scheme.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              _buildHeader(context, ctrl),
              _buildRoleBar(context, ctrl),
              const Divider(height: 1),
              Expanded(child: _buildTimeline(context, ctrl)),
              if (ctrl.liveTranscript.isNotEmpty || ctrl.voiceError != null)
                _buildVoiceStatusBanner(context, ctrl),
              if (ctrl.pendingAttachments.isNotEmpty)
                _buildAttachmentStrip(context, ctrl),
              if (ctrl.messages.isNotEmpty) _buildQuickChips(context),
              _buildComposer(context, ctrl),
            ],
          ),
        );
      },
    );
  }

  Widget _buildHeader(BuildContext context, CopilotController ctrl) {
    final ThemeData theme = Theme.of(context);
    final Color badgeColor = switch (ctrl.activeEngineSource) {
      CopilotExecutionSource.harnessServer => _kBrandEnd,
      CopilotExecutionSource.directLlm => _kBrandStart,
      CopilotExecutionSource.localInstant => _kSuccessGreen,
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 8, 4),
      child: Row(
        children: <Widget>[
          const Icon(Icons.auto_awesome_rounded, color: _kBrandStart, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Row(
              children: <Widget>[
                Flexible(
                  child: Text(
                    ctrl.activeRole.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  key: const Key('copilot_engine_badge'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: badgeColor.withAlpha(28),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: badgeColor.withAlpha(72)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: badgeColor,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        ctrl.activeEngineBadgeLabel,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: badgeColor,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (ctrl.availableModels.isNotEmpty)
            PopupMenuButton<String>(
              key: const Key('copilot_model_selector'),
              tooltip: '切换 AI 模型',
              initialValue: ctrl.selectedModel,
              onSelected: ctrl.selectModel,
              itemBuilder: (BuildContext context) => ctrl.availableModels
                  .map(
                    (HarnessModelOption m) => PopupMenuItem<String>(
                      value: m.model.isNotEmpty ? m.model : m.id,
                      child: Text(
                        m.label.isNotEmpty ? m.label : m.model,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  )
                  .toList(growable: false),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: _kBrandStart.withAlpha(18),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: _kBrandStart.withAlpha(54)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      ctrl.selectedModel ?? ctrl.availableModels.first.model,
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: _kBrandStart,
                      ),
                    ),
                    const Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: 14,
                      color: _kBrandStart,
                    ),
                  ],
                ),
              ),
            ),
          IconButton(
            tooltip: ctrl.ttsEnabled ? '关闭语音播报' : '开启语音播报',
            onPressed: () => ctrl.setTtsEnabled(!ctrl.ttsEnabled),
            icon: Icon(
              ctrl.ttsEnabled
                  ? Icons.volume_up_rounded
                  : Icons.volume_off_rounded,
              size: 20,
            ),
          ),
          if (ctrl.messages.isNotEmpty)
            IconButton(
              key: const Key('copilot_delete_session_btn'),
              tooltip: '归档或删除会话',
              onPressed: () => unawaited(_confirmClearOrArchive(context, ctrl)),
              icon: const Icon(Icons.delete_outline_rounded, size: 20),
            ),
        ],
      ),
    );
  }

  Future<void> _confirmClearOrArchive(
    BuildContext context,
    CopilotController ctrl,
  ) async {
    final CopilotSessionDeleteAction choice =
        await showCopilotSessionDeleteDialog(
      context,
      sessionTitle: ctrl.activeRole.displayName,
    );
    if (choice == CopilotSessionDeleteAction.archive) {
      final String sid = ctrl.sessionId ?? 'local_${DateTime.now().millisecondsSinceEpoch}';
      await ctrl.archiveSession(sid);
      ctrl.clearMessages();
    } else if (choice == CopilotSessionDeleteAction.permanentDelete) {
      final String? sid = ctrl.sessionId;
      if (sid != null && sid.isNotEmpty) {
        await ctrl.deleteSessionPermanently(sid);
      } else {
        ctrl.clearMessages();
      }
    }
  }

  Widget _buildAttachmentStrip(BuildContext context, CopilotController ctrl) {
    return SizedBox(
      height: 36,
      child: ListView.separated(
        key: const Key('copilot_attachment_strip'),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
        scrollDirection: Axis.horizontal,
        itemCount: ctrl.pendingAttachments.length,
        separatorBuilder: (_, __) => const SizedBox(width: 6),
        itemBuilder: (BuildContext context, int index) {
          final CopilotAttachment att = ctrl.pendingAttachments[index];
          return InputChip(
            avatar: Icon(
              att.isImage ? Icons.photo_camera_outlined : Icons.description_outlined,
              size: 15,
            ),
            label: Text(
              att.sanitizedName,
              style: const TextStyle(fontSize: 11.5),
            ),
            visualDensity: VisualDensity.compact,
            onDeleted: () => ctrl.removeAttachmentAt(index),
          );
        },
      ),
    );
  }

  Widget _buildRoleBar(BuildContext context, CopilotController ctrl) {
    final ColorScheme scheme = Theme.of(context).colorScheme;
    return SizedBox(
      height: 42,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        scrollDirection: Axis.horizontal,
        itemCount: CopilotPresetRole.values.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (BuildContext context, int index) {
          final CopilotPresetRole role = CopilotPresetRole.values[index];
          final bool selected = ctrl.activeRole == role;
          return ChoiceChip(
            label: Text(role.shortLabel),
            selected: selected,
            showCheckmark: false,
            visualDensity: VisualDensity.compact,
            selectedColor: _kBrandStart.withAlpha(34),
            labelStyle: TextStyle(
              fontSize: 12.5,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              color: selected ? _kBrandStart : scheme.onSurfaceVariant,
            ),
            onSelected: (_) => ctrl.setRole(role),
          );
        },
      ),
    );
  }

  Widget _buildTimeline(BuildContext context, CopilotController ctrl) {
    if (ctrl.messages.isEmpty) {
      final ColorScheme scheme = Theme.of(context).colorScheme;
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: _kBrandStart.withAlpha(24),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: _kBrandStart.withAlpha(64)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    const Icon(
                      Icons.auto_awesome_rounded,
                      size: 15,
                      color: _kBrandStart,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      ctrl.activeRole.displayName,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: scheme.onSurface,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.center,
                children: _quickPrompts
                    .map<Widget>(
                      ((String, String) entry) => ActionChip(
                        label: Text(
                          entry.$1,
                          style: const TextStyle(fontSize: 12.5),
                        ),
                        visualDensity: VisualDensity.compact,
                        onPressed: () => _handleSend(entry.$2),
                      ),
                    )
                    .toList(growable: false),
              ),
            ],
          ),
        ),
      );
    }

    return ListView.separated(
      controller: _scrollController,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      itemCount: ctrl.messages.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (BuildContext context, int index) {
        return _MessageBubble(
          message: ctrl.messages[index],
          onApprove: (String actionId) => unawaited(
            ctrl.approvePendingAction(ctrl.messages[index].id, actionId),
          ),
          onReject: (String actionId) => unawaited(
            ctrl.rejectPendingAction(ctrl.messages[index].id, actionId),
          ),
        );
      },
    );
  }

  Widget _buildVoiceStatusBanner(BuildContext context, CopilotController ctrl) {
    final bool isErr = ctrl.voiceError != null && ctrl.liveTranscript.isEmpty;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      color: (isErr ? const Color(0xFFEF4444) : _kBrandEnd).withAlpha(22),
      child: Text(
        isErr ? ctrl.voiceError! : ctrl.liveTranscript,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 12,
          color: isErr ? const Color(0xFFDC2626) : _kBrandStart,
        ),
      ),
    );
  }

  Widget _buildQuickChips(BuildContext context) {
    return SizedBox(
      height: 38,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        scrollDirection: Axis.horizontal,
        itemCount: _quickPrompts.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (BuildContext context, int index) {
          final (String label, String prompt) = _quickPrompts[index];
          return ActionChip(
            label: Text(label, style: const TextStyle(fontSize: 12)),
            visualDensity: VisualDensity.compact,
            onPressed: () => _handleSend(prompt),
          );
        },
      ),
    );
  }

  Widget _buildComposer(BuildContext context, CopilotController ctrl) {
    final ColorScheme scheme = Theme.of(context).colorScheme;
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
        child: Row(
          children: <Widget>[
            _CompactMicButton(
              isListening: ctrl.isListening,
              onTap: () => unawaited(ctrl.toggleVoiceListening()),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: TextField(
                controller: _inputController,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _handleSend(),
                decoration: InputDecoration(
                  hintText: '输入指令…',
                  isDense: true,
                  filled: true,
                  fillColor: scheme.surfaceContainerHighest.withAlpha(140),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(20),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 6),
            IconButton.filled(
              tooltip: '发送指令',
              onPressed: ctrl.isBusy ? null : () => _handleSend(),
              style: IconButton.styleFrom(backgroundColor: _kBrandStart),
              icon: ctrl.isBusy
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.arrow_upward_rounded, color: Colors.white),
            ),
          ],
        ),
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.onApprove,
    required this.onReject,
  });

  final CopilotTurnMessage message;
  final void Function(String actionId) onApprove;
  final void Function(String actionId) onReject;

  @override
  Widget build(BuildContext context) {
    final ColorScheme scheme = Theme.of(context).colorScheme;
    if (message.isUser) {
      return Align(
        alignment: Alignment.centerRight,
        child: Container(
          constraints: const BoxConstraints(maxWidth: 280),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: const BoxDecoration(
            gradient: LinearGradient(colors: <Color>[_kBrandStart, _kBrandEnd]),
            borderRadius: BorderRadius.only(
              topLeft: Radius.circular(16),
              topRight: Radius.circular(16),
              bottomLeft: Radius.circular(16),
              bottomRight: Radius.circular(4),
            ),
          ),
          child: Text(
            message.text,
            style: const TextStyle(color: Colors.white, fontSize: 13.5),
          ),
        ),
      );
    }

    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 320),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerLow,
          borderRadius: const BorderRadius.only(
            topLeft: Radius.circular(16),
            topRight: Radius.circular(16),
            bottomLeft: Radius.circular(4),
            bottomRight: Radius.circular(16),
          ),
          border: Border.all(color: scheme.outlineVariant.withAlpha(120)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  switch (message.source) {
                    CopilotExecutionSource.harnessServer => 'FyraHarness 云端',
                    CopilotExecutionSource.directLlm => '实时 LLM',
                    CopilotExecutionSource.localInstant => '离线本地',
                  },
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: scheme.primary,
                  ),
                ),
                if (message.isStreaming) ...<Widget>[
                  const SizedBox(width: 6),
                  const SizedBox(
                    width: 10,
                    height: 10,
                    child: CircularProgressIndicator(strokeWidth: 1.6),
                  ),
                ],
              ],
            ),
            if (message.text.isNotEmpty) ...<Widget>[
              const SizedBox(height: 6),
              Text(
                message.text,
                style: TextStyle(
                  fontSize: 13.5,
                  height: 1.45,
                  color: scheme.onSurface,
                ),
              ),
            ],
            if (message.executionResults.isNotEmpty) ...<Widget>[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: message.executionResults
                    .map<Widget>(_buildResultChip)
                    .toList(growable: false),
              ),
            ],
            for (final MobileClientAction pending in message.pendingActions) ...<Widget>[
              const SizedBox(height: 8),
              _PendingApprovalCard(
                action: pending,
                onApprove: () => onApprove(pending.actionId),
                onReject: () => onReject(pending.actionId),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildResultChip(ActionExecutionResult result) {
    final Color tint = result.ok ? _kSuccessGreen : _kWarningAmber;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: tint.withAlpha(24),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            result.ok ? Icons.check_circle_rounded : Icons.cancel_rounded,
            size: 14,
            color: tint,
          ),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              result.summary,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: tint,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PendingApprovalCard extends StatelessWidget {
  const _PendingApprovalCard({
    required this.action,
    required this.onApprove,
    required this.onReject,
    this.darkOverlay = false,
  });

  final MobileClientAction action;
  final VoidCallback onApprove;
  final VoidCallback onReject;
  final bool darkOverlay;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: darkOverlay
            ? const Color(0xE61E293B)
            : _kWarningAmber.withAlpha(22),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _kWarningAmber.withAlpha(140)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Icon(
                Icons.verified_user_rounded,
                size: 16,
                color: _kWarningAmber,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  action.label,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: darkOverlay ? Colors.white : null,
                  ),
                ),
              ),
            ],
          ),
          if (action.confirmationSummary != null &&
              action.confirmationSummary!.isNotEmpty) ...<Widget>[
            const SizedBox(height: 4),
            Text(
              action.confirmationSummary!,
              style: TextStyle(
                fontSize: 11.5,
                color: darkOverlay ? Colors.white70 : null,
              ),
            ),
          ],
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: <Widget>[
              TextButton(
                onPressed: onReject,
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  foregroundColor: darkOverlay ? Colors.white70 : null,
                ),
                child: const Text('取消'),
              ),
              const SizedBox(width: 6),
              FilledButton(
                onPressed: onApprove,
                style: FilledButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  backgroundColor: _kSuccessGreen,
                  foregroundColor: Colors.white,
                ),
                child: const Text('确认执行'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CompactMicButton extends StatelessWidget {
  const _CompactMicButton({
    required this.isListening,
    required this.onTap,
    this.darkOverlay = false,
  });

  final bool isListening;
  final VoidCallback onTap;
  final bool darkOverlay;

  @override
  Widget build(BuildContext context) {
    final Color bg = isListening
        ? const Color(0xFFEF4444)
        : (darkOverlay ? Colors.white.withAlpha(34) : _kBrandStart.withAlpha(32));
    final Color fg = isListening
        ? Colors.white
        : (darkOverlay ? Colors.white : _kBrandStart);
    return InkWell(
      onTap: onTap,
      customBorder: const CircleBorder(),
      child: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(shape: BoxShape.circle, color: bg),
        child: Icon(
          isListening ? Icons.stop_rounded : Icons.mic_rounded,
          size: 19,
          color: fg,
        ),
      ),
    );
  }
}

class _ArQuickChip extends StatelessWidget {
  const _ArQuickChip({
    required this.label,
    required this.onTap,
  });

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: Colors.white.withAlpha(24),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(
          label,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}
