import 'dart:async';

import 'package:flutter/foundation.dart';

import 'copilot_models.dart';
import 'harness_server_client.dart';
import 'local_intent_router.dart';
import 'openai_compatible_client.dart';

/// Platform-agnostic native speech recognition & TTS adapter bridged by the host shell.
abstract interface class CopilotVoiceAdapter {
  Future<void> startListening();
  Future<void> stopListening();
  Future<void> speak(String text);
  Future<void> stopSpeaking();
}

/// Supplies the live [MobileScreenContext] snapshot right before each turn.
typedef MobileContextProvider = MobileScreenContext Function();

/// Executes a single [MobileClientAction] on the live host application state.
typedef MobileActionExecutor = Future<ActionExecutionResult> Function(
  MobileClientAction action,
);

/// Optional hook invoked after each completed turn so the host app can mirror
/// copilot activity into FyraChat assistant rooms or audit trails.
typedef CopilotChatSyncCallback = FutureOr<void> Function(
  CopilotTurnMessage userMessage,
  CopilotTurnMessage assistantMessage,
);

/// Reactive state controller orchestrating FyraHarness Server Mode SSE turns,
/// direct OpenAI/DeepSeek-compatible LLM function calling, offline
/// [LocalIntentRouter] fallback, human-in-the-loop approvals, and voice I/O.
class CopilotController extends ChangeNotifier {
  CopilotController({
    required MobileContextProvider contextProvider,
    required MobileActionExecutor actionExecutor,
    HarnessServerClient? harnessClient,
    OpenAiCompatibleClient? directLlmClient,
    LocalIntentRouter localRouter = const LocalIntentRouter(),
    CopilotVoiceAdapter? voiceAdapter,
    CopilotChatSyncCallback? onSyncTurnToChat,
    String? harnessBaseUrl,
    DirectLlmConfig? directLlmConfig,
    Future<String> Function()? getAccessToken,
    bool preferCloudHarness = true,
    bool ttsEnabled = true,
    CopilotPresetRole initialRole = CopilotPresetRole.chief,
    String? initialSessionId,
  })  : _contextProvider = contextProvider,
        _actionExecutor = actionExecutor,
        _harnessClient = harnessClient ?? HarnessServerClient(),
        _ownsHarnessClient = harnessClient == null,
        _directLlmClient = directLlmClient ?? OpenAiCompatibleClient(),
        _ownsDirectLlmClient = directLlmClient == null,
        _localRouter = localRouter,
        _voiceAdapter = voiceAdapter,
        _onSyncTurnToChat = onSyncTurnToChat,
        _harnessBaseUrl = _normalizeBaseUrl(harnessBaseUrl),
        _directLlmConfig = directLlmConfig,
        _getAccessToken = getAccessToken,
        _preferCloudHarness = preferCloudHarness,
        _ttsEnabled = ttsEnabled,
        _activeRole = initialRole,
        _sessionId = initialSessionId;

  final MobileContextProvider _contextProvider;
  final MobileActionExecutor _actionExecutor;
  final HarnessServerClient _harnessClient;
  final bool _ownsHarnessClient;
  final OpenAiCompatibleClient _directLlmClient;
  final bool _ownsDirectLlmClient;
  final LocalIntentRouter _localRouter;
  final CopilotVoiceAdapter? _voiceAdapter;
  final CopilotChatSyncCallback? _onSyncTurnToChat;

  final List<CopilotTurnMessage> _messages = <CopilotTurnMessage>[];
  final List<HarnessSessionSummary> _sessions = <HarnessSessionSummary>[];
  final List<HarnessModelOption> _availableModels = <HarnessModelOption>[];
  final List<CopilotAttachment> _pendingAttachments = <CopilotAttachment>[];
  String? _selectedModel;
  Map<String, Object?>? _workspaceContext;
  Map<String, Object?>? _scopeContext;
  CopilotPresetRole _activeRole;
  bool _isListening = false;
  double _soundLevel = 0.0;
  String _liveTranscript = '';
  String? _voiceError;
  bool _isBusy = false;
  bool _ttsEnabled;
  bool _preferCloudHarness;
  String? _harnessBaseUrl;
  DirectLlmConfig? _directLlmConfig;
  Future<String> Function()? _getAccessToken;
  String? _sessionId;
  int _messageSeq = 0;
  bool _disposed = false;

