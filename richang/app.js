'use strict';
const QA=/(?:^|[?&])qa=1(?:&|$)/.test(location.search||'');
const KEY='daily-compass-v1'+(QA?'-qa':''), $=id=>document.getElementById(id);
const TEXT_FIELDS=['exercise','meals','achievement','blocker','next','note'];
const NUM_LIMITS={sleep:[0,24],weight:[1,500],movement:[0,1440],water:[0,20000],energy:[1,5],calories:[0,20000],protein:[0,1000],focus:[0,1440]};
const STATUS={planned:'准备尝试',doing:'正在进行',feedback:'收集反馈',done:'已完成',paused:'暂时搁置'};
const localDate=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today=()=>localDate(new Date());
const parseDate=s=>new Date(`${s}T12:00:00`);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(parseDate(s))&&localDate(parseDate(s))===s;
const offset=(s,n)=>{const d=parseDate(s);d.setDate(d.getDate()+n);return localDate(d)};
const monday=s=>offset(s,-((parseDate(s).getDay()+6)%7));
const days=s=>Array.from({length:7},(_,i)=>offset(s,i));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=s=>s.slice(5).replace('-','/');
const range=s=>`${short(s)} — ${short(offset(s,6))}`;
const hasNumber=v=>typeof v==='number'&&Number.isFinite(v);
const fmt=n=>Number.isInteger(n)?String(n):n.toFixed(1);
const blankState=()=>({version:1,records:{},reviews:{},explorations:[],goal:{title:'',detail:''},theme:'light'});
let db=blankState(),weekStart=monday(today()),editId=null,pendingImport=null,toastTimer;
function validate(source){
 if(!source||source.version!==1||typeof source.records!=='object'||source.records===null||Array.isArray(source.records)||!Array.isArray(source.explorations)||source.explorations.length>1000||Object.keys(source.records).length>20000)throw Error('备份格式不正确，需导入日常有数的 JSON 备份。');
 const out=blankState();
 const text=(s,max=6000)=>{if(s==null)return '';if(typeof s!=='string'||s.length>max)throw Error('备份中的文字字段格式不正确。');return s};
 for(const [date,r] of Object.entries(source.records)){
  if(!validDate(date)||!r||typeof r!=='object')throw Error('备份含有无效日期或记录。');
  const clean={date};for(const f of TEXT_FIELDS)clean[f]=text(r[f]);
  for(const [f,[min,max]] of Object.entries(NUM_LIMITS)){const v=r[f];if(v==null||v===''){clean[f]=null;continue}if(!hasNumber(v)||v<min||v>max)throw Error('备份含有超出范围的数据。');clean[f]=v}
  out.records[date]=clean;
 }
 for(const [date,r] of Object.entries(source.reviews||{})){if(!validDate(date)||monday(date)!==date||!r)throw Error('周复盘日期格式不正确。');out.reviews[date]={win:text(r.win),adjust:text(r.adjust),action:text(r.action)}}
 const seen=new Set();for(const r of source.explorations){if(!r||typeof r.id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(r.id)||seen.has(r.id)||!STATUS[r.status]||!validDate(r.created))throw Error('职业探索数据格式不正确。');seen.add(r.id);out.explorations.push({id:r.id,name:text(r.name,100),hypothesis:text(r.hypothesis),task:text(r.task),feedback:text(r.feedback),next:text(r.next),status:r.status,created:r.created})}
 out.goal={title:text(source.goal?.title,150),detail:text(source.goal?.detail,3000)};out.theme=source.theme==='dark'?'dark':'light';return out;
}
let storageBroken=false;
try{const raw=localStorage.getItem(KEY);if(raw)db=validate(JSON.parse(raw))}catch(e){storageBroken=true;setTimeout(()=>toast('读取已有数据失败。为保护原数据，暂时停止保存，请先导出或恢复备份。'),400)}
function persist(next= db){if(storageBroken){toast('已有数据读取异常，请先备份，保存已暂停。');return false}try{localStorage.setItem(KEY,JSON.stringify(next));db=next;return true}catch(e){toast('保存失败：浏览器存储可能不可用或空间不足，请先导出备份。');return false}}
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3500)}
const FITNESS_KEY='fatloss_app_v1'+(QA?'-qa':'');
let fitnessRaw,fitnessCache={};
function fitnessState(){
 try{const raw=localStorage.getItem(FITNESS_KEY);if(raw!==fitnessRaw){fitnessCache=raw?JSON.parse(raw):{};fitnessRaw=raw}return fitnessCache&&typeof fitnessCache==='object'?fitnessCache:{}}catch(e){return {}}
}
function fitnessDay(date){
 const s=fitnessState(),out={},food=Array.isArray(s.logs?.[date])?s.logs[date]:[],ex=Array.isArray(s.exercises?.[date])?s.exercises[date]:[];
 if(food.length){for(const [field,key] of [['calories','k'],['protein','p']]){const vals=food.map(x=>x?.[key]);if(vals.every(v=>hasNumber(v)&&v>=0))out[field]=Math.round(vals.reduce((a,b)=>a+b,0)*10)/10}out.meals=food.map(x=>`${x.meal||'饮食'}：${x.name||'未命名食物'}${hasNumber(x.grams)?` ${x.grams}g`:''}`).join('\n')}
 if(ex.length){const vals=ex.map(x=>x?.minutes);if(vals.every(v=>hasNumber(v)&&v>=0))out.movement=Math.round(vals.reduce((a,b)=>a+b,0)*10)/10;out.exercise=ex.map(x=>`${x.name||'运动'} · ${x.reps?x.reps+'次':hasNumber(x.minutes)?x.minutes+'分钟':'时长未记'}`).join('\n')}
 const body=(Array.isArray(s.body)?s.body:[]).filter(x=>x?.date===date&&hasNumber(x.weight)&&x.weight>0).at(-1);if(body)out.weight=body.weight;
 if(Object.hasOwn(s.water||{},date)&&hasNumber(s.water[date])&&s.water[date]>=0)out.water=s.water[date]*250;
 if(s.checkins?.[date]===true)out.healthCheckin=true;
 const w=s.workouts?.[date];if(w&&!w.deleted&&Array.isArray(w.sets)){const sets=w.sets.filter(x=>x&&hasNumber(x.weight)&&hasNumber(x.reps));if(sets.length)out.workoutDetails=(w.completed?'已完成':'草稿')+' · 全身 '+(w.kind||'')+' · '+sets.length+'组\n'+sets.map(x=>x.exercise+' '+x.weight+'kg × '+x.reps+'次').join('\n')}
 return out;
}
function effectiveRecord(date){const h=fitnessDay(date),base=db.records[date];
 const day=DailyCoach.read(DailyCoach.merge({[date]:fitnessState().daily?.[date]})[date]);
 for(const key of ['sleep','energy'])if(day[key]!=null&&base?.[key]==null)h[key]=day[key];
 if(!base&&!Object.keys(h).length)return null;const out={...base,...h,date};if(base?.exercise&&h.exercise&&base.exercise!==h.exercise)out.exercise=h.exercise+'\n感受与补充：'+base.exercise;return out}
