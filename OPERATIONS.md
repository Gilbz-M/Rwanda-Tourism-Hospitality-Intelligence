# Rwanda Tourism & Hospitality Intelligence — operations

This document records the implementation visible in this repository and the
checks performed against the connected services. It deliberately distinguishes
code that exists from integrations that have been verified in a live session.

## Application architecture

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, and Vercel-compatible
  route handlers.
- Supabase Auth cookies are refreshed in `proxy.ts`. The proxy gates admin UI
  requests before streaming, while server layouts, server actions, and API
  handlers retain independent authorization checks.
- The Proxy now also denies unauthenticated/non-admin requests to `/admin/*`
  before rendering the streamed route. A local unauthenticated request
  previously returned a 200 HTML stream containing child-page markup before
  the layout's redirect; after moving the role gate into Proxy, the same routes
  return a 307 to `/login` without the admin page title in the body. The server
  layout and individual handlers still enforce authorization independently.
- `profiles.role === "admin"` is used for the administration area. Zeus API
  routes and the Zeus page additionally call `is_super_admin()`.
- `lib/ai/runtime.ts` loads enabled model configurations and connected provider
  credentials from Supabase, makes server-side provider calls, logs token
  counts, and tries configured models in priority order.
- Provider secrets are encrypted with AES-256-GCM by `lib/ai/crypto.ts`. The
  configured encryption key must be base64 that decodes to exactly 32 bytes.
- Agent provider selection is restricted to the four implemented providers.
  An agent is enabled only when an enabled matching model and a connected,
  enabled provider exist; enabling a model also requires an enabled provider.
- `/admin/settings` now performs read-only checks for runtime variable
  presence/key format without rendering secret values.
- `lib/supabase/admin.ts` supports current `sb_secret_` API keys by removing
  the non-JWT key from `Authorization` while preserving the `apikey` header.
  Legacy JWT service-role keys retain their usual bearer behavior.
- Zeus snapshot status totals use exact database counts. To limit memory and
  reduce query payload, domain classification is explicitly based on the 500
  newest research sources; it is not presented as an all-time total.
- AI orchestration and Zeus collaboration persist task/cycle records and
  outbox events in Supabase, then dispatch background work through Inngest.
  `app/api/inngest/route.ts` registers the execution, dispatcher, and recovery
  functions.

## Zeus and background work

- `POST /api/admin/zeus` handles direct Zeus instructions and human-confirmed,
  allow-listed actions. `GET` returns an operational snapshot.
- `/api/admin/zeus/room` reads and appends persistent Command Room messages.
- Direct Zeus chat loads bounded conversation context from persisted room
  messages server-side and persists the authenticated Super Admin message
  before model execution; request-supplied history is ignored. A failed user
  message persistence prevents an unpersisted chat request from being sent.
- `/api/admin/zeus/collaborate` creates bounded collaboration cycles, queues
  them through `ai_collaboration_outbox`, and supports cancellation.
- `ai/orchestration.requested` executes standard specialist orchestration.
- `ai/collaboration.requested` executes bounded specialist collaboration.
- Inngest delivery and database run status are separate: the database records
  are the application status source; the Inngest service/dashboard is needed to
  confirm deployed function registration and delivery.
- On 2026-12-28, local `GET /api/inngest` reported 7 functions in `dev` mode
  with no event key or signing key. Read-only Supabase metadata showed all 7
  orchestration outbox events and the one collaboration outbox event as
  `delivered`; all 7 orchestration events matched persistent run records.
  Those runs include 3 completed, 3 failed, and 1 cancelled; the matching
  steps include 17 completed, 2 failed, and 25 skipped. For these runs, 21
  Google usage records were persisted (17 completed, 4 failed). This is
  evidence of prior real background execution and persistence, but it does not
  prove deployed Inngest is configured or currently receiving events. No new
  event was created for this check.
