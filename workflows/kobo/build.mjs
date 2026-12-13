import { readFileSync, writeFileSync } from 'node:fs';
import { scope, approvedRegister, reconcile } from './logic.mjs';
const example = JSON.parse(readFileSync('fixture.json','utf8'));
const save = (name, data) => writeFileSync(name, JSON.stringify(data,null,2)+'\n');
const empty = {formUid:'',project:'',koboCount:0,assetCount:0,links:[]};
const code = jsCode => ({type:'code',typeVersion:2,parameters:{mode:'runOnceForAllItems',jsCode}});
const kobo = {
  type:'koBoToolbox',typeVersion:1,alwaysOutputData:true,
  parameters:{
    resource:'submission',operation:'getAll',formId:'={{ $json.formUid }}',returnAll:false,limit:100,
    filterType:'none',options:{fields:'_id,_validation_status,external_id',reformat:false,download:false}
  }
};
const overmap = {
  type:'httpRequest',typeVersion:4.2,
  parameters:{
    method:'GET',url:'https://api.overmap.ai/assets/',authentication:'genericCredentialType',
    genericAuthType:'httpBearerAuth',sendQuery:true,
    queryParameters:{parameters:[{name:'project',value:'={{ $json.config.project }}'}]},
    options:{timeout:30000,redirect:{redirect:{followRedirects:false}},
      response:{response:{fullResponse:true,responseFormat:'json',neverError:false}}}
  }
};
for (const demo of [true,false]) {
  const nodes=[],connections={};
  const add = (name,node) => {
    const i=nodes.length;
    if (i) connections[nodes.at(-1).name]={main:[[{node:name,type:'main',index:0}]]};
    nodes.push({...node,type:'n8n-nodes-base.'+node.type,id:'9d940026-1d5a-4a19-9421-'+(demo?'1':'2')+'000000000'+i,name,position:[260*i,260]});
  };
  add('Run register check',{type:'manualTrigger',typeVersion:1,parameters:{}});
  add('Define scope',code('// Edit the config object only. Keep credentials in the service nodes.\nconst config = '+
    JSON.stringify(demo?example.scope:empty,null,2)+';\n'+scope.toString()+'\nreturn [{json:scope(config)}];'));
  add('Read Kobo registrations',demo?code('const rows = '+JSON.stringify(example.kobo,null,2)+';\nreturn rows.map(json=>({json}));'):kobo);
  add('Check approved tags',code(approvedRegister.toString()+
    "\nconst config = $('Define scope').first().json;\nreturn [{json:approvedRegister(config,$input.all().map(item=>item.json))}];"));
  add('Read Overmap assets',demo?code('return [{json:'+JSON.stringify(example.overmap,null,2)+'}];'):overmap);
  add('Review reconciliation',code(reconcile.toString()+
    "\nconst responses = $input.all();\nif (responses.length !== 1) throw Error('Expected a single Overmap response.');\nreturn [{json:reconcile($('Check approved tags').first().json, responses[0].json)}];"));
  const overview = demo ? `### How it works
A crew registered seven wells in KoboToolbox. Which approved tags match the four assets in an Overmap project? This manual walkthrough uses synthetic records. It checks approved tags against a reviewed list of asset IDs and flags ambiguous or missing links. It never calls either service.

### Setup
1. Import this file into a blank n8n workflow. Only built-in nodes are required. Leave the sample data in place. You need no service accounts or credentials.
2. Choose **Execute workflow** and open **Review reconciliation**.
3. Check that **WELL-01** is the only match. Five registrations were approved. The report lists five exceptions, including a repeated tag and an asset without a mapping.

### Customization
In a copy, change the expected registration count from seven to eight in **Define scope**. Run again. The count check should stop the workflow before it reports a match.` :
    `### How it works
Run this manual check to compare approved KoboToolbox tags with one Overmap project. It reports matches and exceptions without changing either service. The HTTP node reads full asset records into n8n. Use a private workspace authorized for that project.

### Setup
1. Pause edits. Verify both complete totals separately, including unreviewed registrations. Each must be 1–99.
2. In **Define scope**, set formUid, project, koboCount and assetCount. Use the Kobo form UID and Overmap project UUID. Set links to an array of reviewed [tag, lowercase asset UUID] pairs. Start with an empty array to find missing links.
3. In **Read Kobo registrations**, choose a KoboToolbox credential for the correct server. The form needs a top-level text field named **external_id**.
4. In **Read Overmap assets**, select a Bearer Auth credential with a read-only Overmap key.
5. Execute once. Check both totals and one known match in **Review reconciliation**. Stop if counts differ. Resolve duplicates and missing links before trusting the report.`;
  const notes = demo ? [
    '## Start with known totals\nSeven registrations and four assets define the expected scope. Run manually to repeat the same check.',
    '## Keep approved tags\nTwo records stay out. A repeated approved tag needs review even if its asset link is unique.',
    '## Check the exceptions\nOnly WELL-01 matches. Inspect the other five decisions before changing a mapping.'
  ] : [
    '## Set the scope\nMatch one stable register to one project. Keep secrets out of the configuration.',
    '## Check the register\nKeep the 100-row limit. Reaching it stops the run so a partial register cannot pass.',
    '## Inspect the matches\nCompare reviewed IDs instead of labels. Check the physical tag before relying on a match.'
  ];
  const note = (name,content,position,width,height,color,i)=>nodes.push({
    type:'n8n-nodes-base.stickyNote',typeVersion:1,
    id:'9d940026-1d5a-4a19-9421-'+(demo?'3':'4')+'000000000'+i,
    name,position,parameters:{content,width,height,color}
  });
  note('Workflow setup',overview,[-660,-40],560,demo?620:740,1,3);
  notes.forEach((content,i)=>note('Guide '+(i+1),content,[-60+520*i,0],480,440,7,i));
  save(demo?'walkthrough.json':'reconcile.json',{
    name:(demo?'Offline demo - ':'')+'Reconcile approved KoboToolbox equipment registrations with Overmap assets',
    nodes,connections,active:false,settings:{executionOrder:'v1',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}
  });
}
save('expected.json',reconcile(approvedRegister(scope(example.scope),example.kobo),example.overmap));
