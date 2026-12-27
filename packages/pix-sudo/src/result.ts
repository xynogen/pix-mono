/** sudo_run result details, and the fields every result of one call shares. */

import { type GatedResultDetails, gatedBase } from "@xynogen/pix-pretty/shell-tool";

export type SudoErrorKind = "no-ui" | "authentication" | "execution" | "no-result" | "exit-code";

export interface SudoResultDetails extends GatedResultDetails {
	_type: "sudoResult";
	errorKind?: SudoErrorKind;
}

export type SudoDetailFields = Omit<SudoResultDetails, "_type" | "command" | "reason">;

export function sudoBase(command: string, reason: string | undefined) {
	return gatedBase({ _type: "sudoResult" as const, command }, reason);
}
