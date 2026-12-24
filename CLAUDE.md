# WildwoodComponents.Sync

## Overview

Coordination workspace for the WildwoodComponents ecosystem — a component library implemented in .NET, JavaScript, and Swift that provides authentication, AI, messaging, payments, subscriptions, notifications, and more.

These are completely separate technology stacks. Each project is independent with its own shared library — there is no cross-project shared code.

## Repository Structure

This repo (`WildwoodComponents.Sync`) is a meta-repository that coordinates development across three sibling projects:

| Project | Path | Description |
|---------|------|-------------|
| **WildwoodComponents.Net** | `C:\Development\WildwoodComponents.Net\Dev` | .NET 10 component library (Blazor + Razor) |
| **WildwoodComponents.JS** | `C:\Development\WildwoodComponents.JS\Dev` | TypeScript SDK monorepo (React + React Native + Node.js) |
| **WildwoodComponents.Swift** | `C:\Development\WildwoodComponents.Swift\Dev` | Swift Package Manager package (SwiftUI, iOS 26+, Swift 6 strict concurrency) |

The VS Code workspace file (`WildwoodComponents.code-workspace`) opens all projects side-by-side.

## Architecture

### .NET Architecture (WildwoodComponents.Net)

Self-contained .NET solution with its own internal shared library:

```
WildwoodComponents.Shared          ← .NET shared library: models, DTOs, utilities, machines
  ├─► WildwoodComponents.Blazor    ← Blazor interactive components (56 .razor files)
  ├─► WildwoodComponents.Razor     ← Razor ViewComponents for MVC (36 components)
  ├─► WildwoodComponents.WebForms  ← classic WebForms user controls, .NET Framework 4.8
  └─► WildwoodComponents.Testing   ← opt-in Playwright helpers over the data-ww-* DOM contract
        └─► WildwoodComponents.Testing.Smoke   ← console runner; in the solution, not a test project
```

**Two of those nine solution projects ship nothing** and arrived in the September 2026
test-automation sync. `WildwoodComponents.Testing` (net10.0) references `Microsoft.Playwright`
1.65.1 (November 2026; was 1.61.0) and `WildwoodComponents.Shared` — and nothing else of ours, because what it drives is the
DOM, not a type. No shipped UI package references it, and a test asserts that: Playwright's driver
copies roughly 100 MB of Node into the output of every project that references it, and C# has no
type-only import, so where the JS helpers keep Playwright out of the built module with
`import type`, the C# port uses **the package boundary itself**. `WildwoodComponents.Testing.Smoke`
is a console runner (`IsTestProject=false`, so `dotnet test` never picks it up) that drives the
shipped helpers against a loopback Kestrel fixture; it is in the solution and compiled by a CI step
of its own, and run by hand. See the test-automation section at the end of this file.

