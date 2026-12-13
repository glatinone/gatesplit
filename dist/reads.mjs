import { AgentNetwork, validateNetwork } from './runtime/kernel.js';
import { ActionRegistry } from './runtime/actions.js';
import { RemoteRegistry } from './runtime/remote.js';
import { registerActions } from './site-actions.js';

const publicDesk = 'https://gatesplit-glatinone.pages.dev';
const localDesk = 'http://127.0.0.1:8080';
const deskOrigin = globalThis.location?.origin ?? localDesk;
export const venue = deskOrigin === publicDesk
  ? 'https://venue.gatesplit-glatinone.pages.dev'
  : deskOrigin === localDesk ? 'http://127.0.0.1:8081' : null;
export function graph(config, name, front, assistants) {
  const names = config.tools?.map(t=>t.name);
  if (!names || names.length !== new Set(names).size || names.length !== assistants.length + 1)
    throw Error('Unexpected or duplicate agents.');
  const net = new AgentNetwork(config, name);
  const report = validateNetwork(net);
  if (report.errors.length || report.mcps.length || report.externals.length || net.findFrontMan() !== front)
    throw Error('Invalid local network.');
  const root = net.getAgentSpec(front);
  if (root.tools?.length !== assistants.length || !assistants.every(a =>
      root.tools.includes(a) && net.classifyTool(a).kind === 'agent' && net.getAgentSpec(a).tools?.length === 0))
    throw Error('Expected a read-only route.');
  return net;
}
export function access(config, manifest, base) {
  const entry = manifest.networks?.find(n=>n.name === 'gatesplit');
  if (entry?.front_man !== 'gate_guide' || entry.hocon !== './gatesplit.network.json' ||
      JSON.stringify(manifest.actions?.agentTools) !== '["read_counts"]')
    throw Error('Expected the declared read action.');
  const net = graph(config,entry.name,entry.front_man,['wallet_reader','consent_reader']);
  const actions = new ActionRegistry(), scope = {base,network:entry.name};
  registerActions({register:definition=>actions.register(scope,definition)});
  const catalog = actions.catalog(scope);
  if (catalog.length !== 1 || catalog[0].effect !== 'read' || catalog[0].name !== 'read_counts')
    throw Error('Only counts can be read.');
  let seq = 0;
  return async function read(child) {
    if(!net.getAgentSpec(entry.front_man).tools.includes(child)) throw Error('Undeclared route.');
    const plan = actions.prepare({kind:'action',action:catalog[0].ref,arguments:{}});
    const [receipt] = await actions.execute(plan, async checks => checks.every(x=>x.effect==='read'), 'desk-'+(++seq));
    if(receipt.status !== 'succeeded') throw Error('No current count.');
    const result = receipt.result;
    if(result.withBuyer + result.withFriend + result.admitted !== 5) throw Error('Check the wallet.');
    return {result, trace:entry.front_man+' › '+child+' › '+catalog[0].name, requestId:receipt.requestId};
  };
}
export function compare(frozen, live) {
  if(!frozen) return 'No count pinned. Pin one before a handoff.';
  if(frozen.revision === live.revision) return 'Current at revision '+live.revision+'.';
  const changes=[];
  for(const [key,name] of [['withBuyer','Buyer'],['withFriend','Friend'],['admitted','Admitted']])
    if(frozen[key]!==live[key])changes.push(name+' '+frozen[key]+' to '+live[key]);
  const delta=changes.length?changes.join('. ')+'.':'Same balances.';
  return 'Outdated: revision '+frozen.revision+' compared with '+live.revision+'. '+
    delta+(live.pending?' Approval pending.':'');
}
// This adapter is separate from the model chat. It can read only the two
// predeclared public JSON documents from our fixed local fixture.
export async function readVenue(approved, request=fetch) {
  if (!venue || approved !== true) throw Error('No permission to read the venue.');
  const address = RemoteRegistry.peerOf(venue+'/arrivals',venue);
  const registry = new RemoteRegistry({maxDepth:1});
  registry.checkCycle([],address.folder,address.name);
  async function get(path){
    const reply=await request(venue+path,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(3000)});
    if (!reply.ok || !reply.headers.get('content-type')?.includes('application/json')) throw Error('Venue unavailable.');
    const raw = await reply.text();
    if (raw.length > 16000) throw Error('Unexpected venue data.');
    return JSON.parse(raw);
  }
  const manifest=await get('/agent-manifest.json');
  const entry=manifest.networks?.find(n=>n.name===address.name);
  if (entry?.hocon !== './arrivals.network.json'||entry.front_man !== 'venue_guide')
    throw Error('Unrecognized venue.');
  const network=graph(await get('/arrivals.network.json'),address.name,entry.front_man,['lane_reader']);
  const lanes=network.metadata().lanes;
  if(!['pending','solo','group'].every(k=>typeof lanes?.[k]==='string' && lanes[k].length<=110))
    throw Error('Invalid public lane descriptions.');
  return lanes;
}
export function laneFor(lanes, counts) {
  return lanes[counts.pending?'pending':counts.withFriend?'solo':'group'];
}
