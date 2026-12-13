import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { scope, approvedRegister, reconcile } from './logic.mjs';

const read = file => JSON.parse(readFileSync(file+'.json','utf8'));
const demo = read('walkthrough'), live = read('reconcile'), expected = read('expected');
const example = read('fixture');
const identity = data=>data;
function run(change=identity) {
  const x=structuredClone(example);
  change(x);
  return reconcile(approvedRegister(scope(x.scope),x.kobo),x.overmap);
}
function localCode(node, prior, input) {
  // Run only these reviewed local Code nodes with two small n8n data access shims.
  const get = name=>({first:()=>prior.get(name)[0]});
  return Function('$','$input',node.parameters.jsCode)(get,{all:()=>input});
}
function simulate(workflow,mock) {
  const prior = new Map();
  let input=[{json:{}}];
  for (const node of workflow.nodes.slice(1,6)) {
    if (node.name==='Define scope' && mock) input=[{json:scope(mock.scope)}];
    else if (node.type==='n8n-nodes-base.koBoToolbox') input=mock.kobo.map(json=>({json}));
    else if (node.type==='n8n-nodes-base.httpRequest') input=[{json:mock.overmap}];
    else input=localCode(node,prior,input);
    prior.set(node.name,input);
  }
  return input[0].json;
}