Count rules (verified 2026-09-20, last re-measured 2026-12-23, so the numbers are reproducible):
**Blazor** = `.razor`
files under `WildwoodComponents.Blazor/Components/` (59) minus the three `*Demo.razor`
host samples = **56** (54 → 56 in December 2026: `AccountDeletionComponent` and `PendingDeletionBanner`, from .NET #43). **Razor** = `*ViewComponent.cs` files under
`WildwoodComponents.Razor/Components/` = **36**. **WebForms** = shipped `.ascx` controls = **2**.

**Read the Blazor number the way you read the Swift one below: it is a FILE count, not a count
of user-facing components.** It went 33 → 53 in the September 2026 regsub sync without twenty new
components arriving: the rule counts every `.razor` file, and
`Components/RegistrationSubscription/` alone contributes 19 — four top-level files
(`RegistrationAndSubscriptionComponent` + the three views) and **15 `Parts/*.razor`**
(`PackGrid`, `PackPicker`, `PackCheckout`, `PackCardBody`, `PackOutcomeList`, `PlanGrid`,
`PlanSummaryCard`, `PlanChangeNotice`, `OrderSummary`, `PricingSkeleton`, `TokenPlanSummary`,
`CardSetupForm`, `PaymentModal`, `ClosedNotice`, `CatalogJsonLd`) that are internal pieces of one
component, not components a host mounts. One new user-facing component landed: see the inventory
below (27 → 28).

- **WildwoodComponents.Shared** is the .NET-internal shared library. It holds models (`AppTierModels`, `WildwoodAuthModels`, `PaymentProviderModels`, etc.), utilities (`FormatHelpers`, `TokenExpiryParser`, `SessionConstants`), and is consumed by both Blazor and Razor projects within the .NET solution. Since the September 2026 regsub sync it is also the .NET home of the **cross-stack business rules** ported from `@wildwood/core` + `@wildwood/react-shared`, so Blazor, Razor and WebForms share one copy: `CatalogHelpers` and `FormatHelpers.FormatMoney`/`TrialLabel`, `SignupParams`, `SignupRegistrationMode` (the five-row resolver), `AddOnRowRules`, `AttributionRules`, `SpeechAudioFormats`, `AppTierActionMapper`, `RegistrationSubscriptionLabels` (the 95-string label contract), and `RegistrationSubscription/` — the three pure reducers (`SignupMachine`, `PackCheckoutMachine`, `PlanChangeMachine`), `StepToken`, and (September 2026) `StepNames` — the one copy of the `data-ww-step` name table. There were three: Blazor's signup view, Razor's signup view and Blazor's plan-change driver each carried their own, and all three now delegate to it, as does `WildwoodComponents.Testing`, which is the reason it lives in Shared rather than in Blazor (the Testing package references Shared and nothing else of ours). A second copy of that table is a step name that can drift in one stack only. It also hosts the framework-neutral **Seeder** (`Seeder/`) — a server-side app-data provisioning harness (idempotent `ISeederTask`s, `SeederApiClient`, topo-sorting `SeederRunner`, auto-startup `SeederRunnerService`) that any .NET host can adopt. As of July 2026 the seeder authenticates X-API-Key-first (an app API key minted with the `tiers:manage` scope); CompanyAdmin login and pre-issued bearer tokens are deprecated fallbacks.
- **WildwoodComponents.Blazor** has its own services layer, base component class (`BaseWildwoodComponent`), JS interop scripts, and payment script providers.
- **WildwoodComponents.Razor** has its own services layer (server-side HTTP calls), ViewComponent classes, Razor views, cookie auth helpers, and middleware. It also **ships five same-origin proxy controllers** that hosts do not write: `WildwoodAccountProxyController` (`api/wildwood-account`, December 2026), `WildwoodNotificationsProxyController` (`api/wildwood-notifications`), `WildwoodAttributionProxyController` (`api/wildwood-attribution`), `WildwoodRegistrationSubscriptionProxyController` (`api/wildwood-regsub`, September 2026) and `WildwoodSpeechProxyController` (`api/wildwood-stt`, September 2026). A host must therefore call `builder.Services.AddControllers()` and `app.MapControllers()` or the browser half of those components 404s. Proxy route templates must avoid any segment that is also a WildwoodAPI controller root (`disclaimers`, `payment`, `auth`, …) unless they really forward that API path: `scripts/parity-check.mjs` extracts quoted literals from every `.cs` file and would read the template as a .NET-only endpoint. That is why the disclaimer gate's routes are `disclaimer-gate/pending|accept` and not `disclaimers/…` (the real API path is `disclaimeracceptance/…`).
- **WildwoodComponents.WebForms** (August 2026) targets **.NET Framework 4.8** — WebForms was never carried forward past it, and 4.8 is the last universal release (installs back to Windows 7 SP1 / Server 2008 R2 SP1, in-place upgrade from 4.5–4.7.2; 4.6.2–4.7.2 leave support 2027-01-12 and 4.8.1 is Windows 11 / Server 2022+ only). It consumes `WildwoodComponents.Shared` through a new `netstandard2.0` leg (the Seeder is excluded from it). Delivery is a compiled DLL plus **NuGet content**: `.ascx` user controls and `.ashx` proxy handlers whose `Inherits=`/`Class=` name compiled base classes, so consumers build nothing. See the `### WebForms rules (net48)` section in the .Net repo's CLAUDE.md before touching it — all six rules there are load-bearing: (1) `.ascx` markup carries `Inherits=` and never a `CodeFile`; (2) never render a nested `<form>`; (3) never fork the Razor `wwwroot` assets (the csproj packs them from one source of truth); (4) bearer tokens go on the request, never on the process-wide shared client; (5) **write endpoint paths as interpolated strings** — `scripts/parity-check.mjs` extracts them, and a concatenated id produces a false one-sided entry; (6) `netstandard2.0` has no `[NotNullWhen]` on `string.IsNullOrEmpty`, so use pattern form. **Phase A only** so far: Authentication and TwoFactorSettings.
- **Test Suite**: `WildwoodComponentsTestSuiteBlazor` — Blazor web app with **27** pages (25 component test pages, plus Home and Login; count rule, verified 2026-12-23: unique `@page` routes under the test-suite project).

### JS Architecture (WildwoodComponents.JS)

Self-contained pnpm monorepo with its own internal shared library:

```
@wildwood/core                   ← JS shared library: services, types, utilities (framework-agnostic TS)
  ├─► @wildwood/react-shared     ← Shared React hooks + flows/machines (business logic, no UI)
  │     ├─► @wildwood/react      ← React components + hooks (54 components, 33 hooks)
  │     └─► @wildwood/react-native ← React Native components (59 components, 35 hooks)
  └─► @wildwood/node             ← Node.js/Express middleware + admin client
```

Both UI packages also publish a `./testing` subpath beside `.` — `@wildwood/react/testing`
(Playwright helpers, Playwright imported for types only) and `@wildwood/react-native/testing`
(identifier constants and waiters over an injected driver, no runner dependency at all). Neither
subpath's exports are counted by the rules below, which read only `./components/` and `./hooks/`.

Count rules (verified 2026-09-20, last re-measured 2026-12-23): components = distinct **value** exports re-exported from
`./components/` in each package's `src/index.ts`; hooks = distinct `use*` value exports from
`./hooks/`. Type-only exports (`export type { … }` and inline `type X` specifiers) are not
counted. Two consequences worth stating, because both numbers moved a lot in the September 2026
regsub sync:

- The React and RN component counts include **internal parts re-exported for host composition**,
  not only mountable components: the shared sub-components the rule already covered (`TierCard*`,
  the six admin panels, `LoadingSpinner`, `ErrorBoundary`, `ProtectedRoute`) and now the regsub
  parts (`ClosedNotice`, `PaymentModal`, RN's `PlanChangeNotice`, `CancelResultNotice`). React's
  49 also includes **three non-component values that happen to live under `./components/`** —
  `DEFAULT_REGISTRATION_SUBSCRIPTION_LABELS`, `formatRegistrationSubscriptionLabel` and the
  `usePlanChangeFlow` re-export. The rule is mechanical on purpose; do not read 39 → 49 as ten new
  screens. **React Native's 46 → 51 on 2026-09-22 is the same artefact and nothing more**: the five
  identifier BUILDERS — `wwTestId`, `wwPackTestId`, `wwGroupTestId`, `wwModalTestId`,
  `wwFieldTestId` — are exported from `./components/registrationSubscription/testIds`, so the rule
  counts them. They are functions that return a string. No component was added.
- The counts move together with `@wildwood/react-shared`: the hook count there is the one that
  tracks genuinely shared logic.

- **@wildwood/core** is the JS-internal shared library. Pure TypeScript, zero UI dependencies. Contains `AuthService`, `AIService`, `MessagingService`, `PaymentService`, `TwoFactorService`, `CaptchaService`, `AppTierService`, `DisclaimerService`, `NotificationService`, `ThemeService`, `WildwoodEventEmitter`, `WildwoodClient`, and all shared types. Consumed by all other JS packages.
- **@wildwood/react-shared** holds **35** hooks (re-measured 2026-12-23: +`useAccountDeletion` from JS #45) with pure business logic (no UI) shared between React web and React Native (count rule, verified 2026-09-20: distinct `use*` value exports from `./hooks/` in `packages/wildwood-react-shared/src/index.ts` — two of them, `useAuthenticationLogic` and `useTwoFactorLogic`, are consumed by the UI packages rather than re-exported from them). **What the rule EXCLUDES**: the September 2026 sync added the registration/subscription flow hooks under `./registrationSubscription/`, not `./hooks/` — `useSignupFlow`, `usePlanChangeFlow`, `usePackCheckoutFlow`, `useSignupFunnel` — so the package's total `use*` value exports are **39** while the stated `./hooks/` rule reports 35 (earlier totals left out `useSignupFunnel`). Alongside them the same directory holds the DOM-free regsub pieces both UI packages share: `labels.ts` (the 95-string default label set + `resolveLabels`), `types.ts`, `stepTokens.ts`, the three machines (`signupMachine`, `packCheckoutMachine`, `planChangeMachine`) and `paymentActions.ts` — the `PaymentActionAdapter` seam the flows are injected with, so react-shared stays DOM-free and Stripe-free while React supplies a Stripe.js-backed adapter and native hosts supply their own (or none).
- **@wildwood/react** wraps core services with React components and re-exports shared hooks.
- **@wildwood/react-native** provides native mobile components using the same shared hooks.
- **@wildwood/node** provides Express middleware (`authMiddleware`, `rateLimitMiddleware`, `proxyMiddleware`), `adminClient` for server-to-server operations, and the **Seeder** (`seeder/` — `SeederRunner`/`runSeeder`, the server-side app-data seeding harness ported from .NET `WildwoodComponents.Shared/Seeder`). The Seeder is server-only (CompanyAdmin login + startup seeding) and so has no `@wildwood/core`, react, react-native, or Swift counterpart — the same reason `@wildwood/node` itself has no Swift equivalent.
- **Test Suite**: `WildwoodComponentsTestSuite.React` — Vite + React app with **22** test pages (count rule, verified 2026-12-23: `path=` routes in `WildwoodComponentsTestSuite.React/src/App.tsx`).

### Swift Architecture (WildwoodComponents.Swift)

Self-contained SPM package (three products) with its own internal shared library:

```
WildwoodCore                     ← Swift shared library: services, models, session/token mgmt (zero UI imports)
  └─► WildwoodSwiftUI            ← SwiftUI components (50 .swift files) + @Observable view models
        ├─ ViewModels/           ← ≈ @wildwood/react-shared (no `import SwiftUI`)
        └─ Components/           ← ≈ @wildwood/react-native (iOS-gated)
WildwoodTestIDs                  ← the accessibility-identifier vocabulary alone (Foundation only)
  └─◄ WildwoodSwiftUI depends on it, and `@_exported`s it
```

**`WildwoodTestIDs` (September 2026) is a third target and a third library product**, holding
`RegistrationSubscriptionTestID`, `DisclaimerTestID`, `ConsentTestID`, `AccountDeletionTestID` and
`ManageSection` — five files, Foundation only, no dependency on either library above. A host's UI-test target can read the
identifier vocabulary without linking the views it is driving. `WildwoodSwiftUI` re-exports it
through a single `@_exported import`, so an app target keeps seeing those types without naming the
product: `ManageSection` is ordinary public API there (the element type of
`RegistrationSubscriptionManageView.init(sections:)`), so without the re-export the move would
source-break any host. `@_exported` is underscored and Swift offers no supported alternative, so
the risk is made loud rather than removed — the test target declares no dependency on
`WildwoodTestIDs` and no test file imports it, so the four test files naming the moved types reach
them through that one line and nothing else. If the attribute ever stops re-exporting, macOS CI
goes red before a host finds out.

Count rule (verified 2026-09-20, last re-measured 2026-12-23): `.swift` files under `Sources/WildwoodSwiftUI/Components/`,
**support types and internal sub-views included** — `CaptchaWebView`, `StoreKitPurchaseManager`,
`StorePurchaseSettlement`, `TierCard`, `SubscriptionPanels`, `UsageMath`, and (since September
2026) 12 of the 16 files in `Components/RegistrationSubscription/` — everything except
`RegistrationAndSubscriptionComponent` and the three `RegistrationSubscription*View` files, i.e.
the internal parts those views compose (`ClosedNoticeView`, `OrderSummaryView`,
`PackCheckoutView`, `PackGridView`, `PackOutcomeListView`, `PackPickerView`, `PaymentSheetView`,
`PlanChangeNoticeView`, `PlanGridView`, `PlanSummaryCardView`, `PricingSkeletonView`,
`TokenPlanSummaryView`) — are files under `Components/` but are not user-facing components. So
this number is not comparable one-for-one with the JS export counts above, and 29 → 46 is not
seventeen new components. The rule reads `Sources/WildwoodSwiftUI/Components/` only, so the new
`Sources/WildwoodTestIDs/` target is outside it and **46 did not move on 2026-09-22** — the three
identifier files that moved into that target came from `Sources/WildwoodSwiftUI/ViewModels/`, which
the rule never counted either.

- **WildwoodCore** mirrors `@wildwood/core` method-for-method: `WildwoodClient` factory exposing `auth`, `session`, `ai`, `messaging`, `payment`, `appTier`, `twoFactor`, `captcha`, `disclaimer`, `account`, `feedback`, `notifications`, `consent`, `attribution`, `features`, `theme`, `events`, `http` — and, since September 2026, `catalog` (a `PublicCatalogStore` with the same 60 s cache / failures-never-cached / invalidate rule as `usePublicCatalog`) and a settable `paymentActionHandler` (the `WildwoodPaymentActionHandler` seam; see `Payment/PaymentActionHandler.swift`). `AIService` gained `transcribeAudio` (`POST api/stt/transcribe`). Swift 6 strict concurrency: `WildwoodHttpClient` is an actor; `SessionManager`/`NotificationService`/`ThemeService` are `@MainActor @Observable`. Tokens go to the Keychain, other `ww_` keys to UserDefaults (CompositeStorage).
- **Payments are processor-agnostic**: provider selection is backend-driven via `PlatformFilteredProvidersDto`; the App Store path runs StoreKit 2 and validates JWS against `api/payment/validate-apple-receipt`, others use generic `initiatePayment`/`confirmPayment` with web checkout — all payment/subscription state remains in Wildwood.
- **Test Suite**: `WildwoodComponentsTestSuite.iOS` — XcodeGen-defined SwiftUI app with **22** test screens (count rule, verified 2026-12-23: `case`s of the `TestScreen` enum in `TestSuite/HomeScreen.swift`; `project.yml` checked in, `.xcodeproj` generated on a Mac).
- iOS 26 minimum deployment; iOS 27 features behind `@available(iOS 27, *)`. Builds/tests require macOS (Xcode 27 beta); code can be authored on Windows.

### Shared Library Equivalence

Each project has its own shared library serving the same purpose within its tech stack:

| .NET (internal) | JS (internal) | Swift (internal) | Purpose |
|------|----|----|---------|
| `WildwoodComponents.Shared` | `@wildwood/core` | `WildwoodCore` | Shared models, types, utilities for the project |
| Blazor services + `WildwoodComponents.Shared/RegistrationSubscription` | `@wildwood/react-shared` | `WildwoodSwiftUI/ViewModels` | Shared business logic between component sets |
| `WildwoodComponents.Blazor` | `@wildwood/react` | `WildwoodSwiftUI` | Interactive components |
| `WildwoodComponents.Razor` | `@wildwood/react-native` | (single UI framework) | Alternative platform components |
| `WildwoodComponents.WebForms` | (no equivalent) | (no equivalent) | Legacy-host components (.NET Framework 4.8) |
| (no equivalent) | `@wildwood/node` | (no equivalent) | Server-side SDK |
| `WildwoodComponents.Testing` | `@wildwood/react/testing`, `@wildwood/react-native/testing` | `WildwoodTestIDs` | The test-automation contract: identifier vocabulary, and drivers where the stack can carry them |

## Component Inventory (30 components at parity)

All three stacks implement these components:
- **AI**: AIChatComponent, AIProxyComponent (all three stacks ship one, but the shapes differ: React/RN and Blazor/Razor each give it its own file and UI, while Swift's is a thin `View` wrapper over `AIChatComponent(useProxy: true)` declared inside `Components/AI/AIChatComponent.swift`. The `api/ai/proxy` call itself lives in `WildwoodCore`'s `AIService`, so the wrapper is a packaging choice, not a missing component), AIFlowComponent (July 2026 — app-facing "AI Flows with LangChain": SSE-streamed runs of published LangGraph flows with human-in-the-loop interrupts and run history; a NEW feature, unrelated to the obsolete AIFlow deleted May 2026)
- **Auth**: AuthenticationComponent, TokenRegistrationComponent, SignupWithSubscriptionComponent
- **Subscriptions**: SubscriptionAdminComponent (+ 6 admin sub-panels: StatusPanel, TierPlansPanel, FeaturesPanel, AddOnsPanel, UsageLimitsPanel, OverridesPanel) — tier-based; the legacy SubscriptionComponent/SubscriptionManagerComponent were removed June 2026 (they targeted a nonexistent `api/subscription/*` backend)
- **Payment**: PaymentComponent, PaymentFormComponent
- **Pricing/Tiers**: PricingDisplayComponent, AppTierComponent
- **Registration & Subscription**: RegistrationAndSubscriptionComponent (September 2026 — one entry point over three views, `pricing` / `signup` / `manage`, in every stack: React and RN ship `RegistrationAndSubscriptionComponent` + `RegistrationSubscription{Pricing,Signup,Manage}` with the flows, labels and machines shared through `@wildwood/react-shared`; Blazor ships the component, the three views and `Components/RegistrationSubscription/Parts/`, with drivers over the `WildwoodComponents.Shared` machines; Razor ships `<vc:registration-and-subscription view="…">` plus three ViewComponents, with the machines ported to `wwwroot/js/regsub-machines.js` and a library-shipped same-origin proxy at `api/wildwood-regsub`; Swift ships `RegistrationAndSubscriptionComponent` + `RegistrationSubscription{Pricing,Signup,Manage}View` with `@MainActor @Observable` flow models over the value-type machines.) **Campaign Attribution is NOT counted here**: it is a service plus a hook/drop-in (`AttributionService` + `useAttribution`, Blazor/Razor engines, `WildwoodCore.AttributionService`), recorded in the docs but not a UI component — the same rule the Seeder falls under. `SignupWithSubscriptionComponent`, `AppTierComponent` and `PricingDisplayComponent` are **deprecated in every stack** as of this sync (`@deprecated` JSDoc, `[Obsolete]`, `@available(*, deprecated)`), pointing at the new views; they still ship, still work and still count.
- **Feature gating**: FeatureGate (July 2026 — cached fail-open entitlement gate over `user-features`; React/RN components + `useFeatures`, Blazor `FeatureGateComponent` + `IFeatureEntitlementService`, Swift `FeatureGate` view + `FeatureStore`; Razor idiomatically uses server-side `HasFeatureAsync` in `@if` blocks instead of a ViewComponent)
- **Security**: TwoFactorSettingsComponent, PasskeyManagementComponent (November 2026 — the signed-in user's passkeys: list, add, rename, remove over `api/webauthn`. Blazor `PasskeyManagementComponent` + `IPasskeyManagementService`; React/RN `PasskeyManagementComponent` over the shared `usePasskeyManagement`; Swift `PasskeyManagementView` over `WildwoodPasskeyManagementModel`. The **creation ceremony is injected** on RN and Swift (`createCredential`), as the payment handler is, so neither takes a passkey SDK dependency; React ships its own `navigator.credentials.create` helper. **Razor and WebForms have no passkey management** (they gained passkey SIGN-IN in November 2026; see "Passkey sign-in on the server-rendered stacks") — the recorded server-rendered limit — so this is a Blazor/React/RN/Swift component, the way FeatureGate has no Razor ViewComponent.)
- **Account**: AccountDeletionComponent, with PendingDeletionBanner (December 2026: "delete my account" and "download my data" over `api/account/deletion` and `api/account/export`, plus the banner that lets a signed-in user keep an account scheduled for deletion. Blazor `IAccountDeletionService`; Razor ViewComponents over the shipped `WildwoodAccountProxyController` (`api/wildwood-account`); React/RN over the shared `useAccountDeletion`; Swift over `WildwoodAccountDeletionModel`. Counted as one component. Not in WebForms.)
- **Messaging**: SecureMessagingComponent
- **Notifications**: NotificationComponent, NotificationToastComponent
- **Usage**: UsageDashboardComponent, OverageSummaryComponent
- **Legal**: DisclaimerComponent, ConsentComponent
- **Feedback**: FeedbackComponent

## Commands

### .NET
```bash
cd C:\Development\WildwoodComponents.Net\Dev
dotnet build                    # Build all projects
dotnet run --project WildwoodComponentsTestSuiteBlazor  # Run test suite
```

### JS
```bash
cd C:\Development\WildwoodComponents.JS\Dev
pnpm install                    # Install all deps
pnpm -r build                   # Build all packages
cd WildwoodComponentsTestSuite.React && pnpm dev  # Run test suite (port 5280)
pnpm -r test                    # Run all tests
```

### Swift (macOS only — code is authored on Windows, built on a Mac/CI)
```bash
cd /path/to/WildwoodComponents.Swift/Dev
swift build                     # Build the package
swift test                      # Run unit tests (swift-testing)
cd WildwoodComponentsTestSuite.iOS && xcodegen generate   # Generate the test app project
open WildwoodComponentsTestSuite.xcodeproj                # Run in the iOS simulator
```

## Parity

The purpose of this Sync workspace is to track parity between the independent projects. They implement the same component library for the same backend API, so their models, service methods, and component features should stay aligned — but each implementation is idiomatic to its own tech stack.

Key parity dimensions:
- **Models/types** — Should match field-for-field (adjusted for naming conventions: PascalCase .NET, camelCase JS/Swift)
- **Service methods** — Should cover the same API endpoints
- **Components** — Should provide the same user-facing features
- **API endpoint paths** — All projects call the same WildwoodAPI backend, so endpoint paths must match. Swift passes endpoints as double-quoted string literals to `WildwoodHttpClient` verb methods so the parity script can extract them.
- **Storage keys** — Key names share the `ww_` prefix across stacks (browser localStorage in .NET/JS; Keychain/UserDefaults in Swift via `WildwoodStorageKeys`)

`scripts/parity-check.mjs` runs the 3-way check (storage keys hard-fail; endpoints advisory). The Swift root is optional, so the script still works on 2-way checkouts.

The script walks every `.cs` file under the .NET root, so `WildwoodComponents.WebForms`
is already covered without a fourth root — which is also why its services must write
endpoints as interpolated strings like the other stacks. Concatenating an id onto a
literal (`"twofactor/configuration/" + id`) extracts as a *different* path from
`$"twofactor/configuration/{id}"` and shows up as a false one-sided entry.

Two more extractor rules that cost a stage each to learn, so do not relearn them:

- **A Razor proxy's route template is a quoted literal in a `.cs` file, and the extractor cannot
  tell it from an API call.** Never root a proxy route at a segment in `KNOWN_ROOTS` unless the
  route really forwards that API path. The disclaimer gate is `disclaimer-gate/pending|accept`
  for exactly this reason (its API path is `disclaimeracceptance/…`). The fix for such a
  collision is renaming the route, **not** adding the string to `KNOWN_BENIGN_ONE_SIDED` — that
  would mask a real future divergence on the colliding root.
- **Comments count.** The regex reads any double-quoted literal in the file, prose included, so a
  comment that quotes an endpoint-shaped string extracts as an endpoint.

`KNOWN_ROOTS` gained `stt`, `consent` and `attribution` on 2026-09-20. A root is only worth
adding when every stack extracts the same paths under it, or the difference is an extraction
artifact verified by reading the services — see documented case 5 in the script for why
`attribution/config` and `attribution/touch` are one-sided (.NET's attribution engine is
browser-side, in `wwwroot/js`, outside the `.cs`-only walker) while `attribution/claim` is
checked 3-way.

### Known backend-only API surfaces (2026-07-27 audit)

WildwoodAPI surfaces that intentionally have **no SDK counterpart in any stack** — their absence is not a parity gap:

- **AI relay** (`POST api/ai/relay`, `/stream`, incl. the `EnableWebSearch` flag, 2026-07-15) — a backend relay surface; the SDKs use `api/ai/chat` / `api/ai/proxy`.
- **Service-key file/document surfaces** (`api/apps/{appId}/files/service`, `api/apps/{appId}/documents/service`) — server-to-service endpoints authenticated with `X-Service-Key` (the CompanyApp API key), meant for app backends, not end-user SDK clients. The SDK-facing `api/documents/*` routes are unchanged.
- **Per-app document configuration + admin file management** (`{appId}/documents`, `/statistics`, `/files*`) — WildwoodAdmin-portal-only. Uploads through the SDK route are now validated against this config server-side (new 400 messages; images are accepted and stored terminal `parsed`).
- **Admin-only DTO fields not modeled in the SDKs**: `AutoProvisionClientOnRegistration` (auth-configuration DTO — a server-side registration behavior toggle) and `CompanyAIProviderName`/`SystemProviderName` (AI-config DTO — nulled for non-admin callers). All three stacks omit them consistently.
- **Auth-provider list behavior** (7/24–7/26): the server no longer falls back to company-level providers for unconfigured apps and hides credential-less/company-disabled providers — components must tolerate an empty provider list (all three do). Provider buttons render the DTO's `buttonText` when configured (three stacks aligned July 2026).

### Feedback screenshot capture — deliberately stack-specific (2026-08-06)

The FeedbackComponent's screenshot capture is the clearest case in the library of
**the same user-facing guarantee reached by three different mechanisms**. Do not
"fix" one stack into looking like another here; the divergence is the design.

The shared guarantees, which all three stacks now meet:

1. **A strict Content-Security-Policy must not break screenshots.** html2canvas is
   reached from the app's OWN origin, never from a third-party CDN by default.
2. **No permission prompt when a local library can do the job silently.** Both
   capture modes try html2canvas first; `getDisplayMedia` is a last resort, not a
   peer, because it puts a share picker in front of the user.
3. **Report the actual cause.** A typed reason drives per-reason copy instead of
   one generic "Failed to capture screenshot." — and a deliberate cancel (Escape,
   a too-small selection, or dismissing the share picker) produces NO message at
   all. The reason SET is per-stack and deliberately not uniform: JS carries all
   six (`library-blocked`, `library-timeout`, `permission`, `wrong-surface`,
   `unsupported`, `failed`), because only its area capture crops viewport
   coordinates out of a native frame and so has to refuse a foreign surface.
   Blazor documents `wrong-surface` and maps copy for it defensively but never
   raises it; Razor carries five and omits it outright. Neither omission is a gap
   — a path that never crops a shared frame cannot fail that way.

How each stack gets there:

| Stack | Mechanism |
|---|---|
| **JS** (`@wildwood/react`) | `html2canvas` is a package dependency loaded by dynamic `import()`. A bundler resolves it from the app's origin and code-splits it, so an app that never opens the widget never downloads it. The CDN remains for consumers who load the SDK from a CDN and so have no bundler. |
| **.NET** (Blazor + Razor) | No bundler exists to code-split an npm dependency, so `html2canvas.min.js` is **vendored into each package's `wwwroot`** and served as `_content/<package>/js/html2canvas.min.js`. Blazor resolves that sibling URL from `import.meta.url` (ES module); Razor from `document.currentScript` (classic script). Each RCL carries its own copy — the two packages are independent and neither references the other. |
| **Swift** | **No in-SDK capture exists at all**, and none is planned: screenshots arrive from the host app (e.g. `ImageRenderer`) or the photo library. There is no CSP, no third-party script, and no screen-share prompt on iOS, so guarantees 1 and 2 have no counterpart — their absence is NOT a parity gap. Guarantee 3 applies to the path Swift does own: a PhotosPicker load that fails says so, a cancel stays silent, and the image is re-encoded to JPEG under the app's `screenshotQuality`/`screenshotMaxSizeKb` so the `data:image/jpeg` URL is true of its bytes. |

Host escape hatches, identical in all three web stacks: pre-register
`window.html2canvas` (nothing is fetched), or set `window.__WW_HTML2CANVAS_SRC__`
to a URL you serve yourself (used ALONE when set — it does not fall through to the
vendored copy, because naming a URL is a statement about where the library should
come from).

Updating the vendored copy: replace `wwwroot/js/html2canvas.min.js` in BOTH .NET
packages with `node_modules/html2canvas/dist/html2canvas.min.js` from the version
`@wildwood/react` pins, so all three stacks stay on one version (1.4.1 as of this
entry). `.gitattributes` marks `*.min.js` as `-text` so the checked-in dist stays
byte-identical to the upstream release.

### September 2026 parity sync (2026-09-07)

A cross-stack sweep that closed the gaps below and, more importantly, wrote down the
backend facts and the deliberate divergences so later audits do not re-chase them.
Full audit: `Plan/20260907-0836-cross-stack-parity-sync/plan.md`.

**What was synced**

| Stack | Changes |
|---|---|
| **JS** | core `validateStorePurchase` also sends `receiptData`; React `AppTierComponent` previews paid changes and forwards `paymentTransactionId` after payment; RN gained `onRegisterClick`. |
| **.NET** | forced-reset flag preserved across refresh in Blazor/Razor/WebForms; Blazor sends a per-request bearer on reset; `ResetToken` wire parity; Blazor `AllowRegistration`/`OnRegisterClick`; Razor `registerUrl` + WebForms `RegisterUrl`; password visibility toggles in Razor/WebForms; Shared `StorePurchase` + Blazor `ValidateStorePurchaseAsync` (old method `[Obsolete]`); `SubscriptionOverride` on both usage dashboards; four Razor CSS fallbacks. |
| **Swift** | `validateStorePurchase` + IAP models; StoreKit finish rule (`StorePurchaseSettlement`); ThemeService→environment bridge with explicit-theme precedence; `PricingDisplayComponent` moved to `getPublicTiers`; `allowRegistration`/`onRegisterClick`; `WildwoodSecureField`; `UsageDashboardComponent` two-arg `onMergeUsage` + overrides; `AuthView: Equatable`. |

**Backend facts that bound the sync** — state them, do not re-derive them:

1. WildwoodAPI's `ValidateReceiptRequest` binds `receiptData`, **not**
   `purchaseToken`/`transactionId`/`isRestore`. All three stacks therefore send
   `receiptData` (= the purchase token) alongside `purchaseToken`. The follow-up
   belongs in WildwoodAPI — bind `PurchaseToken` as a fallback and add
   `TransactionId`/`IsRestore` — not in the SDKs.
2. `POST api/auth/reset-password` is `[Authorize]` and its DTO carries no
   `ResetToken`. The `resetToken` field JS, Swift and .NET all carry is **wire parity
   for a future emailed-link flow** and 401s today. Do not "fix" it by removing it.
3. `disclaimeracceptance/pending/{appId}` is `[AllowAnonymous]`, so Blazor's
   unauthenticated pending fetch is correct as written.

**Decisions — idioms, not gaps**

- Razor `AllowRegistration` / WebForms `AllowRegistration` stay **AND-only**: a
  server-rendered stack can hide sign-up but cannot force-show it.
- Razor `registerUrl` and WebForms `RegisterUrl` are the server-rendered analog of
  React/RN/Blazor's `onRegisterClick` callback — a URL, not a delegate.
- Swift `subscriptionOverride` is a plain optional. React's explicit-null-hides-the-badge
  tri-state is modelled in **neither** Swift nor .NET, and that is intentional.
- The Swift theme bridge applies `.tint(accent)` at the root, exactly as
  `.wildwoodTheme(_:)` always did; the bridge only changes where the theme comes from.
- StoreKit transactions are finished **only** after a validation that returned a Wildwood
  transaction id (for restores, success alone suffices) — the same rule RN's
  `useInAppPurchases` follows.
- Swift `UsageLimitRow`'s new members default to `80` / `true` so the admin usage panel
  and the dashboard share one warn-threshold rule.

**Deferred — known divergences; do not flag these as regressions**

- **Theme depth.** Swift's `WildwoodTheme` has 7 fields (`name` + 6 colors) against the
  web's 64 `--ww-*` CSS custom properties and RN's 52-field `WildwoodTheme`. Both are
  shallow on purpose — iOS defers chrome to the system. *Re-measured 2026-09-20* (count
  rule: source files that name `wildwoodTheme`/`WildwoodTheme` or call `useTheme`): Swift
  **19 of 46** files under `Sources/WildwoodSwiftUI/Components/`, RN **5 of 66** files
  under `src/components/` (`AppTierComponent`, `AuthenticationComponent`,
  `DisclaimerComponent`, `InAppPurchaseSheet`, `UsageDashboardComponent`). Swift's share
  rose because the new `RegistrationSubscription/` views all take the theme from the
  environment bridge; RN's absolute count did not move.
- **`AppTierComponent` payment-collection shape differs by stack**: RN exposes an
  `onPaymentRequired` callback seam, React/Blazor run an internal payment step, Swift
  raises `onTierChangeRequested`. `SubscriptionAdminComponent` carries the callback seam
  in all stacks, so the seam exists everywhere — just not on the same component.
- React `AppTierComponent.showAddOns` is declared but never renders anything.
- ~~`getPublicAddOns` has **zero component callers in every stack** — method-level parity only.~~
  **No longer true as of 2026-09-20.** The public-catalog load the Registration & Subscription
  pricing view runs fetches tiers and add-ons together, so `getPublicAddOns` now has real callers
  in every stack: `usePublicCatalog` (JS react-shared), `AppTierComponentService.Checkout`
  (Blazor) and `WildwoodAppTierService.Checkout` (Razor), and `PublicCatalogStore` (Swift).
- Razor `WildwoodAuthService` lacks passkey management (sign-in was added in November 2026), `validateLicenseToken`, `sendTwoFactorCode`
  and `verifyTwoFactorRecoveryCode`; Razor `WildwoodPaymentService` lacks
  `RequestRefundAsync` and `ValidateAppStoreReceiptAsync`. Server-rendered platform limits.
- Blazor calls `userregistration/register|validate` inline from components rather than
  through a service. Still true of `TokenRegistrationComponent.razor`; the new
  `RegistrationSubscriptionSignup` goes through `Services/SignupAccountCreator.cs` instead, so
  this is now a single-component holdout rather than the Blazor idiom.
- Razor's `ApplyAuthorizationHeader` mutates the shared client's default headers. A
  Razor-wide per-request-token refactor is a separate effort (WebForms rule 4 already
  forbids copying the pattern).

**Corrected during this run**: the audit's note that "Swift has no `AIProxyComponent`
view" is **wrong** — `public struct AIProxyComponent: View` exists in
`Sources/WildwoodSwiftUI/Components/AI/AIChatComponent.swift`. See the AI line in the
Component Inventory above.

### September 2026 Registration & Subscription parity sync (2026-09-20)

The Registration & Subscription component shipped React-only in JS (`main` 7a3fe85). This sync
ported it to React Native, Blazor, Razor and Swift, closed the Campaign Attribution gaps left in
.NET and Swift, and gave speech-to-text method-level parity in all three stacks. Full audit and
the three delta appendices: `Plan/20260918-1238-regsub-cross-stack-parity/plan.md`.

**What was synced**

| Stack | Changes |
|---|---|
| **JS (core + react-shared + React)** | `AIService.transcribeAudio` + `useAI`; React `AIChatComponent` voice input made real (native `SpeechRecognition` → `MediaRecorder` fallback, 60 s / 25 MB caps); the DOM-free regsub pieces LIFTED into `@wildwood/react-shared` (`labels.ts`, `types.ts`, `stepTokens.ts`, the three machines, `useSignupFlow`/`usePlanChangeFlow`/`usePackCheckoutFlow`) behind a `PaymentActionAdapter`, with React's Stripe.js adapter supplied by React so its public exports and behaviour are unchanged; the `paymentOrder` machine option. |
| **JS (React Native)** | The whole component: `RegistrationAndSubscriptionComponent` + pricing/signup/manage views + parts, on the shared flows; `paymentActionHandler` prop; `PaymentComponent` `pricingModelId`/`trialDays`/SetupIntent/trial-unavailable/intent reuse/single success; `AddOnsPanel`, `FeaturesPanel`, `SubscriptionAdminComponent` brought to React's rewritten behaviour; `formatMoney` everywhere; `paymentSeam` fixes; deprecation notes; new exports. RN's test count went 78 → 471. |
| **.NET Blazor** | `PaymentComponent` split into code-behind + Stripe partial, then the five fixes (SetupIntent card-save for a free trial, server-recorded transaction id, same-intent retry, trial-unavailable gate, single `OnPaymentSuccess` + `OnContinue`, validated `BillingAddress`); nine new app-tier service methods + the structured error mapper; `Components/RegistrationSubscription/` (component, three views, 15 `Parts/`), `IPublicCatalogService`, `PreloadedCatalog`, JSON-LD; `AddOnsPanel` rewrite; `FormatMoney` everywhere; entitlement invalidation with the six-member reason vocabulary; attribution auto-attach/clear/claim-queue; new test-suite page. |
| **.NET Razor** | The same service surface as parity placeholders + a **library-shipped** `WildwoodRegistrationSubscriptionProxyController` (`api/wildwood-regsub`) and `WildwoodSpeechProxyController` (`api/wildwood-stt`); the machines ported to `wwwroot/js/regsub-machines.js`; pricing / signup (pay-first) / manage ViewComponents + `<vc:registration-and-subscription>`; `payment.js` five fixes; `AddOnsPanel`; `TranscribeAudioAsync` + recorder fallback + the `ai-chat.js:359` precedence bug; the disclaimer-gate proxy routes renamed off the `disclaimers` root. |
| **.NET WebForms** | Attribution only (Phase A is unchanged): registration now carries the captured payload, under the six WebForms rules. net48 tests 114 → 135. |
| **Swift** | `WildwoodError.fromResponse` reads `errorMessage`; all new models; ten `AppTierService` methods + `changeTier(options:)`; `entitlementsChanged`/`attributionCaptured` events; attribution completion (A1–A8); existing-component fixes; catalog helpers + `PublicCatalogStore` on the client; `SignupRegistrationMode` + `StepToken` + the three value-type machines; `WildwoodPaymentActionHandler` + the three `@Observable` driver models; the component + three views + 12 parts; `RegistrationSubscriptionLabels`; `AIService.transcribeAudio`; two new `TestScreen` cases. |
| **Sync** | `scripts/parity-check.mjs`: `stt`, `consent` and `attribution` added to `KNOWN_ROOTS`; `attribution/config`/`attribution/touch` recorded as documented-benign case 5. This CLAUDE.md: every count re-measured, inventory 27 → 28, this section. |

**Backend facts that bound the sync** — state them, do not re-derive them:

1. **Stripe `POST api/payment/initiate` never returns a hosted checkout URL.** Only PayPal does.
   A Stripe plan payment is confirmed client-side against the returned client secret; a stack that
   waits for a redirect URL will wait forever.
2. **`GET api/payment/status/{id}` is a stub that always reports completed.** Never poll it to
   decide anything. Re-check a payment with `confirmPayment` instead.
3. **`InitiatePaymentRequest` has no billing-address property.** The `BillingAddress` object every
   stack now sends is accepted and **ignored server-side**. It is sent for wire parity and for the
   day the API binds it; do not "fix" it by deleting the field, and do not promise hosts that it
   is stored.
4. **The tier-change route refuses an unpaid change with an UNCODED `BadRequest`.** Razor's
   `ww-regsub-payment-required` event keys off the `PaymentMethodRequired` error code, so it
   **cannot fire today**. The follow-up belongs in WildwoodAPI (return the code), not in Razor.
5. **The platform cancels orphaned add-on checkout transactions at Stripe after 24 h, and its
   webhook reconciles invoices that were in fact paid.** That is why every driver's teardown is
   "**detach, then drain**" — stop delivering results to a view that is going away, but let the
   in-flight completion finish — rather than an abort: a checkout abandoned mid-3DS cannot strand
   money in either direction.
6. **`requiresAction` and `processing` arrive with `success:false` and are NOT failures.** They
   are "the customer has one more step" and "the server is still working". Treating either as a
   failure is the single easiest way to double-charge somebody.
7. **A bare 404 on one of the new endpoints means `NotSupported`**, i.e. the server is older than
   the SDK — not "the thing you asked about does not exist". All stacks map it that way.

**Decisions — idioms, not gaps**

- **The reference is React web + `@wildwood/core` + `@wildwood/react-shared` at JS 7a3fe85**, and
  the wire contracts are byte-exact across stacks: PascalCase request bodies, the `BillingAddress`
  key, `?immediate=<bool>` on add-on cancel, `SupportsPaymentAction` sent **only** by the options
  form of `changeTier`, query keys `tier`/`pricing`/`addons` (+ `token`/`invite`/`email`), pack
  selection capped at 25, the `trialLabel` wording, the error codes.
- **Web-only pieces were not ported literally**: Stripe.js/Elements (`payment/stripe.ts`,
  `useStripeCardElement`, `CardSetupForm`), `initialCatalog`/SSR seeding, Storybook. Blazor and
  Razor reach Stripe through their existing script interop. The **exact `@playwright/test` pin**
  (1.65.1 since November 2026, in both the devDependency and the optional peer) belongs on this list too: it is a JS
  packaging fact, not a cross-stack contract, and it has no C# or Swift analog — NuGet has no peer
  dependencies and a library `PackageReference` is a floor the consumer overrides.
  > **CORRECTION (2026-09-22).** This bullet also used to say the `@wildwood/react/testing`
  > entry point itself was "web test tooling with no counterpart in any other stack", and the
  > closing line below repeated it as "not ported, by design". **That was a wrong call, not a
  > design decision.** Blazor and Razor are web stacks rendering the same DOM, so the helpers
  > have a direct counterpart there, and declining the port also left the DOM contract they
  > depend on unverified everywhere. Of the 25 selectors those helpers key on, **Blazor honoured
  > 13** (11 absent, 1 resolving to the wrong element) and **Razor 9** (13 absent, 3 wrong) — one
  > of them wrong in a way that made a shared spec impossible to run against Razor at all.
  > The port landed in the follow-up sync: see the test-automation contract section at the end of
  > this file.
- **Native stacks (React Native, Swift) take NO Stripe SDK dependency.** A card sheet and a bank's
  3-D Secure challenge need a native module and merchant configuration, so the one thing the flows
  cannot do for themselves is **injected**: a host-supplied payment-action handler with
  `confirmPayment(clientSecret, publishableKey?)` and `confirmCardSetup(...)`, each resolving to
  `succeeded | failed(message) | cancelled` — the same idiom as RN `captureScreenshot` and
  `onProviderSignIn`. **Without a handler** (a supported, default state) the native stack: never
  sends `SupportsPaymentAction: true`, never sends `supportsSetupIntent`, never calls
  `createCheckoutPaymentMethod`, offers in-app pack purchase only when the quote says
  `requiresPaymentMethod == false` (saved card → `UseSavedCard: true`), and reports a
  `requires_action` answer as **not completed** with "finish this purchase on the web" copy —
  never a silent failure, never a throw. The machines do not branch for this: `authenticating`
  resolves to the failed event when no handler exists.
- **Signup order differs by platform and the machines carry the option, not the stacks.** Web
  (React, Blazor, Razor) is **pay-first**, as React ships. Native (RN, Swift) defaults to
  **account-first**, because a StoreKit/Play purchase that succeeds before a registration that
  then fails strands a paid store subscription with no account. One machine option,
  `paymentOrder: beforeAccount | afterAccount`, expresses it, and it is present in **all four
  machine ports** (TS, C#, Razor JS, Swift) so the ports stay table-identical and the JS machine
  tests port unchanged. Packs are bought after login in every stack.
- **App-Store-exclusive apps (`requiresAppStorePayment`) hide pack PURCHASE on Swift and RN.**
  There is no IAP product mapping for add-ons and pack checkout is Stripe-only. Owned, bundled and
  complimentary rows still render; plan-change proration copy is replaced by an "Apple manages
  billing for this change" notice.
- **Razor's interaction contract is events + URL parameters + the shipped proxy**, not callbacks:
  every `on*` prop is a bubbling `CustomEvent` (`ww-regsub-select`, `ww-regsub-signup-complete`,
  `ww-regsub-entitlements-changed`, `ww-regsub-error`, …), every markup callback is a string
  parameter or the built-in notice, and the library ships the proxy controller rather than letting
  a host-supplied one break every consumer silently. Three further Razor rules, all deliberate:
  the tier change has **no payment-COLLECTION step** (standing decision) but it **does** complete a
  parked 3-D Secure change for a card already on file, since that needs no card form; picking a
  **different paid plan navigates** (a server re-render) because the browser never formats money;
  and refresh after a change is a reload, not a client-side patch.
- **WebForms stays Phase A** (Authentication + TwoFactorSettings). Its only work here was carrying
  attribution through registration.
- **Blazor's `PreloadedCatalog` parameter and Razor's server-rendered first-paint pricing are the
  `initialCatalog` analogs** — the same "no numbers appear late" guarantee reached the way each
  stack can reach it.
- **JSON-LD is web and Razor only.** React emits `CatalogJsonLd`, Blazor emits it from
  `Parts/CatalogJsonLd.razor`, Razor emits it server-side; RN and Swift have no document head.
- **Only a consent BAR reserves page space — the .NET corner card deliberately does not.** React's
  banner has one position, so its `reserveSpace` effect always pads the page's bottom. The Blazor
  and Razor banner has three (`topBar`, `bottomBar`, `corner`), and `reservedEdge()` returns an
  edge for the two **bars** only: a ~420px card inset from a corner would otherwise leave a
  full-width blank strip under the content for as long as it is up — a worse bug than the one the
  port fixes. The corner card still publishes `--ww-consent-height`, so a host that wants to make
  room itself can.
- **The label set is a 95-string cross-stack contract**, pinned by a test in each stack (JS
  `labels.ts`, .NET `RegistrationSubscriptionLabelsTests`, Swift
  `RegistrationSubscriptionLabelsTests` asserts `table.count == 95`). A string added in one stack
  and not the others fails a test rather than drifting.
- **The three machines are table-identical in all four ports** (TS, C#, Razor JS, Swift) and the
  JS machine tests were ported case for case — the same 19/20/7/10 transition cases across the
  signup, pack-checkout and plan-change machines and the step tokens, verified by diffing the
  reducers line by line against the TS in both the C# and Swift stages. An ignored stale event
  returns the SAME state instance in every port.
- **Every driver tears down "detach, then drain"** (see backend fact 5).
- **The nine app-tier actions answer with structured refusals instead of throwing**
  (`{success:false, errorCode, errorMessage}` shaped like the success DTO, because the checkout
  endpoints answer refusals with the same DTO). Swift's versions are `async throws` **only** so
  cancellation can propagate — a refusal is still a returned value, not an error.
- **Speech-to-text is method-level parity everywhere** (`transcribeAudio` in core + `useAI`, Razor
  `TranscribeAudioAsync` + recorder fallback + proxied route, Swift `AIService.transcribeAudio`),
  and React web gained **working** voice input (its `enableSpeechToText` prop was a dead stub).
- **Deprecations mirror JS 541e446**: `SignupWithSubscriptionComponent`, `AppTierComponent` and
  `PricingDisplayComponent` are deprecated in every stack, pointing at the new views. They keep
  working, and `AppTierComponent`'s one-time-charge behaviour is left exactly as JS left it.

**Deferred — known divergences; do not flag these as regressions**

- **RN and SwiftUI have no AI-chat voice UI.** Native audio capture needs host permission strings
  and (RN) a native module. Both stacks have `transcribeAudio`; only the UI is missing.
- **Swift and RN without a payment-action handler** can offer packs only on a saved card and must
  finish a `requires_action` purchase on the web (the exact rule is in Decision 3 above). That is
  the designed no-handler state, not an unfinished path.
- **The Swift pricing view omits React's `loadingFallback`/`errorFallback` slots** (they would
  force generic parameters onto the view) and drives App-Store hiding through a host-set
  `packPurchaseAvailable` flag rather than reading platform info itself.
- **Swift and RN accept `requireBillingAddress` but do not collect an address.** The flag is
  carried for API parity; see backend fact 3 for why nothing is lost today.
- **Swift's `onDisappear` detach is terminal.** Safe for everything the signup/manage views host
  today, but a host that pushes navigation OVER the view mid-flow returns to a dead flow. Do not
  push over it; the Swift README says so.
- **Razor has no JS test harness.** `wwwroot/js` changes are validated by `node --check` plus the
  Node self-tests (`WildwoodComponents.Tests/Razor/js/*.selftest.mjs`, 209 checks for the
  machines, 77 for ai-chat) and by keeping the logic in pure functions. Nothing renders in a
  browser in CI.
- **`<vc:subscription-admin>` now REQUIRES `regsub-machines.js` + `regsub-planchange.js`.** An
  upgraded host without those script tags gets a "missing scripts" message on plan clicks. This is
  a documented behaviour change, not a bug.
- **Razor's legacy `ApplyAuthorizationHeader` still mutates the shared client's default headers**
  and now shares that client with the new per-request-bearer code, so a lingering default header
  could in principle ride an anonymous catalog call. Pre-existing; the Razor-wide per-request-token
  refactor is a separate effort (WebForms rule 4 already forbids copying the pattern).
- **React `AppTierComponent`'s one-time-charge behaviour is unchanged**, and React
  `AppTierComponent.showAddOns` still renders nothing (carried from the 2026-09-07 list).
- **Subscription cancel is not guarded against an in-flight plan change** (3DS / completion
  retries) — the same in React and in Blazor. An upstream follow-up, not a port defect.
- **The FeaturesPanel "Included" badge only lights for admins**, because overrides load only when
  `IsAdmin` — the same in JS `useSubscriptionAdmin`'s self branch.
- **Blazor `AddOnsPanel`'s single `_busyRowId` guard silently no-ops clicks on other rows** while
  one action is in flight, and **Blazor `AllowReactivate` defaults true even in company/user
  scope** while Razor gates it off. Both are behaviour worth an API-authorisation check, not
  parity gaps.
- **Blazor `PaymentComponent` hazards 6–9 from the stage-10 split remain** (unused `_cardComplete`,
  an app-store purchase with an empty receipt exiting silently, `IAsyncDisposable` skipping
  `BaseWildwoodComponent.Dispose()` so `ThemeChanged` is never unsubscribed, `PreloadedProviders`
  aliased rather than copied). Recorded so the next audit does not re-discover them as new.
- **Razor's token-registration inline payment div lacks the id `wwPayment` looks up**, so that
  embedded path never initialises. Pre-existing and untouched by this run.
- **Swift's pack cancel cannot surface store-billing instructions**:
  `AddOnSubscriptionCancelResultModel` has no `requiresUserAction` field — as in JS.
- **The plugin/global CLAUDE.md component tables (`WildwoodComponents.Claude`) were NOT updated by
  this run — FOLLOW-UP.** Their component table still lists the pre-sync set and has no
  Registration & Subscription row.

**Addendum — JS `main` moved during the run (7a3fe85 → 642f719)**

Three PRs landed on JS `main` while this sync was being written: **#29** (`planDefault`), **#30**
(the Playwright testing helpers, the disclaimer action hooks, the consent-banner reserve-space fix)
and **#31** (the exact `@playwright/test` pin). Merge `e27ab3b` brought all three onto the branch.
Exactly one piece needed re-applying: main's `planDefault`/`defaultTierId` edit targeted React's
`components/registrationSubscription/views/useSignupFlow.ts`, which this run had already reduced to
a re-export shim over `@wildwood/react-shared`, so it was **re-applied in react-shared**
(`registrationSubscription/useSignupFlow.ts`; `SignupPlanDefault` in its `types.ts`) — which lands
it in React and React Native at once, and React Native additionally gained the prop and a pure
`signupHighlightTierId` rule. Everything else from main merged unchanged.

**`planDefault: 'none' | 'free'` is now in every stack.**

| Stack | Shape |
|---|---|
| **React + RN** | `planDefault` prop → shared `useSignupFlow` returns `defaultTierId`; RN's precedence is the pure `signupHighlightTierId(selection, default, preSelected)` in `views/signupViewModel.ts` |
| **Blazor** | `PlanDefault` parameter on `RegistrationSubscriptionSignup` **and** on the `RegistrationAndSubscriptionComponent` shell; `SignupViewDecisions.DefaultTierId`/`HighlightTierId`; surfaced as `SignupFlowDriver.DefaultTierId` |
| **Razor** | `plan-default` tag-helper attribute on `<vc:registration-subscription-signup>` and `<vc:registration-and-subscription>`, parsed by `RegistrationSubscriptionSignupDecisions.ParsePlanDefault` and decided **server-side** — no client JS and no data attribute |
| **Swift** | `planDefault:` on `RegistrationSubscriptionSignupView` and `RegistrationSubscriptionSignupConfiguration`; rules in `ViewModels/SignupViewRules.swift` |
| **Enum** | .NET `WildwoodComponents.Shared/Utilities/SignupPlanDefault.cs`; `SignupPlanDefault` in JS and Swift |

**One rule, identical everywhere**: the default tier is the catalog's **first free tier**, only when
`planDefault` is `free`, and **never in invite mode** (an invite's plan comes from its token). It is
a **HIGHLIGHT only** — **none of the four machine ports takes it as input**, so the signup machine
never sees it and the visitor still confirms with a click. Precedence is
`selection ?? default ?? link-preselected tier`: the default sits **ahead** of the link's `?tier=`
on purpose, because a stale or hand-edited id is one the flow already refused, and the grid should
open on the host's default rather than on nothing at all.

**Disclaimer test hooks.** The same three controls, spelled the way each stack can carry them:

| Control | React | Blazor / Razor | Swift |
|---|---|---|---|
| Retry a failed load | `data-ww-disclaimer-action="retry"` | — | `disclaimer-retry` |
| Accept ONE disclaimer | `data-ww-disclaimer-action="accept"` | — | `disclaimer-accept` (the card's toggle) |
| Submit / accept all | `data-ww-disclaimer-action="accept-all"` | `data-ww-disclaimer-action="accept-all"` | `disclaimer-accept-all` |

The .NET omissions are **not gaps**: the Blazor and Razor disclaimer surfaces have one accept
button and no retry, so there is no control to hang the other two on. Swift uses
`accessibilityIdentifier` because a SwiftUI element carries one identifier rather than a bag of
attributes; the flat `disclaimer-`-prefixed namespace is `DisclaimerTestID` (moved into the
`WildwoodTestIDs` target in September 2026). React Native had **none of the three** after that sync
and gained all three in the one below; the table there is the five-stack version of this one.

**Consent banner "reserve space".** React's fixed banner measures itself and adds its height to the
page's padding so it stops covering the content. Ported to Blazor (`wwwroot/js/wildwood-consent.js`)
and Razor (`wwwroot/js/consent.js`) as a **textually identical pure block** (delimited by
`// ---- BEGIN/END shared reserve-space bookkeeping ----` and asserted line-for-line by
`AttributionConsentGateSourceTests`, trimmed so the Razor copy's IIFE indentation does not count as
a difference; exercised by `WildwoodComponents.Tests/Razor/js/consent-reserve-space.selftest.mjs`).
The .NET port adds a **per-banner ledger**, because a page may host more than one: per edge it
reserves the page's own padding **plus the tallest live claim**, the page's own padding is captured
once and restored exactly, and the property is removed outright when there was none.
`--ww-consent-height` publishes the tallest live banner. Opt-out is `reserveSpace` (React, Blazor) /
`reserve-space` (Razor), default true. Only the top/bottom **bars** pad the page — see the
corner-card decision above. **N/A on Swift and React Native**: both banners sit in the host's layout
flow (RN's `styles.banner` carries no absolute positioning), so nothing is ever covered and there is
nothing to reserve.

**Not ported, by design**: the exact Playwright pin — see the "web-only pieces" decision above.
`@wildwood/react/testing` itself was listed here too, and that was wrong: see the correction in
that same bullet, and the section below for what the port turned out to require.

**Process note.** A long-running sync must **re-fetch every sibling `main` before opening PRs**:
GitHub starts no `pull_request` CI on a conflicting PR, so a branch that has drifted sits green-less
rather than failing loudly.

**Swift compile gate.** Every Swift change in this sync was authored on Windows and reviewed
read-for-compile only. None of it has been compiled: macOS CI `build-test` on the PR is the first
real compile, and until it is green the Swift half of this sync is unverified. If it fails, the
two places to look first are the `WildwoodMoney` currency fixtures (they assume Foundation's
`en_US` currency style equals `Intl`'s) and the test app's `@Sendable` capture of
`TestEventLog`.

### The test-automation contract (2026-09-22)

A follow-up sync that ported `@wildwood/react/testing` to the stacks the sync above wrongly said had
no counterpart, and — more valuably — **wrote the contract itself down**. Full audit and the two
appendices: `Plan/20260921-1008-regsub-testing-helpers-sync/plan.md`; the run's own record of all
fourteen stages, every declined plan item and every correction, is `state.md` beside it.

The contract exists because **copy moves and step names do not**. Every label these views render is
host-configurable through the 95-string label table — the plan step's heading has already moved from
"Choose Your Plan" to "Choose a plan" once — so a suite that waits on a heading reads a reworded
heading as a hang. It waits on these names instead, and because the same names arrive as a DOM
attribute on the web, a `testID` on React Native and an `accessibilityIdentifier` on SwiftUI, **one
test plan reads against all five stacks**. Note that phrasing: the native stacks do not honour a
SELECTOR — they have no DOM — they honour the WORDS.

**What was synced**

| Stack | Changes |
|---|---|
| **JS (React)** | Helper hardening: the step reader widened to read a mirrored root, `data-ww-field` preferred over the React ids, `submit-register` accepted beside `button[type=submit]`, the failure message read from its own hook first, the retry fallback confined so it cannot match an Accept, a disclaimer-gate tick before the Accept click, and a configurable accept-response pattern. React markup gained the `data-ww-action` vocabulary, `data-ww-field` on the six inputs and `data-ww-error-message` on the failure text. A new in-repo spec exercises the helpers, and a new CI job runs it — Playwright had never run in CI at all. |
| **JS (React Native)** | The structural fixes (host `testID` composes; the store-billed bodies report `payment`; an always-present view name enclosing the step; `idle` emitted), every missing identifier (7 form fields + submit, 3 disclaimer, 2 consent, 4 plan-change/add-packs, the failure text), the `modal:` rename, and a new `./testing` subpath: constants, a `WwDriver` seam, the step reader and waiters, `finishSignup`, `acceptDisclaimers`, `observeSignupSteps`. |
| **.NET Blazor** | `data-ww-field` on the six inputs (ids kept), the four `data-ww-action` names, `data-ww-error-message`. |
| **.NET Razor** | The blocking fix — the active step mirrored onto the signup root, as the manage script already did — plus a server-rendered starting value, the three near-miss action renames, and `data-ww-disclaimer-check` on the standalone view's gate. |
| **.NET (new)** | `WildwoodComponents.Testing` (selectors, poll, step readers and recorder, flow drivers, options, a `PlaywrightFlowSurface` seam, README) and `WildwoodComponents.Testing.Smoke`. `StepNames` lifted into Shared. |
| **Swift** | The 7 field identifiers + submit + `packs-modal-continue` + `signup-error-message`, a new `ConsentTestID`, `.accessibilityElement(children: .contain)` on the two stepped view roots, and the `WildwoodTestIDs` target/product with a copy-paste XCUITest driver in the README. |

#### The step vocabularies

**Both are identical in all five stacks.** This was the main risk going in and it is a reassuring
negative result worth stating rather than re-deriving: there is zero step-value drift.

**Signup — 12 values:**
`loading`, `closed`, `register`, `token`, `plan`, `packs`, `payment`, `creating`, `disclaimers`,
`packCheckout`, `failed`, `success`.

**Plan change — 9 values:**
`idle`, `previewing`, `confirm`, `collectingPayment`, `changing`, `authenticating`, `completing`,
`done`, `failed`.

What is identical is the SET, not the order a given stack happens to list it in. React Native's
`WW_SIGNUP_STEPS` is ordered deliberately — its reader has no attribute to read and probes the
twelve ids one at a time, so a fixed order is what makes the same screen answer the same twice, and
it runs roughly in the order the flow visits the steps so the common answers come early.

**The machines say `done`; the signup DOM says `success`, in every stack, deliberately.** Each stack
applies the rename through one explicit mapper: `useSignupFlow` (JS), `StepNames.ForSignup` (.NET —
the single table Blazor's signup and Razor's signup both delegate to; Blazor's plan-change driver
delegates to its sibling `ForPlanChange`), `SignupViewRules.body` (Swift, where the machine's `done`
maps to the `success` body). The plan-change vocabulary has **no** rename: all nine are the machine
step lower-first, `collectingPayment` included, so the terminal plan-change step really is `done`.

#### How each stack carries them

**The two vocabularies are carried differently, and only the signup one varies by stack.** Read this
table as the SIGNUP carrier; the manage carrier is the paragraph under it.

| Stack | Signup carrier |
|---|---|
| **React, Blazor** | `data-ww-view="signup"` on the view root, `data-ww-step` on a child — exactly one step child is rendered at a time |
| **Razor** | every panel stays in the DOM and only `hidden` toggles, so the active step is **mirrored onto the root** beside `data-ww-view`; that is the only place one readable value can live there |
| **React Native** | `testID`, nested **host > view > step** on three elements |
| **SwiftUI** | `accessibilityIdentifier`, one flat value: the step when a step is running, the view's name otherwise |

**The manage view is simpler and the same everywhere: `data-ww-step` sits on the SAME element as
`data-ww-view="manage"`, in all three web stacks** — React (`ManageView.tsx`), Blazor
(`RegistrationSubscriptionManage.razor`) and Razor (`regsub-manage.js`'s `paintFlow`) alike. That is
why the helper needs only one form for it, `MANAGE_VIEW_SELECTOR = '[data-ww-view="manage"]'`, where
the signup reader needs two arms. Do not read the signup table above as describing manage: looking
for a step CHILD under React's or Blazor's manage root finds nothing, because the value is on the
root itself. Razor's signup mirror was new in this run; its manage script had always done it, which
is where the one-line fix came from.

#### The element hooks

| Hook | Values | Notes |
|---|---|---|
| `data-ww-field` | `firstName`, `lastName`, `username`, `email`, `password`, `confirmPassword` (+ Razor's `token`) | **The registration-form contract — an id cannot be.** Razor suffixes every input id with a per-instance component id, so no constant id selector can ever exist there; Blazor's bare `id="email"` would collide with a host page's own. React keeps its `#ww-reg-*` ids (hosts may depend on them) and the helper accepts either. |
| `data-ww-action` | `submit-register`, `signup-retry`, `signup-start-over`, `signup-get-started` | Replaces the helpers' old `.ww-btn-primary` class coupling. Both native stacks already named the three signup controls, so this moved the web onto their vocabulary rather than the reverse — the one reverse finding of the audit. **Razor's `data-ww-action` does double duty** — it also carries Razor's own client-side vocabulary (`toggle-pack`, `select-section`, `confirm-card`, `retry-packs`, …) read by its `wwwroot/js`, so a rename there has to move in lockstep with the `case` that reads it. |
| `data-ww-error-message` | — | What the failed step SAID. Read scoped to the failed panel, in **preference** order ahead of the class fallback: the class names a paragraph the processing steps share, so on a stack that keeps every panel in the DOM it matches the `creating` step's "please wait", which sits *earlier* in the document than the real error. |
| `data-ww-disclaimer-action` | `retry`, `accept`, `accept-all` | React carries all three. Blazor and Razor carry `accept-all` only, and that is not a gap (below). |
| `data-ww-disclaimer-check` | — | The gate in front of Accept. Both .NET stacks disable Accept until every required box is ticked; React never does. Playwright's `click()` waits for actionability, so without a tick the helper hangs on the button and then blames the server. Razor names the box; Blazor's sits inside `.ww-disclaimer-accept`, which is the helper's second gate selector, so Blazor needs no attribute. **There is deliberately no bare `input[type=checkbox]` last resort** — it would tick whatever else the panel hosts, and would quietly cover for a stack that never adopted the contract, which is the failure this contract exists to expose. |
| `data-ww-modal` | `packs`, `payment` | The sheets a view puts over itself. |
| accept-response pattern | `disclaimeracceptance/accept` or `disclaimer-gate/accept`, case-insensitive | Not a selector: the URL the helper watches so a **429 is told apart from a dead button**. Acceptance shares the API's per-IP auth limiter with login and register, so a suite enrolling several users a minute gets rate-limited while the button appears to do nothing. Configurable, because a host may proxy it to a third path. |

#### The native prefixes, and why they exist

`pack:`, `group:`, `section:`, `modal:`, `field:` — React Native and SwiftUI use the same five, and
the prefix is always **the web attribute's own name**, so `data-ww-modal="packs"` is `modal:packs`
on both. The reason is structural: a flat identifier namespace cannot tell `data-ww-pack="core"`
from `data-ww-group="core"` the way two different attributes can. `modal:` settles a **live**
collision — the web's two modal values are `packs` and `payment` and both are also step names this
flow reports, so a bare sheet id and a step id would be two elements answering to one string, which
is a worse locator than no locator. `field:` settles a **hypothetical** one: none of the seven field
names collides with any of the twenty step ids today (checked, not assumed), and the prefix is for
what a flat namespace cannot promise about tomorrow, when a field called `plan` or a step called
`email` would collide silently.

#### Two rules that cost the most to learn

**1. Reading the step and scoping to it are two different jobs, and `data-ww-step` does both.**
A server-rendered stack keeps every panel in the DOM and mirrors the active step onto the view
ROOT so that one readable value exists. That is correct, and it is what the reader's root arm is
for. But it also makes the root an ancestor matching `[data-ww-step="failed"]`, so a *scoped*
selector reaches the whole view: the hidden register panel's submit precedes the real Try Again in
document order, `.first()` resolves to a button that can never become actionable, and `click()`
waits out its timeout. Strictly worse than before the mirror, because previously the step never
resolved and the failure at least said something true. Every step-scoped selector therefore
excludes the root with `:not([data-ww-view])` — the signup root always carries `data-ww-view` and a
signup step panel never does, in every stack.

The exclusion is confined to the three SIGNUP-scoped selectors (`SUBMIT_REGISTER_SELECTOR`,
`SIGNUP_RETRY_SELECTOR` and the failure-message hook), and that is not an oversight. The manage view
carries its step ON the element that carries `data-ww-view` in every stack, so `:not([data-ww-view])`
would exclude the very element the value lives on — which is precisely why nothing scopes through a
manage step, and why `MANAGE_VIEW_SELECTOR` reads the root directly instead. Before adding a fourth
step-scoped selector, check which of the two vocabularies it belongs to.

**2. A host's identifier must COMPOSE, never replace, a contract hook.**
React Native's three views used `testID={testID ?? wwTestId(...)}`, so the natural
`<RegistrationSubscriptionSignup testID="signup" />` silently removed every step hook and the flow
looked like it hung. On the web a host's `className` cannot displace `data-ww-step`, because they
are different attributes; a flat namespace has to reach the same end by nesting. Hence host > view
> step, three elements: the host's id names THIS mount on a screen that may hold several, the step
names what the flow is doing, and the view's name says which Wildwood surface a generic step like
`payment` or `failed` belongs to. The order is load-bearing rather than tidy — step ids are bare,
so only an ENCLOSING element can tell two surfaces apart, and a view name beneath the step would
scope the content while leaving the step read itself ambiguous.

#### Deliberate divergences — do not re-flag these as gaps

- **Blazor has one bulk Accept and no per-disclaimer Accept**, and neither .NET stack has a
  disclaimer retry. Both say so in a comment at the button. The helper's accept list is a union, so
  their absence is harmless — the one thing it was NOT harmless through was the retry fallback,
  which used to match Blazor's Accept All and click it ten times as if it were a retry before
  reporting "the disclaimers never loaded" about disclaimers that loaded fine. That fallback is now
  confined to markup naming no actions at all.
- **The acceptance-response watcher is dead on Blazor Server** (the component makes the call
  server-side, so the browser sees no response at all and no pattern can help) and **was dead on
  Razor** (it proxies acceptance to its own path); the widened default pattern now matches Razor's
  path. Blazor Server's is documented rather than fixed, because it is not fixable from the browser:
  a 429 there degrades to the generic bounded-failure message.
- **SwiftUI ships identifier CONSTANTS and no driver.** The waiters would have to `import XCTest`,
  and a non-test SPM target that does so produces a product a consumer can link into a shipping app
  and be rejected for. The copy-paste `WildwoodSignupDriver` lives in the README instead, which
  carries almost the same value without the footgun. Revisit only if a second app needs it.
- **React Native's `observeSignupSteps` is a poll; the web's recorder is a `MutationObserver`
  installed before the first navigation.** A step shorter than the poll interval is invisible to the
  native one, so `expectNeverEntered` is best-effort there and proof on the web. Named
  `observeSignupSteps` rather than `record…` for exactly that reason — there is no init script, no
  observer, and no way to run code inside the app process from a native runner.
- **Swift's payment step has no store-billed body**, so `store-payment` / `store-unavailable` do not
  apply there. Those two are React Native's alone: it is the only stack that renders a store
  purchase *inside* the signup, and the ids sit BESIDE the step rather than instead of it, so the
  step id stays `payment` on a store-billed device and a cross-stack plan still finds it.
- **Swift does not emit `idle`, and should not.** This looks like the divergence React Native had
  and is not the same thing — the difference is how many elements each stack has to say it with.
  RN's `idle` WAS a defect and was fixed here: it mapped the step to no id at all while the web
  emits `data-ww-step="idle"` unconditionally, leaving a suite unable to tell "no change running"
  from "this build has no step hook". RN could afford the fix because stage 2 gave it three nested
  elements — host, then view, then step — so `manage` and `idle` are on screen at once.
  Swift has ONE: `RegistrationSubscriptionTestID.view(_:step:)` returns the step when there is one
  and the view's name otherwise, on a single element. So emitting `idle` would take `manage` off the
  screen entirely, and a driver would lose the only way to locate the surface at rest — the exact
  ambiguity RN's own "absent at rest" rule exists to avoid. `ManageViewRules.stepIdentifier`
  returning nil for `.idle` is therefore the better of the two available answers, not an unfinished
  one. Do not "fix" it without first giving Swift a second element to hang the view name on.
- **React Native does not ship `fillRegistrationForm`, `submitRegistrationForm` or
  `dismissConsentBanner`.** Their web versions encode Playwright-specific subtleties with no native
  counterpart, and the genuine native traps around them (keyboard occlusion, scroll-into-view) are
  host-layout-specific, so a shipped helper would be encoding a guess.
- **Razor has no per-instance constant ids and never will** — see `data-ww-field` above.

#### Decisions — idioms, not gaps

1. **The contract is fixed BEFORE any helper ships.** A helper that hangs on nine of twelve steps is
   worse than no helper, because the failure reads as a product hang rather than a missing hook.
2. This landed on the same four feature branches and the same four open PRs as the sync above; it is
   a continuation, not a second round.
3. **`data-ww-field` is the registration-form contract, not the ids.** (Above.)
4. **Widen the helper's step reader rather than move a working stack's attribute.** Letting the
   reader accept the step on the root lets Razor mirror without churning React and Blazor, whose
   markup was already correct.
5. **`data-ww-action` is the vocabulary for the four signup controls**, replacing the class coupling
   the helper module's own doc comment argued against.
6. **React Native's step id is portable**: the store-billed bodies report `payment`.
7. **A host's `testID` composes, never replaces.** (Rule 2 above.)
8. **Swift ships identifier constants only**, in a Foundation-only product. (Above.)
9. **.NET gets a separate opt-in package**, because C# has no type-only import: the boundary is the
   mechanism, not the version. Playwright was pinned at **1.61.0** there rather than JS's 1.61.1,
   on the belief that NuGet only ever publishes `x.y.0` of it. **That was wrong**: NuGet carries
   patch releases too (1.65.1 exists). Since November 2026 both stacks pin the same version,
   **1.65.1** — keep them identical by convention, not merely on the same release line. (The
   NuGet reference is still only a floor a consumer can raise; only the JS pin is enforced.)
10. **React Native's helpers take an INJECTED DRIVER**, so the package depends on no runner. Detox,
    Maestro and React Native Testing Library each consume the surface differently — and **Maestro
    cannot implement a driver at all**: it drives from YAML in a sandbox with no JS-callable UI API,
    so it consumes the constants as literals. That is why the constants module imports nothing at
    runtime: it has to load in a plain Node script with no React Native runtime present.
11. **Deferred with reasons**, not gaps: a Razor Playwright host spec (no Razor test host exists in
    the repo), Swift XCUITest helper products (per 8), the native AI-chat voice UI (carried over).
12. **Could not be verified on this hardware:** whether a SwiftUI `.accessibilityIdentifier` on a
    `ScrollView` is actually queryable from XCUITest. The defensive form
    (`.accessibilityElement(children: .contain)`) was applied to the two stepped view roots and the
    question flagged for a simulator.

**Three of those decisions were corrected by a later stage, and the corrections are the useful
part:**

- **Plan item W1 — "add `ww-btn-block` to Blazor's Accept All" became actively harmful** once
  stage 1 landed. Confining the retry fallback with `:not([data-ww-disclaimer-action])` had already fixed
  the false match helper-side; the accept selector already matched the same button; and
  `ww-btn-block` is **not an inert marker** — the theme stylesheet makes it `display:block` /
  `width:100%`, and Blazor's Accept All shares its row with an optional Cancel, so adding the class
  would have stretched the button. A plan item that was right when written and wrong by the time it
  was due.
- **"The view name goes beneath the stepped element" was backwards** and would not have fixed the
  problem its own paragraph described. It landed as host > view > step; see rule 2. The error came
  from an inverted mental model of the web's own DOM — `data-ww-view` on the root, `data-ww-step` on
  a child — which surfaced three separate times in this run before it was written down.
- **`packs-modal-continue` does not disambiguate what the plan said it did.** It was described as
  separating the sheet's grid Continue from the signup packs step; in fact React Native keeps
  `packs-continue` in every context including inside the sheet, and `packs-modal-continue` names the
  sheet's FINAL Continue over the outcomes, which previously had no hook in any stack.

#### Follow-ups

**For the user, not for a future stage:**

- **`WildwoodComponentsTestSuiteBlazor` cannot be logged into or browsed at all today.**
  `MainLayout`'s `AuthorizeView` redirects every page to `/login` during static-SSR prerendering;
  nothing ever calls `SignInAsync` (the JWT lives in per-circuit memory a fresh HTTP request cannot
  see); and `Login.razor` is static SSR with a model carrying no `[SupplyParameterFromForm]`, so the
  form's POST rehydrates an empty model and the submit handler never runs — filling it by hand
  returns "Email is required". The whole Blazor test suite is unreachable in a browser, which is why
  stage 11's smoke runner drives a loopback fixture instead. Fixing auth in a test-suite app is its
  own change with its own tests.
- **That app's `appsettings.json` ships a PRODUCTION API base URL**, so a bare `dotnet run` points
  the harness at production. Every probe in this run overrode the base URL to loopback.

**For a Mac:** five container identifiers carry the same queryability doubt (Decision 12). Two were
given `.accessibilityElement(children: .contain)`; three were deliberately left alone — the manage
pack sheet's and the payment sheet's `NavigationStack`s, and the pricing view's `VStack`. Expanding
an unverifiable accessibility change to more containers on a machine that can test none of them is
the wrong trade. Settle all five at once on a simulator, with evidence.

**For the React package:** its token-registration input carries no `data-ww-field` (which is why
`field:registrationToken` had to be coined for the native stacks rather than matched), and its
pack-picker outcome-stage Continue carries no hook at all, so no stack can drive it on the web.
Both are web-side additions, not native bugs.

**For Swift:** the standalone `Components/Auth/TokenRegistrationComponent.swift` has the same seven
inputs and a submit and carries no identifiers, while React Native's does. Swift's signup view
mounts `SignupRegistrationFormView` instead, so the FLOW is covered — but a suite driving the
standalone token-registration screen finds the hooks on one native stack and not the other.

**For React Native:** the `section:` prefix is spelled inline at two call sites rather than built by
a helper, where Swift has `RegistrationSubscriptionTestID.section(_:)`. It wants a
`wwSectionTestId` so the prefix lives in one place like every other one.

**Product, not this contract:** `usePlanChangeFlow` reports `onError` from a state-keyed effect
while `useSignupFlow` and `usePackCheckoutFlow` both report before dispatch, so a host wiring
`onError` to something time-sensitive sees the manage-view failure paint one tick before the
callback — and only there. Left alone deliberately mid-run; worth an issue.

**Hygiene, pre-existing, CI unaffected:** two React source files carry
`eslint-disable-line react-hooks/exhaustive-deps` while the react-hooks plugin is not loaded in the
root ESLint config, so those lines are themselves ESLint errors; and `DisclaimerComponent.tsx` fails
`prettier --check` on `main`. `pnpm -r lint` does not run ESLint, which is why nobody has seen it.
The same shape of gap appeared twice more in this run: Playwright had never run in CI, so
`pnpm e2e` had been red on a clean checkout for some time; and `dotnet test` is scoped to the two
test projects and never builds the solution, so a new non-test project sits in no build graph CI
touches unless it is given an explicit compile step.

#### Counts re-measured 2026-09-22

Every count rule in this file was re-run. **Only two numbers moved, and neither is a new component:**
React Native's component count 46 → **51** (the five identifier builders; see the JS count rules),
and the .NET solution's project list 7 → **9** (`WildwoodComponents.Testing` and
`…Testing.Smoke`). Confirmed unmoved: Blazor 56 − 3 = **53** `.razor` files (Registration &
Subscription still contributing 19, of which 15 are `Parts/`); Razor **34** ViewComponents; WebForms
**2** `.ascx`; Blazor test suite **26** pages; React **49** components / **30** hooks; React Native
**31** hooks; `@wildwood/react-shared` **32** hooks under `./hooks/` and **35** `use*` value exports
in total; React test suite **21** pages; Swift **46** `.swift` files under `Components/` (the new
`WildwoodTestIDs` target is outside the rule's directory) and **19** of them theme-aware; Swift test
suite **21** `TestScreen` cases; the label contract **95** strings; the Razor Node self-tests **209**
/ **77** / **50** checks.

### Attribution funnel parity follow-up (2026-09-29)

JS #33 (attribution funnel tracking: `track()`, auto events, the pre-consent session mirror, the
registration funnel events, `useAttributionScreen`) was ported in the same run as .NET #28 and
Swift #14. An audit of those ports against JS found event names, wire field names, constants and the
error-category map **byte-identical in all five implementations**, and four real gaps, closed here.
.NET #27 (the server's camelCase error message on a failed Blazor login, plus
`AuthErrorCodes.TemporaryPasswordExpired`) was carried the other way.

| Stack | Changes |
|---|---|
| **JS** | `AuthErrorCodes.TemporaryPasswordExpired` (changeset, patch). |
| **.NET Blazor** | `SignupAccountCreator` keeps the server's refusal code (`registration_refused` only when it sent none, as JS's `toFailure`) and the HTTP status (`SignupAccountResult.HttpStatus`); both signup flows hand them to the funnel, so `signup_error` is `username_taken` rather than `unknown`. `IAttributionService.TrackAsync(name, label, value, path)` overload (JS `track(name, { path })`). A successful token registration's `AuthenticationResponse` is now parsed case-insensitively; it bound only `JwtToken` before, leaving `RefreshToken`, `UserId` and `Roles` empty. |
| **.NET Razor** | `RegistrationSuccessResponse.ErrorCode`/`HttpStatus`; the regsub proxy relays the server's code and `status`; `regsub-signup.js` categorises by both. |
| **.NET WebForms** | `Track`/`TrackAsync` now honour the app config as JS does (funnel on, custom name allowed, signup steps only with `TrackSignupSteps`): `GetConfigAsync` (5 min cache, failures never cached), `SendIfAcceptedAsync`. The rule is `AttributionRules.IsFunnelEventAcceptedBy` in Shared. |
| **Swift** | `track(_:label:value:path:)` with JS's rule (a `page_view` naming its page is a navigation); new `AuthErrorCodes` (the full set; Swift had none). |
| **Sync** | `parity-check.mjs`: `ww_attribution_session` is a web-only sessionStorage key, excluded from the localStorage comparison but hard-checked in JS and .NET `wwwroot/js`; `attribution/config` left the benign list (WebForms now extracts it). RN hooks 31 → **32** (`useAttributionScreen`). |

**Declared divergences, not gaps**: Swift has no auto events and no session mirror (no DOM, no
sessionStorage); WebForms omits `deviceClass` unless the host passes one (WildwoodAPI's DTO field is
nullable and stores a missing value as unknown, so nothing is refused); Swift flushes on
`didEnterBackground` only; the .NET flows send a few extra one-shot events (`signup_start` on a
regsub submit, `checkout_start` from TokenRegistration), harmless because the engine sends each
one-shot once per session. No stack maps auth codes to UI copy, and with `showDetailedErrors` off
every stack still replaces the expired-temporary-password message with generic copy. Whether that
case should bypass the setting is an open product decision, not a parity gap.

### Dependency update (2026-11-23)

Every library's third-party dependencies were brought current, staying on .NET 10. Run record:
`Plan/20261123-0758-update-all-library-deps/` (`notes.md` holds the probes behind each decline).

| Stack | Changes |
|---|---|
| **JS** | All minor/patch bumps (React 19.3, Storybook 10.6, eslint 10.15, …); majors vitest 5 + coverage-v8 5, jsdom 31, jest-dom 8, msw 3 (`onUnhandledRequest` → `onUnhandledFrame`), tsup 9, vite 8 + plugin-react 6, @types/node 26, lint-staged 17, changesets 3; TypeScript 5.9 → **6.0.3**; deprecated `@types/react-native` stub replaced by a direct `react-native` devDependency. CI matrix Node **[20, 22] → [22, 24]** (Node 20 is EOL and vitest 5 / msw 3 / jsdom 31 need ≥ 22.12–22.22). `@wildwood/react/styles` gained a `types` condition (static `styles.d.ts`) because TS 6 checks side-effect imports by default. |
| **.NET** | Microsoft.* 10.0.2 → 10.0.15 on net10.0; the netstandard2.0 / net48 leg stays on 8.0.x (8.0.6 / 8.0.3) to keep .NET Framework binding redirects unchanged; Playwright 1.65.1; Test.Sdk 18, xunit.runner.visualstudio 4, coverlet 10. |
| **Swift** | Nothing — `Package.swift` has no package dependencies. |

**Declined, with evidence — do not re-attempt without re-checking:**

- **TypeScript 7.** It ships no compiler API. tsup 9 calls `parseJsonConfigFileContent` on the
  resolved `typescript` directly (the `@typescript/typescript6` compat package only rescues its
  declaration bundler), typescript-eslint 8.73 peers `<6.1.0` and typedoc 0.28 peers `≤ 6.0.x`.
  6.0 is the newest version the toolchain accepts.
- **undici 8** (the optional dependency of `@wildwood/node`). The seeder hands a userland undici
  `Agent` to Node's **built-in** `fetch` as `dispatcher`; an undici 8 Agent fails there with
  `invalid onRequestStart method` on Node 22 (bundled undici 6.21) and Node 24 (bundled 7.30)
  alike, while undici 7 works on both. Taking 8 means moving the seeder onto undici's own `fetch`.
- **.NET 11** (11.0.0 packages) — needs a net11.0 retarget; out of scope for this run.

**Repo setting this run could not change:** JS `main`'s branch protection requires the checks
`build-and-test (20)` and `build-and-test (22)`, which name the old matrix. They must become
`(22)` and `(24)` or the PR cannot merge.

**Pre-existing, now measured:** the e2e test "a failed signup is retried, and reported with the
failure text…" is flaky on the untouched baseline too (2 of 63 runs failed without retries on
Playwright 1.61; 1 of 63 on 1.65). CI's single retry hides it.

### November 2026 parity sync (2026-11-27)

Everything that merged after the dependency update (JS #35, #37–#41; .NET #30, #31, #33, #34;
Swift #16) was carried to the other stacks, plus four optional items the user chose: passkey
management in every stack that has passkeys, its native UIs, chat adopting the server's session
id, and the "app not enforcing two-factor" notice. Run record:
`Plan/20261127-1806-parity-sync-nov/` (`plan.md` holds the three gap audits; `state.md` the
18 stages, each reviewed by a fresh agent).

| Stack | Changes |
|---|---|
| **JS core** | `isPasskeyEnabled`, `listPasskeys`, `renamePasskey`, `deletePasskey`, `FriendlyName` on `register/options`, `UserPasskey`, a PATCH verb; `AuthErrorCodes.TwoFactorEnrollmentRequired`. |
| **JS react-shared + React + RN** | `usePasskeyManagement` (ceremony injected) + `PasskeyManagementComponent` in both UI packages (React ships a WebAuthn creation helper; RN takes `createCredential`); `onTwoFactorEnrollmentRequired` on `AuthenticationComponent`; `TwoFactorSettingsComponent appId` → app-not-enforcing notice; chat adopts a differing server session id (`chatSessionToAdopt`); React chat mobile toggle row + placeholder ellipsis / `field-sizing` (Blazor #30/#31). |
| **.NET Testing** | JS #35/#37: bounded Accept/retry clicks (`TryClickAsync`), `isDone` first, separate `RetryLimit` (12 × 6 s), rate-limited processing failures waited out, defaults `RateLimitWaits` 4 / `RateLimitPauseMs` 30 s. |
| **.NET Blazor** | Signup waits for `SessionInitialized` before latching signed-in (JS #37); `IWildwoodSessionManager` two-factor enrollment state — `IsTwoFactorEnrollmentPending`, `CompleteTwoFactorEnrollmentAsync`, `TwoFactorEnrollmentRequired(source)` / `TwoFactorEnrollmentCompleted` (default interface members), flag **or** `tfa_enroll_pending` claim, API refusals scoped to the refused user; standalone settings lift the restriction; the enrollment step no longer goes silent; `VerifyPasskeyAuthenticationAsync(…, sessionId)`; `AuthErrorCodes.TwoFactorEnrollmentRequired`. |
| **.NET Shared + Blazor + Razor** | `TierChangeRules.IsTierChangeAllowed` (JS #38) in both `TierPlansPanel`s; `AllowUpgrades`/`AllowDowngrades` now **default true** (a missing field means allowed, as JS/Swift). |
| **.NET Razor** | Two-factor enrollment required honoured (was: full sign-in for a restricted user): session flag, `CompleteTwoFactorEnrollmentAsync`, `ww-enroll-view` + `{proxy}/two-factor-enrollment-complete`, `twoFactorSetupUrl`, a handler marking the caller's session on the 403; token registration sends `PaymentTransactionId`/`PaymentIntentId` on register (the 401-ing `link-transaction` follow-up is gone), `allowSkipPayment`, trial days, camelCase default pricing; app-not-enforcing notice (`GetConfigurationAsync`); chat session adoption + placeholder CSS. |
| **.NET WebForms** | Two-factor enrollment required, with the shipped proxy issuing the cookie only once lifted, only for a pending session, named from the server's answer. |
| **Swift** | Signup waits for `.sessionInitialized`; `TokenRegistrationComponent` checks the password policy (it checked none); `TierChangeRules` + `TierFooterAction.unavailable`; `.twoFactorEnrollmentRequired(source:)` + `.twoFactorEnrollmentCompleted`, JS-named `isTwoFactorEnrollmentPending` / `completeTwoFactorEnrollment()`, `onTwoFactorEnrollmentRequired`, settings lift + `appId:` notice; passkey management calls + `PasskeyManagementView` (ceremony injected). |
| **Sync** | This section; counts re-measured; inventory 28 → 29. The `twofactor/...` one-sided endpoint was an extraction artifact — a comment in Blazor's `TwoFactorSettingsService` quoting a path — fixed by rewording the comment, not by a benign entry. `webauthn/*` now extracts three-way. |

**Decisions — idioms, not gaps**

- **The two-factor enrollment rule is the forced reset's rule: store the tokens, withhold the
  sign-in.** Enrollment calls need the restricted token, so Razor/WebForms keep it server-side and
  issue no app cookie until the refresh comes back unrestricted. The enrollment check runs
  **before** the reset check, because a restricted token cannot call the reset endpoint.
- **The flag OR the claim, everywhere.** The refresh-token response never carries
  `requiresTwoFactorEnrollment`; the `tfa_enroll_pending` claim is what lifts or keeps it. Razor
  and WebForms therefore **re-derive** the flag on refresh, the opposite of the forced-reset flag,
  which they carry forward.
- **Refusals are attributed, never broadcast.** The .NET 403 event source is app-wide (Blazor
  Server shares it between users), so a refusal restricts a session only when its bearer's `sub`
  matches that session's user — a refusal with no bearer restricts nobody.
- **Passkey creation is injected on native stacks** (RN `createCredential`, Swift
  `PasskeyCredentialCreator`), the payment-handler idiom: an `ASAuthorization`/native-module
  ceremony needs host entitlements. Without one, passkeys list, rename and remove, and the add
  control is a notice. React ships its own `navigator.credentials.create` helper, ported from
  Blazor's `webauthn.js`.
- **Chat follows the server's session id whenever it differs**, in all five stacks now (React,
  RN and Razor used to adopt only when none was tracked).
- **The app-not-enforcing notice only appears when the host names its app** (Blazor `AppId`,
  React/RN/Swift `appId`, Razor the configured app), and an unreadable configuration shows none.
- **Swift's `TierFooterAction` gained a case and `WildwoodEvent.twoFactorEnrollmentRequired` a
  payload** — source-breaking only for a host switching exhaustively, the policy the
  `WildwoodEvent` doc comment already states. `case .twoFactorEnrollmentRequired:` without a
  binding still compiles.

**Deferred — known divergences; do not flag these as regressions**

- **The app-not-enforcing notice is not on WebForms' `TwoFactorSettingsControl`** (optional in the
  plan; Phase A).
- **Razor's token-registration inline payment div still lacks the id `wwPayment` looks up**
  (pre-existing, recorded in September); the trial days now reach the div it renders.
- **The RN two-factor notice carries no `testID`**: the RN contract test admits only the signup
  `WW_IDS` vocabulary, and the notice is not part of that contract.
- **A passkey mutation that lands but whose follow-up list reload fails reports an error** on
  React, RN and Swift until the next load — the Blazor component behaves the same.
- **The Razor `/two-factor-enrollment-complete` route is host-owned** (Razor's proxy always is);
  the README sample carries the pending check and the server-derived cookie name.

**Swift compile gate.** As in every sync, the Swift half was authored on Windows and reviewed
read-for-compile only; macOS CI `build-test` is the first real compile.

**Counts re-measured 2026-11-27.** React **50** components / **32** hooks; React Native **52** /
**34**; `@wildwood/react-shared` **34** under `./hooks/`, **37** `use*` in total; Blazor
57 − 3 = **54** `.razor` files; Razor **34** ViewComponents (unchanged); Swift **47** `.swift`
files under `Components/`. The hook numbers had already drifted by one each before this run
(`useTwoFactorEnrollmentRequired`, JS #39); the component numbers moved by exactly one each,
`PasskeyManagementComponent` / `PasskeyManagementView`.


### Passkey setup after sign-up (2026-11-29)

.NET #37 added an optional "add a passkey" step to Blazor's `AuthenticationComponent`: a user who
just registered through the component sees an embedded `PasskeyManagementComponent` with "Skip for
now" / "Continue" before `OnAuthenticationSuccess`. This run ported it. Run record:
`Plan/20261129-0713-passkey-signup-step-port/`.

| Stack | Shape |
|---|---|
| **Blazor** (reference) | `OfferPasskeySetupOnSignup` (default true); `PasskeySignupStep.ShouldOffer`; offered when WebAuthn is supported |
| **React** | `offerPasskeySetupOnSignup` (default true) + `createPasskeyCredential`; view `passkeySetup`; logic in react-shared `useAuthenticationLogic` (`offerPasskeySetupOnSignup`, `canCreatePasskey`, `finishPasskeySetup`, `handlePasskeySetupChanged`, `passkeyAdded`) and the pure `shouldOfferPasskeySetup`; offered when the browser supports WebAuthn or a ceremony is supplied |
| **Swift** | `offerPasskeySetupOnSignup:` + `createPasskeyCredential:` on `AuthenticationComponent`; `AuthView.passkeySetup`; `PasskeySignupStep.shouldOffer`; offered only when the host injects a ceremony |
| **React Native** | **N/A** — its `AuthenticationComponent` has no registration form (sign-up goes through `TokenRegistrationComponent`), so there is no in-component sign-up for the step to follow |
| **Razor / WebForms** | N/A — the step embeds passkey management, which neither stack has (they have passkey sign-in only) |

**One rule, identical everywhere**: offered only when (1) the completing sign-in came from the
component's own registration, (2) the host has not opted out, (3) this device can create a passkey,
and (4) the server reports passkeys enabled for the app. The new-signup mark is one-shot, carries the
new user's id (a sign-in by a different user is not the signup), is cleared when the host's
`onTwoFactorEnrollmentRequired` takes over, and is consumed only once sign-in is unrestricted, so
**required two-factor enrollment always comes first**. Any failure while deciding reports success:
the step never blocks sign-in. The web hooks are `data-ww-passkey-onboarding="offer"` and
`data-ww-passkey-onboarding-action="skip|continue"` (Blazor and React); Swift uses the identifiers
`passkey-onboarding`, `passkey-onboarding-skip`, `passkey-onboarding-continue`.

**Decisions — idioms, not gaps**

- "Can create a passkey" is the per-stack analog of Blazor's `webAuthnSupported`: WebAuthn or an
  injected ceremony on React, an injected ceremony only on Swift (the native-ceremony idiom). A Swift
  host that injects none never sees the step.
- The JS hook's offer falls back to `client.config.appId` when no `appId` prop is given, as the
  embedded `usePasskeyManagement` already does; Swift's model already did.
- `AuthView` gained a case in JS and Swift — source-breaking only for an exhaustive host switch.
- No counts moved: no component or `use*` export was added.

**Swift compile gate.** Authored on Windows, read-for-compile only; macOS CI is the first compile.


### Passkey sign-in on the login view (2026-11-29)

Users could add a passkey in JS and Swift (and, since the step above, were invited to) but only
Blazor's login view could sign in with one. This run ported Blazor's "Sign in with Passkey" to
React, React Native and Swift. Run record: `Plan/20261129-1951-passkey-sign-in-port/`.

| Stack | Shape |
|---|---|
| **Blazor** (reference) | "Sign in with Passkey" + `HandlePasskeyLogin` (`webauthn.js` `authenticate`); gated by `_passkeyEnabled && _webAuthnSupported` |
| **react-shared** | `useAuthenticationLogic` options `showPasskeySignIn` (default true) and `authenticatePasskeyCredential`; returns `passkeySignInAvailable` and `handlePasskeySignIn`. Pure `shouldShowPasskeySignIn`, `isPasskeyCancellation`, `isPasskeyProvider`; type `PasskeyCredentialAuthenticator` |
| **React** | Props `showPasskeySignIn`, `authenticatePasskeyCredential`; built-in ceremony `getPasskeyAssertion` (`navigator.credentials.get`) when WebAuthn exists; hook `data-ww-passkey-signin` |
| **React Native** | Same props; the ceremony is host-injected only (no built-in WebAuthn); testID `passkey-sign-in`, published as `WW_IDS.passkeySignIn` |
| **Swift** | `showPasskeySignIn:` and `authenticatePasskeyCredential:` (`PasskeyCredentialAuthenticator`, host-injected) on `AuthenticationComponent` and `WildwoodAuthModel`; `handlePasskeySignIn()`; identifier `passkey-sign-in` |
| **Razor / WebForms** | Added in the follow-up below (sign-in only; still no passkey management) |

**One rule, identical in the three ported stacks**: the button shows when the host has not turned
it off, the device can run the assertion ceremony (WebAuthn or an injected one on React; an
injected one on React Native and Swift), and `isPasskeyEnabled` reports passkeys enabled for the
app (`appId`, falling back to the client's). Any failure of that check hides the button. Signing
in gets options, runs the ceremony, verifies, then takes the password sign-in's path: two-factor,
forced reset, disclaimers, required two-factor enrollment. A passkey sign-in is never a new
signup, so it never gets the post-sign-up passkey step. A cancelled prompt (`NotAllowedError` /
`AbortError` on the web and React Native, `CancellationError` on Swift) shows no error. A provider
named `Passkey` in the server's provider list never renders as a social sign-in button.

**Decisions, idioms not gaps**

- **The ported gate is `isPasskeyEnabled`, deliberately not Blazor's.** Blazor sets
  `_passkeyEnabled` from "the provider list has a `Passkey` entry" and only when the app's
  `DefaultProvider` is non-null (`ApplyDefaultProviderSettings`), so an app with passkeys enabled
  and no default provider shows no button. That was a Blazor defect (noted on .NET #38) and was not
  copied; the follow-up below fixed Blazor too.
- The assertion ceremony is injected on React Native and Swift, the same idiom as passkey creation
  and the payment handler: a native assertion needs host entitlements. Without one there is no
  button.
- No counts moved: no component or `use*` export was added (React Native's new `WW_IDS` entry is
  under `./testing`, which the count rules do not read).

**Swift compile gate.** Authored on Windows, read-for-compile only; macOS CI is the first compile.

### Passkey sign-in on the server-rendered stacks (2026-11-29)

The follow-up to the section above: Blazor's gate fixed, and passkey sign-in added to Razor and
WebForms, which had no passkey support at all.

| Stack | Change |
|---|---|
| **Blazor** | The button follows `IPasskeyManagementService.IsEnabledAsync` (the DefaultProvider gate is gone; without the service registered, the provider list decides). New `ShowPasskeySignIn` parameter and `data-ww-passkey-signin` hook. A passkey sign-in now runs the password sign-in's checks (two-factor, forced reset, disclaimers) through one shared router; it used to skip them. A dismissed prompt shows no error |
| **Shared** | `Utilities/PasskeySignIn`: the show rule, the Passkey provider test, and `BuildVerifyRequest`, which turns the browser's assertion into the `api/webauthn/authenticate` body (null for a malformed one) |
| **Razor** | `IWildwoodAuthService` gains `IsPasskeyEnabledAsync`, `GetPasskeyAuthenticationOptionsAsync` (raw JSON) and `VerifyPasskeyAuthenticationAsync(credential, sessionId)`, all default-implemented. `show-passkey-sign-in` on `<vc:authentication>`. Two **host-owned** proxy routes, `/passkey-options` and `/passkey-verify`, documented in the README |
| **WebForms** | `IWildwoodPasskeySignInService`, implemented by the shipped `WildwoodAuthService`; `ShowPasskeySignIn` on the control; both routes on the **shipped** `WildwoodAuthProxy.ashx` |
| **Both** | The button renders hidden; `authentication.js` (Razor's, which WebForms packs) shows it only when the browser supports WebAuthn |

**Decisions, idioms not gaps**

- **The browser echoes the options' `sessionId` back to `/passkey-verify`.** The Razor and WebForms
  services are request-scoped, so neither can hold Blazor's in-memory challenge-session cache
  between the two calls. Echoing is safe: the API verifies the assertion only against the
  challenge that session issued, so a substituted id just fails.
- **WebForms uses a separate interface** because .NET Framework has no default interface methods;
  new members on `IWildwoodAuthService` would break a host's own implementation. A host whose auth
  service does not implement `IWildwoodPasskeySignInService` gets no button. Razor, on net10.0,
  default-implements the members instead.
- **Razor and WebForms still have no passkey management** (add, rename, remove). Only sign-in was
  added.

### December 2026 parity sync (2026-12-23)

Everything that merged after 2026-11-29 was carried to the other stacks: .NET #36 (chat tables), #43
(account deletion), #44 (sign-in during initialization), #45 (passkey prompts) and JS #45 (account
deletion). Run record: `Plan/20261223-0711-framework-sync-dec/`.

| Stack | Changes |
|---|---|
| **JS core** | `parseChatMarkdown` and `chatMarkdownToHtml` (.NET `ChatMarkdownFormatter`'s table rules). Passkey challenge sessions are remembered for 12 minutes (was 5). |
| **JS react-shared + React + RN** | A 429 shows the "once every 10 minutes" text only on the export call. The typed `DELETE` is trimmed. Deletion hooks renamed to the contract below. `passkeySignInUnfinished` and `PASSKEY_SIGN_IN_UNFINISHED_NOTE`, shown on both login views. Tables in assistant messages: HTML on React, a sideways-scrolling grid on React Native. |
| **.NET Blazor** | A `Processing` result no longer raises `OnDeletionScheduled`. No "Keep my account" button right after scheduling. `AuthenticationResponse.PendingDeletion` and `IWildwoodSessionManager.ClearPendingDeletionAsync` (default interface member). |
| **.NET Razor** | `<vc:pending-deletion-banner>`. The same deletion states. The passkey note and chat tables, both in `wwwroot/js`. |
| **.NET WebForms** | The passkey note, through the packed `authentication.js`. |
| **Swift** | `client.account`, `pendingDeletion` on the sign-in response, `session.clearPendingDeletion()`, `AccountDeletionComponent`, `PendingDeletionBanner`, `WildwoodAccountDeletionModel`, `AccountDeletionTestID`. `ChatMarkdown` and chat tables. The passkey note and the 12-minute challenge. |
| **Sync** | `account` added to `KNOWN_ROOTS`; the ASP.NET page paths under the same root are documented benign (case 6). Counts re-measured; inventory 29 to 30. |

**Account deletion hook contract**

The state is one of `ready`, `pending` (a scheduled deletion that can still be cancelled), `scheduled`
(just requested and signed out, no cancel button), `erased` or `disabled`. The web carries it as
`data-ww-account-deletion-state="<state>"`; React Native and Swift use the identifier
`account-deletion-state:<state>`. The other names are the same words with and without `data-ww-`:
`account-deletion-{error,success,password,send-code,code,confirm,submit,cancel}`, `erasure-reference`,
`account-export-button`, `pending-deletion`, `pending-deletion-{cancel,error}`. The passkey note is
`data-ww-passkey-note="unfinished"` on the web and `passkey-note:unfinished` on the native stacks.
One exception: Razor's deletion component shows errors and confirmations in a single element,
`data-ww-account-message`, instead of `-error` and `-success`.

**Backend facts that bound the sync**

1. Scheduling a deletion revokes every session of the user. A "Keep my account" button on that same
   screen could only get a 401, which is why `scheduled` and `pending` are two states.
2. `Processing` means an immediate erasure hit a temporary problem and will be retried. The session is
   intact, so no stack signs the user out or calls the host back for it.
3. A wrong password or code answers 401. `requestDeletion` therefore never refreshes and replays: a
   replay counts twice toward the account lockout.
4. The export allows one call every 10 minutes (429). The other deletion calls share the sign-in rate
   limiter, whose own message is the right one to show.
5. The server keeps a passkey challenge for up to 11 minutes, so clients remember it for 12.

**Decisions, idioms not gaps**

- **"Sign In stays closed during initialization" (.NET #44) is Blazor-only.** Only Blazor's base class
  clears the error around each load. JS and Swift clear messages on user actions alone.
- **Table class names differ by stack**: `ww-aichat-table` in React, `ai-chat-table` in Blazor and
  Razor, each following its own chat styles. React also keeps its older inline rules (bold over a line
  break, code fences), so only the table rules are shared.
- **A dismissed passkey prompt now shows a note.** The platforms answer the same for "cancelled" and
  "this device has no passkey", so a silent return left some users stuck. It is still not an error and
  raises no error callback.
- **The signed `user.erased` webhook verifier is server-side**: .NET Shared and `@wildwood/node`. It
  has no React Native or Swift counterpart.
- **WebForms has no account deletion** (Phase A).
- **Swift's banner reads the signed-in user's pending deletion by default**, and Blazor's asks the API
  when none is passed. React and React Native hosts pass it in.
- **The export**: a file download on the web, the share sheet on the native stacks. React Native shares
  the JSON as text, Swift shares a temporary file. Both take an `onExport` override.

**Deferred, known divergences**

- When the banner and the deletion component share a screen, a cancel in the banner leaves the
  component showing `pending` until it loads again. In Razor the reverse is also true.

**Counts re-measured 2026-12-23.** React **54** components / **33** hooks; React Native **59** /
**35**; `@wildwood/react-shared` **35** under `./hooks/`, **39** `use*` in total; Blazor 59 - 3 =
**56** `.razor` files; Razor **36** ViewComponents; WebForms **2** `.ascx`; Swift **50** `.swift` files
under `Components/`; test suites Blazor **27** pages, React **22** pages, iOS **22** screens. Two
components were added everywhere. The rest of the JS movement is helpers exported from `./components/`
(two in React, five in React Native), and Swift's third file is the chat table view.

**Swift compile gate.** Authored on Windows, read-for-compile only; macOS CI is the first compile.

### Account deletion: what is kept (2026-12-24)

JS 0bebcd4 and Swift b27fc3b changed the "Delete my account" card so it no longer says everything
the person created is deleted. Blazor and Razor never said that, but they also never said what is
kept. This run added the same paragraph to both .NET cards. Run record:
`Plan/20261224-1322-account-deletion-kept-note/`.

The text, identical in all five stacks:

> We delete your account and your personal data. An organization you belong to may keep the work
> you did there, no longer linked to your account. Records the law requires us to keep, such as
> payments, are kept without your name or email.

| Stack | Where |
|---|---|
| **React** | `ww-text-muted` paragraph under the grace-period sentence |
| **React Native** | `styles.muted` text under the grace-period sentence |
| **Swift** | `.secondary` callout text in `readySection`, under the grace-period sentence |
| **Blazor** | `small text-muted` paragraph after `DeletionExplanation`, inside the `ready` block |
| **Razor** | `small text-muted` paragraph after the grace-period sentence, inside the `ready` div, so the script hides it with that div |

It shows in the `ready` state only, whatever the grace period, and never in `pending`, `scheduled`,
`erased` or `disabled`. It carries no `data-ww-*` hook in any stack: it is copy, not something a
test drives, so the account deletion hook contract above is unchanged. WebForms still has no
account deletion (Phase A). No counts moved and the inventory stays at 30.
