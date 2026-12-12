import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export class Overmap implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Overmap',
		name: 'overmap',
		icon: { light: 'file:overmap.svg', dark: 'file:overmap.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Read assets, inspection submissions and field responses from Overmap',
		defaults: { name: 'Overmap' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'overmapApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Asset', value: 'asset' },
					{ name: 'Field Response', value: 'fieldResponse' },
					{ name: 'Form Submission', value: 'formSubmission' },
				],
				default: 'asset',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['asset'] } },
				options: [
					{
						name: 'Get',
						value: 'get',
						action: 'Get an asset',
						description: 'Retrieve one asset by ID',
					},
				],
				default: 'get',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['fieldResponse'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						action: 'Get many field responses',
						description: 'Read saved answer versions for one form submission',
					},
				],
				default: 'getAll',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['formSubmission'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						action: 'Get many form submissions',
						description: 'Find form submissions attached to one asset',
					},
				],
				default: 'getAll',
			},
			{
				displayName: 'Asset ID',
				name: 'assetId',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['asset', 'formSubmission'] } },
				description: 'The UUID of the asset in Overmap',
			},
			{
				displayName: 'Form Submission ID',
				name: 'submissionId',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['fieldResponse'] } },
				description: 'The UUID returned by the Form Submission operation',
			},
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['getAll'] } },
				description: 'Whether to return all results or only up to a given limit',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 500 },
				default: 50,
				displayOptions: { show: { operation: ['getAll'], returnAll: [false] } },
				description: 'Max number of results to return',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const results: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			const fail = (message: string) =>
				new NodeOperationError(this.getNode(), message, { itemIndex: i });
			try {
				const resource = this.getNodeParameter('resource', i);
				const operation = this.getNodeParameter('operation', i);
				const asset = resource === 'asset';
				const response = resource === 'fieldResponse';
				if (
					(!asset && !response && resource !== 'formSubmission') ||
					operation !== (asset ? 'get' : 'getAll')
				) {
					throw fail('Choose a supported Overmap resource and operation');
				}
				const id = String(this.getNodeParameter(response ? 'submissionId' : 'assetId', i))
					.trim()
					.toLowerCase();
				if (!uuid.test(id))
					throw fail(response ? 'Enter a valid form submission UUID' : 'Enter a valid asset UUID');
				const path = asset
					? '/assets/' + id + '/'
					: response
						? '/form-submission-field-values/'
						: '/form-submissions/';
				const relationship = asset ? 'uuid' : response ? 'form_submission' : 'asset';
				const qs: IDataObject = asset ? {} : { [relationship]: id };
				const limited = !asset && !this.getNodeParameter('returnAll', i);
				if (limited) {
					const limit = Number(this.getNodeParameter('limit', i));
					if (!Number.isInteger(limit) || limit < 1 || limit > 500)
						throw fail('Select a limit between 1 and 500');
					qs.paginate = 'true';
					qs.limit = limit;
				}
				const body = await this.helpers.httpRequestWithAuthentication.call(this, 'overmapApi', {
					method: 'GET',
					url: 'https://api.overmap.ai' + path,
					qs,
					json: true,
					headers: { Accept: 'application/json' },
					disableFollowRedirect: true,
				});
				const rows: IDataObject[] = asset ? [body] : limited ? body?.results : body;
				if (!Array.isArray(rows) || (limited && rows.length > Number(qs.limit))) {
					throw fail('Overmap returned an unexpected collection. Verify your access and retry');
				}
				const seen = new Set<string>();
				for (const row of rows) {
					if (
						!row ||
						typeof row.uuid !== 'string' ||
						!uuid.test(row.uuid) ||
						seen.has(row.uuid) ||
						row[relationship] !== id
					) {
						throw fail(
							'Overmap returned an invalid or unrelated record. Verify the input ID and retry',
						);
					}
					seen.add(row.uuid);
				}
				for (const row of rows) results.push({ json: row, pairedItem: { item: i } });
			} catch (error) {
				const failure =
					error instanceof NodeOperationError
						? error
						: fail(
								'Overmap request failed. Check the API key, record ID and project permissions, then retry',
							);
				if (!this.continueOnFail()) throw failure;
				results.push({ json: { error: failure.message }, pairedItem: { item: i } });
			}
		}
		return [results];
	}
}