function allRecordDates(){const s=fitnessState();return [...new Set([...Object.keys(db.records),...Object.keys(s.logs||{}),...Object.keys(s.exercises||{}),...Object.keys(s.water||{}),...Object.keys(s.checkins||{}),...Object.keys(s.workouts||{}),...Object.keys(s.daily||{}),...(Array.isArray(s.body)?s.body:[]).map(x=>x.date)])].filter(d=>validDate(d)&&effectiveRecord(d))}
function renderHealth(date){const r=effectiveRecord(date)||{},h=fitnessDay(date);$('health-metrics').innerHTML=metric('饮食热量',hasNumber(r.calories)?fmt(r.calories):'—','kcal','已登记食物的估算值','◷')+metric('蛋白质',hasNumber(r.protein)?fmt(r.protein):'—','g','已登记食物的估算值','♡')+metric('当日体重',hasNumber(r.weight)?fmt(r.weight):'—','kg','仅显示当天实测','▥')+metric('今日饮水',hasNumber(r.water)?fmt(r.water):'—','ml','与健身助手同步','◉');$('health-source').textContent=Object.keys(h).length?'已关联健身助手记录。进入健身减脂修改后，这里会自动更新。'+(r.workoutDetails?' '+r.workoutDetails.split('\n')[0]:''):db.records[date]?'当天状态已保存。饮食、运动、体重与饮水可以到健身减脂详细登记。':'还没有关联的健康记录。进入健身减脂，添加饮食、运动或体重。'}
function openFitness(){const frame=$('fitness-frame');if(!frame.getAttribute('src'))frame.src='./fitness.html?v=daily-1'+(QA?'&qa=1':'')}
window.addEventListener('storage',e=>{if(e.key===FITNESS_KEY||e.key===null){renderToday();if(!$('page-week').hidden)renderWeek();if(!$('page-record').hidden)loadDaily($('record-date').value)}if(e.key===KEY){try{db=validate(JSON.parse(e.newValue));renderToday();if(!$('page-week').hidden)renderWeek()}catch(e){}}});
window.addEventListener('focus',()=>{renderToday();if(!$('page-week').hidden)renderWeek()});
// Backups explicitly whitelist record fields. Credentials and cloud sessions never enter the journal backup.
function validateFitnessBackup(source){
 if(!source||typeof source!=='object'||Array.isArray(source))throw Error('健身备份格式不正确。');
 const out={logs:{},body:[],water:{},exercises:{},checkins:{},workouts:{},daily:DailyCoach.merge(source.daily)};
 const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const str=x=>{if(x==null)return '';if(typeof x!=='string'||x.length>2000)throw Error('健身记录文字格式不正确。');return x};
 const num=x=>{if(x==null)return null;if(!hasNumber(x)||x<0||x>10000000)throw Error('健身记录数值格式不正确。');return x};
 function datedMap(name,fn){const map=source[name]||{};if(!plain(map)||Object.keys(map).length>20000)throw Error('健身日期记录过多或格式错误。');for(const [d,v] of Object.entries(map)){if(!validDate(d))throw Error('健身记录含无效日期。');out[name][d]=fn(v)}}
 function rows(v,fields){if(!Array.isArray(v)||v.length>1000)throw Error('健身记录条目格式不正确。');return v.map(x=>{if(!plain(x))throw Error('健身条目无效。');const row={name:str(x.name)};for(const f of fields)row[f]=num(x[f]);if(Object.hasOwn(x,'meal'))row.meal=str(x.meal);return row})}
 datedMap('logs',v=>rows(v,['grams','k','p','c','f']));datedMap('exercises',v=>rows(v,['minutes','reps','kcal']));
 datedMap('water',v=>{const n=num(v);if(n===null||n>80)throw Error('饮水记录格式不正确。');return n});
 datedMap('checkins',v=>{if(typeof v!=='boolean')throw Error('打卡记录格式不正确。');return v});
 datedMap('workouts',w=>{if(!plain(w)||!validDate(w.date)||!hasNumber(w.updatedAt)||w.updatedAt<0)throw Error('力量训练记录格式不正确。');if(w.deleted===true)return {date:w.date,deleted:true,updatedAt:w.updatedAt};if(!['A','B'].includes(w.kind)||!['busy','full','short'].includes(w.mode)||typeof w.completed!=='boolean'||!Array.isArray(w.sets)||w.sets.length>100)throw Error('力量训练记录格式不正确。');const sets=w.sets.map(x=>{if(x===null)return null;if(!plain(x))throw Error('训练组记录无效。');const weight=num(x.weight),reps=num(x.reps);if((weight!==null&&weight>500)||(reps!==null&&(!Number.isInteger(reps)||reps<1||reps>100)))throw Error('训练组数值无效。');return {exercise:str(x.exercise),weight,reps}});return {date:w.date,kind:w.kind,mode:w.mode,completed:w.completed,updatedAt:w.updatedAt,sets}});
 const body=source.body||[];if(!Array.isArray(body)||body.length>20000)throw Error('体测记录格式不正确。');out.body=body.map(x=>{if(!plain(x)||!validDate(x.date))throw Error('体测日期无效。');const weight=num(x.weight);if(!weight||weight>500)throw Error('体测体重无效。');return {date:x.date,weight,waist:num(x.waist),bodyfat:num(x.bodyfat)}});
 return out;
}
function fitnessBackup(){const s=fitnessState();return validateFitnessBackup({logs:s.logs,body:s.body,water:s.water,exercises:s.exercises,checkins:s.checkins,workouts:s.workouts,daily:s.daily})}
function fitnessBackupDays(s){return new Set([...Object.keys(s.logs),...Object.keys(s.water),...Object.keys(s.exercises),...Object.keys(s.checkins),...Object.keys(s.workouts),...Object.keys(s.daily||{}),...s.body.map(x=>x.date)]).size}
function restoreFitness(snapshot){
 try{const clean=validateFitnessBackup(snapshot),oldRaw=localStorage.getItem(FITNESS_KEY);let s=oldRaw?JSON.parse(oldRaw):{};if(!s||typeof s!=='object'||Array.isArray(s))throw Error('已有健身数据格式异常，请先在健身助手中备份。');for(const key of ['logs','water','exercises','checkins'])s[key]={...s[key],...clean[key]};const merged=new Map((Array.isArray(s.body)?s.body:[]).map(x=>[x.date,x]));clean.body.forEach(x=>merged.set(x.date,x));s.body=[...merged.values()];s.daily=DailyCoach.merge(s.daily,clean.daily);s.workouts={...s.workouts};for(const [date,w] of Object.entries(clean.workouts)){if(w.date!==date)throw Error('训练记录日期不匹配。');if(!s.workouts[date]||(w.updatedAt||0)>=(s.workouts[date].updatedAt||0))s.workouts[date]=w}localStorage.setItem(FITNESS_KEY,JSON.stringify(s));return true}catch(e){toast('健身备份未导入：'+e.message);return false}
}