- All generated tasks and orchestration outputs are marked draft. Zeus has no
  publish or editorial-approval action. Human approval is implemented through
  the editorial actions and publication status flow. Database-level enforcement
  of that workflow has **not** been verified in the connected database.
- Human acceptance of a public research request creates or reuses its draft AI
  task. A stable request marker in task instructions lets a sequential retry
  after a partial status update recover the existing task; the public request
  itself remains subject to admin triage. This application-level retry behavior
  is not a transaction-level or concurrent-submission guarantee; adding one
  would require database changes, which were not made.
- Completed standard AI runs emit `ai/research.completed`; Inngest registers a
  handler that preserves run provenance and submits eligible output to
  `in_review`, never to `approved` or `published`. The Run Monitor's
  authenticated fallback uses the current admin session to perform the same
  review handoff. The connected service-role probe returned `42501` for
  `publications` and `publication_sources`, so the background handler's
  publication-table access is not verified and may fail in that environment.
  No grants, policies, or migrations were changed.

## Authentication and protected endpoints

- `/admin` is gated by the admin layout. `/admin/zeus` now checks the
  Super-Admin RPC before loading service-role snapshot data.
- `/api/admin/agents/runs`, `/api/admin/research/search`, and all
  `/api/admin/zeus/*` handlers require an authenticated session and role check.
- Server actions for publication create/update/review/publish and editorial
  approval/revision now require an authenticated admin profile independently
  of the layout.
- Research source creation and updates validate optional publication/access
  dates as real `YYYY-MM-DD` calendar dates (including leap days), rather than
  accepting impossible dates that only match the string pattern.
- Publication create/edit forms now advertise the server-enforced title,
  excerpt, and SEO length limits and require the same 50-character content
  minimum before submission.
- Admin publication lists are paged (50 visible records per request), and the
  research library source list is paged (25 records) with its filters retained
  across page navigation. Search terms interpolated into the PostgREST `or`
  filter are bounded and have parser separators/wildcard controls removed.
- Admin JSON APIs enforce bounded request bodies before parsing (16 KiB for
  source search, Zeus room, and collaboration control; 64 KiB for Zeus chat).
  Research Library source edits and verification changes are blocked while a
  linked publication is beyond `draft`; evidence links can only be added or
  removed from draft publications. Zeus collaboration start, cancellation,
  completion, and failure transitions use conditional updates to avoid
  overwriting a terminal state in cancellation races.
- Anonymous `POST /api/public/research-request` is intentionally public and
  validates fields, limits the JSON body to 16 KiB, and only inserts status
  `new`. A distributed abuse/rate-limiting service is not configured.

## Database and migrations

- The project source contains three migrations:
  `20261226_research_requests.sql` (public request table and policies),
  `20261229_least_privilege_grants_and_rls.sql` (schema/table grants), and
  `20261229_publication_visuals.sql` (visual table, policies, and grants).
  Their applied state is **not verified**. None was applied for this deployment;
  in particular, the grant/policy migration must not be run without explicit
  database-owner approval and review of the live RLS policies.
- `database/verify-zeus-collaboration.sql` is a read-only schema preflight, not
  a migration.
- `database/read-only-application-preflight.sql` is a 12-statement SELECT-only
  checklist for public/storage/Auth relation metadata, columns, constraints,
  indexes, RLS, triggers, function signatures, storage bucket metadata, and
  effective application-role table/sequence privileges. It does not query user
  rows or change project state, and it has not been executed against
  Supabase. Supabase Auth provider settings and project configuration still
  require the authorized Dashboard inspection; SQL catalog results cannot
  establish those Dashboard settings.