  List<CopilotTurnMessage> get messages =>
      List<CopilotTurnMessage>.unmodifiable(_messages);

  List<HarnessSessionSummary> get sessions =>
      List<HarnessSessionSummary>.unmodifiable(_sessions);

  List<HarnessSessionSummary> get activeSessions =>
      List<HarnessSessionSummary>.unmodifiable(
        _sessions.where((HarnessSessionSummary s) => !s.archived),
      );

  List<HarnessSessionSummary> get archivedSessions =>
      List<HarnessSessionSummary>.unmodifiable(
        _sessions.where((HarnessSessionSummary s) => s.archived),
      );

  List<HarnessModelOption> get availableModels =>
      List<HarnessModelOption>.unmodifiable(_availableModels);

  String? get selectedModel => _selectedModel;

  List<CopilotAttachment> get pendingAttachments =>
      List<CopilotAttachment>.unmodifiable(_pendingAttachments);

  Map<String, Object?>? get workspaceContext => _workspaceContext == null
      ? null
      : Map<String, Object?>.unmodifiable(_workspaceContext!);

  Map<String, Object?>? get scopeContext => _scopeContext == null
      ? null
      : Map<String, Object?>.unmodifiable(_scopeContext!);

  /// Validates and stages a multimodal photo/document attachment for the next turn.
  CopilotAttachmentValidationResult addAttachment(CopilotAttachment attachment) {
    final CopilotAttachmentValidationResult verdict = attachment.validate();
    if (!verdict.ok) {
      return verdict;
    }
    _pendingAttachments.add(attachment);
    _safeNotify();
    return verdict;
  }

  void removeAttachmentAt(int index) {
    if (index < 0 || index >= _pendingAttachments.length) {
      return;
    }
    _pendingAttachments.removeAt(index);
    _safeNotify();
  }

  void clearAttachments() {
    if (_pendingAttachments.isEmpty) {
      return;
    }
    _pendingAttachments.clear();
    _safeNotify();
  }

  void selectModel(String? model) {
    final String? normalized =
        (model == null || model.trim().isEmpty) ? null : model.trim();
    if (_selectedModel == normalized) {
      return;
    }
    _selectedModel = normalized;
    _safeNotify();
  }

  void setWorkspaceContext(Map<String, Object?>? context) {
    _workspaceContext =
        context == null ? null : Map<String, Object?>.from(context);
    _safeNotify();
  }

  void setScopeContext(Map<String, Object?>? context) {
    _scopeContext = context == null ? null : Map<String, Object?>.from(context);
    _safeNotify();
  }

  Future<List<HarnessSessionSummary>> refreshSessions({
    bool includeArchived = true,
  }) async {
    if (_harnessBaseUrl == null) {
      return sessions;
    }
    final String token = await _readAccessToken();
    final List<HarnessSessionSummary> loaded =
        await _harnessClient.listSessions(
      baseUrl: _harnessBaseUrl!,
      accessToken: token,
      includeArchived: includeArchived,
    );
    _sessions
      ..clear()
      ..addAll(loaded);
    _safeNotify();
    return sessions;
  }

  Future<List<HarnessModelOption>> refreshModels() async {
    if (_harnessBaseUrl == null) {
      return availableModels;
    }
    final String token = await _readAccessToken();
    final List<HarnessModelOption> loaded = await _harnessClient.listModels(
      baseUrl: _harnessBaseUrl!,
      accessToken: token,
    );
    _availableModels
      ..clear()
      ..addAll(loaded);
    if (_selectedModel == null && _availableModels.isNotEmpty) {
      final HarnessModelOption def = _availableModels.firstWhere(
        (HarnessModelOption m) => m.isDefault,
        orElse: () => _availableModels.first,
      );
      _selectedModel = def.model.isNotEmpty ? def.model : def.id;
    }
    _safeNotify();
    return availableModels;
  }

