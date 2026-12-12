# Overmap for n8n

Retrieve an equipment record, find its inspections and read the saved answers. For example, a field team can check a pump in [Overmap](https://overmap.ai/) and an n8n workflow can route the technician’s pressure reading for review.

## Connect Overmap

1. Install this package using [n8n’s community node instructions](https://docs.n8n.io/integrations/community-nodes/installation/). For local development, use the source instructions below.
2. Sign in to Overmap and [create a read-only API key](https://api.overmap.ai/authentication/api-keys/) with access to the required project. See [authentication](https://api.overmap.ai/docs/guides/authentication/#api-keys).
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

## Develop

Use Node.js 24 and npm. Run `npm ci --ignore-scripts`, then `npm run check` to lint, compile and test with synthetic data. Run `npm run dev` to open the n8n development instance and try the example with a dedicated test account. No additional runtime packages are required beyond the n8n host.