- The existing authenticated Supabase Dashboard session is now reachable via
  native Chrome control. Its visible project breadcrumb and dashboard URL both
  identify project `vnysfgshtakwzqlnrzim` (`rwanda-tourism-intelligence`,
  production branch). The public Table Editor visibly lists application
  relations including `admin_notifications`, `ai_agent_run_steps`,
  `ai_agent_runs`, `ai_agent_tasks`, `ai_agents`, collaboration tables,
  `ai_model_configs`, `ai_orchestration_outbox`, `ai_provider_credentials`,
  research-claim tables, `ai_usage_logs`, `audit_logs`,
  `contact_enquiries`, `newsletter_subscribers`, and `opportunities`.
- No table detail, column/constraint/index metadata, RLS policy, Auth setting,
  storage bucket, or live row was inspected yet. The SELECT-only preflight has
  **not** been executed. A no-row server-side Supabase SDK probe (each query
  used `select('*').limit(0)`) found effective SELECT access for 13 sampled AI
  and research relations, but returned PostgreSQL `42501` for `profiles`,
  `publications`, and `reports`. This confirms missing service-role SELECT
  grants on those three relations; it does not establish missing user-role
  permissions or whether any current code path needs service-role access to
  them. No row contents were requested. No-row probes with the configured
  publishable key also returned `42501` for `profiles`, `publications`,
  `reports`, and `research_sources`. A production-server request confirmed
  `/research` renders its “records could not be loaded” state and `/reports`
  renders its live-metric warning. These routes use the anonymous Supabase
  client, so publication listing/detail, report counts, and public verified
  source counts remain blocked by missing anonymous SELECT grants. Do not add
  public grants until the actual RLS policies and premium/restricted-content
  columns have been reviewed. No grants or policies were changed.
- `createAdminClient` accepts the preferred `SUPABASE_SECRET_KEY` or the
  existing `SUPABASE_SERVICE_ROLE_KEY` variable. A Node SDK probe with the
  current server key successfully reached an AI table. For the new non-JWT
  key type, the app keeps the secret in `apikey` and removes it from
  `Authorization` per current Supabase API-key guidance. The default SDK also
  succeeded in a no-row AI-table probe. One raw PowerShell probe returned 401;
  its cause was not established, so it was not treated as evidence of a bad
  key.
- Do not apply migrations or change database permissions until a database
  administrator has confirmed the intended Supabase project and access policy.

## AI providers

- Providers supported by code: Google Gemini, OpenAI, Anthropic, and Ollama.
- In this checkout, the connected Supabase configuration reported Google as
  enabled and connected, `gemini-3.5-flash-lite` enabled, and a second Google
  model disabled. The probe selected only non-secret status/model metadata and
  did not read encrypted credential fields. A read-only Google
  models-catalog request returned HTTP 200 and listed the configured model as
  supporting `generateContent`.
- On 2026-12-28, `lib/ai/runtime.ts` successfully made one minimal real
  inference through the configured Google provider using the enabled
  `gemini-3.5-flash-lite` model. The provider returned the expected one-word
  response and reported 21 input tokens and 1 output token. A follow-up
  no-PII read of `ai_usage_logs` found the matching completed record, verifying
  persistence through the application's usage logger. The schema stores
  `estimated_cost_usd` as `null`, so actual billing/cost was not verified.
  Fallback behavior was not exercised.
- OpenAI, Anthropic, and Ollama connectivity were not verified. Provider
  connection status in the database is configuration state, not proof that the
  corresponding service currently works.
- Usage token fields are logged where returned by a provider. Estimated cost
  is currently stored as `null`; there is no verified pricing/cost control.
- Tavily source search uses `TAVILY_API_KEY`; no paid search request was made.

## Environment and deployment