  Future<bool> archiveSession(String sessionId) async {
    final String id = sessionId.trim();
    if (id.isEmpty) {
      return false;
    }
    bool ok = true;
    if (_harnessBaseUrl != null) {
      final String token = await _readAccessToken();
      final HarnessSessionSummary? updated =
          await _harnessClient.archiveSession(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        sessionId: id,
        archived: true,
      );
      ok = updated != null;
    }
    final int idx =
        _sessions.indexWhere((HarnessSessionSummary s) => s.sessionId == id);
    if (idx != -1) {
      _sessions[idx] = _sessions[idx].copyWith(archived: true);
    } else {
      _sessions.add(
        HarnessSessionSummary(sessionId: id, title: '已归档会话', archived: true),
      );
    }
    if (_sessionId == id) {
      _messages.clear();
      _sessionId = null;
    }
    _safeNotify();
    return ok;
  }

  Future<bool> restoreSession(String sessionId) async {
    final String id = sessionId.trim();
    if (id.isEmpty) {
      return false;
    }
    bool ok = true;
    if (_harnessBaseUrl != null) {
      final String token = await _readAccessToken();
      final HarnessSessionSummary? updated =
          await _harnessClient.archiveSession(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        sessionId: id,
        archived: false,
      );
      ok = updated != null;
    }
    final int idx =
        _sessions.indexWhere((HarnessSessionSummary s) => s.sessionId == id);
    if (idx != -1) {
      _sessions[idx] = _sessions[idx].copyWith(archived: false);
    }
    _safeNotify();
    return ok;
  }

  Future<bool> deleteSessionPermanently(String sessionId) async {
    final String id = sessionId.trim();
    if (id.isEmpty) {
      return false;
    }
    bool ok = true;
    if (_harnessBaseUrl != null) {
      final String token = await _readAccessToken();
      ok = await _harnessClient.deleteSession(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        sessionId: id,
      );
    }
    _sessions.removeWhere((HarnessSessionSummary s) => s.sessionId == id);
    if (_sessionId == id) {
      _messages.clear();
      _sessionId = null;
    }
    _safeNotify();
    return ok;
  }

  CopilotPresetRole get activeRole => _activeRole;
  bool get isListening => _isListening;
  double get soundLevel => _soundLevel;
  String get liveTranscript => _liveTranscript;
  String? get voiceError => _voiceError;
  bool get isBusy => _isBusy;
  bool get ttsEnabled => _ttsEnabled;
  bool get preferCloudHarness => _preferCloudHarness;
  String? get harnessBaseUrl => _harnessBaseUrl;
  DirectLlmConfig? get directLlmConfig => _directLlmConfig;
  String? get sessionId => _sessionId;

  /// Active primary execution engine that will handle the next turn.
  CopilotExecutionSource get activeEngineSource {
    if (_canUseCloudHarness) {
      return CopilotExecutionSource.harnessServer;
    }
    if (_canUseDirectLlm) {
      return CopilotExecutionSource.directLlm;
    }
    return CopilotExecutionSource.localInstant;
  }

  /// Honest user-facing engine badge label reflecting the currently configured
  /// primary backend (`'FyraHarness 云端'` / `'实时 LLM'` / `'离线本地'`).
  String get activeEngineBadgeLabel {
    return switch (activeEngineSource) {
      CopilotExecutionSource.harnessServer => 'FyraHarness 云端',
      CopilotExecutionSource.directLlm => '实时 LLM',
      CopilotExecutionSource.localInstant => '离线本地',
    };
  }

  /// Most recent turn message, if any.
  CopilotTurnMessage? get latestMessage =>
      _messages.isEmpty ? null : _messages.last;

  /// Most recent action awaiting explicit 1-tap user confirmation, if any.
  ({String messageId, MobileClientAction action})? get latestPendingApproval {
    for (int i = _messages.length - 1; i >= 0; i--) {
      final CopilotTurnMessage msg = _messages[i];
      if (msg.pendingActions.isNotEmpty) {
        return (messageId: msg.id, action: msg.pendingActions.first);
      }
    }
    return null;
  }

