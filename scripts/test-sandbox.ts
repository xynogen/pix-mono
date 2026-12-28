/**
 * Bun test preload: point every home/agent-dir lookup at a throwaway folder
 * before any test module loads, so no test can read or write the real
 * `~/.pi/agent` (Windows `os.homedir()` follows USERPROFILE, not HOME).
 * Tests that set their own HOME/agent dir still override this.
 */
import { afterAll } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Windows CI sets TEMP to an 8.3 short path (C:\Users\RUNNER~1). Code that resolves real
// paths returns the long name, so tests comparing the two would differ. Use the long form.
if (process.platform === "win32") {
	const temp = realpathSync.native(tmpdir());
	process.env.TEMP = temp;
	process.env.TMP = temp;
}

// `--isolate` runs this preload once per test file and keeps the env, so remember the real
// temp root: without it each sandbox would nest inside the previous, already removed one.
const tempRoot = process.env.PIX_TEST_TMPROOT ?? tmpdir();
process.env.PIX_TEST_TMPROOT = tempRoot;
const home = mkdtempSync(join(tempRoot, "pix-test-home-"));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.PI_CODING_AGENT_DIR = join(home, ".pi", "agent");
// Temp files that tests and the code under test create live here, so one removal clears them.
const temp = join(home, "tmp");
mkdirSync(temp);
process.env.TMPDIR = temp;
process.env.TEMP = temp;
process.env.TMP = temp;
afterAll(() => rmSync(home, { recursive: true, force: true }));

// User settings in the shell must not change test results. CI has none of these,
// so a developer machine must match it. Tests that need one set it themselves.
for (const key of [
	"NINEROUTER_URL",
	"NINEROUTER_KEY",
	"ROUTER_API_BASE",
	"ROUTER_API_KEY",
	"PRETTY_ICONS",
])
	delete process.env[key];
