/** The `@` picker's inserted token. */

import { chipTag } from "@xynogen/pix-pretty/chips";

/** Picked paths use the shared `<path>` chip tag. pix-display renders it as a chip. */
export function pathToken(path: string): string {
	return `${chipTag.path(path)} `;
}