  /// Submits a user text or transcribed voice prompt.
  ///
  /// Execution priority:
  /// 1. Cloud FyraHarness Server Mode when configured and [preferCloudHarness].
  /// 2. Direct OpenAI/DeepSeek-compatible LLM with Function Calling when
  ///    [_directLlmConfig] is configured (or when cloud Harness fails).
  /// 3. Offline on-device [LocalIntentRouter] as instant guaranteed fallback.
  Future<void> submitPrompt(String input) async {
    final String prompt = input.trim();
    if (prompt.isEmpty || _isBusy || _disposed) {
      return;
    }

    _isBusy = true;
    _liveTranscript = '';
    _voiceError = null;
    if (_voiceAdapter != null) {
      unawaited(_safeStopSpeaking());
    }

    final List<Map<String, Object?>> priorHistory = _buildDirectLlmHistory();

    final DateTime now = DateTime.now();
    final CopilotTurnMessage userMsg = CopilotTurnMessage(
      id: _nextMessageId('user'),
      isUser: true,
      text: prompt,
      presetRole: _activeRole,
      timestamp: now,
    );
    final String assistantId = _nextMessageId('asst');
    final CopilotTurnMessage placeholder = CopilotTurnMessage(
      id: assistantId,
      isUser: false,
      text: '',
      presetRole: _activeRole,
      source: activeEngineSource,
      isStreaming: true,
      timestamp: now,
    );

    _messages.add(userMsg);
    _messages.add(placeholder);
    _safeNotify();

    final MobileScreenContext screenContext = _contextProvider();
    bool handled = false;

    if (_canUseCloudHarness) {
      handled = await _runCloudTurn(
        assistantId: assistantId,
        prompt: prompt,
        screenContext: screenContext,
      );
    }

    if (!handled && !_disposed && _canUseDirectLlm) {
      handled = await _runDirectLlmTurn(
        assistantId: assistantId,
        prompt: prompt,
        screenContext: screenContext,
        history: priorHistory,
      );
    }

    if (!handled && !_disposed) {
      await _runLocalTurn(
        assistantId: assistantId,
        prompt: prompt,
        screenContext: screenContext,
      );
    }

    _isBusy = false;
    _safeNotify();

    final CopilotTurnMessage? finalAssistant = _findMessage(assistantId);
    if (finalAssistant == null || _disposed) {
      return;
    }

    if (_ttsEnabled && _voiceAdapter != null) {
      final String toSpeak =
          (finalAssistant.spokenSummary ?? finalAssistant.text).trim();
      if (toSpeak.isNotEmpty) {
        unawaited(_safeSpeak(toSpeak));
      }
    }

    if (_onSyncTurnToChat != null) {
      try {
        await _onSyncTurnToChat(userMsg, finalAssistant);
      } catch (_) {
        // Chat mirror failures must not disrupt live copilot turns.
      }
    }
  }

  /// Approves a pending high-risk action, notifies cloud FyraHarness if tied to
  /// a server `approvalId`, and executes it on the mobile action bus.
  Future<void> approvePendingAction(String messageId, String actionId) async {
    final int msgIndex = _messages.indexWhere(
      (CopilotTurnMessage m) => m.id == messageId,
    );
    if (msgIndex == -1 || _disposed) {
      return;
    }

    final CopilotTurnMessage message = _messages[msgIndex];
    final int actionIndex = message.pendingActions.indexWhere(
      (MobileClientAction a) => a.actionId == actionId,
    );
    if (actionIndex == -1) {
      return;
    }

    final MobileClientAction action = message.pendingActions[actionIndex];
    if (action.approvalId != null && _harnessBaseUrl != null) {
      final String token = await _readAccessToken();
      await _harnessClient.submitApproval(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        approvalId: action.approvalId!,
        approved: true,
      );
    }

    final ActionExecutionResult result = await _safeExecuteAction(action);
    final List<MobileClientAction> remaining =
        List<MobileClientAction>.from(message.pendingActions)
          ..removeAt(actionIndex);
    final List<ActionExecutionResult> results =
        List<ActionExecutionResult>.from(message.executionResults)..add(result);

    _messages[msgIndex] = message.copyWith(
      pendingActions: List<MobileClientAction>.unmodifiable(remaining),
      executionResults: List<ActionExecutionResult>.unmodifiable(results),
    );
    _safeNotify();

    if (_ttsEnabled && _voiceAdapter != null && result.summary.isNotEmpty) {
      unawaited(_safeSpeak(result.summary));
    }
  }

