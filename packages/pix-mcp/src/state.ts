import type { ExtensionContext } from "@xynogen/pix-runtime/host";
import type { ProjectAccess } from "./config.ts";
import type { ConsentManager } from "./consent-manager.ts";
import type { McpLifecycleManager } from "./lifecycle.ts";
import type { McpServerManager } from "./server-manager.ts";
import type { McpConfig, ToolMetadata, UiSessionMessages, UiStreamSummary } from "./types.ts";
import type { UiResourceHandler } from "./ui-resource-handler.ts";
import type { UiServerHandle } from "./ui-server.ts";

interface CompletedUiSession {
	serverName: string;
	toolName: string;
	completedAt: Date;
	reason: string;
	messages: UiSessionMessages;
	stream?: UiStreamSummary;
}

type SendMessageFn = (
	message: {
		customType: string;
		content: Array<{ type: "text"; text: string }>;
		display?: string;
		details?: unknown;
	},
	options?: { triggerTurn?: boolean },
) => void;

export interface McpExtensionState {
	manager: McpServerManager;
	lifecycle: McpLifecycleManager;
	toolMetadata: Map<string, ToolMetadata[]>;
	onToolMetadataChanged?: () => void;
	config: McpConfig;
	projectAccess: ProjectAccess;
	failureTracker: Map<string, number>;
	uiResourceHandler: UiResourceHandler;
	consentManager: ConsentManager;
	uiServer: UiServerHandle | null;
	completedUiSessions: CompletedUiSession[];
	openBrowser: (url: string) => Promise<void>;
	ui?: ExtensionContext["ui"];
	/** Run mode: an RPC client cannot show an MCP UI app or theme colors. */
	mode?: ExtensionContext["mode"];
	sendMessage?: SendMessageFn;
}
