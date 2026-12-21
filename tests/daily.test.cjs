const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const C=require('../daily-core.js');
const P=require('../progress-core.js');
const date='2026-10-12'; // Monday
const off={shift:'off',minutes:45,quality:'good',energy:4};
const workout=(date,kind)=>({date,kind,sets:[],mode:'full',completed:true,updatedAt:1});
test('rotation follows completed workouts across a Sunday/Monday boundary, with recovery and no catch-up',()=>{
 const ws={'2026-10-11':workout('2026-10-11','A')};
 const plan=(day,r=off)=>C.suggest({workouts:ws},P.shift(date,day),r);
 assert.equal(plan(0).count,0);assert.equal(plan(0).type,'rest');
 assert.equal(plan(1).kind,'B');assert.equal(plan(1).mode,'full');
 assert.equal(plan(1,{...off,shift:'duty'}).mode,'busy');
 assert.equal(plan(1,{...off,minutes:20}).mode,'short');
 assert.equal(plan(1,{...off,energy:1}).type,'rest');
 assert.equal(plan(1,{...off,quality:'poor'}).type,'rest');
 assert.equal(plan(1,{...off,choice:'later'}).type,'hold');
 for(const [d,k] of [['2026-10-13','B'],['2026-10-15','A']]) ws[d]=workout(d,k);
 assert.equal(plan(3).type,'done');assert.equal(plan(5).type,'rest');assert.equal(plan(7).kind,'B');
});
test('two devices can independently log drinks and status, preserve deletion and reject invalid readings',()=>{
 const item=v=>({v,t:3});
 const cup=item({time:'09:30',mg:198.9,type:'strong'});
 const a={[date]:{cup_a:cup,energy:item(4),sleep:item(27)}};
 const b={[date]:{cup_b:cup,shift:item('work'),cup_c:item({...cup.v,time:'32:90'})}};
 const merged=C.merge(a,b);
 assert.deepEqual(C.merge(b,a),merged);
 const r=C.read(merged[date]);assert.equal(r.total,397.8);assert.equal(r.energy,4);
 assert.equal(r.sleep,undefined);assert.equal(r.shift,'work');
 const cleared=C.merge(merged,{[date]:{cup_a:{v:null,t:5}}},a);
 assert.equal(C.read(cleared[date]).total,198.9);
});
function boot(t,source='index.html',seed) {
 const root=path.join(__dirname,'..'), html=fs.readFileSync(path.join(root,source),'utf8');
 const d=new JSDOM(html,{url:'https://example.test/jianzhi/'+source,runScripts:'outside-only',pretendToBeVisual:true});
 const w=d.window;
 t.after(()=>w.close());
 w.scrollTo=()=>{};w.confirm=()=>true;w.fetch=async()=>{throw Error('Network disabled');};
 w.structuredClone=structuredClone;
 if(seed)w.localStorage.setItem('fatloss_app_v1',JSON.stringify(seed));
 for(const s of w.document.querySelectorAll('script')){
  const file=new URL(s.src||w.location.href).pathname.slice('/jianzhi/'.length);
  vm.runInContext(s.src?fs.readFileSync(path.join(root,file),'utf8'):s.textContent,d.getInternalVMContext());
 }
 return w;
}
function choose(w,k,v) { w.document.querySelector('[data-field="'+k+'"][data-value="'+v+'"]').click(); }
function selectDay(w){for(const [k,v] of Object.entries({...off,minutes:20}))choose(w,k,v);}
test('postpone, reload, undo, start and complete a four-set session in the embedded training tab',t=>{
 const w=boot(t);
 selectDay(w);
 w.document.querySelector('[data-do=later]').click();
 assert.equal(w.DailyUI.remind(),false);
 assert.deepEqual(Object.keys(w.state.workouts),[]);
 const x=boot(t,'richang/fitness.html',JSON.parse(w.localStorage.getItem(w.LS_KEY)));
 const q=s=>x.document.querySelector(s);
 q('[data-do=undo]').click();q('[data-do=training]').click();
 assert.ok(q('#tab-training.on details[open] #training'));
 assert.equal(x.document.querySelectorAll('[data-wfield]').length,8);
 assert.equal(x.state.workouts[x.todayStr()].completed,false);
 for(const el of x.document.querySelectorAll('[data-wfield]')){
  el.value=el.dataset.wfield==='weight'?'0':'10';
  el.dispatchEvent(new x.Event('change',{bubbles:true}));
 }
 q('#workout-finish').click();
 assert.match(q('#dc-plan').textContent,/已完成 A/);
 assert.match(q('#dc-plan').textContent,/下次接着练 B/);
 assert.equal(x.DailyUI.remind(),false);
 x.switchTab('today');q('[data-do=diet]').click();assert.ok(q('#tab-log.on #weekly-diet'));
});
test('coffee sums and deletion, journal fallback, calendar review, failed save rollback',t=>{
 const w=boot(t),q=s=>w.document.querySelector(s),d=w.todayStr();
 w.localStorage.setItem('daily-compass-v1',JSON.stringify({records:{[d]:{sleep:7.5,energy:3}}}));
 w.DailyUI.refresh();
 assert.equal(q('#dc-sleep').value,'7.5');
 for(const time of ['09:30','15:00']) {q('#dc-time').value=time;q('#dc-log').requestSubmit();}
 assert.match(q('#dc-amount').textContent,/397.8/);
 q('[data-remove]').click();assert.match(q('#dc-amount').textContent,/198.9/);
 q('[data-do=report]').click();
 assert.match(q('#dc-review').textContent,/7.5 h/);
 assert.match(q('#dc-review').textContent,/15:00/);
 q('[data-week="1"]').click();assert.doesNotMatch(q('#dc-review').textContent,/15:00/);
 w.save=()=>false;choose(w,'energy','5');
 assert.equal(w.state.daily[d].energy,undefined);assert.match(q('#dc-feedback').textContent,/未保存/);
});
test('account upload excludes session and project config; legacy uploads exclude check-ins',async t=>{
 const w=boot(t);selectDay(w);
 w.state.auth={userId:'fake',accessToken:'test-access',refreshToken:'test-refresh',expiresAt:Date.now()+900000};
 w.state.ai.key='test-key';w.state.supabase={url:'https://example.test',anonKey:'test-anon'};
 let body;
 w.fetch=async(url,opts)=>{body=JSON.parse(opts.body);return {ok:true};};
 await w.accountPush();
 assert.ok(body.data.daily[w.todayStr()]);
 assert.doesNotMatch(JSON.stringify(body),/test-(key|access|refresh|anon)/);
 assert.equal(body.data.settings.sync,undefined);
 assert.equal(w.syncData(false).daily,undefined);
 assert.equal(w.autoPushTimer,null);
});
test('journal accepts a short workout and preserves fitness check-ins in backups',t=>{
 const w=boot(t,'richang/index.html');
 const data={daily:{[date]:{sleep:{v:7,t:1}}},workouts:{[date]:{...workout(date,'B'),mode:'short'}}};
 assert.equal(w.restoreFitness(data),true);
 assert.equal(w.effectiveRecord(date).sleep,7);
 assert.equal(w.fitnessBackup().workouts[date].mode,'short');
 assert.equal(w.fitnessBackup().daily[date].sleep.v,7);
});