  /// Rejects a pending high-risk action and records cancellation without executing it.
  Future<void> rejectPendingAction(
    String messageId,
    String actionId, {
    String? reason,
  }) async {
    final int msgIndex = _messages.indexWhere(
      (CopilotTurnMessage m) => m.id == messageId,
    );
    if (msgIndex == -1 || _disposed) {
      return;
    }

    final CopilotTurnMessage message = _messages[msgIndex];
    final int actionIndex = message.pendingActions.indexWhere(
      (MobileClientAction a) => a.actionId == actionId,
    );
    if (actionIndex == -1) {
      return;
    }

    final MobileClientAction action = message.pendingActions[actionIndex];
    if (action.approvalId != null && _harnessBaseUrl != null) {
      final String token = await _readAccessToken();
      await _harnessClient.submitApproval(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        approvalId: action.approvalId!,
        approved: false,
        reason: reason ?? '用户取消确认',
      );
    }

    final List<MobileClientAction> remaining =
        List<MobileClientAction>.from(message.pendingActions)
          ..removeAt(actionIndex);
    final List<ActionExecutionResult> results =
        List<ActionExecutionResult>.from(message.executionResults)
          ..add(
            ActionExecutionResult(
              actionId: action.actionId,
              ok: false,
              summary: '已取消：${action.label}',
            ),
          );

    _messages[msgIndex] = message.copyWith(
      pendingActions: List<MobileClientAction>.unmodifiable(remaining),
      executionResults: List<ActionExecutionResult>.unmodifiable(results),
    );
    _safeNotify();
  }

  /// Starts or stops native voice capture through [CopilotVoiceAdapter].
  Future<void> toggleVoiceListening() async {
    if (_disposed) {
      return;
    }
    if (_isListening) {
      _isListening = false;
      _soundLevel = 0.0;
      _safeNotify();
      try {
        await _voiceAdapter?.stopListening();
      } catch (error) {
        _voiceError = error.toString();
        _safeNotify();
      }
      return;
    }

    _voiceError = null;
    _liveTranscript = '';
    _isListening = true;
    _safeNotify();

    try {
      await _voiceAdapter?.stopSpeaking();
      await _voiceAdapter?.startListening();
    } catch (error) {
      _isListening = false;
      _soundLevel = 0.0;
      _voiceError = error.toString();
      _safeNotify();
    }
  }

  void onVoicePartial(String transcript) {
    if (_disposed) {
      return;
    }
    _liveTranscript = transcript;
    _voiceError = null;
    _safeNotify();
  }

  Future<void> onVoiceFinal(String transcript) async {
    if (_disposed) {
      return;
    }
    _isListening = false;
    _soundLevel = 0.0;
    _liveTranscript = '';
    _safeNotify();
    if (transcript.trim().isNotEmpty) {
      await submitPrompt(transcript);
    }
  }

  void onVoiceSoundLevel(double level) {
    if (_disposed) {
      return;
    }
    _soundLevel = level.isFinite ? level.clamp(0.0, 1.0) : 0.0;
    _safeNotify();
  }

  void onVoiceStopped({String? error}) {
    if (_disposed) {
      return;
    }
    _isListening = false;
    _soundLevel = 0.0;
    if (error != null && error.trim().isNotEmpty) {
      _voiceError = error.trim();
    }
    _safeNotify();
  }

  void clearMessages() {
    _messages.clear();
    _sessionId = null;
    _voiceError = null;
    _liveTranscript = '';
    _safeNotify();
  }

