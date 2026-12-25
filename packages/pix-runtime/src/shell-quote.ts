/** Single-quote a value for safe embedding in a POSIX shell command. */
export function shellQuote(value: string): string {
	return `'${value.replaceAll("'", `'\\''`)}'`;
}
