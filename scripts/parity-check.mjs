#!/usr/bin/env node
/**
 * WildwoodComponents parity check.
 *
 * Guards the two "must-match" parity dimensions between the .NET, JS, and Swift stacks:
 *   1. Storage key names (ww_ prefix)   (HARD CHECK — exits non-zero on mismatch)
 *   2. Backend API endpoint paths       (REPORT — heuristic, printed for review)
 *
 * Run:  node scripts/parity-check.mjs
 * Optionally override repo roots:  node scripts/parity-check.mjs <netDevRoot> <jsDevRoot> <swiftDevRoot>
 * Quiet mode (storage-key result only; used by git hooks):  add --quiet
 *
 * The Swift repo is optional: when its root is absent the check runs 2-way
 * (.NET + JS) so the script stays usable on checkouts without the Swift tree.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const argv = process.argv.slice(2);
const QUIET = argv.includes('--quiet') || argv.includes('-q');
const positional = argv.filter((a) => !a.startsWith('-'));
const NET_ROOT = positional[0] ?? 'C:/Development/WildwoodComponents.Net/Dev';
const JS_ROOT = positional[1] ?? 'C:/Development/WildwoodComponents.JS/Dev';
const SWIFT_ROOT = positional[2] ?? 'C:/Development/WildwoodComponents.Swift/Dev';

const IGNORE = new Set([
  'node_modules', 'bin', 'obj', 'dist', '.git', '.vs', '__tests__',
  // Swift build output and test sources (Tests mirrors the __tests__ exclusion)
  '.build', '.swiftpm', 'DerivedData', 'Tests',
  // JS e2e specs use route-name literals ('messaging', 'subscription') that are
  // not endpoints — excluding them keeps the generic literal extraction precise.
  'e2e',
]);

function walk(dir, exts) {
  let files = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const e of entries) {
    if (IGNORE.has(e.name)) continue;
    const p = join(dir, e.name);
    // Test projects assert on endpoint strings with fixture ids ('app-tiers/app-1') —
    // exclude *.Tests dirs (e.g. WildwoodComponents.Tests) like __tests__/Tests.
    if (e.isDirectory()) {
      if (!e.name.endsWith('.Tests')) files = files.concat(walk(p, exts));
    }
    // Storybook titles ('ai/AIChatComponent') and test/spec fixture literals look
    // like endpoint paths — skip those files.
    else if (exts.includes(extname(e.name)) && !/\.(stories|test|spec)\./.test(e.name)) {
      files.push(p);
    }
  }
  return files;
}

function readAll(root, exts) {
  return walk(root, exts).map((f) => readFileSync(f, 'utf8')).join('\n');
}

// ---------- 1. Storage keys (ww_-prefixed) ----------
// Server-side .NET ww_ names that are NOT browser localStorage keys and so have no
// JS localStorage counterpart: auth-cookie token property names in
// WildwoodComponents.Razor/Authentication/AuthCookieTokenHelper.cs. Excluded so the
// localStorage parity check stays precise.
const NET_NON_LOCALSTORAGE = new Set(['ww_access_token', 'ww_refresh_token', 'ww_token_expiry']);

// First-party COOKIE names (not browser localStorage keys) that are managed in JS for every web
// host and have no native/Swift counterpart. Excluded from all stacks so the localStorage parity
// check stays precise. ww_consent is the Consent SDK's first-party consent cookie.
const COOKIE_NAMES = new Set(['ww_consent']);

// Web-only SESSIONSTORAGE keys. ww_attribution_session is the attribution funnel's pre-consent
// tab-session mirror (JS #33, .NET #28, 2026-09-28): it only exists because a browser visitor can
// be undecided about consent across a reload. .NET's copy lives in the browser engines
// (Blazor wwwroot/js/wildwood-attribution.js, Razor wwwroot/js/attribution.js), outside the
// .cs-only walker, and Swift has no sessionStorage and no pre-consent tab session. Excluded from
// the localStorage comparison, but still HARD-checked below: each key must appear in both the JS
// sources and the .NET wwwroot scripts, so the two web engines cannot drift on the name.
const WEB_SESSION_STORAGE = new Set(['ww_attribution_session']);

function wwKeys(text, exclude = new Set()) {
  const set = new Set();
  const re = /['"`](ww_[a-zA-Z0-9_]+)['"`]/g;
  let m;
  while ((m = re.exec(text))) {
    if (!exclude.has(m[1])) set.add(m[1]);
  }
  return set;
}

// ---------- 2. Endpoint paths ----------
const KNOWN_ROOTS = [
  'auth', 'app-tiers', 'app-tier-addons', 'ai', 'messaging', 'messages',
  'notifications', 'disclaimers', 'disclaimeracceptance', 'payment',
  'paymenttransactions', 'twofactor', 'webauthn', 'userregistration',
  'registrationtokens', 'appcomponentconfigurations', 'users',
  // 'documents' — tenant DocumentService (JS PR #5; ported to .NET + Swift July 2026).
  // Heads-up: JS assembles document URLs through a private DocumentService.url() helper
  // (`${base}/documents${path}`), so — like the notification-inbox and ai-flow-subscription
  // services — its paths are never root-anchored quoted literals and won't be extracted.
  // The .NET (`$"{_apiBaseUrl}/documents/..."`) and Swift (`"api/documents/..."`) literals
  // ARE extracted, so `documents/*` shows as one-sided "missing from JS". That is a KNOWN
  // JS-helper extractor blind spot (see the note below), NOT a real gap — the reason to
  // track 'documents' anyway is to catch .NET-vs-Swift path divergence between the two
  // fresh ports.
  'documents',
  // 'subscription' has NO backend controller — the legacy SubscriptionService
  // was deleted from both stacks (June 2026); any hit here is a regression.
  'subscription',
  // 'stt' — speech-to-text (`POST api/stt/transcribe`). Added .NET-first (Blazor AIService +
  // Razor WildwoodAIChatService), then JS core AIService and Swift WildwoodCore AIService in the
  // Sept-2026 regsub sync. All three write the full literal, so it is a clean 3-way root.
  'stt',
  // 'consent' — `consent/config` + `consent/record`, written as full literals by all three
  // (Razor WildwoodConsentService, core consentService.ts, WildwoodCore ConsentService.swift).
  'consent',
  // 'attribution' — Campaign Attribution. The .NET capture/beacon engine is BROWSER-side
  // (wwwroot/js), which this script's .cs-only walker cannot read, so `attribution/touch` prints
  // one-sided (documented case 5 below). `attribution/claim`, `attribution/events` and (since the
  // WebForms funnel config gate, 2026-09-29) `attribution/config` are extractable in every stack
  // and checked 3-way.
  'attribution',
  // 'account' — AccountController: deletion and data export, full literals in every stack. The
  // ASP.NET page paths in documented case 6 share the root.
  'account',
];

// ---------- Known one-sided endpoints (advisory-report false positives) ----------
// The endpoint report below is heuristic and one-sided entries are expected in the
// documented cases. These are NOT client bugs; they are recorded here so the report stays
// interpretable and future maintainers don't "fix" a non-problem:
//
//   1. HELPER-ASSEMBLED URLs (extractor blind spot) — several services build a URL from a base
//      held in a private helper (JS `url()`/`apiBase()`; .NET `BaseRoute()`), passing only the
//      tail segment at the call site. The root and the tail never appear in one string literal,
//      so the extractor cannot reconstruct them. The paths DO match across stacks; only where
//      they are extractable differs:
//        · JS extracts ZERO paths for notifications/*, documents/*, and ai/flows/subscriptions*
//          (all assembled via a helper) — they always print "missing from JS".
//        · .NET builds the subscription SUB-paths as `$"{BaseRoute()}/{id}/enable"`, so only the
//          base `ai/flows/subscriptions` extracts (from BaseRoute()'s own literal); the /{},
//          /{}/enable, /{}/disable, /{}/latest-run variants print "missing from .NET".
//        · Swift writes full literals, but the bare list/upload roots ("api/documents",
//          "api/ai/flows/subscriptions") have no trailing `/segment`, which GENERIC_LITERAL
//          intentionally requires (so bare route-name strings don't match) — so bare `documents`
//          prints "missing from Swift".
//      All verified equivalent by reading the services directly. See KNOWN_BENIGN_ONE_SIDED below.
//
//   2. PAYMENT DEMO ENDPOINTS — `payment/process`, `payment/refund`, `payment/status/{}` exist
//      only in .NET PaymentService.cs, which documents them as HOST-supplied endpoints for the
//      raw-card PaymentFormComponent demo, explicitly NOT built-in WildwoodAPI routes. The real
//      cross-stack flow (`payment/initiate` / `payment/confirm` / `payment/validate-*-receipt`)
//      is fully at parity. `payment/process` is not the same logical op as initiate/confirm.
//
//   3. RAZOR SERVER-RENDER VARIANT — `registrationtokens/validate-detailed/{}` is called only by
//      .NET Razor (WildwoodRegistrationService) to prefetch rich token info for server-side page
//      rendering. Blazor, JS, and Swift all use the lightweight boolean `validate-simple/{}` (at
//      parity). This is an idiomatic divergence, not a client bug.
//
//   4. SERVER-ONLY SEEDER COMPONENT — `appcomponentconfigurations/{}/seeder-configuration`,
//      `.../seeder/ledger`, `.../seeder/history` are the Seeder's ledger/history/config routes.
//      The Seeder is a server-side app-data provisioning harness (CompanyAdmin service-account
//      login, startup seeding) that ships in .NET `WildwoodComponents.Shared/Seeder` and JS
//      `@wildwood/node` (the server SDK, alongside AdminClient). It has NO browser/mobile client
//      counterpart — the Swift stack is a pure iOS client with no server host, the same reason
//      `@wildwood/node` itself has no Swift equivalent. So these three routes are legitimately
//      present in .NET + JS and absent from Swift. Not drift; a server-only component by design.
//
//   5. .NET ATTRIBUTION ENGINE LIVES IN wwwroot/js (extractor file-set blind spot) —
//      `attribution/config` and `attribution/touch` are the Campaign Attribution engine's config
//      fetch and its landing beacon. JS (`core/attribution/attributionService.ts`) and Swift
//      (`WildwoodCore/Attribution/AttributionService.swift`) call them from a service the walker
//      reads. .NET's engine is deliberately BROWSER-side — `WildwoodComponents.Blazor/wwwroot/js/
//      wildwood-attribution.js` and `WildwoodComponents.Razor/wwwroot/js/attribution.js`, which is
//      also the copy WebForms packs — and this script walks only `.cs` files for the .NET root, so
//      neither literal can be extracted there. Verified 2026-09-20 by reading all four sources:
//      the same GET `attribution/config?appId=` (anonymous) and the same POST
//      `attribution/touch?appId=` beacon (body `{appId, visitorKey, touch, platform}`) in every
//      stack. `attribution/claim` IS 3-way extractable (Blazor AttributionServiceExtensions,
//      Razor WildwoodAttributionService, core authService.ts, Swift AuthService) and stays under
//      the normal check. UPDATE 2026-09-29: WebForms' server-side funnel `Track` now gates on the
//      app config and fetches `attribution/config?appId=` from C# (WildwoodAttribution.cs), so that
//      path extracts in .NET too and left the benign list; only `attribution/touch` remains here.
//
//   6. ASP.NET PAGE PATHS UNDER `account/` — login, logout, accessdenied and externallogin are the
//      HOST's own pages (Razor's middleware, cookie events and external-login default; WebForms'
//      module). They are not API calls. `account/login\\` is the same login path inside an escaped
//      JSON string.

// Normalized one-sided endpoints that are documented-benign per the cases above. The report
// partitions these out of the "REVIEW" list so a genuine divergence stands out (they are still
// counted and summarized, never silently hidden). Add an entry ONLY after verifying — by reading
// the services — that the endpoint truly matches across stacks and merely fails to extract
// somewhere. Anything one-sided and NOT in this set prints under "REVIEW" as a real signal.
const KNOWN_BENIGN_ONE_SIDED = new Set([
  // Helper-assembled (JS url() / .NET BaseRoute()) + Swift bare-root literal skips:
  'notifications/count', 'notifications/preferences', 'notifications/read-all',
  'notifications/{}', 'notifications/{}/read',
  'documents', 'documents/{}', 'documents/{}/text', 'documents/{}/download',
  'ai/flows/subscriptions', 'ai/flows/subscriptions/{}', 'ai/flows/subscriptions/{}/enable',
  'ai/flows/subscriptions/{}/disable', 'ai/flows/subscriptions/{}/latest-run',
  // .NET PaymentFormComponent host-supplied demo endpoints (not Wildwood routes):
  'payment/process', 'payment/refund', 'payment/status/{}',
  // Razor server-render-only token-detail variant (others use validate-simple):
  'registrationtokens/validate-detailed/{}',
  // Server-only Seeder component (.NET Shared + @wildwood/node); no Swift/iOS-client
  // counterpart — same class as @wildwood/node having no Swift equivalent (case 4 above):
  'appcomponentconfigurations/{}/seeder-configuration',
  'appcomponentconfigurations/{}/seeder/ledger',
  'appcomponentconfigurations/{}/seeder/history',
  // .NET's attribution capture/beacon engine is browser-side (wwwroot/js), outside this script's
  // .cs-only file set for the .NET root (case 5 above); the paths themselves match 3-way:
  // (`attribution/config` left this list 2026-09-29: WebForms' WildwoodAttribution.GetConfigAsync
  // now fetches it from C#, so it extracts in all three stacks and is checked 3-way.)
  'attribution/touch',
  // Host page paths in Razor and WebForms, not API calls (case 6 above):
  'account/login', 'account/login\\', 'account/logout', 'account/accessdenied', 'account/externallogin',
]);

function normEndpoint(p) {
  let s = p
    .replace(/\\\((?:[^()]|\([^()]*\))*\)/g, '{}') // Swift interpolation \(expr) (one nesting level)
    .replace(/\$\{[^}]*\}/g, '{}') // JS interpolation
    .replace(/\{[^}]*\}/g, '{}') //   .NET interpolation / route tokens
    .replace(/\?.*$/, '') //          query string
    .replace(/^\/+/, '') //           leading slash
    .replace(/^\{\}\//, '') //        interpolated base-url prefix ($"{_apiBaseUrl}/...")
    .replace(/^api\//, '') //         api/ prefix (.NET base addr already has it)
    .replace(/([^/])\{\}$/, '$1') //  trailing same-segment interpolation (`sessions${qs}`)
    .replace(/\/+$/, '') //           trailing slash
    .toLowerCase();
  return s;
}

function endpoints(text, regexes) {
  const set = new Set();
  for (const re of regexes) {
    let m;
    while ((m = re.exec(text))) {
      const n = normEndpoint(m[1]);
      const root = n.split('/')[0];
      if (KNOWN_ROOTS.includes(root)) set.add(n);
    }
  }
  return set;
}

// Generic endpoint-literal extraction: any quoted single-line literal that is an API
// path rooted at a known controller root (optionally 'api/'-prefixed), regardless of
// the call-site idiom. This catches URL shapes no per-callsite regex anticipates —
// ternaries picking an endpoint into a const, helper-function arguments, `url =`
// assemblies — which previously went silently missing from the report (e.g. JS
// payment/validate-apple-receipt behind a ternary). A '/' after the root is required
// so bare route names ('messaging') and view-state strings ('disclaimers') don't
// match; whitespace is excluded so quoted prose and multi-line templates don't.
const ROOT_ALT = KNOWN_ROOTS.join('|');
const GENERIC_LITERAL = (quotes) =>
  // Case-insensitive: some stacks write PascalCase roots ('api/AppComponentConfigurations/…');
  // normEndpoint lowercases afterwards, so matching must not be stricter than normalization.
  new RegExp(`[${quotes}](/?(?:api/)?(?:${ROOT_ALT})/[^${quotes}\\s]+)[${quotes}]`, 'gi');

const JS_EP = [
  GENERIC_LITERAL("`'\""),
  // Interpolated-prefix URLs the generic rule can't anchor: AIFlowService's fetch
  // transport builds `${this.apiBase(options)}/ai/flows...` template literals
  // (SSE needs a raw stream, so it bypasses the shared HttpClient verbs).
  /[`]\$\{this\.apiBase\((?:[^()]|\([^()]*\))*\)\}(\/[^`]+)[`]/g,
];
const NET_EP = [
  GENERIC_LITERAL('"'),
  // Interpolated-prefix URLs the generic rule can't anchor, e.g.
  // `$"{_apiBaseUrl}/ai/flows/..."` (verb-call or `var url =` alike).
  /\$"\{[^}]*\}(\/[^"\s]+)"/g,
];
const SWIFT_EP = [
  GENERIC_LITERAL('"'),
];

function diff(a, b) {
  return [...a].filter((x) => !b.has(x)).sort();
}

// ---------- run ----------
if (!existsSync(NET_ROOT) || !existsSync(JS_ROOT)) {
  console.error(`✗ Repo root not found.\n  .NET: ${NET_ROOT}\n  JS:   ${JS_ROOT}`);
  process.exit(2);
}
const HAS_SWIFT = existsSync(SWIFT_ROOT);
if (!HAS_SWIFT && !QUIET) {
  console.log(`(Swift root not found at ${SWIFT_ROOT} — running 2-way .NET/JS check)\n`);
}

const netCs = readAll(NET_ROOT, ['.cs']);
const jsTs = readAll(JS_ROOT, ['.ts', '.tsx']);
const swiftSrc = HAS_SWIFT ? readAll(SWIFT_ROOT, ['.swift']) : '';

// [stackName, keySet, endpointSet]
const NOT_LOCALSTORAGE = new Set([...COOKIE_NAMES, ...WEB_SESSION_STORAGE]);
const stacks = [
  ['.NET', wwKeys(netCs, new Set([...NET_NON_LOCALSTORAGE, ...NOT_LOCALSTORAGE])), endpoints(netCs, NET_EP)],
  ['JS', wwKeys(jsTs, NOT_LOCALSTORAGE), endpoints(jsTs, JS_EP)],
];
if (HAS_SWIFT) {
  stacks.push(['Swift', wwKeys(swiftSrc, NOT_LOCALSTORAGE), endpoints(swiftSrc, SWIFT_EP)]);
}

// The .NET browser engines (wwwroot/js, vendored *.min.js excluded) — read only for the
// web-sessionStorage check, never for endpoints.
const netWebJs = walk(NET_ROOT, ['.js'])
  .filter((f) => /[\\/]wwwroot[\\/]/.test(f) && !f.endsWith('.min.js'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

const keyUnion = new Set(stacks.flatMap(([, keys]) => [...keys]));
let keysOk = true;

console.log('=== Storage keys (ww_) ===');
console.log(`  ${stacks.map(([name, keys]) => `${name}: ${keys.size}`).join('   ')}`);
for (const [name, keys] of stacks) {
  const missing = diff(keyUnion, keys);
  if (missing.length) {
    keysOk = false;
    console.log(`  ✗ missing in ${name}: ${missing.join(', ')}`);
  }
}
const jsAllKeys = wwKeys(jsTs);
const netWebKeys = wwKeys(netWebJs);
for (const key of WEB_SESSION_STORAGE) {
  const where = [['JS', jsAllKeys], ['.NET wwwroot/js', netWebKeys]].filter(([, s]) => !s.has(key)).map(([n]) => n);
  if (where.length) {
    keysOk = false;
    console.log(`  ✗ web sessionStorage key ${key} missing in: ${where.join(', ')}`);
  }
}
console.log(keysOk ? '  ✓ storage keys aligned' : '  ✗ STORAGE KEY MISMATCH');

if (!QUIET) {
  console.log('\n=== Endpoint paths (heuristic report) ===');
  console.log(`  ${stacks.map(([name, , ep]) => `${name}: ${ep.size}`).join('   ')}`);
  console.log('  One-sided entries are partitioned below. Anything under REVIEW is a real signal');
  console.log('  (the same logical op on different paths is a bug); documented extraction');
  console.log('  artifacts / legitimate one-sided routes are summarized under "known-benign".');

  const epUnion = new Set(stacks.flatMap(([, , ep]) => [...ep]));
  let reviewCount = 0;
  let benignCount = 0;
  for (const [name, , ep] of stacks) {
    const missing = diff(epUnion, ep);
    if (!missing.length) continue;
    const review = missing.filter((e) => !KNOWN_BENIGN_ONE_SIDED.has(e));
    benignCount += missing.length - review.length;
    if (review.length) {
      reviewCount += review.length;
      console.log(`\n  ⚠ Missing from ${name} — REVIEW (present in another stack):\n    ${review.join('\n    ')}`);
    }
  }

  if (reviewCount === 0) {
    console.log('\n  ✓ No unexpected endpoint divergences.');
  }
  if (benignCount) {
    console.log(`\n  ${benignCount} known-benign one-sided entr${benignCount === 1 ? 'y' : 'ies'} suppressed`);
    console.log('  (see "Known one-sided endpoints" / KNOWN_BENIGN_ONE_SIDED above):');
    console.log('    • JS assembles notifications/*, documents/*, ai/flows/subscriptions* via a private');
    console.log('      url() helper; .NET assembles the subscription sub-paths via BaseRoute(); Swift\'s');
    console.log('      bare documents list/upload literal has no trailing /segment — none extract there.');
    console.log('    • payment/process|refund|status — .NET PaymentFormComponent host-demo endpoints.');
    console.log('    • registrationtokens/validate-detailed/{} — Razor server-render-only variant.');
    console.log('    • appcomponentconfigurations/{}/seeder-configuration|seeder/ledger|seeder/history —');
    console.log('      server-only Seeder component (.NET Shared + @wildwood/node); no Swift/iOS client.');
    console.log('    • attribution/touch — .NET\'s attribution engine is browser-side (wwwroot/js),');
    console.log('      outside the .cs-only walker; attribution/claim is checked 3-way as normal.');
    console.log('    • account/login|logout|accessdenied|externallogin — host page paths in .NET, not API calls.');
  }
}

// Hard-fail only on the precise check (storage keys). Endpoints are advisory.
process.exit(keysOk ? 0 : 1);
