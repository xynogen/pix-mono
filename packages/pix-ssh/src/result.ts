/** ssh_run result details, and the fields every result of one call shares. */

import { type GatedResultDetails, gatedBase } from "@xynogen/pix-pretty/shell-tool";

export type SshErrorKind =
	| "no-ui"
	| "auth-ssh"
	| "auth-sudo"
	| "host-key"
	| "execution"
	| "no-result"
	| "exit-code";

export interface SshResultDetails extends GatedResultDetails {
	_type: "sshResult";
	host: string;
	sudo?: boolean;
	errorKind?: SshErrorKind;
	/** How this call authenticated: SSH key/agent, or a login password. */
	auth?: "key" | "password";
	/** Whether this call opened a new connection or reused a live master. */
	connection?: "new" | "reused";
}

export type SshDetailFields = Omit<
	SshResultDetails,
	"_type" | "command" | "host" | "sudo" | "reason"
>;

export function sshBase(
	{ command, sudo, reason }: { command: string; sudo: boolean; reason?: string },
	host: string,
) {
	return gatedBase({ _type: "sshResult" as const, command, host, sudo }, reason);
}
