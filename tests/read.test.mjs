import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {access, graph, compare, readVenue, laneFor, venue} from '../dist/reads.mjs';
import {ledger, act, view, newLedger} from '../dist/ledger.mjs';
import {RemoteRegistry} from '../dist/runtime/remote.js';
import {filterSlyData} from '../dist/runtime/kernel.js';
const load=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
const config=load('dist/gatesplit.network.json'),manifest=load('dist/agent-manifest.json');
const read=()=>access(config,manifest,'http://127.0.0.1:8080/');
const respond=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
test('registered local reader returns only counts, revision, pending and a receipt',async()=>{
  const f=read(), before=structuredClone(ledger);
  for(const child of ['wallet_reader','consent_reader']){
    const {result,trace,requestId}=await f(child);
    assert.equal(trace,'gate_guide › '+child+' › read_counts');
    assert.match(requestId,/^desk-\d+:0$/);
    assert.deepEqual(Object.keys(result).sort(),['admitted','pending','revision','withBuyer','withFriend']);
    assert.deepEqual(result,view(ledger));assert.deepEqual(ledger,before);
  }
  await assert.rejects(f('other'));
});
test('stale count is visibly different even if a cancel restores balances',async()=>{
  const f=read();let {result:prior}=await f('wallet_reader');
  assert.match(compare(prior,view(ledger)),/Current/);
  act(ledger,'offer');act(ledger,'cancel');assert.match(compare(prior,view(ledger)),/Outdated/);
  assert.equal(prior.revision,0);Object.assign(ledger,newLedger());
});
test('invalid network and undeclared routes do not return a count',()=>{
  const bad=structuredClone(config);bad.tools[0].tools[0]='missing';
  assert.throws(()=>access(bad,manifest,venue));bad.tools.push(bad.tools[1]);
  assert.throws(()=>access(bad,manifest,venue));
  const wrong=structuredClone(manifest);wrong.actions.agentTools.push('unexpected');
  assert.throws(()=>access(config,wrong,venue));
});
test('no request when venue access has not been granted',async()=>{
  let n=0;await assert.rejects(readVenue(false,()=>n++));assert.equal(n,0);
});
test('exactly two public GET targets, no credentials or query, local lane decision',async()=>{
  const calls=[];
  const guide=await readVenue(true,async(url,opts)=>{
    calls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
    assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.body,undefined);
    return respond(load('peer'+new URL(url).pathname));
  });
  assert.deepEqual(calls,[venue+'/agent-manifest.json',venue+'/arrivals.network.json']);
  assert.match(laneFor(guide,{pending:true}),/desk 02/);
  assert.match(laneFor(guide,{withFriend:1}),/East/);
  assert.match(laneFor(guide,{withFriend:0}),/group/);
});
test('unexpected peer path stops before a second request',async()=>{
  let n=0;await assert.rejects(readVenue(true,async()=>{
    n++;const m=load('peer/agent-manifest.json');m.networks[0].hocon='./other.json';return respond(m);
  }));assert.equal(n,1);
});
test('unavailable venue does not supply a fallback lane',async()=>{
  await assert.rejects(readVenue(true,async()=>new Response('',{status:404})));
});
test('reference helpers stop cycles and over-depth composition; private fields default to absent',()=>{
  const r=new RemoteRegistry({maxDepth:1}), a=RemoteRegistry.peerOf(venue+'/arrivals',venue);
  assert.throws(()=>r.checkCycle([a.key],a.folder,a.name),/cycle/);
  assert.throws(()=>r.checkCycle(['another'],a.folder,a.name),/depth/);
  assert.deepEqual(filterSlyData({illustrative:'demo'},[]),{});
});
test('all prefixes of 6-step traces preserve the five-pass ledger; refusal never writes',()=>{
  let seen=0;
  function visit(s,depth) {
    if(!depth)return;
    for(const op of ['admit2','offer','cancel','approve','friend']){
      const copy=structuredClone(s), result=act(copy,op), v=view(copy);
      assert.equal(v.admitted+v.withBuyer+v.withFriend,5);
      if(!result.ok)assert.deepEqual(copy,s);
      seen++;visit(copy,depth-1);
    }
  }
  visit(newLedger(),6);assert.equal(seen,19530);
});