Set server-side values in the hosting environment, never in source control.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Preferred server-only Supabase secret key (`sb_secret_...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Backward-compatible server-key variable; accepts legacy `service_role` JWT or a new secret key |
| `AI_CREDENTIALS_ENCRYPTION_KEY` | Base64-encoded 32-byte AES-256-GCM key |
| `TAVILY_API_KEY` | Server-side research search integration |
| `INNGEST_EVENT_KEY` | Inngest event delivery in the deployed environment |
| `INNGEST_SIGNING_KEY` | Inngest function endpoint signature verification |
| `INNGEST_DEV` | Local Inngest development mode only; do not use as production setup |

Use the repository's scripts for local checks:

```powershell
npm run lint
npx --no-install tsc --noEmit
npm run build
npm run start
```

The dependency manifest overrides Zod to `^4.6.6` (Inngest imports its
`zod/v3` compatibility entry point) and gaxios to `^7.2.0`. This clears the
production dependency audit findings from Zod's oversized-array memory
exhaustion advisory and the vulnerable gaxios/rimraf/glob chain. On 2026-12-28,
`npm audit --omit=dev` and full `npm audit` both reported 0 vulnerabilities;
`npm ls inngest zod gaxios gcp-metadata rimraf glob minimatch --all` exited 0.
The production build/lint/typecheck were rerun after both overrides and all
passed. A local production server also returned 200 from `/api/inngest` after
the Zod override; this proves local handler initialization, not that Inngest
processed a delivered event.

The verification performed in this checkout includes passing lint, TypeScript,
and production-build commands, plus unauthenticated production-server checks:
public pages returned 200, the Zeus API returned 401, and public request JSON
validation returned 400 for an invalid body and 413 for an oversized body.
Admin pages now return 307 to `/login` before rendering when no session is
present. A subsequent production-server check returned 401 for unauthenticated
POSTs to the research-search, Zeus, Zeus-room, and collaboration APIs, and for
GETs to the run-monitoring, Zeus, Zeus-room, and collaboration APIs. The
research-search route returned 405 for GET, as it is POST-only. The root page
returned 200 with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
and `Referrer-Policy: strict-origin-when-cross-origin`. Authenticated browser
workflows and database changes still require access to the user's authorized
browser session and database policies.

After adding bounded profile search/pagination to `/admin/users`, the following
were rerun successfully on 2026-12-28: `npm run lint`,
`npx --no-install tsc --noEmit`, and `npm run build`. A fresh local production
server smoke check returned HTTP 200 for `/`, HTTP 307 to `/login` for
`/admin/users` without a session, and HTTP 401 for `GET /api/admin/zeus` without
a session. These are unauthenticated boundary checks, not evidence of an
authenticated user-management workflow.

No production deployment was performed. Vercel project settings, production
environment values, callback URLs, Inngest sync, backup/restore, and monitoring
were not accessible or verified in this session.

## Known incomplete modules

- `/admin/users` now shows a read-only, Super-Admin-guarded listing of profile
  IDs, names, and roles using fields already consumed by login and the admin
  layout. It supports bounded name search and 50-record paging. It deliberately
  does not invite users, change roles,
  deactivate accounts, expose email addresses, or show activity. Those
  operations require verified Auth-to-profile linkage, the authoritative role
  set, and live RLS/admin policies; none has been assumed.
- `/admin/settings` now reports read-only environment presence/format checks
  and links to provider management; it does not change hosting variables,
  database policies, or security configuration. Audit-log workflows remain
  unimplemented.
- No database schema/migration history or verified authenticated admin account
  was available to test Supabase RLS and the actual editorial workflow.
- Native Chrome computer-use was granted in this session: the existing
  authenticated Supabase tab was selected and the project ID above was
  confirmed. No separate approval dialog was visible in Chrome. The exact
  permission used was Interpreter's native computer-use permission to inspect
  and interact with the Chrome window; no passwords, session cookies, or
  credentials were requested or exposed. The app's own authenticated browser
  workflows remain untested, and the live catalog/RLS preflight still needs to
  be run in a fresh SQL Editor query.
- The browser-control bridge currently reports one connected Chrome profile
  but zero connected tabs. Native Chrome state calls stopped returning output
  after trying to connect the Supabase tab to the extension. Do not claim that
  the authenticated app browser workflow or Supabase SQL preflight ran.
- No backup/restoration process or external error-monitoring integration is
  established by the files inspected.
- The public research-request migration's applied status and its successful
  authenticated/anonymous insert flows are not verified.

These are deployment blockers, not claims of completed functionality.

The read-only Supabase Auth Admin API probe succeeded using the existing local
server credential: `auth.admin.listUsers({ page: 1, perPage: 1 })` returned one
user object. Only the success indicator and field count were recorded; no user
email, ID, or other identity value was printed. This verifies Auth Admin API
connectivity, not the application’s profile-role lookup, RLS, or any user
management mutation.

The local integration endpoints were rechecked: `GET /api/inngest` on port
3106 returned `mode=dev` and `function_count=7`; `GET /functions` on port 8288
returned HTTP 200 HTML for the Inngest Dev Server UI. The HTML response is not
evidence of a processed event or successful function run. No new event was
dispatched during this check.

On 2026-12-28, the Inngest run-monitor and Zeus collaboration API error
responses were hardened to return generic client errors rather than raw
PostgREST/database exception text. Server-side stage logging remains for
diagnosis. `npm run lint`, `npx --no-install tsc --noEmit`, and `npm run build`
passed after this change. Local unauthenticated requests to
`/api/admin/zeus/collaborate` and `/api/admin/agents/runs` returned HTTP 401;
this verifies the unauthenticated boundary only, not authenticated error
paths or live authorization policies.

Cookie-authenticated mutation routes for Zeus chat/actions, Command Room
messages, Zeus collaboration start/cancel, and admin research search now also
reject an explicit foreign or `null` Origin and reject `Sec-Fetch-Site:
cross-site` or `same-site` when Origin is absent. A direct helper check passed
same-origin, cross-origin, `null`-origin, same-site/cross-site Fetch Metadata,
and no-browser-header cases. Zeus action failures and exception logs were also
changed to avoid returning or logging raw database/provider exception text.
The unauthenticated route checks remain 401; authenticated browser behavior is
still unverified because the Chrome bridge exposes no tabs.

Read-only service-client status counts were refreshed on 2026-12-28 (status
columns only, no IDs or outputs): `ai_agent_runs` 3 completed / 3 failed / 1
cancelled; `ai_agent_run_steps` 17 completed / 2 failed / 25 skipped;
`ai_orchestration_outbox` 7 delivered; `ai_collaboration_outbox` 1 delivered;
`ai_collaboration_cycles` 1 completed. These prove persistent prior execution
records exist, but do not prove the currently running Dev Server processed
those exact events or that deployed Inngest is configured.

The three persisted failed-run messages were reclassified without printing raw
text: one references a permission denial on `ai_agent_tasks`, one is a Google
provider timeout, and one is unclassified. A fresh read-only service-client
lookup of the task associated with the permission-denial record succeeded, so
that historical failure was not reproduced by the current service client. Its
origin (for example, a different execution credential or database function)
remains unresolved; no grants or policies were changed.

The latest built artifact was also launched with `npm run start -- -p 3111`
and stopped after a read-only smoke pass. Production-mode local responses were
HTTP 200 for `/`, `/about`, `/research`, and `/reports`; `/admin/users`
redirected to `/login`; protected Zeus and run-monitor GETs returned 401.
However, the rendered `/research` response contains
`Published research records could not be loaded`, and `/reports` contains
`live report metrics could not be loaded`. These are actual public-page
failures caused by unavailable database reads, not successful data journeys.
Root cause/policy repair awaits live schema and RLS inspection.

The read-only Supabase Storage API probe returned one bucket, `research-documents`,
with `public=false`. Its object-level policies and authenticated upload/download
flows were not inspected or tested; bucket privacy is not proof that object
access rules are correct.

The project reference parsed from `.env.local`'s Supabase URL is
`vnysfgshtakwzqlnrzim`, matching the project specified by the user. This
confirms the local app credential target; it does not provide access to the
dashboard SQL Editor or substitute for running the SELECT-only preflight.

The local Inngest Dev Server v2 API was used for a read-only run inspection.
It lists all 7 registered functions. Recent cron dispatcher/recovery runs are
completed; the latest `execute-ai-orchestration` run maps to a cancelled DB
run with skipped steps, so it is not evidence of a completed specialist AI
workflow. The latest `execute-zeus-collaboration` run was marked completed by
Inngest and returned `agentsUsed=1`, `completedTurns=0`, and `tokensUsed=0`;
its matching persisted cycle has only Super Admin and Zeus messages. This
exposed a correctness defect: an undersized token budget could complete a
cycle without any specialist turn. The worker now throws a non-retriable
failure in that case so the failure handler records a failed cycle instead of
claiming successful collaboration. The correction is build-verified but not
yet re-exercised with a new database cycle.

A safe local Inngest event test was run against that already-completed cycle
using its existing cycle/room relationship. The Dev Server accepted
`ai/collaboration.requested`, executed `execute-zeus-collaboration`, and
returned a completed `skipped=true` result. A follow-up read confirmed the
cycle remained `completed` with 0 tokens used. This verifies local event
delivery and the completed-cycle idempotent skip path without creating or
changing a Supabase record; it does not test AI inference or the new zero-turn
failure branch.

## Completion work and latest checks (2026-12-28)

See [PROJECT_COMPLETION.md](PROJECT_COMPLETION.md) for the persistent checklist,
work log, and blocked requirements.

- Provider credential and model configuration pages and actions now require the
  Super Admin RPC. Agent task configuration remains in the ordinary Admin area.
- Zeus collaboration now ranks enabled specialists by objective overlap with
  their name, department, description, and instructions when the Super Admin
  does not make a manual selection. If no specialist matches, the request is
  rejected for manual selection rather than silently choosing an arbitrary
  agent. A cycle cannot become `completed` unless a specialist turn and Zeus
  synthesis both finish. Failed cycles retain an explicit partial-result
  explanation when specialist contributions were saved.
- Tavily error handling logs only the HTTP status, not an upstream response
  body.
- The installed Next.js guide documents `experimental.turbopackPluginRuntimeStrategy`.
  The local build initially failed because the sandbox denied the loader
  child-process loopback connection; `workerThreads` fixed the build in this
  environment.
- Baseline local checks passed: `npm.cmd test` (5 tests), `npm.cmd run lint`,
  `npx.cmd --no-install tsc --noEmit`, `npm.cmd run build`, and
  `npm.cmd audit --omit=dev --audit-level=low` (0 vulnerabilities).
- Public Reports now counts only reports marked published and public, and no
  longer counts verified sources that may be private or unlinked. Public
  Research now pages results in groups of 12 with bounded page-number parsing.
  Live rows remain unavailable until database permissions are reviewed under
  explicit approval.
- After those changes, `npm.cmd test` passed all 8 tests,
  `npm.cmd run lint` exited 0, `npx.cmd --no-install tsc --noEmit` exited 0,
  and `npm.cmd run build` exited 0. The production build included dynamic
  `/research` and `/reports` routes.
- Production-mode localhost checks returned 200 for `/`, `/login`, `/research`,
  and `/reports`; 307 to login for admin pages; 401 for protected APIs; 405 for
  GET on the POST-only research search route; and 400/413 for invalid/oversized
  public research-request bodies. These do not verify authenticated workflows.
- A current zero-row Supabase API probe again returned `42501` for publishable
  reads on sampled application tables. The server key could read the sampled
  AI/collaboration tables and `research_sources`, but returned `42501` for
  `profiles`, `publications`, `reports`, `publication_sources`, and
  `research_requests`. The private `research-documents` bucket was confirmed by
  metadata only. No record contents or database state were changed.
- The previous reported `function_count=0` came from a diagnostic reading the
  wrong `functions.Count` JSON property. Production and development handlers
  both report `function_count=7`: five application functions plus two
  SDK-generated `onFailure` functions. The Dev Server lists all seven. A safe
  event against an already-completed cycle was accepted and completed as an
  idempotent skip; read-only verification confirmed the cycle was unchanged.
  Two controlled events with nonexistent UUIDs reached terminal `FAILED`
  without changing database rows. The Dev Server run summary exposed no
  attempt metadata, so retry execution/count remains unverified. Cancellation
  and fresh AI-collaboration execution also remain unverified.
- No database URL, PostgreSQL driver, SQL Editor session, or authenticated app
  admin session was available, so the catalog/RLS preflight and authenticated
  role checks remain unverified. No migration or policy was applied.

## Publication editing and editorial workflow (2026-12-29)

- Content Management create and edit screens use Tiptap 3.35.3 with React 19.
  StarterKit supplies headings, paragraph spacing, lists, blockquotes and
  undo/redo; separate extensions supply links, underline, attributed images,
  and tables. `sanitize-html` 2.19.0 limits stored/rendered markup and `marked`
  18.4.5 converts legacy Markdown when an existing publication is opened or an
  AI run is handed off. Content remains in `publications.content`; no schema
  migration was added for the editor.
- Save errors preserve controlled form values. Article preview includes title,
  category, summary, inline content, approved publication visuals and an SEO
  snippet. Public detail pages sanitize article HTML and use `seo_title` and
  `seo_description` metadata. HTTP(S) inline images require alt text,
  attribution and license fields.
- Completed AI orchestration runs with `output_status=draft` can create one
  editable publication draft. The original run is unchanged. Existing claim
  statuses, verification notes, source references and evidence excerpts are
  carried into a labeled provenance section, and linked source IDs are attached
  through `publication_sources`. The new publication is always `draft` and does
  not approve or publish itself.
- Human workflow remains explicit: draft -> in review -> approved -> published.
  Review and approval do not publish. Only the separate Publish action moves an
  approved publication to `published`. Published and archived content stays
  locked in this editor. These checks run in server actions and conditional
  status updates.
- Successful create, edit, review submission, approval, revision request,
  publish, and AI-draft conversion actions append metadata-only events to the
  existing `audit_logs` table after authorization. Audit failure is surfaced
  instead of being reported as a confirmed audit. Since live grants/RLS and an
  authenticated app session were unavailable, audit insertion and all
  authenticated workflow mutations remain **unverified**. Existing
  `publication_visuals` migration state was not changed; public pages display
  only approved visuals when that relation is available.
- Checks run: 20 Node tests passed; ESLint and TypeScript exited 0; production
  build exited 0 and generated 31 routes; npm audit reported 0 vulnerabilities.
  Local production HTTP returned 200 for `/research` and 307 to `/login` for
  unauthenticated `/admin/content`.

## Automatic AI research submission (2026-12-30)

- After `complete_ai_agent_run_with_lease` succeeds, the orchestration worker
  sends `ai/research.completed` as a durable Inngest step. A separate Inngest
  function validates the run and output, converts it through the same service
  used by manual conversion, then calls the shared conditional
  `draft -> in_review` transition.
- The run UUID produces the deterministic `research-run-{uuid}` publication
  slug. An `upsert` on the existing slug with conflict-ignore prevents
  overwriting a publication. This relies on a unique database constraint on
  `publications.slug`; if absent, the upsert errors before creating or
  submitting content. Retries recover the same publication and recognize an
  already `in_review` record as complete.
- Only `completed` runs with `output_status=draft`, at least 50 readable output
  characters, a usable task title/summary, attributed images, an authorized
  requesting-admin ID, and one unambiguous tourism/hospitality/aviation agent
  department can proceed. Failed, cancelled, incomplete, or ambiguous runs
  fail closed. Claims and their verification labels, source details, evidence
  excerpts, agent names, task notes, and an exact-name topic link are carried
  forward when available. AI verification labels are not treated as
  independent verification.
- Manual run conversion still creates/opens a draft. Both manual and automated
  submission use the shared guarded transition. No automated code approves or
  publishes. Inngest retries transient submission errors three times; if
  exhausted, the existing publication remains a draft and a metadata-only
  failure audit is attempted.
- No database migration, grant, RLS policy, or production record was changed.
  This workflow is not live-verified: previous project probes recorded
  `42501` service-key access errors on `publications`, and the live unique-slug
  constraint has not been confirmed. A local HTTP function-count check could
  not connect to the `next start` process. Inngest and Supabase end-to-end
  verification needs the authorized test database and working service-role
  permissions.
- Final automated checks: `npm.cmd test` (31/31), `npm.cmd run lint` (exit 0),
  `npx.cmd --no-install tsc --noEmit` (exit 0), and `npm.cmd run build` (exit
  0; 31 routes).

## Public Research Reviews (2026-12-30)

- `/research` is the searchable, paginated public archive; `/research/[slug]`
  reuses the existing publication detail route. The homepage adds a latest
  reviews spotlight, and the public header/footer link to the archive.
- The archive, spotlight, metadata, and detail queries use the existing
  `publications`, `publication_topics`, `topics`, `publication_visuals`,
  `publication_sources`, and `research_sources` relations. Public content must
  have both `status = published` and `access_level = public`; application-level
  checks repeat that condition. Topic labels are restricted to the configured
  public research themes, and only approved visuals are selected. No editorial
  comments or draft/pending records are queried or rendered.
- Existing sectors (including Hospitality) remain category filters. The
  additional research-theme filters resolve exact active topic names; no topic
  rows are created. The public byline uses the institutional Research Desk
  because no author field was established as safe for public display.
- Production anonymous reads of `publications` previously returned PostgreSQL
  `42501`. Therefore the public archive/detail currently fail closed with an
  unavailable state until the authorized database owner reviews the existing
  grants and RLS policies. Theme availability and approved public visuals also
  require authorized read-only verification. This work changed no production
  record, permission, policy, or migration and did not publish test content.
- Validation for this feature: `npm test` (33/33), focused ESLint (exit 0), and
  `npm run build` (exit 0, including TypeScript and route generation). Public
  production data access was not re-tested or changed.

## Homepage sector image management (2026-03-23)

- `/admin/homepage` is an admin-only uploader and manager for homepage sector
  photographs. It uses the existing Tourism, Hospitality, and Aviation sectors;
  no new sector taxonomy or publication relation is introduced.
- Uploads are restricted to JPEG, PNG, and WebP files (10 MB each; two per
  submission), stored in a proposed private `homepage-images` bucket, and
  processed through the existing Inngest and Zeus provider infrastructure.
  The worker sends image bytes only to the explicitly verified
  `google/gemini-3.5-flash-lite` model. Other configured models are rejected for
  image input unless their capability is separately verified in code.
- A successful model response must include a valid sector, confidence,
  concise visible-evidence rationale, and accessible alt text. Successful
  classifications become visible automatically; confidence below 0.6 is
  marked uncertain. Failed jobs stay hidden and can be retried by an admin.
  Unpublished images remain in private Storage; the public image route checks
  that the row is both classified and enabled before returning any bytes.
- The proposed schema and Storage policies are source-only in
  `supabase/migrations/20261230_homepage_image_slideshows.sql`. They have not
  been applied. Do not deploy the feature until the database owner approves
  that exact migration, applies it, and the upload/classification/public-read
  journey is verified in an authorized test environment.
- The existing Vercel production project had no production environment
  variables when last inspected and returned HTTP 500 for the homepage and
  public routes. Do not push to the Git-connected production branch or deploy
  until the owner configures the required Supabase and Inngest variable names
  in Vercel and the production build/runtime checks pass. No production image,
  database record, permission, RLS policy, or migration has been changed for
  this feature.
