import { expect, test } from "bun:test";
import { heredocSegments } from "../src/command-preview.ts";

test("cuts Python and JS bodies and gives the command back when joined", () => {
	const command = "cat > a.py <<'E'\nimport re\nE\npython3 a.py\nnode <<J\n1\nJ";
	const segments = heredocSegments(command);
	expect(segments.map((s) => s.language)).toEqual([
		undefined,
		"python",
		undefined,
		"ts",
		undefined,
	]);
	expect(segments.map((s) => s.code).join("\n")).toBe(command);
});

test("leaves other and unclosed heredocs, and `<<` inside a body, as shell", () => {
	for (const command of ["cat > notes <<E\npython3 <<X\nhi\nX\nE", "python3 <<E\nprint(1)", "ls"])
		expect(heredocSegments(command)).toEqual([{ code: command }]);
});
