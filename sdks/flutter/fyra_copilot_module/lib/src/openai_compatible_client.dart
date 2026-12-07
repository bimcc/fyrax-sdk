import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'copilot_models.dart';

/// Default OpenAI-compatible API base URL (DeepSeek official endpoint).
const String defaultDirectLlmBaseUrl = 'https://api.deepseek.com/v1';

/// Default chat model identifier for direct OpenAI-compatible LLM calls.
const String defaultDirectLlmModel = 'deepseek-chat';

/// Immutable configuration for connecting directly to any OpenAI / DeepSeek
/// compatible `/chat/completions` gateway.
@immutable
class DirectLlmConfig {
  const DirectLlmConfig({
    this.baseUrl = defaultDirectLlmBaseUrl,
    this.apiKey = '',
    this.model = defaultDirectLlmModel,
  });

  factory DirectLlmConfig.fromJson(Map<String, Object?> json) {
    final String rawBaseUrl = _readStringField(
      json,
      const <String>['baseUrl', 'base_url'],
    );
    final String rawApiKey = _readStringField(
      json,
      const <String>['apiKey', 'api_key'],
    );
    final String rawModel = _readStringField(
      json,
      const <String>['model'],
    );
    return DirectLlmConfig(
      baseUrl: rawBaseUrl,
      apiKey: rawApiKey,
      model: rawModel.isEmpty ? defaultDirectLlmModel : rawModel,
    );
  }

  /// OpenAI-compatible base URL, e.g. `https://api.deepseek.com/v1`.
  final String baseUrl;

  /// Bearer API key for the gateway. Never printed in plaintext by [toString].
  final String apiKey;

  /// Model identifier, defaults to `deepseek-chat`.
  final String model;

  /// Whether both [baseUrl] and [apiKey] are populated.
  bool get isConfigured => baseUrl.trim().isNotEmpty && apiKey.trim().isNotEmpty;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'baseUrl': baseUrl,
      'apiKey': apiKey,
      'model': model,
    };
  }

  DirectLlmConfig copyWith({
    String? baseUrl,
    String? apiKey,
    String? model,
  }) {
    return DirectLlmConfig(
      baseUrl: baseUrl ?? this.baseUrl,
      apiKey: apiKey ?? this.apiKey,
      model: model ?? this.model,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is DirectLlmConfig &&
            other.baseUrl == baseUrl &&
            other.apiKey == apiKey &&
            other.model == model);
  }

  @override
  int get hashCode => Object.hash(baseUrl, apiKey, model);

  @override
  String toString() {
    final String maskedKey = apiKey.trim().isEmpty ? '(empty)' : '***';
    return 'DirectLlmConfig(baseUrl: $baseUrl, model: $model, apiKey: $maskedKey)';
  }
}

/// Structured result of a direct OpenAI-compatible LLM mobile copilot turn.
@immutable
class DirectLlmTurnResult {
  const DirectLlmTurnResult({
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

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is DirectLlmTurnResult &&
            other.replyText == replyText &&
            other.spokenSummary == spokenSummary &&
            listEquals(other.actions, actions) &&
            listEquals(other.toolSteps, toolSteps) &&
            other.reasoning == reasoning);
  }

  @override
  int get hashCode => Object.hash(
        replyText,
        spokenSummary,
        actions.length,
        toolSteps.length,
        reasoning,
      );
}

/// Typed exception raised by [OpenAiCompatibleClient] on configuration, HTTP,
/// or protocol errors. Never embeds API keys in its message.
@immutable
class DirectLlmException implements Exception {
  const DirectLlmException({
    required this.code,
    required this.message,
    this.statusCode,
  });

  final String code;
  final String message;
  final int? statusCode;

  @override
  String toString() {
    final String httpPart = statusCode != null ? ', HTTP $statusCode' : '';
    return 'DirectLlmException($code$httpPart): $message';
  }
}

/// Client for standard OpenAI / DeepSeek compatible `/chat/completions`
/// gateways with full mobile Function Calling tool declarations and group
/// conversation analysis.
class OpenAiCompatibleClient {
  OpenAiCompatibleClient({
    http.Client? httpClient,
    Duration requestTimeout = const Duration(seconds: 30),
  })  : _httpClient = httpClient ?? http.Client(),
        _ownsClient = httpClient == null,
        _requestTimeout = requestTimeout;

  final http.Client _httpClient;
  final bool _ownsClient;
  final Duration _requestTimeout;

