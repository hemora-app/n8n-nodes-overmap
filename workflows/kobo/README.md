# Reconcile KoboToolbox equipment registrations with Overmap assets

A field lead inherits a survey register and needs to know which approved equipment tags already have a dependable Overmap asset link. These two manual n8n workflows compare a register with the assets in one project. They produce a review list. They never create or update records.

**Experimental workflow** · Both files imported into n8n 2.50.9 with six working nodes, four notes and the original connections intact. The offline walkthrough returned the same six decisions on two runs. Changing the expected count from seven to eight stopped the run before comparison. A separate copy used the built-in KoboToolbox and HTTP Request nodes against two simulated endpoints on the same machine. It matched every decision in the expected output. Calls to real services remain untested. Use synthetic records first. No Overmap community node is required.

The yellow note at the top left explains how to run each workflow. Three section notes group the steps into setup, registration checks and asset matching. The workflows follow the same sequence, but only the connected file accesses service records.

## Start without accounts

1. In a private n8n workspace, create a blank workflow and import [walkthrough.json](walkthrough.json) from file. Review the nodes, then execute the workflow manually. Both readers in this version return local fixtures. No service credentials are required.
2. Open **Review reconciliation**. Compare it with [expected.json](expected.json). Seven registrations yield five approved rows. Four assets are in the project. Only WELL-01 matches cleanly.
3. Investigate each of the five review entries. WELL-02 has duplicate approved registrations. WELL-03 lacks a reviewed mapping even though an asset happens to share its label. WELL-04 references a missing asset. WELL-05 has a mapping but no approved registration. An additional project asset is unmapped.
4. In **Define scope**, add the pair for WELL-03 and the asset UUID ending in 0006 after checking it in the synthetic register. Re-run. Two tags now match and three entries still need review. Counts refer to decisions, which may combine multiple registrations.

Without n8n, use Node.js 22 or newer and run `node --test test.mjs` in this folder. This executes the reviewed local JavaScript in the demo using small substitutes for n8n data access. No external packages or network calls are required. Never run these tests on an untrusted workflow file.

## Configure the separate connected workflow

Use [reconcile.json](reconcile.json) only in an authorized workspace after inspecting the nodes. It starts inactive with empty settings. Duplicating the offline file will leave both readers simulated.

1. Use a single small, stable, complete equipment register and a single dedicated project. Confirm the unfiltered registration total, including unreviewed submissions, with the register owner. Confirm the complete Overmap asset count independently. Each total must be 1–99. Pause edits while checking. Do not infer totals from partial responses.
2. In **Define scope**, replace the config object at the top. Copy the form asset UID from the intended Kobo server, the Overmap project UUID, both independent totals and a list of reviewed links. Each link is a two-element array of the case-sensitive equipment tag and its matching lowercase Overmap asset UUID. Use the example in [fixture.json](fixture.json) as a shape guide. Empty links are allowed to start a mapping review. Do not put secrets here.
3. On **Read Kobo registrations**, set the [built-in Kobo credential](https://docs.n8n.io/integrations/builtin/credentials/kobotoolbox/) for the right server with the least access available. Use a form with a top-level text question named **external_id**. The node requests only that question, the submission ID and validation data. It skips attachments and reformatting. Approval requires the raw nested validation UID matching the approved code. Blank objects, nulls, rejections and holds stay out. Missing fields, malformed approvals and unsupported status encodings stop the run. Verify the actual response and excluded count before relying on it.
4. On **Read Overmap assets**, choose a dedicated [read-only Overmap API key](https://api.overmap.ai/docs/guides/authentication/#api-keys) in a generic Bearer Auth credential. Enter the token alone in that credential. Restrict allowed domains to api.overmap.ai where supported. Keep the fixed HTTPS endpoint, the project query, redirects disabled and full JSON response enabled. Check the [asset list contract](https://api.overmap.ai/docs/reference/assets/). Only the project UUID is sent as query data. Neither provider receives records from the other.
5. Use a disposable synthetic project for the first connected test. Review the server, form, project, permissions, separate counts and identifiers before and after each run. Inspect all exceptions and confirm one known-good tag independently. Resolve discrepancies with the register owner. A matching pair proves the two referenced identifiers exist in the supplied data. It cannot identify a swapped mapping or prove physical identity.

The n8n host processes records from both sources, including full asset fields that might contain locations. Execution saving is disabled in the workflow settings. Verify instance-level retention, logs and access controls too. Do not share configured workflows, session data, credentials, pinned examples, project identifiers or downloaded results.

## Scope and completeness

The workflow reads one bounded page. The [Kobo API](https://support.kobotoolbox.org/data_endpoint.html) documents a default page of 100. The [n8n node implementation](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/KoBoToolbox/KoBoToolbox.node.ts) inspected for this draft passed a scroll option while the [request helper](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/KoBoToolbox/GenericFunctions.ts) tested returnAll. This is a source observation with potential version differences. The workflow requests 100 and rejects a 100th row or any total differing from the independently entered count. It refuses nested pages, missing headers, partial ranges, any Link header, unexpected statuses, wrong projects and mismatched totals on the Overmap side. No all-pages claim is made. Equal counts cannot detect all concurrent changes, incorrect scopes, or hidden records. Never increase a limit to compensate for a larger register.

Use one registration per asset. Repeated inspections, historical migrations, real-time sync and automatic matching by labels or coordinates are outside scope. For large projects, implement and verify full pagination with snapshot consistency before use.

## Verify the workflow

For a local check, import [walkthrough.json](walkthrough.json) into an isolated instance using the [n8n CLI](https://docs.n8n.io/hosting/cli-commands/). Use the workflow ID the instance assigns to the offline demo. Leave the connected version inactive.

```sh
n8n import:workflow --input=walkthrough.json
n8n list:workflow
n8n execute --id=YOUR_OFFLINE_DEMO_ID
```

Compare the final node with [expected.json](expected.json). To test completeness, change the expected registration count from seven to eight in a copy of the demo. The run should stop at **Check approved tags** before reading the assets.

Run these commands from the repository root with Node.js 24 after installing the locked development dependencies.

```sh
cd workflows/kobo
node build.mjs
git diff --exit-code -- walkthrough.json reconcile.json expected.json
CHECK_KOBO_GRAPH=1 node --test test.mjs
```

The [submission options](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/KoBoToolbox/SubmissionDescription.ts) and [HTTP Request parameters](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/HttpRequest/V3/HttpRequestV3.node.ts) come from the built-in nodes. The tests check both workflow graphs and compare output with known synthetic decisions. Service responses are simulated. A successful test leaves real credentials, node execution and API behavior unverified.
