/* Shared by the standalone assistant and the journal's fitness page. */
var DailyUI = (function(C,P) {
  'use strict';
  const el = id => document.getElementById(id);
  const numeric = ['sleep','energy','minutes'];
  const quality = {poor:'差',fair:'一般',good:'好'};
  const snore = {none:'没打鼾',light:'轻微',loud:'很响',pause:'憋气 / 呼吸停顿'};
  const energy = {1:'很累',2:'偏累',3:'一般',4:'不错',5:'充沛'};
  const times = {0:'没空',20:'20',30:'30',45:'45',60:'60+'};
  const modeName = {short:'短练',busy:'精简训练',full:'完整训练'};
  let currentDate, previousWeek = false, card;
  function journal() {
    try { return JSON.parse(localStorage.getItem('daily-compass-v1'+(LS_KEY.endsWith('-qa')?'-qa':''))||'{}').records || {}; }
    catch (_) { return {}; }
  }
  function values(d=todayStr(),records=journal()) { return C.read(state.daily?.[d],records[d]); }
  function options(map) {
    return Object.entries(map).map(([key,title])=>'<option value="'+key+'">'+title+'</option>').join('');
  }
  function choices(key,label,map) {
    return '<fieldset><legend>'+label+'</legend><div class="dc-options">'+Object.entries(map).map(([v,title])=>
      '<button type="button" data-field="'+key+'" data-value="'+v+'" aria-pressed="false">'+title+'</button>').join('')+'</div></fieldset>';
  }
  const link = (url,title) => '<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+title+' ↗</a>';
  const setup = '<div class="dc-top"><span id="dc-date"></span><button data-do="report">每周复盘 ↗</button></div>'+
    '<div id="dc-plan" aria-live="polite"></div>'+
    '<details id="dc-form"><summary>今日状态 <span id="dc-saved"></span></summary>'+
    choices('shift','今天的排班',C.shifts)+choices('quality','昨晚睡得怎么样',quality)+
    choices('energy','现在的精力',energy)+choices('minutes','能练多久 · 分钟',times)+
    '<div class="dc-grid"><label>睡眠小时数（选填）<input id="dc-sleep" type="number" min="0" max="24" step="0.1" inputmode="decimal" placeholder="例如 7.5"></label>'+
    '<label>昨晚打鼾<select id="dc-snore"><option value="">不清楚</option>'+options(snore)+'</select></label></div>'+
    '<p id="dc-journal"></p><p id="dc-warning"></p><button class="dc-wide" data-do="close">收起状态，查看建议 ↑</button></details>'+
    '<details id="dc-coffee"><summary>咖啡因 <span id="dc-amount"></span></summary><div id="dc-cups"></div>'+
    '<form id="dc-log"><label>饮品<select id="dc-drink">'+options(C.drinks)+'</select></label>'+
    '<div class="dc-grid"><label>饮用时间<input id="dc-time" type="time" required></label>'+
    '<label>咖啡因 · mg<input type="number" inputmode="decimal" required min="0" max="2000" step="0.1" id="dc-mg" placeholder="按标签填写"></label></div>'+
    '<button class="dc-main dc-wide">记下这杯</button></form>'+
    '<p>预估按大杯冰美式、埃塞金烘、默认浓度、不加糖奶。其他规格请改数值。这里只统计咖啡因，饮食请另记。'+
    link('https://www.lkcoffee.com/faq/health-diet/extra-strong-americano-caffeine','瑞幸规格')+'</p>'+
    '<p>睡眠容易受影响时，可以试着把第二杯提前或减量。'+link('https://www.fda.gov/consumers/consumer-updates/spilling-beans-how-much-caffeine-too-much','FDA 参考')+'</p></details>'+
    '<div id="dc-feedback" role="status"></div>';
  function draw(r,plan) {
    const draft = state.workouts[currentDate];
    const resume = draft && !draft.deleted && !draft.completed && Array.isArray(draft.sets);
    const active = plan.type==='train', done = plan.type==='done';
    const bars = [0,1].map(i=>'<i class="'+(i<plan.count?'filled':'')+'"></i>').join('');
    const last = plan.gap===null?'暂无完成记录':plan.gap===0?'今天已练':'距上次 '+plan.gap+' 天';
    const nutrition = calc(state.profile);
    let action = '';
    if (done) action = '<button data-do="training">查看本次训练</button>';
    else if (plan.type==='hold') action = '<button data-do="undo">重新安排今天</button>';
    else if (active) {
      const title = resume?'继续 '+draft.kind+' · '+(modeName[draft.mode]||'训练草稿'):'开始训练 '+plan.kind;
      action = '<button class="dc-main" data-do="training">'+esc(title)+'</button><button data-do="later">推迟</button><button data-do="rest">休息</button>';
    } else if (plan.type==='ask') {
      action = '<button data-do="rest">今天休息</button>';
    }
    el('dc-plan').innerHTML='<div class="dc-line"><span>本周两练</span>'+bars+'<b>'+plan.count+' / 2</b><span>'+last+'</span></div>'+
      '<h2>'+plan.title+'</h2><p>'+plan.why+'</p>'+
      (active && resume && draft.mode!==plan.mode?'<p>今天已有草稿，继续时保留原组数，可在训练页切换。</p>':'')+
      '<div class="dc-actions">'+action+'<button data-do="diet">看菜单</button></div>'+
      '<p class="dc-nutrition">'+(nutrition.adj.type==='diet'?'计划参考':'公式估算')+' · '+nutrition.intake+' 千卡 · 蛋白质 '+nutrition.protein+' g</p>';
    el('dc-amount').textContent=r.cups.length?'约 '+r.total+' mg · '+r.cups.length+' 杯':'记一杯 ＋';
    el('dc-cups').innerHTML=r.cups.map(c=>'<div class="dc-line"><span>'+c.time+' '+C.drinks[c.type]+'</span><b>'+c.mg+' mg</b><button data-remove="'+c.id+'" aria-label="移除 '+c.time+' 的饮品">移除</button></div>').join('')+
      (r.total>=400?'<p>已记录约 400 mg 或以上。个体耐受有差异，今天建议选无咖啡因饮品。</p>':'');
    el('dc-warning').innerHTML=['pause','loud'].includes(r.snore)?
      '如果出现呼吸停顿、憋醒，或经常大声打鼾并且白天明显困倦，建议尽快就医评估睡眠。'+link('https://www.nhs.uk/conditions/sleep-apnoea/','了解症状'):'';
  }
  function now() { const t=new Date();return pad(t.getHours())+':'+pad(t.getMinutes()); }
  function refresh() {
    if (!card) return;
    const date=todayStr(), changed=date!==currentDate;
    currentDate=date;
    const r=values(), plan=C.suggest(state,date,r);
    if (changed) {
      previousWeek=false;
      el('dc-date').textContent='今日安排  /  '+date.slice(5).replace('-','月')+'日';
      el('dc-form').open=plan.type==='ask';
      el('dc-coffee').open=false;
      el('dc-log').reset();
      el('dc-mg').value=C.estimates.strong;
      el('dc-time').value=now();
      el('dc-feedback').textContent='';
    }
    card.querySelectorAll('[data-field]').forEach(b=>b.setAttribute('aria-pressed',String(String(r[b.dataset.field])===b.dataset.value)));
    el('dc-sleep').value=r.sleep??'';
    el('dc-snore').value=r.snore??'';
    el('dc-saved').textContent=[C.shifts[r.shift],quality[r.quality]?'睡眠'+quality[r.quality]:'',energy[r.energy],r.minutes? r.minutes+' 分钟':times[r.minutes]].filter(Boolean).join(' · ')||'点选自动保存';
    const linked=['sleep','energy'].filter(k=>state.daily[date]?.[k]?.v==null && r[k]!=null);
    el('dc-journal').textContent=linked.length?'已带入日常记录的'+linked.map(k=>k==='sleep'?'睡眠时长':'精力').join('和')+'。在这里调整仅用于健身建议。':'';
    draw(r,plan);
    if (el('tab-report').classList.contains('on')) report();
  }
  function update(k,v) {
    const date=todayStr();
    if (currentDate!==date) { refresh();showToast('已跨天，请按今天的状态重新选择');return false; }
    const old=state.daily[date], t=Math.max(Date.now(),(old?.[k]?.t||0)+1);
    const next=C.merge({[date]:old},{[date]:{[k]:{v,t}}})[date];
    if (!next?.[k] || next[k].t!==t) { showToast('请检查填写内容');refresh();return false; }
    state.daily[date]=next;
    const saved=save()!==false;
    if (!saved) { if (old) state.daily[date]=old;else delete state.daily[date]; }
    refresh();
    el('dc-feedback').textContent=saved?'':'本次修改未保存，请检查设备存储。';
    return saved;
  }
  function report() {
    const box=el('dc-review');
    if (!box) return;
    const date=todayStr(), weekday=(new Date(P.day(date)*86400000).getUTCDay()+6)%7;
    const start=P.shift(date,-weekday-(previousWeek?7:0)), end=previousWeek?P.shift(start,6):date;
    const records=journal(), sessions=P.weeklySessions(state.workouts,end);
    const days=Array.from({length:P.day(end)-P.day(start)+1},(_,i)=>{
      const d=P.shift(start,i);
      return {...values(d,records),date:d,kind:sessions.find(w=>w.date===d)?.kind};
    });
    const trend=P.trend(state.body,end);
    const tired=days.filter(x=>x.energy<=2 || x.quality==='poor').length;
    const sleep=days.filter(x=>x.sleep!=null), coffee=days.filter(x=>x.cups.length);
    const avg=(arr,key)=>arr.length?(arr.reduce((n,r)=>n+r[key],0)/arr.length).toFixed(1):'—';
    const next=tired>=2?'多天精力偏低或睡眠差，优先留出恢复时间，状态好时再短练。':
      sessions.length>=2?'继续保持两练，优先用调休日练完整一轮，另一次随排班调整。':
      '先给调休日留一次训练，再挑一个不相邻的日子短练，不补上周的次数。';
    const work=days.filter(x=>x.shift && x.shift!=='off' && x.energy), off=days.filter(x=>x.shift==='off' && x.energy);
    box.innerHTML='<div class="dc-top"><b>排班与恢复</b><div>'+['本周','上周'].map((v,i)=>'<button data-week="'+i+'" aria-pressed="'+(i===Number(previousWeek))+'">'+v+'</button>').join('')+'</div></div>'+
      '<p>'+start+' 至 '+end+' · 完成 '+sessions.length+' / 2 次</p>'+
      '<div class="dc-grid"><div>平均睡眠 <b>'+avg(sleep,'sleep')+' h</b><p>已记录 '+sleep.length+' 晚</p></div>'+
      '<div>咖啡因 <b>'+avg(coffee,'total')+' mg</b><p>'+(coffee.length?'按 '+coffee.length+' 个记录日平均':'暂未记录')+'</p></div></div>'+
      '<p>精力均分（满分 5） · 工作 '+avg(work,'energy')+'（'+work.length+' 天） · 休息 '+avg(off,'energy')+'（'+off.length+' 天）</p>'+
      '<details><summary>每日明细 · 睡眠与饮品</summary>'+days.slice().reverse().map(r=>{
        const labels=[C.shifts[r.shift],r.kind?'完成 '+r.kind:'',r.choice&&!r.kind?(r.choice==='rest'?'休息':'推迟'):'',r.sleep!=null?r.sleep+' h':'',r.quality?'睡眠'+quality[r.quality]:'',r.snore?'打鼾 '+snore[r.snore]:'',r.energy?'精力 '+r.energy+'/5':''].filter(Boolean);
        return '<p><b>'+r.date.slice(5)+'</b>　'+(labels.join(' · ')||(!r.cups.length?'未记录':''))+r.cups.map(c=>'<br>'+c.time+' '+C.drinks[c.type]+' '+c.mg+' mg').join('')+'</p>';
      }).join('')+'</details>'+
      '<h4>截至所选日期的趋势</h4><p>近 7 天均重 '+(trend.weeks[0].mean?.toFixed(1)??'—')+' kg · 腰围变化 '+(trend.waistDelta==null?'待补录':(trend.waistDelta>0?'+':'')+trend.waistDelta.toFixed(1)+' cm')+'</p>'+
      '<p>'+esc(P.advice(trend))+'</p><div class="dc-next"><b>'+(previousWeek?'本周建议':'下周建议')+'</b><p>'+next+'</p></div>';
  }
  function reveal(node) {
    const fold=node.closest('details');
    if (fold) fold.open=true;
    if (node.scrollIntoView) node.scrollIntoView({block:'start'});
  }
  function handle(e) {
    const b=e.target.closest('button');
    if (!b || b.form) return;
    if (currentDate!==todayStr()) { refresh();showToast('日期已更新，请重新选择');return; }
    const {field,value,remove,do:action}=b.dataset;
    if (field) {
      const selected=b.getAttribute('aria-pressed')==='true';
      update(field,selected?null:numeric.includes(field)?Number(value):value);
    } else if (remove) {
      if (confirm('移除这杯饮品的咖啡因记录？')) update(remove,null);
    } else if (action==='close') {
      el('dc-form').open=false; reveal(card);
    } else if (action==='report') {
      previousWeek=false;switchTab('report');report();
    } else if (action==='diet') {
      if (el('tab-training')) switchTab('log');
      reveal(el('weekly-diet'));
    } else if (action==='training') {
      const plan=C.suggest(state,currentDate,values());
      if (!['train','done'].includes(plan.type)) return refresh();
      if (!FitnessProgressUI.begin(plan.mode)) return;
      if (el('tab-training')) switchTab('training');
      reveal(el('training'));
    } else if (['later','rest','undo'].includes(action)) {
      if (update('choice',action==='undo'?null:action)) el('dc-form').open=action==='undo';
    }
  }
  function init() {
    card=document.createElement('article');
    card.id='daily-coach';card.className='card dc';card.innerHTML=setup;
    const anchor=el('target-card').closest('.td-col') || el('tab-today');
    anchor.prepend(card);
    card.addEventListener('click',handle);
    el('dc-sleep').onchange=function(){
      if (!this.checkValidity()) { this.reportValidity();showToast('睡眠时长请填 0 到 24 小时，最多一位小数');this.value=values().sleep??'';return; }
      update('sleep',this.value===''?null:this.valueAsNumber);
    };
    el('dc-snore').onchange=function(){update('snore',this.value||null);};
    el('dc-drink').onchange=function(){el('dc-mg').value=C.estimates[this.value]??'';};
    el('dc-coffee').ontoggle=function(){if(this.open) el('dc-time').value=now();};
    el('dc-log').onsubmit=function(e) {
      e.preventDefault();
      const type=el('dc-drink').value, time=el('dc-time').value, mg=el('dc-mg').valueAsNumber;
      if (values().cups.some(c=>c.time===time&&c.type===type&&c.mg===mg) && !confirm('已记过相同时间和剂量，确定再记一杯？')) return;
      if (update('cup_'+crypto.randomUUID(),{type,time,mg})) {showToast('已记录咖啡因');el('dc-time').value=now();}
    };
    el('dc-review').onclick=e=>{
      const b=e.target.closest('[data-week]');
      if (b) {previousWeek=b.dataset.week==='1';report();}
    };
    function rollover() {
      if (!document.hidden && currentDate!==todayStr()) {
        renderToday();renderTraining();refresh();
      }
    }
    document.addEventListener('visibilitychange',rollover);
    setInterval(rollover,30000);
    window.addEventListener('storage',e=>{
      if(e.key==='daily-compass-v1'+(LS_KEY.endsWith('-qa')?'-qa':'')) refresh();
    });
    window.addEventListener('message',e=>{
      if(e.source===parent && e.origin===location.origin && ['journal-records-changed','journal-status-saved'].includes(e.data?.type)) refresh();
    });
    refresh();
  }
  function remind() {
    if (state.settings.trainingMode!=='flex') return true;
    return C.suggest(state,todayStr(),values()).type==='train';
  }
  return {init,refresh,report,remind};
})(DailyCoach,FitnessProgress);
