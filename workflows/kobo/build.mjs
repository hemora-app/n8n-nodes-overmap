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
  const notes = demo ? [
    '## Offline walkthrough\nExecute the workflow. Both service nodes return synthetic data, with no connection or key required.',
    '## Approved registrations\nOnly approved Kobo records enter the comparison. A repeated tag needs human review even if the mapping is unique.',
    '## Inspect the final output\nOne match and five decisions need attention. Change a label to confirm it has no effect. No writes occur.'
  ] : [
    '## 1 · Scope\nIn Define scope, enter a Kobo form UID, Overmap project UUID, full counts (1–99 each) and reviewed links as [tag, asset UUID] pairs. See README.',
    '## 2 · Register\nSelect a Kobo credential. Use one top-level external_id per registration. Leave the 100-row limit in place to detect an oversized register.',
    '## 3 · Compare\nSelect an Overmap read-only Bearer credential. Run once, check both counts and inspect decisions. Missing links and stale UUIDs require review. No writes.'
  ];
  notes.forEach((content,i)=>nodes.push({type:'n8n-nodes-base.stickyNote',typeVersion:1,
    id:'9d940026-1d5a-4a19-9421-'+(demo?'3':'4')+'000000000'+i,name:'Guide '+(i+1),
    position:[-60+520*i,0],parameters:{content,width:480,height:208,color:i===2?4:5}}));
  save(demo?'walkthrough.json':'reconcile.json',{
    name:(demo?'Offline demo - ':'')+'Reconcile approved KoboToolbox equipment registrations with Overmap assets',
    nodes,connections,active:false,settings:{executionOrder:'v1',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}
  });
}
save('expected.json',reconcile(approvedRegister(scope(example.scope),example.kobo),example.overmap));