  void setRole(CopilotPresetRole role) {
    if (_activeRole == role) {
      return;
    }
    _activeRole = role;
    _safeNotify();
  }

  void setTtsEnabled(bool enabled) {
    if (_ttsEnabled == enabled) {
      return;
    }
    _ttsEnabled = enabled;
    if (!enabled && _voiceAdapter != null) {
      unawaited(_safeStopSpeaking());
    }
    _safeNotify();
  }

  void updateHarnessConfig({
    String? baseUrl,
    Future<String> Function()? getAccessToken,
    bool? preferCloud,
  }) {
    if (baseUrl != null) {
      _harnessBaseUrl = _normalizeBaseUrl(baseUrl);
    }
    if (getAccessToken != null) {
      _getAccessToken = getAccessToken;
    }
    if (preferCloud != null) {
      _preferCloudHarness = preferCloud;
    }
    _safeNotify();
  }

  /// Updates (or clears when `null`) the direct OpenAI/DeepSeek-compatible
  /// LLM configuration used when cloud FyraHarness is disabled or unavailable.
  void updateDirectLlmConfig(DirectLlmConfig? config) {
    if (_directLlmConfig == config) {
      return;
    }
    _directLlmConfig = config;
    _safeNotify();
  }

  bool get _canUseCloudHarness =>
      _preferCloudHarness &&
      _harnessBaseUrl != null &&
      _harnessBaseUrl!.isNotEmpty;

  bool get _canUseDirectLlm => _directLlmConfig?.isConfigured == true;

  Future<bool> _runCloudTurn({
    required String assistantId,
    required String prompt,
    required MobileScreenContext screenContext,
  }) async {
    final String token = await _readAccessToken();
    final StringBuffer textBuf = StringBuffer();
    final List<String> toolSteps = <String>[];
    final List<MobileClientAction> actions = <MobileClientAction>[];
    final List<ActionExecutionResult> results = <ActionExecutionResult>[];
    final List<MobileClientAction> pending = <MobileClientAction>[];
    String? reasoning;
    String? spokenSummary;
    bool receivedSignal = false;

    final List<CopilotAttachment> turnAttachments =
        List<CopilotAttachment>.unmodifiable(_pendingAttachments);
    if (_pendingAttachments.isNotEmpty) {
      _pendingAttachments.clear();
      _safeNotify();
    }

    try {
      final Stream<HarnessSseEvent> stream = _harnessClient.streamTurn(
        baseUrl: _harnessBaseUrl!,
        accessToken: token,
        prompt: prompt,
        role: _activeRole,
        screenContext: screenContext,
        sessionId: _sessionId,
        workspaceContext: _workspaceContext,
        scopeContext: _scopeContext,
        model: _selectedModel,
        attachments: turnAttachments.isEmpty ? null : turnAttachments,
      );

      await for (final HarnessSseEvent event in stream) {
        if (_disposed) {
          return true;
        }
        switch (event.type) {
          case 'reasoning':
            final String? text = _readEventText(event.data, const <String>['text', 'reasoning']);
            if (text != null) {
              reasoning = text;
            }
          case 'tool_step':
            final String? step =
                _readEventText(event.data, const <String>['step', 'label', 'text']);
            if (step != null) {
              toolSteps.add(step);
            }
          case 'client_action':
            final MobileClientAction action =
                MobileClientAction.fromJson(event.data);
            if (action.type.isNotEmpty) {
              receivedSignal = true;
              actions.add(action);
              if (action.requiresConfirmation) {
                pending.add(action);
              } else {
                final ActionExecutionResult res =
                    await _safeExecuteAction(action);
                results.add(res);
              }
            }
          case 'approval_required':
            final MobileClientAction action = MobileClientAction.fromJson(
              event.data,
              defaultRequiresConfirmation: true,
            ).copyWith(requiresConfirmation: true);
            if (action.type.isNotEmpty) {
              receivedSignal = true;
              actions.add(action);
              pending.add(action);
            }
          case 'delta':
            final String? chunk =
                _readEventText(event.data, const <String>['text', 'delta']);
            if (chunk != null) {
              receivedSignal = true;
              textBuf.write(chunk);
            }
          case 'done':
            receivedSignal = true;
            spokenSummary = _readEventText(
              event.data,
              const <String>['spokenSummary', 'spoken_summary'],
            );
            final String? returnedSession = _readEventText(
              event.data,
              const <String>['sessionId', 'session_id'],
            );
            if (returnedSession != null) {
              _sessionId = returnedSession;
            }
          case 'error':
            if (!receivedSignal) {
              return false;
            }
            final String? errMsg = _readEventText(
              event.data,
              const <String>['message', 'error'],
            );
            if (errMsg != null && textBuf.isEmpty) {
              textBuf.write(errMsg);
            }
        }

        _replaceMessage(
          assistantId,
          (CopilotTurnMessage prev) => prev.copyWith(
            text: textBuf.toString(),
            spokenSummary: spokenSummary,
            reasoning: reasoning,
            toolSteps: List<String>.unmodifiable(toolSteps),
            actions: List<MobileClientAction>.unmodifiable(actions),
            executionResults: List<ActionExecutionResult>.unmodifiable(results),
            pendingActions: List<MobileClientAction>.unmodifiable(pending),
            source: CopilotExecutionSource.harnessServer,
            isStreaming: event.type != 'done' && event.type != 'error',
          ),
        );
      }
    } catch (_) {
      if (!receivedSignal) {
        return false;
      }
    }

    if (!receivedSignal) {
      return false;
    }

    final String finalText = textBuf.toString().trim().isNotEmpty
        ? textBuf.toString().trim()
        : (results.isNotEmpty
            ? results.map((ActionExecutionResult r) => r.summary).join('；')
            : pending.isNotEmpty
                ? '以下高危动作需要您 1 键确认：${pending.map((MobileClientAction a) => a.label).join('、')}。'
                : '已完成处理。');

    _replaceMessage(
      assistantId,
      (CopilotTurnMessage prev) => prev.copyWith(
        text: finalText,
        spokenSummary: spokenSummary ?? finalText,
        source: CopilotExecutionSource.harnessServer,
        isStreaming: false,
      ),
    );
    return true;
  }