function metric(label,value,unit,note,icon){return `<article class="metric"><div class="metric-label">${label}<span class="metric-icon">${icon}</span></div><div class="metric-value">${value}<small>${unit}</small></div><div class="metric-note">${note}</div></article>`}
function setPage(page){if(!['today','health','record','week','explore','backup'].includes(page))page='today';document.querySelectorAll('.page').forEach(el=>el.hidden=el.id!==`page-${page}`);document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('active',el.dataset.page===page));$('breadcrumb').textContent=`我的日常 / ${{today:'今日概览',health:'健身减脂',record:'每日记录',week:'每周复盘',explore:'职业探索',backup:'目标与备份'}[page]}`;document.body.classList.toggle('health-mode',page==='health');if(page==='today')renderToday();if(page==='health'){openFitness();notifyFitnessStatus();}if(page==='record')loadDaily($('record-date').value||today());if(page==='week')renderWeek();if(page==='explore')renderExplore();if(page==='backup')loadGoal();window.scrollTo({top:0});}
function route(page){if(location.hash===`#${page}`)setPage(page);else location.hash=page}
document.addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)route(b.dataset.page)});
window.addEventListener('hashchange',()=>setPage(location.hash.slice(1)));
function renderToday(){
 const date=today(),r=effectiveRecord(date)||{},start=monday(date),wd=['一','二','三','四','五','六','日'];
 $('today-date').textContent=`${date.replaceAll('-',' / ')} · 星期${wd[(parseDate(date).getDay()+6)%7]}`;
 $('goal-title').textContent=db.goal.title||'从了解自己的日常开始';$('goal-detail').textContent=db.goal.detail||'先记录一周，再决定最值得调整的一件事。';
 $('today-metrics').innerHTML=metric('昨晚睡眠',hasNumber(r.sleep)?fmt(r.sleep):'—','小时',hasNumber(r.sleep)?'来自今日记录':'今天还没有记录','◷')+metric('今日运动',hasNumber(r.movement)?fmt(r.movement):'—','分钟',hasNumber(r.movement)?'每一点活动都算数':'今天还没有记录','↗')+metric('今日精力',hasNumber(r.energy)?r.energy:'—','/ 5',hasNumber(r.energy)?['','很疲惫','有些疲惫','一般','状态不错','精力充沛'][r.energy]:'按自己的感受填写','✦')+metric('工作 / 学习',hasNumber(r.focus)?fmt(r.focus):'—','分钟',r.achievement?'已有一项成果记录':'把推进的事记下来','▤');
 renderHealth(date);$('week-range').textContent=range(start);$('week-strip').innerHTML=days(start).map((d,i)=>`<button class="day ${effectiveRecord(d)?'logged':''} ${d===date?'is-today':''}" data-log-date="${d}" aria-label="记录 ${d}"><span>周${wd[i]}</span><strong>${Number(d.slice(-2))}</strong><span class="dot">${effectiveRecord(d)?'●':'·'}</span></button>`).join('');
 $('week-count').textContent=`本周已记录 ${days(start).filter(d=>effectiveRecord(d)).length} / 7 天`;
 const latestNext=Object.keys(db.records).filter(d=>d<=date&&db.records[d].next).sort().reverse()[0];
 $('next-title').textContent=latestNext?db.records[latestNext].next:'给明天留一个清晰的起点';$('next-detail').textContent=latestNext?`写于 ${latestNext} · 完成后记下结果，或调整下一步。`:'在每日记录里写下一个具体、能完成的行动。';
 const recentDates=Object.keys(db.records).filter(d=>d<=date).sort().reverse().slice(0,3);
 $('recent').innerHTML=recentDates.length?recentDates.map(d=>`<div class="recent-item"><span class="recent-date">${short(d)}</span><p>${esc((db.records[d].achievement||db.records[d].note||db.records[d].exercise||db.records[d].meals||'已记录当天状态').slice(0,95))}</p></div>`).join(''):'<div class="empty"><div class="empty-symbol">✎</div>第一条记录，就是你的起点。</div>';
 renderChart(date);$('backup-info').textContent=`当前有 ${allRecordDates().length} 天日常 / 健康记录、${Object.keys(db.reviews).length} 份周复盘、${db.explorations.length} 个探索。`;
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-log-date]');if(b){$('record-date').value=b.dataset.logDate;route('record')}});
function renderChart(date){
 const start=offset(date,-13),points=allRecordDates().filter(d=>d>=start&&d<=date&&hasNumber(effectiveRecord(d)?.weight)).sort().map(d=>({d,v:effectiveRecord(d).weight}));
 if(!points.length){$('weight-chart').textContent='记录体重后，这里会显示真实变化。';return}
 const values=points.map(p=>p.v),lo=Math.min(...values)-.5,hi=Math.max(...values)+.5,W=520,H=158,L=40,R=15,T=14,B=28;
 const x=d=>L+((parseDate(d)-parseDate(start))/86400000/13)*(W-L-R),y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
 const lines=[lo,(lo+hi)/2,hi].map(v=>`<line x1="${L}" y1="${y(v)}" x2="${W-R}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="3 4"/><text x="1" y="${y(v)+4}" fill="var(--muted)" font-size="10">${v.toFixed(1)}</text>`).join('');
 $('weight-chart').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="近14天体重，${points.map(p=>`${p.d} ${p.v}公斤`).join('；')}">${lines}<polyline points="${points.map(p=>`${x(p.d)},${y(p.v)}`).join(' ')}" fill="none" stroke="var(--green)" stroke-width="2.5"/>${points.map(p=>`<circle cx="${x(p.d)}" cy="${y(p.v)}" r="4" fill="var(--green)"><title>${p.d} · ${p.v} kg</title></circle>`).join('')}<text x="${L}" y="${H-5}" fill="var(--muted)" font-size="10">${short(start)}</text><text x="${W-R}" y="${H-5}" text-anchor="end" fill="var(--muted)" font-size="10">${short(date)}</text></svg>`;
}
function loadDaily(date){if(!validDate(date))return;const r=effectiveRecord(date)||{},linked=fitnessDay(date),form=$('daily-form');const more=$('more-fields');if(more){const hasMore=['water','exercise','meals','calories','protein','achievement','blocker','next','note'].some(k=>hasNumber(r[k])||(typeof r[k]==='string'&&r[k]))||hasNumber(r.focus);more.open=!!hasMore}for(const f of [...TEXT_FIELDS,...Object.keys(NUM_LIMITS)]){form.elements[f].value=(f==='exercise'?db.records[date]?.exercise:r[f])??'';form.elements[f].readOnly=f!=='exercise'&&Object.hasOwn(linked,f)}$('linked-health-note').textContent=Object.keys(linked).length?'绿色字段来自健身助手，无需重复填写。运动感受、睡眠、精力与工作可以在这里补充。'+(linked.exercise?' 运动明细：'+linked.exercise:''):'饮食、运动、体重可以在健身减脂中详细登记，也可以在这里简记。';$('record-status').textContent=db.records[date]?'已保存 · 可以继续修改':'这一天还没有记录';}
$('record-date').value=today();$('record-date').addEventListener('change',()=>{if($('record-date').value>today()){$('record-date').value=today();toast('每日记录用于记录已经发生的事。')}loadDaily($('record-date').value)});$('record-date').max=today();
$('daily-form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget,date=form.elements.date.value;if(!validDate(date)||date>today())return toast('请选择有效日期，且不晚于今天。');const r={date};for(const f of TEXT_FIELDS)r[f]=form.elements[f].value.trim();for(const f of Object.keys(NUM_LIMITS)){const raw=form.elements[f].value;r[f]=raw===''?null:Number(raw)}if(!TEXT_FIELDS.some(f=>r[f])&&!Object.keys(NUM_LIMITS).some(f=>hasNumber(r[f])))return toast('先填写至少一项，再保存这一天。');const linked=fitnessDay(date);for(const f of Object.keys(linked)){if(f!=='exercise'&&(TEXT_FIELDS.includes(f)||Object.hasOwn(NUM_LIMITS,f)))r[f]=db.records[date]?.[f]??(TEXT_FIELDS.includes(f)?'':null)}if(!TEXT_FIELDS.some(f=>r[f])&&!Object.keys(NUM_LIMITS).some(f=>hasNumber(r[f]))){renderToday();return toast('健身数据已自动关联，无需重复保存。')}const next=structuredClone(db);next.records[date]=r;if(persist(next)){renderToday();loadDaily(date);toast('这一天已保存 ✓')}});
function weekRecords(){return days(weekStart).filter(d=>effectiveRecord(d)).map(d=>effectiveRecord(d))}
function renderWeek(){
 const records=weekRecords(),sleep=records.filter(r=>hasNumber(r.sleep)),energy=records.filter(r=>hasNumber(r.energy)),moves=records.filter(r=>hasNumber(r.movement));
 $('review-range').textContent=`${weekStart.slice(0,4)} / ${range(weekStart)}`;$('next-week').disabled=weekStart>=monday(today());
 $('week-metrics').innerHTML=metric('记录天数',records.length,'/ 7','包含日常与健身记录','✎')+metric('平均睡眠',sleep.length?fmt(sleep.reduce((s,r)=>s+r.sleep,0)/sleep.length):'—','小时',`基于 ${sleep.length} 天睡眠记录`,'◷')+metric('累计运动',moves.length?fmt(moves.reduce((s,r)=>s+r.movement,0)):'—','分钟',`基于 ${moves.length} 天运动记录`,'↗')+metric('平均精力',energy.length?fmt(energy.reduce((s,r)=>s+r.energy,0)/energy.length):'—','/ 5',`基于 ${energy.length} 天精力记录`,'✦');
 $('week-table').innerHTML=days(weekStart).map(d=>{const r=effectiveRecord(d);return `<tr><td><button class="text-button" data-log-date="${d}">${short(d)}</button></td><td>${r&&hasNumber(r.sleep)?fmt(r.sleep)+' 小时':'—'}</td><td>${r&&hasNumber(r.movement)?fmt(r.movement)+' 分钟':'—'}</td><td>${r&&hasNumber(r.energy)?r.energy+'/5':'—'}</td><td>${r&&hasNumber(r.calories)?fmt(r.calories)+' kcal':'—'}</td><td>${r&&hasNumber(r.protein)?fmt(r.protein)+' g':'—'}</td><td>${r&&hasNumber(r.weight)?fmt(r.weight)+' kg':'—'}</td><td>${r?esc(r.achievement||'未填写成果'):'未记录'}</td></tr>`}).join('');
 const review=db.reviews[weekStart]||{};for(const f of ['win','adjust','action'])$('review-form').elements[f].value=review[f]||'';
}
$('prev-week').addEventListener('click',()=>{weekStart=offset(weekStart,-7);renderWeek()});$('next-week').addEventListener('click',()=>{if(weekStart<monday(today())){weekStart=offset(weekStart,7);renderWeek()}});$('this-week').addEventListener('click',()=>{weekStart=monday(today());renderWeek()});
$('review-form').addEventListener('submit',e=>{e.preventDefault();const r={};for(const f of ['win','adjust','action'])r[f]=e.currentTarget.elements[f].value.trim();if(!Object.values(r).some(Boolean))return toast('先写下一项复盘内容。');const next=structuredClone(db);next.reviews[weekStart]=r;if(persist(next)){renderToday();toast('周复盘已保存 ✓')}});
function recordMd(r){const labels={sleep:'睡眠（小时）',weight:'体重（kg）',movement:'运动（分钟）',water:'饮水（ml）',energy:'精力（1–5）',calories:'热量（kcal，记录估算）',protein:'蛋白质（g，记录估算）',focus:'工作/学习（分钟）',healthCheckin:'健身打卡',workoutDetails:'力量训练（实际组数与负重）',meals:'饮食',exercise:'运动内容',achievement:'完成的事',blocker:'阻碍',next:'明天的一件事',note:'其他记录'};return `### ${r.date}\n`+Object.entries(labels).map(([f,l])=>`- ${l}：${r[f]===null||r[f]===undefined||r[f]===''?'未记录':String(r[f]).replaceAll('\n','\n  ')}`).join('\n')+'\n'}
function reportMd(start){const end=offset(start,6),ds=days(start),r=db.reviews[start];return `# 每周复盘材料 · ${start} 至 ${end}\n\n请只根据下列记录分析，不编造缺失数据。找出最多三个值得关注的模式，引用具体日期作为依据，区分事实、推测和建议。结合我的阶段目标，只推荐下周最值得调整的一件事，写明可执行步骤和检验方式。健康数据不能作为诊断依据，不把单日波动视为长期趋势。\n\n## 阶段目标\n${db.goal.title||'尚未设定'}\n${db.goal.detail||''}\n\n## 记录完整度\n已记录 ${ds.filter(d=>effectiveRecord(d)).length}/7 天。未记录日期：${ds.filter(d=>!effectiveRecord(d)).join('、')||'无'}。数值 0 表示明确填写为零，未记录表示缺失。\n\n## 每日记录\n\n${ds.filter(d=>effectiveRecord(d)).map(d=>recordMd(effectiveRecord(d))).join('\n')||'本周暂无记录。\n'}\n## 我的周复盘\n满意的事：${r?.win||'未填写'}\n想调整的问题：${r?.adjust||'未填写'}\n下周行动：${r?.action||'未填写'}\n\n## 职业探索\n${db.explorations.map(x=>`- ${x.name}（${STATUS[x.status]}）：尝试 ${x.task||'未填写'}；反馈 ${x.feedback||'未填写'}；下一步 ${x.next||'未填写'}`).join('\n')||'未记录'}\n\n注：职业探索为当前状态快照，不代表全部发生在本周。\n`}
$('ai-report').addEventListener('click',()=>{$('report-text').value=reportMd(weekStart);$('report-dialog').showModal()});$('close-report').addEventListener('click',()=>$('report-dialog').close());
$('copy-report').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('report-text').value);toast('已复制，粘贴到你使用的 AI 即可。')}catch(e){$('report-text').focus();$('report-text').select();toast('请手动复制已选中的复盘材料。')}});
function download(text,name,type='text/plain'){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('download-report').addEventListener('click',()=>download($('report-text').value,`周复盘-${weekStart}.md`,'text/markdown;charset=utf-8'));
function renderExplore(){const ordered=[...db.explorations].reverse();$('explore-list').innerHTML=ordered.length?ordered.map(x=>`<article class="card explore-card"><div class="card-title"><h2>${esc(x.name)}</h2><span class="status">${STATUS[x.status]}</span></div>${[['我想验证',x.hypothesis],['这次尝试',x.task],['收到的反馈',x.feedback],['下一步',x.next]].map(([l,t])=>`<h3>${l}</h3><p>${esc(t||'待补充')}</p>`).join('')}<div class="explore-actions"><select aria-label="${esc(x.name)}的探索状态" data-status-id="${x.id}">${Object.entries(STATUS).map(([v,l])=>`<option value="${v}" ${x.status===v?'selected':''}>${l}</option>`).join('')}</select><button class="text-button" data-edit-id="${x.id}">编辑 →</button></div></article>`).join(''):'<article class="card empty"><div class="empty-symbol">↗</div>你的第一个探索，从一个小任务开始。<p>先选一个方向，完成一个作品，再收集一次真实反馈。</p></article>'}
$('explore-form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget,x={id:editId||crypto.randomUUID(),created:editId?db.explorations.find(r=>r.id===editId).created:today()};for(const f of ['name','hypothesis','task','feedback','next','status'])x[f]=form.elements[f].value.trim();if(!x.name)return toast('请填写一个方向名称。');const next=structuredClone(db),i=next.explorations.findIndex(r=>r.id===x.id);if(i>=0)next.explorations[i]=x;else next.explorations.push(x);if(persist(next)){resetExplore();renderExplore();renderToday();toast('探索已保存 ✓')}});
function resetExplore(){editId=null;$('explore-form').reset();$('explore-form-title').textContent='新建一个探索';$('cancel-edit').hidden=true}
$('cancel-edit').addEventListener('click',resetExplore);
document.addEventListener('click',e=>{const b=e.target.closest('[data-edit-id]');if(!b)return;const x=db.explorations.find(r=>r.id===b.dataset.editId);if(!x)return;editId=x.id;for(const f of ['name','hypothesis','task','feedback','next','status'])$('explore-form').elements[f].value=x[f];$('explore-form-title').textContent='编辑这个探索';$('cancel-edit').hidden=false;$('explore-form').scrollIntoView({behavior:'smooth',block:'start'})});
document.addEventListener('change',e=>{const id=e.target.dataset.statusId;if(!id)return;const next=structuredClone(db),x=next.explorations.find(r=>r.id===id);if(x&&STATUS[e.target.value]){x.status=e.target.value;if(persist(next)){renderExplore();toast('状态已更新')}}});
function loadGoal(){for(const f of ['title','detail'])$('goal-form').elements[f].value=db.goal[f]||'';renderToday()}
$('goal-form').addEventListener('submit',e=>{e.preventDefault();const next=structuredClone(db);next.goal={title:e.currentTarget.elements.title.value.trim(),detail:e.currentTarget.elements.detail.value.trim()};if(persist(next)){renderToday();toast('阶段目标已保存')}});
$('theme').addEventListener('click',()=>{const next=structuredClone(db);next.theme=db.theme==='dark'?'light':'dark';if(persist(next))document.body.classList.toggle('dark',db.theme==='dark')});
$('export-json').addEventListener('click',()=>{if(storageBroken){download(localStorage.getItem(KEY)||'{}',`原始数据-${today()}.json`,'application/json');return}download(JSON.stringify({...db,fitness:fitnessBackup(),exportedAt:new Date().toISOString()},null,2),`日常有数备份-${today()}.json`,'application/json');toast('备份文件已生成，请妥善保管。')});
$('export-md').addEventListener('click',()=>{const text=`# 日常有数 · 全部记录\n\n导出日期：${today()}\n\n## 阶段目标\n${db.goal.title||'未设定'}\n${db.goal.detail||''}\n\n## 每日记录\n${allRecordDates().sort().map(d=>recordMd(effectiveRecord(d))).join('\n')||'暂无记录'}\n\n## 周复盘\n${Object.keys(db.reviews).sort().map(d=>`### ${d}\n满意：${db.reviews[d].win}\n调整：${db.reviews[d].adjust}\n行动：${db.reviews[d].action}`).join('\n\n')||'暂无复盘'}\n\n## 职业探索\n${db.explorations.map(x=>`### ${x.name}\n状态：${STATUS[x.status]}\n假设：${x.hypothesis}\n任务：${x.task}\n反馈：${x.feedback}\n下一步：${x.next}`).join('\n\n')||'暂无探索'}\n`;download(text,`日常有数全部记录-${today()}.md`,'text/markdown;charset=utf-8')});
$('import-json').addEventListener('click',()=>$('import-file').click());
$('import-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>15*1024*1024)throw Error('备份文件过大，请选择 15 MB 以内的文件。');const parsed=JSON.parse(await file.text());pendingImport=validate(parsed);if(parsed.fitness)pendingImport.fitness=validateFitnessBackup(parsed.fitness);$('import-summary').textContent=`将导入 ${Object.keys(pendingImport.records).length} 天记录、${Object.keys(pendingImport.reviews).length} 份周复盘、${pendingImport.explorations.length} 个探索，以及阶段目标。${pendingImport.fitness?`另有 ${fitnessBackupDays(pendingImport.fitness)} 天健身记录，将按日期合并。`:""}`;$('import-dialog').showModal()}catch(err){toast(err.message||'导入失败，请检查文件。')}finally{e.target.value=''}});
$('cancel-import').addEventListener('click',()=>{pendingImport=null;$('import-dialog').close()});
$('confirm-import').addEventListener('click',()=>{if(!pendingImport)return;const next=structuredClone(db);Object.assign(next.records,pendingImport.records);Object.assign(next.reviews,pendingImport.reviews);const merged=new Map(next.explorations.map(x=>[x.id,x]));pendingImport.explorations.forEach(x=>merged.set(x.id,x));next.explorations=[...merged.values()];next.goal=pendingImport.goal;try{validate(next)}catch(e){return toast('合并后的数据超过限制，导入已取消。')}const oldFitnessRaw=localStorage.getItem(FITNESS_KEY);if(pendingImport.fitness&&!restoreFitness(pendingImport.fitness))return;if(persist(next)){const frame=$('fitness-frame');if(pendingImport.fitness&&frame.getAttribute('src'))frame.src=frame.getAttribute('src');pendingImport=null;$('import-dialog').close();renderToday();renderWeek();renderExplore();loadGoal();toast('备份已合并导入 ✓')}else if(pendingImport.fitness){try{if(oldFitnessRaw===null)localStorage.removeItem(FITNESS_KEY);else localStorage.setItem(FITNESS_KEY,oldFitnessRaw)}catch(e){toast('日常记录保存失败，健身记录可能已导入，请检查并保留原备份。')}}});
document.body.classList.toggle('dark',db.theme==='dark');renderToday();renderExplore();setPage(location.hash.slice(1)||'today');
if(QA)document.querySelector('.top-right').firstChild.textContent='测试空间 ';
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.getRegistration(new URL('../',location.href).href).then(reg=>{if(reg)return reg.update()}).catch(()=>{});

function syncFitnessTheme(){const frame=$('fitness-frame');if(frame.contentWindow&&location.protocol==='https:')frame.contentWindow.postMessage({type:'journal-theme',dark:document.body.classList.contains('dark')},location.origin)}
$('fitness-frame').addEventListener('load',syncFitnessTheme);$('theme').addEventListener('click',syncFitnessTheme);

// Fitness status edits share the journal record, without copying detailed exercise totals.
const FITNESS_STATUS_FIELDS=['sleep','energy','movement','exercise'];
function notifyFitnessStatus(){const frame=$('fitness-frame');if(frame.contentWindow&&frame.getAttribute('src'))frame.contentWindow.postMessage({type:'journal-records-changed'},location.origin);}
function refreshJournalForStatus(){
 if(storageBroken)throw Error('已有记录读取异常，请先导出备份，暂时不能保存。');
 const raw=localStorage.getItem(KEY);db=raw?validate(JSON.parse(raw)):blankState();
}
function fitnessStatusSnapshot(date){
 const r=db.records[date]||{},h=fitnessDay(date),values={};
 for(const f of FITNESS_STATUS_FIELDS)values[f]=f==='exercise'?(r[f]||''):(f==='movement'&&hasNumber(h.movement)?h.movement:r[f]??null);
 return {date,values,manualMovement:r.movement??null,linkedMovement:hasNumber(h.movement),exerciseDetails:h.exercise||'',workoutDetails:h.workoutDetails||'',saved:!!db.records[date]};
}
function saveFitnessStatus(date,values,base){
 try{
  if(!validDate(date)||date>today())throw Error('请选择有效日期，且不晚于今天。');
  if(!values||!base)throw Error('记录尚未加载，请刷新后再保存。');
  refreshJournalForStatus();
  const current=fitnessStatusSnapshot(date),patch={};
  for(const f of FITNESS_STATUS_FIELDS){
   if(f==='movement'&&current.linkedMovement)continue;
   const v=values[f];
   if(f==='exercise'){if(typeof v!=='string'||v.length>3000)throw Error('运动内容与感受最多填写 3000 字。');}
   else if(v!==null&&(!hasNumber(v)||v<NUM_LIMITS[f][0]||v>NUM_LIMITS[f][1]||(f==='energy'&&!Number.isInteger(v))))throw Error('请检查睡眠、精力和运动时长的范围。');
   if(v!==base[f]){
    if(current.values[f]!==base[f]&&current.values[f]!==v)throw Error('同一天的状态已在其他页面修改。你的填写仍保留，请复制后刷新查看最新记录。');
    patch[f]=v;
   }
  }
  if(!Object.values(values).some(v=>typeof v==='string'?v.trim():hasNumber(v))&&!current.saved)throw Error('先填写至少一项，再保存当天状态。');
  const next=structuredClone(db);next.records[date]={...next.records[date],...patch,date};
  const clean=validate(next);
  if(!persist(clean))throw Error('保存失败，请保留填写内容，检查浏览器存储或先导出备份。');
  renderToday();if(!$('page-week').hidden)renderWeek();
  return {ok:true,snapshot:fitnessStatusSnapshot(date)};
 }catch(err){return {ok:false,error:err.message||'保存失败，填写内容仍保留。'};}
}
window.addEventListener('message',e=>{
 const frame=$('fitness-frame'),m=e.data;
 if(e.origin!==location.origin||e.source!==frame.contentWindow||!m||!['fitness-status-load','fitness-status-save','fitness-records-changed'].includes(m.type))return;
 const reply=data=>e.source.postMessage({...data,requestId:m.requestId},location.origin);
 if(m.type==='fitness-records-changed'){renderToday();if(!$('page-week').hidden)renderWeek();return;}
 if(m.type==='fitness-status-save'){reply({type:'journal-status-saved',date:m.date,...saveFitnessStatus(m.date,m.values,m.base)});return;}
 try{if(!validDate(m.date)||m.date>today())throw Error('请选择有效日期，且不晚于今天。');refreshJournalForStatus();reply({type:'journal-status-loaded',ok:true,snapshot:fitnessStatusSnapshot(m.date)});}catch(err){reply({type:'journal-status-loaded',ok:false,error:err.message||'读取失败，请先备份。'});}
});


window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===$('fitness-frame').contentWindow&&e.data?.type==='journal-open-sync')route('backup');});

// ===== 口述速记（rc-v3）：口述一天 → 解析 → 自动填表。只填空字段，不动已填的 =====
function voiceAIConfig(){try{const s=JSON.parse(localStorage.getItem('fatloss_app_v1')||'{}');const a=s&&s.ai;if(a&&a.key)return{key:a.key,base:(a.base||'https://api.openai.com/v1').replace(/\/+$/,''),model:a.model||'gpt-4o-mini',format:a.format||'responses'};}catch(e){}return null;}
function voiceNum(x){const v=parseFloat(x);return isNaN(v)?null:v;}
function voiceSentences(t){return t.split(/[,，。！？!?;；\n]+/).map(function(s){return s.trim();}).filter(function(s){return s.length>1;});}
function parseVoiceLocal(t){
  const out={};const put=(k,v)=>{if(v!=null)out[k]=v;};
  let m=t.match(/(?:睡了?|睡眠)[^\d]{0,4}(\d+(?:\.\d+)?)(?![\d.])(?![^0-9]{0,2}点)\s*(个\s*半)?\s*(?:小时|钟头)?/);
  if(m){let v=voiceNum(m[1]);if(m[2])v+=0.5;if(v!=null&&v>0&&v<=24)put('sleep',Math.round(v*10)/10);}
  m=t.match(/(?:体重|称(?:了|个)?(?:下|一下)?)[^\d]{0,4}(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤|千克)?/i);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>=30&&v<=300)put('weight',v);}
  m=t.match(/(?:运动|走|跑|练|骑|游|跳绳|锻炼|爬楼|拉伸|健身)[^\d]{0,8}(\d+(?:\.\d+)?)\s*分钟/);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>=0&&v<=1440)put('movement',v);}
  m=t.match(/(\d{2,5})\s*(?:ml|毫升)/i);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>0)put('water',v);}
  m=t.match(/精力[^0-9]{0,4}([1-5])/);
  if(m)put('energy',parseInt(m[1],10));
  else{const eMap=[[/很疲惫|疲惫不堪|累瘫|非常累/,1],[/有些疲惫|有点累|挺累|比较累|累了/,2],[/一般|还行|马马虎虎|还凑合/,3],[/状态不错|感觉不错|不错|挺好|还好|精神好/,4],[/精力充沛|很棒|状态很好|超好|特别有精神/,5]];
    for(const pair of eMap){if(pair[0].test(t)){put('energy',pair[1]);break;}}}
  m=t.match(/(\d{3,5})\s*(?:大卡|千卡|kcal|卡(?!路里))/i);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>0)put('calories',v);}
  m=t.match(/(\d{1,3})\s*(?:克|g)?\s*蛋白/i);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>0)put('protein',v);}
  else{m=t.match(/蛋白(?:质)?[^\d]{0,3}(\d{1,3})\s*(?:克|g)?/i);
    if(m){const v=voiceNum(m[1]);if(v!=null&&v>0)put('protein',v);}}
  m=t.match(/(?:投入|专注|学了|工作了|学习了)\D{0,6}(\d{1,4})\s*分钟/);
  if(m){const v=voiceNum(m[1]);if(v!=null&&v>=0&&v<=1440)put('focus',v);}
  const mealS=[],exS=[],achS=[],blkS=[],nextS=[];
  for(const s of voiceSentences(t)){
    if(/明天|接下来打算|打算去|准备去|要去/.test(s))nextS.push(s);
    else if(/吃了|吃的|早餐|午餐|晚餐|早饭|午饭|晚饭|加餐|宵夜|夜宵/.test(s)){
      if(/大卡|千卡|kcal/i.test(s)&&!/[一-龥]{2,}(?:饭|面|肉|菜|蛋|奶|沙拉|汤|粥|粉|包|饼|鸡|牛|鱼|虾)/.test(s))continue;
      mealS.push(s);
    }
    else if(/跑|走|练|骑|游|跳绳|锻炼|健身|拉伸|俯卧撑|深蹲|平板/.test(s)){
      if(/体重|睡|精力|称|喝了?/.test(s))continue;
      exS.push(s);
    }
    else if(/完成|做完|搞定|交付|写完|提交|复盘|整理/.test(s))achS.push(s);
    else if(/卡在|卡住|困难|问题|阻碍|拖延|没做完|没搞定/.test(s))blkS.push(s);
  }
  if(mealS.length)out.meals=mealS.join('\n');
  if(exS.length)out.exercise=exS.join('；');
  if(achS.length)out.achievement=achS.join('；');
  if(blkS.length)out.blocker=blkS.join('；');
  if(nextS.length)out.next=nextS.join('；');
  return out;
}
function voiceAISys(){return '你是私人记录助手。把用户口述的一天整理成 JSON 对象，字段（全部可选，没提到就输出 null）：sleep=睡眠时长(小时,数字)，weight=体重(kg,数字)，movement=运动时长(分钟,数字)，water=饮水量(ml,数字)，energy=精力(1-5整数)，calories=摄入热量(kcal,数字)，protein=蛋白质(克,数字)，focus=工作学习投入(分钟,数字)，meals=吃了什么(字符串)，exercise=运动明细(字符串)，achievement=今天完成的事(字符串)，blocker=遇到的阻碍(字符串)，next=明天最重要的一件事(字符串)，note=其他想记的事(字符串)。注意："睡到X点半/睡到X点"是入睡或起床时间不是时长，不要猜时长。只输出 JSON 对象，不要解释、不要代码块标记。';}
async function parseVoiceAI(t,cfg){
  let url,body;
  if(cfg.format==='responses'){url=cfg.base+'/responses';body={model:cfg.model,input:[{role:'user',content:[{type:'input_text',text:voiceAISys()+'\n\n用户口述：'+t}]}]};}
  else{url=cfg.base+'/chat/completions';body={model:cfg.model,messages:[{role:'system',content:voiceAISys()},{role:'user',content:t}],temperature:0.1};}
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  const tm=ac?setTimeout(function(){ac.abort();},25000):null;
  try{
    const r=await fetch(url,{method:'POST',headers:{'Authorization':'Bearer '+cfg.key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:ac?ac.signal:undefined});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const j=await r.json();
    const txt=(j.output_text)||(j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content)||(j.output&&j.output[0]&&j.output[0].content&&j.output[0].content[0]&&j.output[0].content[0].text)||'';
    const mm=txt.match(/\{[\s\S]*\}/);
    if(!mm)throw new Error('未返回 JSON');
    const o=JSON.parse(mm[0]);const out={};
    for(const k of Object.keys(NUM_LIMITS).concat(TEXT_FIELDS)){
      const v=o[k];if(v==null||v==='')continue;
      if(Object.prototype.hasOwnProperty.call(NUM_LIMITS,k)){const n=voiceNum(v);if(n!=null)out[k]=n;}
      else out[k]=String(v);
    }
    return out;
  }finally{if(tm)clearTimeout(tm);}
}
async function applyVoice(){
  const ta=$('voice-input'),btn=$('voice-parse'),st=$('voice-status');
  const t=(ta.value||'').trim();
  if(!t)return toast('先说两句或打几个字，再点识别。');
  btn.disabled=true;st.textContent='正在识别…';
  let obj=null,src=null;
  const cfg=voiceAIConfig();
  if(cfg){try{obj=await parseVoiceAI(t,cfg);src='AI';}catch(e){st.textContent='AI 识别失败，改用内置识别…';}}
  if(!obj){obj=parseVoiceLocal(t);src='内置';}
  const form=$('daily-form');const filled=[],skipped=[];
  const more=$('more-fields');
  for(const k of Object.keys(NUM_LIMITS)){
    if(!(k in obj))continue;const v=obj[k];
    const lim=NUM_LIMITS[k];if(v<lim[0]||v>lim[1])continue;
    const el=form.elements[k];if(!el)continue;
    if(String(el.value).trim()!==''){skipped.push(k);continue;}
    el.value=v;filled.push(k);
    if(more&&!more.open&&k!=='sleep'&&k!=='energy'&&k!=='movement'&&k!=='weight')more.open=true;
  }
  for(const k of TEXT_FIELDS){
    if(!(k in obj))continue;const v=String(obj[k]).trim();
    const el=form.elements[k];if(!el||!v)continue;
    if(el.value.trim()!==''){skipped.push(k);continue;}
    el.value=v;filled.push(k);
    if(more&&!more.open)more.open=true;
  }
  const cn={sleep:'睡眠',weight:'体重',movement:'运动',water:'饮水',energy:'精力',calories:'热量',protein:'蛋白',focus:'投入',meals:'饮食',exercise:'运动明细',achievement:'完成的事',blocker:'阻碍',next:'明天一件事',note:'其他'};
  if(filled.length){
    st.textContent='（'+src+'识别）已填：'+filled.map(function(k){return cn[k]||k;}).join('、')+(skipped.length?'；之前填过的没动':'');
    toast('识别到 '+filled.length+' 项，检查一下再保存 ✓');
  }else{
    st.textContent='（'+src+'识别）没认出能填的内容。带数字的说法最稳，例如"睡了7小时、体重79.4、走了30分钟"';
    toast('没识别出可填的内容，试试带数字的说法');
  }
  btn.disabled=false;
}
$('voice-parse').addEventListener('click',function(){applyVoice().catch(function(e){const b=$('voice-parse'),s=$('voice-status');if(b)b.disabled=false;if(s)s.textContent='识别出错：'+(e&&e.message||e);toast('识别出错，请重试');});});
