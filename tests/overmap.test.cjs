const test = require('node:test');
const assert = require('node:assert/strict');
const { Overmap } = require('../dist/nodes/Overmap/Overmap.node.js');
const { OvermapApi } = require('../dist/credentials/OvermapApi.credentials.js');
const asset = 'aa000001-0000-4000-8000-000000000001';
const submission = 'bb000002-0000-4000-8000-000000000002';
const field = 'cc000003-0000-4000-8000-000000000003';
const assetRequest = { resource: 'asset', operation: 'get', assetId: asset };
const submissions = {
	resource: 'formSubmission',
	operation: 'getAll',
	assetId: asset,
	returnAll: false,
	limit: 12,
};
const answers = {
	resource: 'fieldResponse',
	operation: 'getAll',
	submissionId: submission,
	returnAll: true,
};

function run(parameters, reply, proceed = false) {
	const calls = [];
	const execution = new Overmap().execute.call({
		getNode: () => ({ name: 'Overmap', type: 'n8n-nodes-overmap.overmap', typeVersion: 1 }),
		getInputData: () => parameters.map(() => ({ json: {} })),
		getNodeParameter: (key, i) => parameters[i][key],
		continueOnFail: () => proceed,
		helpers: {
			httpRequestWithAuthentication: async function (type, options) {
				calls.push({ type, ...options });
				return reply(options, calls.length);
			},
		},
	});
	return { calls, execution };
}
test('credential uses a protected field and checks the current user', () => {
	const api = new OvermapApi();
	assert.equal(api.properties[0].typeOptions.password, true);
	assert.equal(
		api.authenticate.properties.headers.Authorization,
		'=Bearer {{$credentials.apiKey}}',
	);
	assert.equal(api.test.request.url, '/authentication/users/');
	assert.equal(api.test.request.method, 'GET');
});
test('reads asset, submission and response with matching scope and item lineage', async () => {
	const result = [
		{ uuid: asset },
		{ uuid: submission, asset },
		{ uuid: field, form_submission: submission, published_at: null, values: { rpm: 750 } },
	];
	const { calls, execution } = run(
		[{ ...assetRequest, assetId: asset.toUpperCase() }, submissions, answers],
		(_, n) => [result[0], { results: [result[1]] }, [result[2]]][n - 1],
	);
	assert.deepEqual(await execution, [result.map((json, item) => ({ json, pairedItem: { item } }))]);
	assert.deepEqual(
		calls.map((c) => c.url),
		['assets/' + asset + '/', 'form-submissions/', 'form-submission-field-values/'].map(
			(p) => 'https://api.overmap.ai/' + p,
		),
	);
	assert.deepEqual(
		calls.map((c) => c.qs),
		[{}, { asset, paginate: 'true', limit: 12 }, { form_submission: submission }],
	);
	for (const call of calls) {
		assert.equal(call.method, 'GET');
		assert.equal(call.type, 'overmapApi');
		assert.equal(call.disableFollowRedirect, true);
	}
});
test('never performs a request for invalid ID, operation or limit', async () => {
	for (const p of [
		{ ...assetRequest, assetId: '../projects/' },
		{ ...submissions, limit: 0 },
		{ ...submissions, limit: 501 },
		{ ...answers, operation: 'write' },
	]) {
		const { calls, execution } = run([p], () => null);
		await assert.rejects(execution);
		assert.equal(calls.length, 0);
	}
});
test('rejects mismatches, duplicates, malformed and oversized collections without partial output', async () => {
	const ok = { asset, uuid: submission };
	for (const data of [
		[ok, { uuid: field, asset: field }],
		[ok, ok],
		[ok, {}],
		[ok, { uuid: field, asset }],
		null,
	]) {
		const { execution } = run(
			[
				{
					...submissions,
					limit: data?.length === 2 && data[1]?.asset === asset && data[1]?.uuid === field ? 1 : 12,
				},
			],
			() => ({ results: data }),
			true,
		);
		const [rows] = await execution;
		assert.equal(rows.length, 1);
		assert.ok(rows[0].json.error);
	}
});
test('returns no items for empty results', async () => {
	assert.deepEqual(await run([answers], () => []).execution, [[]]);
});
test('a failed request redacts upstream details and preserves paired items', async () => {
	const { execution } = run(
		[assetRequest, assetRequest],
		(_, n) => {
			if (n === 1) throw Error('sensitive response');
			return { uuid: asset };
		},
		true,
	);
	const [items] = await execution;
	assert.ok(items[0].json.error);
	assert.doesNotMatch(items[0].json.error, /sensitive response/);
	assert.deepEqual(items[1], { json: { uuid: asset }, pairedItem: { item: 1 } });
});
test('example requests cover only declared operations and have no credentials', () => {
	const example = require('../examples/inspection.json');
	const properties = new Overmap().description.properties;
	assert.equal(example.active, false);
	for (const node of example.nodes.slice(1)) {
		assert.equal(node.credentials, undefined);
		const { resource, operation } = node.parameters;
		assert.ok(
			properties.some(
				(p) =>
					p.name === 'operation' &&
					p.displayOptions.show.resource.includes(resource) &&
					p.options.some((o) => o.value === operation),
			),
		);
	}
});
