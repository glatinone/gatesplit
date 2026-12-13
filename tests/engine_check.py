"""A real reference Engine loop with a *scripted*, local model boundary.
Never contact an inference provider. This fixture is not the interactive UI.
"""
import json
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from serve import site

DESK = 'http://127.0.0.1:8080'
PARTNER = 'http://127.0.0.1:8081'

SCENARIO = r"""async () => {
  const {Engine} = await import('./runtime/engine.js');
  const {RemoteRegistry} = await import('./runtime/remote.js');
  const {consumeAgentBudget} = await import('./runtime/runner.js');
  const e = new Engine({originUrl: location.origin});
  const outcome = await e.loadTop();
  if (outcome.validation.errors.length) throw Error('unexpected graph');
  const peer='http://127.0.0.1:8081', url=peer+'/arrivals';
  const path=[RemoteRegistry.keyOf(e.top.base,e.top.network.name)];
  const calls=[];
  function ask(name,args,tools){
    if (!tools.some(t=>t.function.name===name)) throw Error('missing '+name);
    calls.push(name);
    return {content:'',toolCalls:[{id:'test'+calls.length,type:'function',function:{name,arguments:JSON.stringify(args)}}]};
  }
  const answer=content=>({content,toolCalls:[]});
  // Only the chat response is scripted. The engine must discover, dispatch,
  // and return the real action on the ledger shared with the running page.
  let count;
  e.top.llm.chat=async ({messages,tools})=>{
    const last=messages.at(-1);
    if(last.role==='tool'){
      if(last.name==='website_read_counts'){
        const receipt=JSON.parse(last.content);
        if(receipt.status!=='succeeded') throw Error('no receipt '+last.content);
        count=receipt.result;
        return answer('Current buyer balance: '+count.withBuyer);
      }
      if(last.name==='wallet_reader') return answer(last.content);
      throw Error('unexpected tool response');
    }
    return tools.some(t=>t.function.name==='wallet_reader')
      ?ask('wallet_reader',{request:'Read current balance.'},tools)
      :ask('website_read_counts',{},tools);
  };
  const result=await e.runTurn('What remains?');
  let blocked='';
  try{await e.resolveRemote(url,path,null,e.top.manifest)}
  catch(error){blocked=error.message}
  if(!blocked.includes('refusing to contact')) throw Error('missing default policy gate');
  // This scripted test grant is a simulation, not actual attendee consent.
  e.onConsent = async info => info.peerOrigin===peer ? 'allow' : 'decline';
  const granted=await e.requestConsent({peerOrigin:peer});
  if(granted!=='allow') throw Error('unexpected decision');
  e.runtimeAllowedPeers.add(peer);
  const remote=await e.resolveRemote(url,path,null,e.top.manifest);
  if(remote.network.name!=='arrivals'||remote.llm.baseUrl!==e.top.llm.baseUrl)throw Error('invalid peer');
  remote.llm.chat=async({messages,tools})=>{
    if(tools.some(t=>t.function.name==='website_read_counts'))throw Error('cross-origin action exposed');
    if(messages.at(-1).role==='tool')return answer(messages.at(-1).content);
    if(tools.some(t=>t.function.name==='lane_reader'))return ask('lane_reader',{request:'Read the solo lane.'},tools);
    return answer(remote.network.metadata().lanes.solo);
  };
  const venue=await remote.invoke({user_message:{text:'Which lane for a solo pass?'},sly_data:{}},{chain:path});
  let cycle='';
  try{await e.resolveRemote(url,[...path,RemoteRegistry.keyOf(peer,'arrivals')],null,e.top.manifest)}
  catch(error){cycle=error.message}
  const limit=consumeAgentBudget({agentCalls:1,maxAgentCalls:1,deadline:Date.now()+10000});
  return {model:'scripted chat responses, no inference',granted:'simulated exact peer',calls,count,answer:result.text,venue:venue.text,blocked,cycle,limit};
}"""


def main():
    seen = []
    blocked = []
    def guard(route):
        r = route.request
        if r.url.startswith(PARTNER + '/'):
            seen.append([r.method, r.url, r.post_data])
        elif not r.url.startswith(DESK + '/'):
            blocked.append(r.url)
            route.abort()
            return
        route.continue_()
    with site(8080, 'dist') as desk, site(8081, 'peer') as partner:
        for server in (desk, partner):
            threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as w:
            browser = w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'), headless=True)
            page = browser.new_page()
            page.route('**/*', guard)
            page.goto(DESK)
            for button in ('Admit 2 people','Preview handoff','Approve 1 pass'):
                page.get_by_role('button', name=button).click()
            result = page.evaluate(SCENARIO)
            result.update(requests=seen,nonlocal_attempts=blocked,browser=browser.version)
            print(json.dumps(result, indent=2))
            assert result['calls']==['wallet_reader','website_read_counts','lane_reader']
            assert result['count']==dict(withBuyer=2,withFriend=1,admitted=2,revision=3,pending=False)
            assert 'Current buyer balance: 2' in result['answer']
            assert 'East gate' in result['venue']
            assert 'cycle' in result['cycle'].lower() and 'limit' in result['limit']
            assert not blocked
            assert seen==[['GET',PARTNER+'/'+x,None] for x in ('agent-manifest.json','arrivals.network.json','links.json')]
            browser.close()
            target=ROOT/'evidence/gui'
            target.mkdir(parents=True,exist_ok=True)
            (target/'engine.json').write_text(json.dumps(result,indent=2))
        desk.shutdown()
        partner.shutdown()


if __name__ == '__main__':
    main()
