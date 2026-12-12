import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class OvermapApi implements ICredentialType {
	name = 'overmapApi';
	icon: Icon = {
		light: 'file:../nodes/Overmap/overmap.svg',
		dark: 'file:../nodes/Overmap/overmap.svg',
	};
	displayName = 'Overmap API';
	documentationUrl = 'https://api.overmap.ai/docs/guides/authentication/#api-keys';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'A read-only API key from your Overmap account',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { method: 'GET', baseURL: 'https://api.overmap.ai', url: '/authentication/users/' },
	};
}