test('offline and stubbed service paths return the expected decision list',()=>{
  assert.deepEqual(simulate(demo),expected);
  assert.deepEqual(simulate(live,example),expected);
  assert.equal(expected.matched,1);
  assert.equal(expected.needsReview,5);
  assert.equal(expected.excluded,2);
  assert.equal(expected.approved,5);
  assert.deepEqual(expected.decisions.map(x=>x.issues),[
    [],['duplicate_approved_tag'],['missing_mapping'],['mapped_asset_absent'],['no_approved_registration'],['unmapped_asset']
  ]);
});
test('connected workflow refuses a blank setup',()=>assert.throws(()=>simulate(live),/form UID/));
test('export is inactive and free of credential assignments and pinned execution data',()=>{
  for (const workflow of [demo,live]) {
    assert.equal(workflow.active,false);
    assert.equal(workflow.settings.saveManualExecutions,false);
    assert.ok(!workflow.pinData && !workflow.staticData);
    assert.equal(workflow.nodes.length,10);
    assert.equal(new Set(workflow.nodes.map(n=>n.id)).size,workflow.nodes.length);
    assert.equal(new Set(workflow.nodes.map(n=>n.name)).size,workflow.nodes.length);
    for (const node of workflow.nodes) {
      assert.ok(!node.credentials && !node.continueOnFail && !node.disabled);
      assert.ok(/^n8n-nodes-base\.(manualTrigger|code|stickyNote|koBoToolbox|httpRequest)$/.test(node.type));
    }
    workflow.nodes.slice(0,5).forEach((n,i)=>{
      assert.deepEqual(workflow.connections[n.name].main,[[{node:workflow.nodes[i+1].name,index:0,type:'main'}]]);
    });
  }
  assert.ok(demo.nodes.every(n=>!n.type.match(/httpRequest|koBoToolbox/)));
});
for (const workflow of [demo,live]) test('canvas setup and section notes for '+workflow.name,()=>{
  const notes=workflow.nodes.filter(n=>n.type==='n8n-nodes-base.stickyNote');
  const count=text=>text.trim().split(/\s+/).length;
  assert.equal(notes.length,4);
  const [intro,...sections]=notes;
  const {content,width,color}=intro.parameters;
  assert.equal(color,1);
  assert.match(content,/^### How it works\n[\s\S]+\n### Setup\n/);
  assert.ok(count(content)>=100 && count(content)<=300);
  assert.ok(intro.position[0]+width<sections[0].position[0]);
  assert.ok(intro.position[1]<=Math.min(...sections.map(n=>n.position[1])));
  for (const text of workflow===demo ? ['WELL-01','synthetic','five'] :
    ['external_id','1–99','read-only','full asset records','UUID','Define scope']) assert.ok(content.includes(text),text);
  const members=[];
  for (const note of sections) {
    const [left,top]=note.position;
    const p=note.parameters;
    assert.equal(p.color,7);
    assert.match(p.content,/^## [^\n]+\n[^\n]+$/);
    assert.ok(count(p.content)<50);
    const group=workflow.nodes.slice(0,6).filter(({position:[x,y]})=>
      x>=left && x+100<=left+p.width && y>=top+130 && y+120<=top+p.height);
    assert.equal(group.length,2);
    members.push(...group);
  }
  assert.deepEqual(members,workflow.nodes.slice(0,6));
});
test('read requests use only approved scope values, no attachments or submitted fields sent to Overmap',()=>{
  const k=live.nodes[2].parameters,h=live.nodes[4].parameters;
  assert.deepEqual([k.resource,k.operation,k.formId,k.limit,k.returnAll],
    ['submission','getAll','={{ $json.formUid }}',100,false]);
  assert.deepEqual(k.options,{fields:'_id,_validation_status,external_id',download:false,reformat:false});
  assert.equal(h.method,'GET');
  assert.equal(h.url,'https://api.overmap.ai/assets/');
  assert.equal(h.genericAuthType,'httpBearerAuth');
  assert.deepEqual(h.queryParameters.parameters,[{name:'project',value:'={{ $json.config.project }}'}]);
  assert.equal(h.options.redirect.redirect.followRedirects,false);
  assert.equal(h.options.response.response.fullResponse,true);
  assert.ok(!h.sendBody && !h.sendHeaders);
});
test('renames and permutations preserve stable links',()=>{
  assert.deepEqual(run(x=>{x.overmap.body.reverse();x.kobo.reverse();x.overmap.body[1].label='new'}),expected);
});
test('fresh approved registration and mapping can resolve the two orphan records',()=>{
  const x=structuredClone(example);
  x.scope.links.push(['WELL-03',x.overmap.body.at(-1).uuid]);
  const report=simulate(live,x);
  assert.equal(report.matched,2);
  assert.equal(report.needsReview,3);
  assert.deepEqual(report.decisions[2].issues,[]);
});
test('unreviewed rows are excluded and tag case matters',()=>{
  const r=run(x=>{x.kobo[0]._validation_status={};x.kobo[1]._validation_status=null;x.kobo[5].external_id='well-02'});
  assert.equal(r.approved,3);
  assert.equal(r.matched,0);
  assert.ok(r.decisions.some(d=>d.tag==='well-02'&&d.issues.includes('missing_mapping')));
});
for (const [label,change] of Object.entries({
  'invalid form UID':x=>x.scope.formUid='abc/def',
  'duplicate mapping by tag':x=>x.scope.links.push([x.scope.links[0][0],x.overmap.body[3].uuid]),
  'duplicate mapping by UUID':x=>x.scope.links.push(['new',x.scope.links[0][1]]),
  'guard row at limit':x=>x.scope.koboCount=100,
  'partial Kobo result':x=>x.kobo.pop(),
  'extra Kobo result':x=>x.kobo.push({...x.kobo[0],_id:200}),
  'duplicate Kobo record':x=>x.kobo[0]._id=106,
  'missing raw validation field':x=>delete x.kobo[0]._validation_status,
  'unknown validation status':x=>x.kobo[0]._validation_status.uid='verified',
  'missing tag':x=>delete x.kobo[0].external_id,
  'duplicate asset':x=>x.overmap.body[0].uuid=x.overmap.body[1].uuid,
  'wrong project':x=>x.overmap.body[2].project=x.overmap.body[2].uuid,
  'partial Overmap result':x=>x.overmap.body.pop(),
  'next page':x=>x.overmap.headers.Link='<more>; rel="next"',
  'compound next relation':x=>x.overmap.headers.link='<more>; rel="alternate next"',
  'missing full response headers':x=>delete x.overmap.headers,
  'partial range':x=>x.overmap.headers['content-range']='items 0-3/10',
  'nested page':x=>x.overmap.body={results:x.overmap.body,next:'more'},
  'permission failure':x=>x.overmap.statusCode=403
})) test('stop on '+label,()=>assert.throws(()=>run(change)));

if (process.env.npm_lifecycle_event === 'test:kobo' || process.env.CHECK_KOBO_GRAPH === '1') {
  const library = createRequire(import.meta.url)('n8n-workflow');
  for (const file of ['walkthrough','reconcile']) test('n8n-workflow export schema and graph '+file,()=>{
    const data=read(file);
    library.INodesSchema.parse(data.nodes);
    // Use the graph implementation only. Node-specific execution requires n8n.
    const graph=new library.Workflow({...data,nodeTypes:{getByNameAndVersion:()=>undefined}});
    assert.deepEqual(graph.getParentNodes('Review reconciliation'),data.nodes.slice(0,5).map(n=>n.name));
  });
}
