"""Optional E2E on the actual two loopback origins. No model calls allowed."""
import os, json, sys, threading
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from serve import site
OUT=ROOT/'evidence/gui'
OUT.mkdir(exist_ok=True,parents=True)
LOCAL='http://127.0.0.1:8080/'
VENUE='http://127.0.0.1:8081/'


def exercise(browser, mobile=False):
    size={'width':390,'height':844} if mobile else {'width':1366,'height':1000}
    context=browser.new_context(viewport=size,has_touch=mobile,is_mobile=mobile,device_scale_factor=2)
    p=context.new_page()
    p.set_default_timeout(4500)
    errors=[];peer=[];blocked=[]
    def guard(route):
        req=route.request
        if req.url.startswith(VENUE):
            peer.append((req.method,req.url,req.post_data))
        elif not req.url.startswith(LOCAL):
            blocked.append(req.url);route.abort();return
        route.continue_()
    p.route('**/*',guard);p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(LOCAL)
    expect(p.locator('#pin')).to_be_enabled()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    def click(target):
        element=p.locator(target)
        if mobile:element.tap()
        else:element.click()
    def controls(label):
        element=p.get_by_role('button',name=label,exact=True)
        if mobile:element.tap()
        else:element.click()
    def balance(b,f,a):
        for id,value in [('retained',b),('friend',f),('admitted',a)]:
            expect(p.locator('#'+id)).to_have_text(str(value))
    def shot(path,area=None):
        dest=OUT/(('mobile-' if mobile else 'desktop-')+path+'.png')
        if area:p.locator(area).screenshot(path=dest)
        else:p.screenshot(path=dest,full_page=True)
    balance(5,0,0);shot('entry')
    controls('Admit 2 people');balance(3,0,2);click('#pin')
    expect(p.locator('#comparison')).to_contain_text('Current at revision 1')
    expect(p.locator('#answer')).to_contain_text('wallet_reader')
    shot('pinned','.desk')
    controls('Preview handoff');controls('What gets shared?')
    expect(p.locator('#answer')).to_contain_text('consent_reader')
    expect(p.locator('#comparison')).to_contain_text('Outdated')
    balance(3,0,2);controls('Cancel');balance(3,0,2)
    controls('Preview handoff');shot('approval','.desk')
    controls('Approve 1 pass');balance(2,1,2)
    controls('Check the balance');expect(p.locator('#answer')).to_contain_text('2 buyer + 1 friend + 2 admitted')
    expect(p.locator('#comparison')).to_contain_text('revision 1 compared with 5')
    shot('moved','.desk');shot('delta','#network')
    click('#venue summary');assert not peer
    click('#allow');expect(p.locator('#lane')).to_contain_text('East gate')
    assert peer==[('GET',VENUE+x,None) for x in ('agent-manifest.json','arrivals.network.json')]
    shot('venue','#network');shot('lane','#venue');shot('overview')
    controls('Admit the friend');balance(2,0,3);controls('Try repeat scan');balance(2,0,3)
    expect(p.locator('#result')).to_contain_text('No unused friend pass')
    expect(p.locator('#lane')).to_contain_text('group buyer')
    shot('refusal','.desk')
    assert len(peer)==2
    click('#reset');balance(5,0,0);expect(p.locator('#comparison')).to_contain_text('No count pinned')
    assert not p.locator('#lane').inner_text()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    if not mobile:
        click('#external summary');click('#load')
        expect(p.locator('#runtimeStatus')).to_contain_text('Reference chat loaded')
        expect(p.locator('#agent-app')).to_contain_text('website action')
        shot('runtime','#agent-app')
    assert not errors and not blocked,(errors,blocked)
    context.close()
    return dict(viewport=size, touch_emulated=mobile, snapshots=['5/0/0','3/0/2','3/0/2 after cancel','2/1/2','2/0/3','2/0/3 after repeat','5/0/0 reset'],
                columns='buyer/friend/admitted',comparison='revision 1 vs 5',before_consent=0,venue_requests=peer,
                errors=errors,blocked=blocked,optional_chat='not opened' if mobile else 'UI mounted, no key or inference')


def unavailable(browser):
    p=browser.new_page();p.route(VENUE+'**',lambda route:route.abort())
    p.goto(LOCAL);p.locator('#venue summary').click();p.locator('#allow').click()
    expect(p.locator('#lane')).to_contain_text('No lane recommendation')
    expect(p.locator('#allow')).to_be_enabled()
    p.get_by_role('button',name='Admit 2 people').click()
    expect(p.locator('#retained')).to_have_text('3');p.close()
    return 'Venue unavailable: no lane claimed, gate remains usable.'


if __name__=='__main__':
    with site(8080,'dist') as desk,site(8081,'peer') as venue:
        for server in (desk,venue):
            threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as w:
            b=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),headless=True)
            report=dict(browser=b.version,runs=[exercise(b),exercise(b,True)],fault=unavailable(b));b.close()
            (OUT/'browser.json').write_text(json.dumps(report,indent=2))
            print(json.dumps(report))
        desk.shutdown();venue.shutdown()
