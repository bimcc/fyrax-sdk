/// Native Flutter AI Copilot & FyraHarness Server Mode module for FyraX-Mobile.
///
/// Exports immutable domain contracts, the [HarnessServerClient] SSE/approval
/// transport, offline-capable [LocalIntentRouter], reactive [CopilotController],
/// and compact voice/drawer widgets ([CopilotVoiceFab], [ArVoiceQuickBar],
/// [CopilotSheet]).
library;

export 'src/copilot_controller.dart';
export 'src/copilot_models.dart';
export 'src/harness_server_client.dart';
export 'src/local_intent_router.dart';
export 'src/openai_compatible_client.dart';
export 'src/trusted_bff_signer.dart';
export 'src/ui/copilot_ui.dart';
