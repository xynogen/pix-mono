import { isRpcHost } from "@xynogen/pix-runtime/platform";

/** An RPC client has no `/pix`, so do not send the model or the user there. */
export const panelHint = (hint: string): string => (isRpcHost() ? "" : hint);