  Future<bool> _runDirectLlmTurn({
    required String assistantId,
    required String prompt,
    required MobileScreenContext screenContext,
    required List<Map<String, Object?>> history,
  }) async {
    final DirectLlmConfig? config = _directLlmConfig;
    if (config == null || !config.isConfigured) {
      return false;
    }

    _replaceMessage(
      assistantId,
      (CopilotTurnMessage prev) => prev.copyWith(
        source: CopilotExecutionSource.directLlm,
        isStreaming: true,
      ),
    );

    final DirectLlmTurnResult turnResult;
    try {
      turnResult = await _directLlmClient.executeMobileTurn(
        config: config,
        prompt: prompt,
        role: _activeRole,
        screenContext: screenContext,
        history: history,
      );
    } catch (_) {
      return false;
    }

    if (_disposed) {
      return true;
    }

    final List<ActionExecutionResult> results = <ActionExecutionResult>[];
    final List<MobileClientAction> pending = <MobileClientAction>[];

    for (final MobileClientAction action in turnResult.actions) {
      if (action.requiresConfirmation) {
        pending.add(action);
      } else {
        results.add(await _safeExecuteAction(action));
      }
    }

    if (_disposed) {
      return true;
    }

    _replaceMessage(
      assistantId,
      (CopilotTurnMessage prev) => prev.copyWith(
        text: turnResult.replyText,
        spokenSummary: turnResult.spokenSummary,
        reasoning: turnResult.reasoning,
        toolSteps: List<String>.unmodifiable(turnResult.toolSteps),
        actions: List<MobileClientAction>.unmodifiable(turnResult.actions),
        executionResults: List<ActionExecutionResult>.unmodifiable(results),
        pendingActions: List<MobileClientAction>.unmodifiable(pending),
        source: CopilotExecutionSource.directLlm,
        isStreaming: false,
      ),
    );
    return true;
  }

