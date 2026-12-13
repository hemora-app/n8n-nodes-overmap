# Overmap for n8n

Retrieve an equipment record, find its inspections and read the saved answers. For example, a field team can check a pump in [Overmap](https://overmap.ai/) and an n8n workflow can route the technician’s pressure reading for review.

## Check a KoboToolbox register against Overmap assets

Already collecting equipment tags with KoboToolbox? [Try a small register check](workflows/kobo/README.md) using built-in n8n nodes. Start with seven synthetic registrations and four Overmap assets. Find a duplicate tag, a missing asset and a misleading label. The offline walkthrough needs no service accounts or community node installation.

## Try the workflow from source

This node is available from source. It has not been published to npm or verified for installation from the n8n catalog. To inspect the example first, open [the three-step workflow](examples/inspection.json). To run its tests locally, use Node.js 24 and npm.

```sh
git clone --branch master https://github.com/hemora-app/n8n-nodes-overmap.git
cd n8n-nodes-overmap
npm ci --ignore-scripts
npm run check
```

The checks use simulated responses. To see a complete synthetic pump inspection without setting up n8n, try the [Overmap MCP walkthrough](https://github.com/hemora-app/overmap-mcp#try-a-pump-inspection-without-an-account).

## Connect Overmap

1. Run `npm run dev` from the checkout above to start the n8n development instance. Use an isolated test project. [Self-service Overmap access](https://overmap.ai/pricing/#self-service) is currently free.
2. [Sign in to Overmap or sign up](https://api.overmap.ai/accounts/login/). Choose an organization where you can access the test project. In the profile menu, open **Settings → Account → API keys → Create**. Name the key, turn on **Read-only** and choose an expiration before selecting **Create**. Copy the key now. It is shown only once. See [API key permissions and revocation](https://api.overmap.ai/docs/guides/authentication/#api-keys).
3. Create an **Overmap API** credential in n8n. Paste only the key in the API Key field. The credential test checks the signed-in account. Project permissions determine which records it can read.
4. Attach that credential to each Overmap node. Keep keys out of workflow parameters and exported files.

## Operations

| Resource | Operation | Input | Output |
| --- | --- | --- | --- |
| [Asset](https://api.overmap.ai/docs/reference/assets/) | Get | Asset UUID | One equipment record |
| [Form Submission](https://api.overmap.ai/docs/reference/form-submissions/) | Get Many | Asset UUID | One item per form submission for this asset |
| [Field Response](https://api.overmap.ai/docs/reference/form-submission-field-values/) | Get Many | Submission UUID | One item per saved answer version with values and publication metadata |

Get Many returns up to 50 records by default. Set a limit from 1 to 500 or enable **Return All** for the complete history of one asset or submission. A limited result can omit the newest records. Return All loads the full response into memory. Empty histories yield zero items.

## Try the example

Import [inspection.json](examples/inspection.json) into n8n. Replace the example UUID in **Read pump** with an asset in a test project. Select your credential in all three Overmap nodes. Run manually. The submission step receives the asset UUID from the previous item. The final step uses each submission UUID in turn. A pump with two submissions and three saved answer versions across those submissions yields three items.

Results may include drafts and earlier versions. To examine only published observations, filter for a nonempty `published_at` and group by `form_submission` before choosing a version. Review which fields the next step needs before passing answers to another service. The node sends GET requests only. It does not update records or fetch attachment binaries.

If a request fails, check the key, UUID and project access. If no items appear, verify that someone saved the inspection on that asset. **Continue on Fail** returns an error item for each failed input.

Use the [Postman inspection collection](https://www.postman.com/overmapai-6672674/documentation/60848036-5a779a87-bf27-471e-b27f-ebeb2ae40bc6) to compare the original form definition to the answer IDs. The n8n workflow retrieves the values and submission metadata. Verify the unit against the matching revision before routing a reading to another system.
