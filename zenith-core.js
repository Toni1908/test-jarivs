/* Zenith Core — shared data/action layer for Cache + Counters */
(function (global) {
  'use strict';
  const KEYS = {
    cacheEntries: 'cache_entries',
    cacheAccounts: 'cache_accounts',
    settings: 'hub_settings',
    streak: 'hub_streak_days',
    counters: 'hub_counters'
  };
  const listeners = {};
  const palette = ['#4fb2e2','#e2a34f','#9b7fe0','#4fd6b0','#e2574f','#7fe04f','#e04f9b','#6f8fe0'];
  const defaults = () => [
    {id:'acc1',name:'Account 1',color:palette[0]},
    {id:'acc2',name:'Account 2',color:palette[1]},
    {id:'acc3',name:'Account 3',color:palette[2]}
  ];
  const read = (key, fallback) => { try { const v=localStorage.getItem(key); return v===null?fallback:JSON.parse(v); } catch(e){ return fallback; } };
  const write = (key, value) => { localStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new CustomEvent('zenith:data', {detail:{key,value}})); return value; };
  const id = p => (p||'') + Date.now().toString(36) + Math.random().toString(36).slice(2,7);
  const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const emit = (event,payload) => (listeners[event]||[]).forEach(fn => { try { fn(payload); } catch(e){ console.error(e); } });
  const on = (event,fn) => { (listeners[event] ||= []).push(fn); return () => { listeners[event]=listeners[event].filter(x=>x!==fn); }; };
  const recordActivity = () => { const days=read(KEYS.streak,[]); if(days[days.length-1]!==today()){days.push(today());write(KEYS.streak,days);} };

  const Cache = {
    getEntries: () => read(KEYS.cacheEntries, []),
    getAccounts: () => read(KEYS.cacheAccounts, []),
    ensureAccounts() { let a=this.getAccounts(); if(!a.length){a=defaults();write(KEYS.cacheAccounts,a);} return a; },
    getSettings: () => read(KEYS.settings,null),
    getAccount(id) { return this.getAccounts().find(a=>a.id===id)||null; },
    getOverallBalance() { return this.getEntries().reduce((s,e)=>s+(e.type==='credit'?Number(e.amount):-Number(e.amount)),0); },
    getAccountBalance(accountId) { return this.getEntries().filter(e=>e.account===accountId).reduce((s,e)=>s+(e.type==='credit'?Number(e.amount):-Number(e.amount)),0); },
    getEntriesForDate(date) { return this.getEntries().filter(e=>e.date===date); },
    getRecentEntries(limit=10) { return this.getEntries().slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'') || String(b.id).localeCompare(String(a.id))).slice(0,limit); },
    getEntriesForMonth(year,month) { const k=`${year}-${String(month).padStart(2,'0')}`; return this.getEntries().filter(e=>(e.date||'').slice(0,7)===k); },
    addEntry({amount,type,category='Other expenses',reason='',account,date=today()}) {
      amount=Math.round(Number(amount)*100)/100;
      if(!Number.isFinite(amount)||amount<=0) throw Error('Amount must be greater than zero.');
      if(!['credit','debit'].includes(type)) throw Error('Transaction type must be credit or debit.');
      this.ensureAccounts(); if(!this.getAccount(account)) throw Error('Account not found.');
      const entry={id:id(),amount,reason:String(reason).trim(),type,date,category,account};
      const entries=this.getEntries(); entries.push(entry); write(KEYS.cacheEntries,entries); recordActivity(); emit('cache:changed',{action:'add',entry,entries}); return entry;
    },
    updateEntry(entryId,changes) { const entries=this.getEntries(); const e=entries.find(x=>x.id===entryId); if(!e)return null; Object.assign(e,changes); if(changes.amount!==undefined){e.amount=Math.round(Number(e.amount)*100)/100;if(!Number.isFinite(e.amount)||e.amount<=0)throw Error('Invalid amount.');} write(KEYS.cacheEntries,entries); emit('cache:changed',{action:'update',entry:e,entries}); return e; },
    deleteEntry(entryId) { const entries=this.getEntries(); const e=entries.find(x=>x.id===entryId); if(!e)return false; const next=entries.filter(x=>x.id!==entryId); write(KEYS.cacheEntries,next); emit('cache:changed',{action:'delete',entry:e,entries:next}); return true; },
    addAccount(name,color) { name=String(name).trim(); if(!name)throw Error('Account name is required.'); const accounts=this.ensureAccounts(); const a={id:id('acc_'),name,color:(color||palette[accounts.length%palette.length])}; accounts.push(a); write(KEYS.cacheAccounts,accounts); emit('cache:accounts:changed',{action:'add',account:a,accounts}); return a; },
    renameAccount(accountId,name) { name=String(name).trim(); if(!name)throw Error('Account name is required.'); const accounts=this.getAccounts(); const a=accounts.find(x=>x.id===accountId); if(!a)return null; a.name=name; write(KEYS.cacheAccounts,accounts); emit('cache:accounts:changed',{action:'rename',account:a,accounts}); return a; },
    deleteAccount(accountId) { const accounts=this.getAccounts(); if(accounts.length<=1)throw Error('At least one account must remain.'); const a=accounts.find(x=>x.id===accountId); if(!a)return false; const next=accounts.filter(x=>x.id!==accountId); const entries=this.getEntries().filter(e=>e.account!==accountId); write(KEYS.cacheAccounts,next); write(KEYS.cacheEntries,entries); emit('cache:accounts:changed',{action:'delete',account:a,accounts:next}); emit('cache:changed',{action:'account-delete',entries}); return true; },
    getMonthSummary(year,month,accountId='all') { const entries=this.getEntriesForMonth(year,month).filter(e=>accountId==='all'||e.account===accountId); let credit=0,debit=0; entries.forEach(e=>e.type==='credit'?credit+=Number(e.amount):debit+=Number(e.amount)); const opening=this.getOpeningBalance(year,month,accountId); return {opening,credit,debit,closing:opening+credit-debit,entries}; },
    getOpeningBalance(year,month,accountId='all') { const cutoff=`${year}-${String(month).padStart(2,'0')}`; return this.getEntries().filter(e=>(accountId==='all'||e.account===accountId)&&(e.date||'').slice(0,7)<cutoff).reduce((s,e)=>s+(e.type==='credit'?Number(e.amount):-Number(e.amount)),0); },
    getActivityDays: () => read(KEYS.streak,[])
  };

  const Counters = {
    getAll: () => read(KEYS.counters,[]),
    getById(id) { return this.getAll().find(c=>c.id===id)||null; },
    findByName(name) { const q=String(name).trim().toLowerCase(); if(!q)return null; const all=this.getAll(); return all.find(c=>c.name.toLowerCase()===q)||all.find(c=>c.name.toLowerCase().includes(q))||null; },
    add({name,start=0,target=null}) { name=String(name).trim();if(!name)throw Error('Counter name is required.'); start=Math.max(0,parseInt(start,10)||0); target=(target===''||target==null)?null:Math.max(1,parseInt(target,10)||1); const all=this.getAll(); const c={id:id('c_'),name,count:start,target};all.push(c);write(KEYS.counters,all);emit('counters:changed',{action:'add',counter:c,counters:all});return c; },
    increment(counterId,delta=1) { delta=Number(delta);if(!Number.isFinite(delta))throw Error('Invalid counter change.');const all=this.getAll();const c=all.find(x=>x.id===counterId);if(!c)return null;const wasDone=!!(c.target&&c.count>=c.target);c.count=Math.max(0,c.count+delta);write(KEYS.counters,all);const nowDone=!!(c.target&&c.count>=c.target);emit('counters:changed',{action:'increment',counter:c,delta,wasDone,nowDone,counters:all});return c; },
    setCount(counterId,count) { count=Number(count);if(!Number.isFinite(count))throw Error('Invalid counter value.');const all=this.getAll();const c=all.find(x=>x.id===counterId);if(!c)return null;const old=c.count;c.count=Math.max(0,count);write(KEYS.counters,all);emit('counters:changed',{action:'set',counter:c,oldCount:old,counters:all});return c; },
    update(counterId,changes={}) { const all=this.getAll();const c=all.find(x=>x.id===counterId);if(!c)return null;if(changes.name!==undefined){const n=String(changes.name).trim();if(!n)throw Error('Counter name cannot be empty.');c.name=n;}if(changes.count!==undefined)c.count=Math.max(0,Number(changes.count));if(changes.target!==undefined)c.target=(changes.target===''||changes.target==null)?null:Math.max(1,parseInt(changes.target,10)||1);write(KEYS.counters,all);emit('counters:changed',{action:'update',counter:c,counters:all});return c; },
    delete(counterId) { const all=this.getAll();const c=all.find(x=>x.id===counterId);if(!c)return false;const next=all.filter(x=>x.id!==counterId);write(KEYS.counters,next);emit('counters:changed',{action:'delete',counter:c,counters:next});return true; },
    getProgress(counterId) { const c=this.getById(counterId);if(!c)return null;return {count:c.count,target:c.target,percentage:c.target?Math.min(100,c.count/c.target*100):null,completed:!!(c.target&&c.count>=c.target)}; }
  };

  global.ZenithCore={version:'1.0.0',storage:KEYS,today,on,emit,cache:Cache,counters:Counters};
  window.addEventListener('storage',e=>{ if(Object.values(KEYS).includes(e.key)) { const payload={key:e.key,value:read(e.key,null),external:true}; window.dispatchEvent(new CustomEvent('zenith:data',{detail:payload})); } });
})(window);