  List<Map<String, Object?>> _buildDirectLlmHistory() {
    final List<Map<String, Object?>> out = <Map<String, Object?>>[];
    for (final CopilotTurnMessage msg in _messages) {
      final String text = msg.text.trim();
      if (text.isEmpty || msg.isStreaming) {
        continue;
      }
      out.add(<String, Object?>{
        'role': msg.isUser ? 'user' : 'assistant',
        'content': text,
      });
    }
    if (out.length <= 10) {
      return out;
    }
    return out.sublist(out.length - 10);
  }

  Future<void> _runLocalTurn({
    required String assistantId,
    required String prompt,
    required MobileScreenContext screenContext,
  }) async {
    final LocalIntentPlan plan = _localRouter.plan(
      prompt,
      context: screenContext,
      role: _activeRole,
    );

    final List<ActionExecutionResult> results = <ActionExecutionResult>[];
    final List<MobileClientAction> pending = <MobileClientAction>[];

    for (final MobileClientAction action in plan.actions) {
      if (action.requiresConfirmation) {
        pending.add(action);
      } else {
        results.add(await _safeExecuteAction(action));
      }
    }

    _replaceMessage(
      assistantId,
      (CopilotTurnMessage prev) => prev.copyWith(
        text: plan.replyText,
        spokenSummary: plan.spokenSummary,
        reasoning: plan.reasoning,
        toolSteps: plan.toolSteps,
        actions: plan.actions,
        executionResults: List<ActionExecutionResult>.unmodifiable(results),
        pendingActions: List<MobileClientAction>.unmodifiable(pending),
        source: CopilotExecutionSource.localInstant,
        isStreaming: false,
      ),
    );
  }

  Future<ActionExecutionResult> _safeExecuteAction(
    MobileClientAction action,
  ) async {
    try {
      return await _actionExecutor(action);
    } catch (error) {
      return ActionExecutionResult(
        actionId: action.actionId,
        ok: false,
        summary: '${action.label}执行失败：$error',
      );
    }
  }

  Future<String> _readAccessToken() async {
    if (_getAccessToken == null) {
      return '';
    }
    try {
      return (await _getAccessToken!()).trim();
    } catch (_) {
      return '';
    }
  }

  Future<void> _safeSpeak(String text) async {
    try {
      await _voiceAdapter?.speak(text);
    } catch (_) {
      // Ignore TTS failures silently.
    }
  }

  Future<void> _safeStopSpeaking() async {
    try {
      await _voiceAdapter?.stopSpeaking();
    } catch (_) {
      // Ignore TTS stop failures.
    }
  }

  void _replaceMessage(
    String id,
    CopilotTurnMessage Function(CopilotTurnMessage prev) updater,
  ) {
    final int idx = _messages.indexWhere((CopilotTurnMessage m) => m.id == id);
    if (idx == -1) {
      return;
    }
    _messages[idx] = updater(_messages[idx]);
    _safeNotify();
  }

  CopilotTurnMessage? _findMessage(String id) {
    for (final CopilotTurnMessage msg in _messages) {
      if (msg.id == id) {
        return msg;
      }
    }
    return null;
  }

  String _nextMessageId(String prefix) {
    _messageSeq += 1;
    return '${prefix}_${DateTime.now().microsecondsSinceEpoch}_$_messageSeq';
  }

  void _safeNotify() {
    if (!_disposed) {
      notifyListeners();
    }
  }

  static String? _normalizeBaseUrl(String? raw) {
    final String trimmed = (raw ?? '').trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  static String? _readEventText(Map<String, Object?> data, List<String> keys) {
    for (final String key in keys) {
      final Object? val = data[key];
      if (val is String && val.isNotEmpty) {
        return val;
      }
    }
    return null;
  }

  @override
  void dispose() {
    _disposed = true;
    if (_ownsHarnessClient) {
      _harnessClient.close();
    }
    if (_ownsDirectLlmClient) {
      _directLlmClient.close();
    }
    super.dispose();
  }
}