  /// Canonical OpenAI Function Calling tool schemas declared on every mobile turn.
  static const List<Map<String, Object?>> mobileToolSchemas =
      <Map<String, Object?>>[
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_set_visual_mode',
        'description': '切换 Guava AR 模型的视觉渲染模式（标准/X-Ray透视/边棱核验）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'mode': <String, Object?>{
              'type': 'string',
              'enum': <String>['standard', 'xray', 'edge-check'],
              'description': '渲染模式：standard、xray 或 edge-check。',
            },
          },
          'required': <String>['mode'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_set_opacity',
        'description': '设置 AR 叠合模型透明度（0.1 到 1.0）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'opacity': <String, Object?>{
              'type': 'number',
              'minimum': 0.1,
              'maximum': 1.0,
              'description': '目标透明度，例如 0.6 表示 60%。',
            },
          },
          'required': <String>['opacity'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_toggle_torch',
        'description': '打开或关闭现场 AR 核验补光手电筒。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'enabled': <String, Object?>{
              'type': 'boolean',
              'description': 'true 打开手电筒，false 关闭手电筒。',
            },
          },
          'required': <String>['enabled'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_set_camera_passthrough',
        'description': '控制 AR 实景摄像头透视背景开关：false 切换为纯三维/3D漫游，true 开启实景AR透视背景。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'enabled': <String, Object?>{
              'type': 'boolean',
              'description': 'true 开启实景透视摄像头背景，false 关闭摄像头进入纯三维漫游。',
            },
          },
          'required': <String>['enabled'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_fit_model',
        'description': '将当前 3D/AR 模型自动居中并重置适配最佳观察视角。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{},
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_nudge',
        'description': '对 AR 模型执行 4-DoF 精细位姿微调（毫米级平移与偏航角旋转）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'dxMm': <String, Object?>{
              'type': 'number',
              'description': '左右水平偏移毫米数（左负右正）。',
            },
            'dyMm': <String, Object?>{
              'type': 'number',
              'description': '上下高程偏移毫米数（下负上正）。',
            },
            'dzMm': <String, Object?>{
              'type': 'number',
              'description': '前后深度偏移毫米数。',
            },
            'yawDeg': <String, Object?>{
              'type': 'number',
              'description': '水平偏航旋转角度（顺时针为正，逆时针为负）。',
            },
          },
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_record_deviation',
        'description': '记录一条现场 AR 质量/安全偏差，可选择同步发群和归档至网盘。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'note': <String, Object?>{
              'type': 'string',
              'description': '偏差部位与现象描述。',
            },
            'severity': <String, Object?>{
              'type': 'string',
              'enum': <String>['info', 'warning', 'critical'],
              'description': '严重级别：info、warning 或 critical。',
            },
            'deltaMm': <String, Object?>{
              'type': 'number',
              'description': '实测偏差幅值（毫米）。',
            },
            'shareToChat': <String, Object?>{
              'type': 'boolean',
              'description': '是否同步卡片到协同群聊。',
            },
            'archiveToFileBox': <String, Object?>{
              'type': 'boolean',
              'description': '是否将偏差报告归档至 FyraFileBox 网盘。',
            },
            'stationing': <String, Object?>{
              'type': 'string',
              'description': '桩号或部位编号，如 K12+340。',
            },
          },
          'required': <String>['note'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'ar_open_model',
        'description': '打开 AR 视图并加载匹配关键词的工程 BIM/三维模型。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'query': <String, Object?>{
              'type': 'string',
              'description': '模型名称、专业或任务关键词，如“机电”“隧道衬砌”。',
            },
          },
          'required': <String>['query'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'filebox_search',
        'description': '在 FyraFileBox 企业工程网盘中按关键词检索图纸、规范或模型资产。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'query': <String, Object?>{
              'type': 'string',
              'description': '搜索关键词。',
            },
          },
          'required': <String>['query'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'chat_open_collection_hub',
        'description': '打开 FyraChat 跨群 AI 信息收集区页面。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{},
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'chat_summarize_all_groups',
        'description': '触发跨群消息汇总，提炼今日要点、待办和风险并归集到信息收集区。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'scope': <String, Object?>{
              'type': 'string',
              'description': '汇总时间范围，默认 today。',
            },
          },
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'chat_send_message',
        'description':
            '向指定协同群聊发送消息或派发整改通知（高危外发写操作，客户端强制要求人工 1 键确认）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'targetGroup': <String, Object?>{
              'type': 'string',
              'description': '目标群聊名称，如“质量群”“项目协同群”。',
            },
            'text': <String, Object?>{
              'type': 'string',
              'description': '待发送的正式消息正文。',
            },
            'kind': <String, Object?>{
              'type': 'string',
              'enum': <String>[
                'message',
                'rectification_order',
                'group_broadcast',
              ],
              'description': '消息类别：普通消息、整改单或群发广播。',
            },
          },
          'required': <String>['targetGroup', 'text'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'nav_open_subsystem',
        'description': '打开 FyraX 注册的业务子系统（如视频监控、数字工地、工程进度、质检工单）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'query': <String, Object?>{
              'type': 'string',
              'description': '子系统名称或关键词，如“视频监控”“数字工地”“工程进度”。',
            },
            'subsystemId': <String, Object?>{
              'type': 'string',
              'description': '可选的子系统注册 ID，如 ext:fyravms:wall。',
            },
          },
          'required': <String>['query'],
        },
      },
    },
    <String, Object?>{
      'type': 'function',
      'function': <String, Object?>{
        'name': 'system_toggle_theme',
        'description': '切换移动端应用外观主题（深色、浅色或自动切换）。',
        'parameters': <String, Object?>{
          'type': 'object',
          'properties': <String, Object?>{
            'mode': <String, Object?>{
              'type': 'string',
              'enum': <String>['dark', 'light', 'toggle'],
              'description': '目标主题模式：dark、light 或 toggle。',
            },
          },
          'required': <String>['mode'],
        },
      },
    },
  ];

  /// Executes a real LLM turn via `POST <baseUrl>/chat/completions` with the
  /// full mobile Function Calling tool schema and maps returned `tool_calls`
  /// into safe, confirmation-gated [MobileClientAction] commands.
  Future<DirectLlmTurnResult> executeMobileTurn({
    required DirectLlmConfig config,
    required String prompt,
    required CopilotPresetRole role,
    required MobileScreenContext screenContext,
    List<Map<String, Object?>> history = const <Map<String, Object?>>[],
  }) async {
    _validateConfig(config);
    final Uri uri = _buildChatCompletionsUri(config.baseUrl);
    final String modelName = config.model.trim().isEmpty
        ? defaultDirectLlmModel
        : config.model.trim();

    final List<Map<String, Object?>> messages = <Map<String, Object?>>[
      <String, Object?>{
        'role': 'system',
        'content': _buildMobileSystemPrompt(
          role: role,
          screenContext: screenContext,
        ),
      },
      ..._sanitizeHistory(history),
      <String, Object?>{
        'role': 'user',
        'content': prompt.trim(),
      },
    ];

    final Map<String, Object?> requestBody = <String, Object?>{
      'model': modelName,
      'messages': messages,
      'tools': mobileToolSchemas,
      'tool_choice': 'auto',
      'temperature': 0.2,
    };

    final Map<String, Object?> decoded = await _postJson(
      uri: uri,
      apiKey: config.apiKey,
      body: requestBody,
    );

    final Map<String, Object?> message = _extractFirstChoiceMessage(decoded);
    final String rawContent = _extractMessageContent(message);
    final String? reasoning = _extractNullableString(
      message,
      const <String>['reasoning_content', 'reasoning'],
    );

    final List<MobileClientAction> actions = <MobileClientAction>[];
    final List<String> toolSteps = <String>[];

    final Object? rawToolCalls = message['tool_calls'];
    if (rawToolCalls is List<Object?>) {
      int seq = 0;
      for (final Object? item in rawToolCalls) {
        if (item is! Map<Object?, Object?>) {
          continue;
        }
        seq += 1;
        final Map<String, Object?> tc = _normalizeMap(item);
        final ({MobileClientAction action, String step})? mapped =
            _mapToolCallToAction(
          toolCall: tc,
          seq: seq,
          role: role,
          screenContext: screenContext,
        );
        if (mapped != null) {
          actions.add(mapped.action);
          toolSteps.add(mapped.step);
        }
      }
    }

    final String replyText = _resolveReplyText(
      rawContent: rawContent,
      actions: actions,
    );
    final String spokenSummary = _resolveSpokenSummary(
      rawContent: rawContent,
      replyText: replyText,
      actions: actions,
    );

    return DirectLlmTurnResult(
      replyText: replyText,
      spokenSummary: spokenSummary,
      actions: List<MobileClientAction>.unmodifiable(actions),
      toolSteps: List<String>.unmodifiable(toolSteps),
      reasoning: reasoning,
    );
  }

  /// Calls the configured LLM to analyze a FyraChat group conversation (or
  /// cross-group transcript) and returns structured Markdown covering 今日要点,
  /// 待办清单, 风险提示, and 资料索引. Returns `null` on failure or empty reply.
  Future<String?> summarizeGroupConversation({
    required DirectLlmConfig config,
    required String convName,
    required String prompt,
    required String transcriptContext,
  }) async {
    if (!config.isConfigured) {
      return null;
    }
    final Uri? uri = _tryBuildChatCompletionsUri(config.baseUrl);
    if (uri == null) {
      return null;
    }
    final String modelName = config.model.trim().isEmpty
        ? defaultDirectLlmModel
        : config.model.trim();

    final Map<String, Object?> requestBody = <String, Object?>{
      'model': modelName,
      'temperature': 0.2,
      'messages': <Map<String, Object?>>[
        <String, Object?>{
          'role': 'system',
          'content':
              '你是 FyraChat 企业工程协同群 AI 助手。请严格基于提供的群聊记录进行客观、凝练的深度分析，'
              '不要捏造聊天记录中不存在的数据或人名。'
              '请输出结构化 Markdown，固定包含以下四个二级标题：\n'
              '## 今日要点\n'
              '## 待办清单\n'
              '## 风险提示\n'
              '## 资料索引\n'
              '其中待办清单尽量使用 `- [ ] ` 勾选框格式并标注责任人/时间节点（若有）；'
              '若某板块在聊天记录中无相关内容，请写“暂无明确记录”。',
        },
        <String, Object?>{
          'role': 'user',
          'content': '群聊名称：${convName.trim()}\n'
              '分析要求：${prompt.trim()}\n\n'
              '群聊记录：\n${transcriptContext.trim()}',
        },
      ],
    };

    try {
      final Map<String, Object?> decoded = await _postJson(
        uri: uri,
        apiKey: config.apiKey,
        body: requestBody,
      );
      final Map<String, Object?> message = _extractFirstChoiceMessage(decoded);
      final String content = _extractMessageContent(message).trim();
      return content.isEmpty ? null : content;
    } catch (_) {
      return null;
    }
  }

  /// Verifies that [config] points to a reachable OpenAI-compatible gateway
  /// and accepts the provided API key.
  ///
  /// First sends a lightweight `GET <baseUrl>/models` probe (zero token cost).
  /// Immediately returns `false` on HTTP 401/403; falls back to a minimal
  /// 1-token `POST /chat/completions` probe only when the gateway returns
  /// 404/405 for `/models`.
  Future<bool> testConnection(DirectLlmConfig config) async {
    if (!config.isConfigured) {
      return false;
    }
    final Uri? completionsUri = _tryBuildChatCompletionsUri(config.baseUrl);
    if (completionsUri == null) {
      return false;
    }

    final Map<String, String> authHeaders = <String, String>{
      'Accept': 'application/json',
      'Authorization': 'Bearer ${config.apiKey.trim()}',
    };

    final Uri? modelsUri = _tryBuildModelsUri(config.baseUrl);
    if (modelsUri != null) {
      try {
        final http.Response res = await _httpClient
            .get(modelsUri, headers: authHeaders)
            .timeout(_requestTimeout);
        if (res.statusCode >= 200 && res.statusCode < 300) {
          return true;
        }
        if (res.statusCode == 401 || res.statusCode == 403) {
          return false;
        }
        if (res.statusCode != 404 && res.statusCode != 405) {
          return false;
        }
      } catch (_) {
        return false;
      }
    }

    // Fallback minimal chat completion ping for gateways without GET /models.
    final String modelName = config.model.trim().isEmpty
        ? defaultDirectLlmModel
        : config.model.trim();
    try {
      final http.Response res = await _httpClient
          .post(
            completionsUri,
            headers: <String, String>{
              ...authHeaders,
              'Content-Type': 'application/json; charset=utf-8',
            },
            body: jsonEncode(<String, Object?>{
              'model': modelName,
              'max_tokens': 1,
              'messages': const <Map<String, Object?>>[
                <String, Object?>{'role': 'user', 'content': 'ping'},
              ],
            }),
          )
          .timeout(_requestTimeout);
      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (_) {
      return false;
    }
  }

  /// Releases the underlying HTTP client if owned by this instance.
  void close() {
    if (_ownsClient) {
      _httpClient.close();
    }
  }

  Future<Map<String, Object?>> _postJson({
    required Uri uri,
    required String apiKey,
    required Map<String, Object?> body,
  }) async {
    final http.Response response;
    try {
      response = await _httpClient
          .post(
            uri,
            headers: <String, String>{
              'Content-Type': 'application/json; charset=utf-8',
              'Accept': 'application/json',
              'Authorization': 'Bearer ${apiKey.trim()}',
            },
            body: jsonEncode(body),
          )
          .timeout(_requestTimeout);
    } on TimeoutException {
      throw const DirectLlmException(
        code: 'timeout',
        message: '大模型接口请求超时，请检查网络连接。',
      );
    } catch (error) {
      throw DirectLlmException(
        code: 'transport_error',
        message: '无法连接大模型接口：$error',
      );
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw _parseHttpError(response.statusCode, response.body);
    }

    final Object? decoded;
    try {
      decoded = jsonDecode(utf8.decode(response.bodyBytes));
    } catch (error) {
      throw DirectLlmException(
        code: 'invalid_json',
        message: '大模型返回内容不是有效 JSON：$error',
      );
    }

    if (decoded is! Map<Object?, Object?>) {
      throw const DirectLlmException(
        code: 'invalid_payload',
        message: '大模型返回结构缺少根对象。',
      );
    }
    return _normalizeMap(decoded);
  }

  static void _validateConfig(DirectLlmConfig config) {
    if (!config.isConfigured) {
      throw const DirectLlmException(
        code: 'not_configured',
        message: '尚未配置有效的 LLM 接口地址与 API Key。',
      );
    }
    if (_tryBuildChatCompletionsUri(config.baseUrl) == null) {
      throw const DirectLlmException(
        code: 'invalid_base_url',
        message: 'LLM 接口地址格式无效，请使用 http:// 或 https:// 开头。',
      );
    }
  }

  static Uri _buildChatCompletionsUri(String baseUrl) {
    final Uri? uri = _tryBuildChatCompletionsUri(baseUrl);
    if (uri == null) {
      throw const DirectLlmException(
        code: 'invalid_base_url',
        message: 'LLM 接口地址格式无效。',
      );
    }
    return uri;
  }

  static Uri? _tryBuildChatCompletionsUri(String baseUrl) {
    final String normalized = _stripTrailingSlash(baseUrl);
    if (normalized.isEmpty) {
      return null;
    }
    final String full = normalized.toLowerCase().endsWith('/chat/completions')
        ? normalized
        : '$normalized/chat/completions';
    return _parseHttpUri(full);
  }

  static Uri? _tryBuildModelsUri(String baseUrl) {
    final String normalized = _stripTrailingSlash(baseUrl);
    if (normalized.isEmpty) {
      return null;
    }
    final String lower = normalized.toLowerCase();
    final String full = lower.endsWith('/chat/completions')
        ? '${normalized.substring(0, normalized.length - '/chat/completions'.length)}/models'
        : '$normalized/models';
    return _parseHttpUri(full);
  }

  static Uri? _parseHttpUri(String raw) {
    final Uri? parsed = Uri.tryParse(raw);
    if (parsed == null ||
        !parsed.hasScheme ||
        (parsed.scheme != 'http' && parsed.scheme != 'https') ||
        parsed.host.isEmpty) {
      return null;
    }
    return parsed;
  }

  static String _stripTrailingSlash(String raw) {
    String out = raw.trim();
    while (out.endsWith('/')) {
      out = out.substring(0, out.length - 1);
    }
    return out;
  }

  static DirectLlmException _parseHttpError(int statusCode, String bodyText) {
    String code = 'http_$statusCode';
    String message = statusCode == 401
        ? 'API Key 鉴权失败（HTTP 401），请检查密钥是否正确或已过期。'
        : '大模型接口返回 HTTP $statusCode 错误。';

    if (bodyText.trim().isNotEmpty) {
      try {
        final Object? decoded = jsonDecode(bodyText);
        if (decoded is Map<Object?, Object?>) {
          final Map<String, Object?> root = _normalizeMap(decoded);
          final Object? errObj = root['error'];
          if (errObj is Map<Object?, Object?>) {
            final Map<String, Object?> errMap = _normalizeMap(errObj);
            final String errMsg = _readStringField(
              errMap,
              const <String>['message'],
            );
            final String errCode = _readStringField(
              errMap,
              const <String>['code', 'type'],
            );
            if (errMsg.isNotEmpty) {
              message = errMsg;
            }
            if (errCode.isNotEmpty) {
              code = errCode;
            }
          } else {
            final String errMsg = _readStringField(
              root,
              const <String>['message', 'detail'],
            );
            if (errMsg.isNotEmpty) {
              message = errMsg;
            }
          }
        }
      } catch (_) {
        // Keep safe default message.
      }
    }

    return DirectLlmException(
      statusCode: statusCode,
      code: code,
      message: message,
    );
  }

  static Map<String, Object?> _extractFirstChoiceMessage(
    Map<String, Object?> root,
  ) {
    final Object? choices = root['choices'];
    if (choices is! List<Object?> || choices.isEmpty) {
      throw const DirectLlmException(
        code: 'empty_choices',
        message: '大模型响应中未包含任何 choices 结果。',
      );
    }
    final Object? first = choices.first;
    if (first is! Map<Object?, Object?>) {
      throw const DirectLlmException(
        code: 'invalid_choice',
        message: '大模型响应 choice 格式无效。',
      );
    }
    final Map<String, Object?> choiceMap = _normalizeMap(first);
    final Object? message = choiceMap['message'];
    if (message is! Map<Object?, Object?>) {
      throw const DirectLlmException(
        code: 'missing_message',
        message: '大模型响应缺少 message 对象。',
      );
    }
    return _normalizeMap(message);
  }

  static String _extractMessageContent(Map<String, Object?> message) {
    final Object? content = message['content'];
    if (content is String) {
      return content.trim();
    }
    if (content is List<Object?>) {
      final StringBuffer buf = StringBuffer();
      for (final Object? part in content) {
        if (part is Map<Object?, Object?>) {
          final Object? text = part['text'];
          if (text is String && text.isNotEmpty) {
            if (buf.isNotEmpty) {
              buf.write('\n');
            }
            buf.write(text);
          }
        }
      }
      return buf.toString().trim();
    }
    return '';
  }

  static List<Map<String, Object?>> _sanitizeHistory(
    List<Map<String, Object?>> history,
  ) {
    const Set<String> allowedRoles = <String>{'user', 'assistant', 'system'};
    final List<Map<String, Object?>> valid = <Map<String, Object?>>[];
    for (final Map<String, Object?> item in history) {
      final String role = (item['role']?.toString() ?? '').trim().toLowerCase();
      final String content = (item['content']?.toString() ?? '').trim();
      if (allowedRoles.contains(role) && content.isNotEmpty) {
        valid.add(<String, Object?>{'role': role, 'content': content});
      }
    }
    if (valid.length <= 12) {
      return valid;
    }
    return valid.sublist(valid.length - 12);
  }

  static String _buildMobileSystemPrompt({
    required CopilotPresetRole role,
    required MobileScreenContext screenContext,
  }) {
    final String contextJson = jsonEncode(screenContext.toJson());
    return '你是 FyraX-Mobile 移动端「${role.displayName}」（preset=${role.presetId}），'
        '服务于工程建设现场管理、AR/3D 实景核验、企业网盘与协同群聊。\n'
        '当前移动端实时上下文（JSON）：$contextJson\n\n'
        '执行规范：\n'
        '1. 当用户下达可执行的客户端控制指令（AR 视觉模式、透明度、补光手电筒、纯三维/实景切换、'
        '模型居中适配、位姿微调、记录现场偏差、加载模型、网盘检索、打开信息收集区、跨群汇总、'
        '发送群消息/派发整改单、打开业务子系统、切换主题）时，优先调用对应 tools，并支持单轮并发调用多个工具。\n'
        '2. 任何通过 chat_send_message 发起的外发群消息或整改单，都会在客户端触发人工 1 键确认门禁，'
        '请确保 targetGroup 和 text 内容清晰完整。\n'
        '3. 回答请使用简洁专业的中文工程口吻，兼顾移动端阅读与语音播报。';
  }

  static ({MobileClientAction action, String step})? _mapToolCallToAction({
    required Map<String, Object?> toolCall,
    required int seq,
    required CopilotPresetRole role,
    required MobileScreenContext screenContext,
  }) {
    final Object? rawFn = toolCall['function'];
    final Map<String, Object?> fnMap = rawFn is Map<Object?, Object?>
        ? _normalizeMap(rawFn)
        : toolCall;
    final String toolName = _readStringField(fnMap, const <String>['name']);
    if (toolName.isEmpty) {
      return null;
    }

    final String actionId = _readStringField(
      toolCall,
      const <String>['id', 'actionId'],
      fallback: 'llm_${toolName}_$seq',
    );
    final Map<String, Object?> args = _parseToolArguments(fnMap['arguments']);

    switch (toolName) {
      case 'ar_set_visual_mode':
        final String rawMode = _readStringField(
          args,
          const <String>['mode'],
          fallback: 'xray',
        ).toLowerCase();
        final String mode = switch (rawMode) {
          'xray' || 'x-ray' => 'xray',
          'edge-check' || 'edge_check' || 'edge' => 'edge-check',
          _ => 'standard',
        };
        final String label = switch (mode) {
          'xray' => '切换 X-Ray 透视模式',
          'edge-check' => '切换边棱核验模式',
          _ => '切换标准渲染模式',
        };
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.setVisualMode',
            label: label,
            params: <String, Object?>{'mode': mode},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_set_opacity':
        final double rawOpacity = _readDouble(args, const <String>['opacity']) ?? 0.6;
        final double normalized =
            (rawOpacity > 1.0 ? rawOpacity / 100.0 : rawOpacity).clamp(0.1, 1.0);
        final int pct = (normalized * 100).round();
        final String label = '设置透明度 $pct%';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.setOpacity',
            label: label,
            params: <String, Object?>{'opacity': normalized},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_toggle_torch':
        final bool enabled = _readBool(args, const <String>['enabled']) ?? true;
        final String label = enabled ? '打开补光手电筒' : '关闭补光手电筒';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.toggleTorch',
            label: label,
            params: <String, Object?>{'enabled': enabled},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_set_camera_passthrough':
        final bool enabled = _readBool(args, const <String>['enabled']) ?? true;
        final String label = enabled ? '开启实景透视背景' : '切换纯三维漫游模式';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.setCameraPassthrough',
            label: label,
            params: <String, Object?>{'enabled': enabled},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_fit_model':
        const String label = '居中适配模型视角';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.fitModel',
            label: label,
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_nudge':
        final double? rawDxMm = _readDouble(args, const <String>['dxMm', 'dx_mm']);
        final double? rawDyMm = _readDouble(args, const <String>['dyMm', 'dy_mm']);
        final double? rawDzMm = _readDouble(args, const <String>['dzMm', 'dz_mm']);
        final double? rawDxM = _readDouble(args, const <String>['dxM', 'dx_m']);
        final double? rawDyM = _readDouble(args, const <String>['dyM', 'dy_m']);
        final double? rawDzM = _readDouble(args, const <String>['dzM', 'dz_m']);
        final double dxMm = rawDxMm ?? (rawDxM != null ? rawDxM * 1000.0 : 0.0);
        final double dyMm = rawDyMm ?? (rawDyM != null ? rawDyM * 1000.0 : 0.0);
        final double dzMm = rawDzMm ?? (rawDzM != null ? rawDzM * 1000.0 : 0.0);
        final double yawDeg =
            _readDouble(args, const <String>['yawDeg', 'dYawDeg', 'yaw_deg']) ?? 0.0;
        final List<String> parts = <String>[];
        if (dxMm != 0) {
          parts.add('${dxMm > 0 ? '右移' : '左移'} ${_fmtNum(dxMm.abs())}mm');
        }
        if (dyMm != 0) {
          parts.add('${dyMm > 0 ? '上移' : '下移'} ${_fmtNum(dyMm.abs())}mm');
        }
        if (dzMm != 0) {
          parts.add('${dzMm > 0 ? '前移' : '后移'} ${_fmtNum(dzMm.abs())}mm');
        }
        if (yawDeg != 0) {
          parts.add('${yawDeg > 0 ? '顺时针' : '逆时针'} ${_fmtNum(yawDeg.abs())}°');
        }
        final String label =
            parts.isEmpty ? '微调 AR 模型位姿' : '微调 ${parts.join(' ')}';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.nudge',
            label: label,
            params: <String, Object?>{
              'dxMm': dxMm,
              'dyMm': dyMm,
              'dzMm': dzMm,
              'yawDeg': yawDeg,
              'dxM': dxMm / 1000.0,
              'dyM': dyMm / 1000.0,
              'dzM': dzMm / 1000.0,
              'dYawDeg': yawDeg,
            },
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_record_deviation':
        final String note = _readStringField(
          args,
          const <String>['note', 'description'],
          fallback: '现场 AR 偏差记录',
        );
        final double? deltaMm = _readDouble(args, const <String>['deltaMm', 'delta_mm']);
        final String rawSeverity = _readStringField(
          args,
          const <String>['severity'],
        ).toLowerCase();
        final String severity;
        if (rawSeverity == 'critical' || rawSeverity == 'warning' || rawSeverity == 'info') {
          severity = rawSeverity;
        } else if (deltaMm != null && deltaMm >= 30) {
          severity = 'critical';
        } else if (deltaMm != null && deltaMm >= 15) {
          severity = 'warning';
        } else {
          severity = 'warning';
        }
        final bool shareToChat =
            _readBool(args, const <String>['shareToChat', 'share_to_chat']) ?? false;
        final bool archiveToFileBox = _readBool(
              args,
              const <String>['archiveToFileBox', 'archive_to_filebox'],
            ) ??
            false;
        final String? stationing = _extractNullableString(
              args,
              const <String>['stationing'],
            ) ??
            screenContext.arStationing;
        final String label =
            '记录${severity == 'critical' ? '严重' : severity == 'warning' ? '预警' : ''}偏差';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.recordDeviation',
            label: label,
            params: <String, Object?>{
              'note': note,
              'severity': severity,
              if (deltaMm != null) 'deltaMm': deltaMm,
              'shareToChat': shareToChat,
              'archiveToFileBox': archiveToFileBox,
              if (stationing != null) 'stationing': stationing,
            },
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'ar_open_model':
        final String query = _readStringField(
          args,
          const <String>['query', 'modelHint', 'model'],
        );
        final String label = query.isEmpty ? '打开 AR 模型' : '加载$query模型';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'ar.openModel',
            label: label,
            params: <String, Object?>{
              'query': query,
              'modelHint': query,
            },
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'filebox_search':
        final String query = _readStringField(args, const <String>['query']);
        final String label = query.isEmpty ? '打开企业网盘' : '搜索网盘「$query」';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'filebox.search',
            label: label,
            params: <String, Object?>{'query': query},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'chat_open_collection_hub':
        const String label = '打开信息收集区';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'chat.openCollectionHub',
            label: label,
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'chat_summarize_all_groups':
        final String scope = _readStringField(
          args,
          const <String>['scope'],
          fallback: 'today',
        );
        const String label = '跨群汇总今日事项';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'chat.summarizeAllGroups',
            label: label,
            params: <String, Object?>{'scope': scope, 'role': role.name},
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'chat_send_message':
        final String targetGroup = _readStringField(
          args,
          const <String>['targetGroup', 'target_group', 'group'],
          fallback: '项目协同群',
        );
        final String text = _readStringField(
          args,
          const <String>['text', 'message', 'content'],
        );
        if (text.isEmpty) {
          return null;
        }
        final String kind = _readStringField(
          args,
          const <String>['kind'],
          fallback: 'message',
        );
        final String label = kind == 'rectification_order'
            ? '派发整改单至$targetGroup'
            : '发送消息至$targetGroup';
        final String preview =
            text.length > 48 ? '${text.substring(0, 48)}…' : text;
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'chat.sendMessage',
            label: label,
            params: <String, Object?>{
              'targetGroup': targetGroup,
              'text': text,
              'kind': kind,
            },
            // Hard safety gate: external message dispatch ALWAYS requires
            // explicit 1-tap human confirmation regardless of model output.
            requiresConfirmation: true,
            confirmationSummary:
                '将向「$targetGroup」发送消息：「$preview」，请核对后 1 键确认。',
          ),
          step: '工具调用 $toolName → $label（已启用 1 键确认门禁）',
        );

      case 'nav_open_subsystem':
        final String query = _readStringField(
          args,
          const <String>['query', 'name', 'subsystemId'],
        );
        final String? subsystemId = _extractNullableString(
          args,
          const <String>['subsystemId', 'subsystem_id'],
        );
        final String displayName = _readStringField(
          args,
          const <String>['name', 'query'],
          fallback: subsystemId ?? '业务子系统',
        );
        final String label = '打开$displayName';
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'nav.openSubsystem',
            label: label,
            params: <String, Object?>{
              'query': query.isEmpty ? displayName : query,
              if (subsystemId != null) 'subsystemId': subsystemId,
              'name': displayName,
            },
          ),
          step: '工具调用 $toolName → $label',
        );

      case 'system_toggle_theme':
        final String rawMode = _readStringField(
          args,
          const <String>['mode', 'theme'],
          fallback: 'toggle',
        ).toLowerCase();
        final String mode = switch (rawMode) {
          'dark' => 'dark',
          'light' => 'light',
          _ => 'toggle',
        };
        final String label = switch (mode) {
          'dark' => '切换深色模式',
          'light' => '切换浅色模式',
          _ => '切换外观主题',
        };
        return (
          action: MobileClientAction(
            actionId: actionId,
            type: 'system.toggleTheme',
            label: label,
            params: <String, Object?>{'mode': mode, 'theme': mode},
          ),
          step: '工具调用 $toolName → $label',
        );

      default:
        return null;
    }
  }

  static Map<String, Object?> _parseToolArguments(Object? rawArgs) {
    if (rawArgs is Map<Object?, Object?>) {
      return _normalizeMap(rawArgs);
    }
    if (rawArgs is String) {
      final String trimmed = rawArgs.trim();
      if (trimmed.isEmpty) {
        return const <String, Object?>{};
      }
      try {
        final Object? decoded = jsonDecode(trimmed);
        if (decoded is Map<Object?, Object?>) {
          return _normalizeMap(decoded);
        }
      } catch (_) {
        return const <String, Object?>{};
      }
    }
    return const <String, Object?>{};
  }

  static String _resolveReplyText({
    required String rawContent,
    required List<MobileClientAction> actions,
  }) {
    if (rawContent.isNotEmpty) {
      return rawContent;
    }
    if (actions.isEmpty) {
      return '已完成处理。';
    }
    final List<MobileClientAction> instant = actions
        .where((MobileClientAction a) => !a.requiresConfirmation)
        .toList(growable: false);
    final List<MobileClientAction> confirm = actions
        .where((MobileClientAction a) => a.requiresConfirmation)
        .toList(growable: false);
    final StringBuffer buf = StringBuffer();
    if (instant.isNotEmpty) {
      buf.write(
        '已为您执行：${instant.map((MobileClientAction a) => a.label).join('、')}。',
      );
    }
    if (confirm.isNotEmpty) {
      if (buf.isNotEmpty) {
        buf.write('\n');
      }
      buf.write(
        '以下外发写操作需要您 1 键确认后再发出：${confirm.map((MobileClientAction a) => a.label).join('、')}。',
      );
    }
    return buf.toString();
  }

  static String _resolveSpokenSummary({
    required String rawContent,
    required String replyText,
    required List<MobileClientAction> actions,
  }) {
    if (rawContent.isEmpty && actions.isNotEmpty) {
      final List<MobileClientAction> confirm = actions
          .where((MobileClientAction a) => a.requiresConfirmation)
          .toList(growable: false);
      final List<MobileClientAction> instant = actions
          .where((MobileClientAction a) => !a.requiresConfirmation)
          .toList(growable: false);
      if (confirm.isNotEmpty && instant.isEmpty) {
        return '已准备好${confirm.first.label}，请确认后发出。';
      }
      return '已完成${actions.map((MobileClientAction a) => a.label).take(3).join('、')}。';
    }
    final String plain = replyText
        .replaceAll(RegExp(r'[#*`>_]+'), '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    if (plain.length <= 90) {
      return plain;
    }
    return '${plain.substring(0, 88)}…';
  }

  static Map<String, Object?> _normalizeMap(Map<Object?, Object?> raw) {
    final Map<String, Object?> out = <String, Object?>{};
    for (final MapEntry<Object?, Object?> entry in raw.entries) {
      if (entry.key != null) {
        out[entry.key.toString()] = entry.value;
      }
    }
    return out;
  }

  static double? _readDouble(Map<String, Object?> map, List<String> keys) {
    for (final String key in keys) {
      final Object? val = map[key];
      if (val is num) {
        return val.toDouble();
      }
      if (val is String) {
        final double? parsed = double.tryParse(val.trim());
        if (parsed != null) {
          return parsed;
        }
      }
    }
    return null;
  }

  static bool? _readBool(Map<String, Object?> map, List<String> keys) {
    for (final String key in keys) {
      final Object? val = map[key];
      if (val is bool) {
        return val;
      }
      if (val is String) {
        final String lower = val.trim().toLowerCase();
        if (lower == 'true' || lower == '1') {
          return true;
        }
        if (lower == 'false' || lower == '0') {
          return false;
        }
      }
    }
    return null;
  }

  static String? _extractNullableString(
    Map<String, Object?> map,
    List<String> keys,
  ) {
    final String value = _readStringField(map, keys);
    return value.isEmpty ? null : value;
  }

  static String _fmtNum(double value) {
    return value == value.roundToDouble()
        ? value.round().toString()
        : value.toStringAsFixed(1);
  }
}

String _readStringField(
  Map<String, Object?> json,
  List<String> keys, {
  String fallback = '',
}) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is String) {
      final String trimmed = value.trim();
      if (trimmed.isNotEmpty) {
        return trimmed;
      }
    } else if (value is num || value is bool) {
      return value.toString();
    }
  }
  return fallback;
}
