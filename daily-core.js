/* Daily check-ins are independent of workout completion. A change to one
   field or drink must not discard another device's entries for that date. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./progress-core.js'));
  else root.DailyCoach = factory(root.FitnessProgress);
})(globalThis, function(P) {
  'use strict';
  const shifts = {work:'上班', off:'调休 / 休息', duty:'值班', late:'加班'};
  const drinks = {strong:'瑞幸加浓美式', regular:'瑞幸标准美式', other:'其他饮品'};
  const estimates = {strong:198.9, regular:164.3};
  const isDrink = key => /^cup_[a-z0-9-]{1,64}$/.test(key);
  const valid = {
    shift: v => typeof v === 'string' && Object.hasOwn(shifts,v),
    quality: v => ['poor','fair','good'].includes(v),
    energy: v => [1,2,3,4,5].includes(v),
    minutes: v => [0,20,30,45,60].includes(v),
    sleep: v => Number.isFinite(v) && v >= 0 && v <= 24,
    snore: v => ['none','light','loud','pause'].includes(v),
    choice: v => ['rest','later'].includes(v)
  };
  function cleanValue(k,v) {
    if (v === null) return null; // Clearing a field also has a timestamp.
    if (Object.hasOwn(valid,k)) return valid[k](v) ? v : undefined;
    if (isDrink(k) && v && typeof v.type === 'string' && Object.hasOwn(drinks,v.type)
      && typeof v.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time)
      && Number.isFinite(v.mg) && v.mg >= 0 && v.mg <= 2000)
      return {type:v.type, time:v.time, mg:v.mg};
  }
  function merge(...sources) {
    const out = {};
    for (const src of sources) {
      for (const [d,fields] of Object.entries(src || {})) {
        if (!Number.isFinite(P.day(d)) || !fields || typeof fields !== 'object') continue;
        for (const [k,item] of Object.entries(fields)) {
          if (!item || !Number.isSafeInteger(item.t) || item.t < 0) continue;
          const v = cleanValue(k,item.v);
          if (v === undefined) continue;
          const row = out[d] ||= {}, old = row[k];
          if (!old || item.t > old.t || (item.t === old.t && JSON.stringify(v) > JSON.stringify(old.v)))
            row[k] = {v,t:item.t};
        }
      }
    }
    return out;
  }
  function read(fields,journal) {
    const data = {cups:[]};
    for (const [key,item] of Object.entries(fields || {})) {
      if (item.v === null) continue;
      if (isDrink(key)) data.cups.push({id:key,...item.v});
      else data[key] = item.v;
    }
    for (const k of ['sleep','energy']) {
      if (data[k] == null && valid[k](journal?.[k])) data[k] = journal[k];
    }
    data.cups.sort((a,b) => a.time.localeCompare(b.time));
    data.total = Math.round(10*data.cups.reduce((n,c) => n+c.mg,0))/10;
    return data;
  }
  function suggest(state,date,r) {
    const recent = P.sessions(state.workouts,date).at(-1);
    const gap = recent ? P.day(date)-P.day(recent.date) : null;
    const count = P.weeklySessions(state.workouts,date).length;
    const kind = P.nextKind(state.workouts,date);
    function plan(type,title,why,mode) {return {type,title,why,mode,kind,count,gap};}
    if (gap === 0) return plan('done','今天已完成 '+recent.kind,'下次接着练 '+kind+'，今天好好恢复。');
    if (r.choice) return plan('hold',r.choice==='rest'?'今天休息':'今天先推迟','下次仍练 '+kind+'，不需要补练。');
    if (gap === 1) return plan('rest','今天留给恢复','昨天刚练完，隔一天再安排全身训练。');
    if (count >= 2) return plan('rest','本周两练已达标','今天可以散步或休息，下次接着练 '+kind+'。');
    if (r.energy === 1 || r.quality === 'poor' || r.minutes === 0 || r.sleep === 0)
      return plan('rest','今天休息',r.minutes===0?'今天没空，下次接着练 '+kind+'。':'优先休息，精神恢复后再练。');
    if (!r.shift || !r.energy || !r.quality || r.minutes == null)
      return plan('ask','今天适合怎么练？','选好排班、睡眠、精力和时间，查看今天的安排。');
    const tight = ['late','duty'].includes(r.shift);
    const quick = r.minutes===20 || r.energy===2 || r.shift==='late';
    const full = !tight && r.minutes>=45 && r.energy>=4 && r.quality==='good';
    const mode = quick?'short':full?'full':'busy';
    const reason = quick ? '先热身，每个动作做一组。仍觉得累就停下。' :
      full ? '精力和时间都够，按自己的节奏完成。' : '每个动作两组，给休息和热身留出时间。';
    return plan('train',({short:'短练',full:'完整训练',busy:'精简训练'})[mode]+' '+kind,
      shifts[r.shift]+' · 约 '+({short:20,full:45,busy:30})[mode]+' 分钟。'+reason,mode);
  }
  return {merge,read,suggest,shifts,drinks,estimates};
});
