import { ledger as state, newLedger, view, act } from './ledger.mjs';
import { access, compare, readVenue, laneFor, venue } from './reads.mjs';
const $ = id => document.getElementById(id);
function piece(text, type='') {
  const e=document.createElement('span'); e.textContent=text; e.className=type;return e;
}
function button(text,handler,style='') {
  const b=document.createElement('button'); b.textContent=text;b.className=style;b.onclick=handler;return b;
}
let read, current=null, frozen=null, lanes=null, lastRead=0, session=0;
const topics={wallet:'What remains?',policy:'What gets shared?',balance:'Check the balance'};
async function start(){
  const load=async path=>{const r=await fetch(path);if(!r.ok)throw Error('Unavailable graph.');return r.json()};
  const [graph,manifest]=await Promise.all([load('./gatesplit.network.json'),load('./agent-manifest.json')]);
  read=access(graph,manifest,new URL('./',import.meta.url).href);
  for(const [id,text] of Object.entries(topics)) $('queries').append(button(text,()=>ask(id)));
  $('pin').disabled=false;
}
function draw(message='') {
  const counts=view(state);
  $('retained').textContent=counts.withBuyer; $('admitted').textContent=counts.admitted;
  $('friend').textContent=counts.withFriend;
  $('tickets').replaceChildren(...state.owner.map((v,i)=>piece(state.ids[i]+' '+({buyer:'•',friend:'↗',in:'✓'})[v],
    'pass '+({in:'used',friend:'sent',buyer:''})[v])));
  const controls=$('buttons'); controls.replaceChildren();
  function set(title,hint){$('phase').textContent=title;$('hint').textContent=hint;}
  function go(text,op,cl=''){
    const v=state.v, active=session;
    controls.append(button(text,()=>{
      if(active!==session)return;
      const res=act(state,op,v);
      draw(res.ok?state.log.at(-1):res.reason);
      if(current) ask(current);
    },cl));
  }
  if(state.pending) {
    set('Review the handoff.','One pass for a demo friend. Cancel to leave all three with the buyer.');
    go('Approve 1 pass','approve'); go('Cancel','cancel','second');
  } else if(counts.admitted===0) {
    set('Two friends arrive first.','Check in just the people here. Keep the other passes with the buyer.');
    go('Admit 2 people','admit2');
  } else if(counts.withFriend){
    set('The friend arrives later.','One pass belongs to the friend. The buyer still holds two.');
    go('Admit the friend','friend');
  } else if(state.log.some(x=>x.startsWith('Admitted friend'))){
    set('Three people are inside.','Try using the friend’s pass again. The ledger should still account for five people.');
    go('Try repeat scan','friend','second');
  } else {
    set('One friend is on the way.','Pin the current count below, then preview a transfer to see what changes.');
    go('Preview handoff','offer');
  }
  $('result').textContent=message;
  $('comparison').textContent=compare(frozen,counts);
  $('snapshot').classList.toggle('old',!!frozen&&frozen.revision!==counts.revision);
  $('pin').textContent=frozen?'Replace pinned count':'Pin this count';
  if(lanes)$('lane').textContent=laneFor(lanes,counts)+' Local match from the venue’s public rules.';
}
async function ask(key, pin=false){
  const turn=++lastRead;
  current=key;
  try{
    const receipt=await read(key==='policy'?'consent_reader':'wallet_reader');
    const z=receipt.result;
    if(turn!==lastRead || state.v!==z.revision)return;
    if(pin){ frozen=Object.freeze({...z});draw($('result').textContent); }
    const answer=key==='wallet'?'Buyer: '+z.withBuyer+'. Friend: '+z.withFriend+'. Admitted: '+z.admitted+'.':
      key==='policy'?(z.pending?'One pass awaits approval. Cancel to keep it with the buyer.':'Only approval moves a pass. This demo sends no message.'):
      z.withBuyer+' buyer + '+z.withFriend+' friend + '+z.admitted+' admitted = 5 issued.';
    $('answer').replaceChildren(piece(answer),document.createElement('br'),
      piece('Local rules · '+receipt.trace+' · revision '+z.revision+' · '+receipt.requestId,'trace'));
  }catch {if(turn===lastRead)$('answer').textContent='Read failed. No new receipt.';}
}
$('pin').onclick=()=>ask('balance',true);
$('reset').onclick=()=>{
  session++;lastRead++;Object.assign(state,newLedger());current=frozen=lanes=null;
  $('answer').textContent='Ready for a question.';$('lane').textContent='';$('allow').disabled=false;
  $('venue').open=false;draw('Demo reset to five passes.');
};
$('venue').hidden = !venue;
if (venue) $('venueOrigin').textContent = venue;
$('allow').onclick=async()=>{
  if($('venue').hidden||$('allow').disabled)return;
  const initial=session;$('allow').disabled=true;
  try{
    const policy=await readVenue(true);
    if(initial===session){lanes=policy;draw($('result').textContent);}
  }catch{
    if(initial===session){$('lane').textContent='Venue unavailable. No lane recommendation.';$('allow').disabled=false;}
  }
};
$('load').onclick=async()=>{
  try{
    $('load').disabled=true;
    const {boot}=await import('./runtime/index.js');
    await boot('#agent-app',{originUrl:new URL('./',import.meta.url).href,sandboxWorkerUrl:new URL('./runtime/sandbox-worker.js',import.meta.url).href});
    $('runtimeStatus').textContent='Reference chat loaded. Use fictional data only.';
  }catch{
    $('runtimeStatus').textContent='Optional chat is unavailable. Local checks still work.';$('load').disabled=false;
  }
};
draw();
start().catch(()=>{$('answer').textContent='Network unavailable. The gate controls still work.';});
