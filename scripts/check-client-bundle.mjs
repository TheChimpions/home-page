/**
 * Fails the build when a secret has reached the files a browser downloads.
 *
 *   node scripts/check-client-bundle.mjs        # after `next build`
 *
 * It exists because the Helius key once shipped to every visitor inside a
 * NEXT_PUBLIC_ variable. Two things are looked for under .next/static:
 *
 *   1. the value of any environment variable that is not NEXT_PUBLIC_ and
 *      whose name says it is a secret (KEY, TOKEN, SECRET, AUTH, PASSWORD,
 *      WEBHOOK), or a *_URL whose value carries a credential;
 *   2. anything shaped like a key in a URL (`api-key=<value>`), whatever
 *      variable it came from.
 *
 * Nothing found is printed: only the file and the name of what matched.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const STATIC_DIR = ".next/static";
const SECRET_NAME = /KEY|TOKEN|SECRET|AUTH|PASSWORD|WEBHOOK/;
/**
 * Build tooling sets variables that are named like secrets and are not:
 * on Vercel, TURBO_CI_VENDOR_ENV_KEY holds the name of another variable, which
 * the bundle contains as ordinary text, and it failed the first deploy.
 */
const TOOLING_NAME = /^(TURBO_|NX_|npm_)/;
/** A value that is itself a variable name (FOO_BAR) is a pointer, not a secret. */
const VARIABLE_NAME = /^[A-Z][A-Z0-9_]*$/;

/** A URL is a secret only when it carries one: user:password@ or a query. */
function urlCarriesCredential(value) {
  try {
    const url = new URL(value);
    return url.username !== "" || url.password !== "" || url.search !== "";
  } catch {
    return false;
  }
}

function isSecret(name, value) {
  if (name.startsWith("NEXT_PUBLIC_") || TOOLING_NAME.test(name)) return false;
  if (typeof value !== "string" || value.length < MIN_SECRET_LENGTH) return false;
  if (VARIABLE_NAME.test(value)) return false;
  if (SECRET_NAME.test(name)) return true;
  return name.endsWith("_URL") && urlCarriesCredential(value);
}
/** Shorter values are flags and ids, and would match by accident. */
const MIN_SECRET_LENGTH = 16;
const KEY_IN_URL = /api[-_]?key=[A-Za-z0-9-]{16,}/i;

for (const file of [".env.local", ".env.production.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Not there: the variables come from the environment, as on Vercel.
  }
}

const secrets = Object.entries(process.env).filter(([name, value]) =>
  isSecret(name, value),
);

function* files(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(js|mjs|css|json|map|html|txt)$/.test(entry)) yield path;
  }
}

let scanned = 0;
const found = [];
try {
  for (const path of files(STATIC_DIR)) {
    scanned++;
    const text = readFileSync(path, "utf8");
    for (const [name, value] of secrets) {
      if (text.includes(value)) found.push(`${path}: the value of ${name}`);
    }
    if (KEY_IN_URL.test(text)) found.push(`${path}: a key in a URL (api-key=…)`);
  }
} catch (error) {
  process.stderr.write(
    `check-client-bundle: cannot read ${STATIC_DIR} (${error.code ?? error.message}). Run it after \`next build\`.\n`,
  );
  process.exit(1);
}

if (found.length > 0) {
  process.stderr.write(
    `check-client-bundle: secrets found in the browser bundle:\n  ${found.join("\n  ")}\n` +
      "Anything under .next/static is public. Keep the value in a variable without the NEXT_PUBLIC_ prefix and use it on the server only.\n",
  );
  process.exit(1);
}

process.stdout.write(
  `check-client-bundle: ${scanned} files, ${secrets.length} secret values checked, none in the browser bundle.\n`,
);
