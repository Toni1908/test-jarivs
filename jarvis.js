/* JARVIS — local-first command assistant for Zenith */
(function(){
  'use strict';
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const state={listening:false,speaking:false,pendingAccount:null};
  const $=id=>document.getElementById(id);
  const money=n=>{const s=n<0?'−':'';return s+'₹'+Math.abs(Math.round(n*100)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});};
  const sayText=t=>{ $('jarvisReply').textContent=t; };
  const speak=t=>{sayText(t);if(!('speechSynthesis'in window))return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.rate=.95;u.pitch=.95;u.onstart=()=>{$('jarvisState').textContent='Speaking';state.speaking=true;};u.onend=()=>{$('jarvisState').textContent='Ready';state.speaking=false;};window.speechSynthesis.speak(u);};
  function findAccount(text){const accounts=ZenithCore.cache.ensureAccounts();const q=text.toLowerCase();return accounts.find(a=>q.includes(a.name.toLowerCase()))||accounts.find(a=>new RegExp('\\b'+a.id+'\\b','i').test(q));}
  function parseAmount(text){const m=text.replace(/,/g,'').match(/(?:₹|rs\.?|rupees?\s*)?([0-9]+(?:\.[0-9]+)?)/i);return m?Number(m[1]):null;}
  function process(text){
    const raw=text.trim(), q=raw.toLowerCase(); if(!raw)return;
    $('jarvisTranscript').textContent=raw; $('jarvisState').textContent='Processing';
    try{
      if(/\b(balance|how much.*(money|cash)|money.*have)\b/.test(q)){return speak(`Your current overall balance is ${money(ZenithCore.cache.getOverallBalance())}.`);}
      if(/\b(recent|latest).*(transaction|expense|entries)/.test(q)){const es=ZenithCore.cache.getRecentEntries(5);if(!es.length)return speak('There are no transactions yet.');return speak(es.map(e=>`${e.type==='credit'?'Credit':'Expense'} ${money(e.amount)} for ${e.reason||e.category}`).join('. ')+'.');}
      if(/\b(list|show).*(counter|counters)/.test(q)||q==='counters'){const cs=ZenithCore.counters.getAll();if(!cs.length)return speak('You have no counters yet.');return speak(cs.map(c=>`${c.name}: ${c.count}${c.target?' of '+c.target:''}`).join('. ')+'.');}
      const inc=q.match(/(?:increment|increase|add|plus|count)\s+(?:the\s+)?(.+?)(?:\s+by\s+(\d+))?$/i);
      if(inc){const c=ZenithCore.counters.findByName(inc[1].replace(/\b(counter|counter by)\b/g,'').trim());if(!c)return speak(`I couldn't find a counter named ${inc[1].trim()}.`);const n=Number(inc[2]||1);const out=ZenithCore.counters.increment(c.id,n);return speak(`${out.name} is now ${out.count}${out.target?' of '+out.target:''}.`);}
      const dec=q.match(/(?:decrement|decrease|subtract|remove|undo)\s+(?:the\s+)?(.+?)(?:\s+by\s+(\d+))?$/i);
      if(dec){const c=ZenithCore.counters.findByName(dec[1].trim());if(!c)return speak(`I couldn't find a counter named ${dec[1].trim()}.`);const n=Number(dec[2]||1);const out=ZenithCore.counters.increment(c.id,-n);return speak(`${out.name} is now ${out.count}${out.target?' of '+out.target:''}.`);}
      if(/\b(counter|counters)\b/.test(q)&&/\b(add|create|new)\b/.test(q)){const name=raw.replace(/.*?\b(?:counter|counters)\b\s*(?:called|named)?\s*/i,'').trim();if(!name)return speak('Tell me the counter name.');const c=ZenithCore.counters.add({name});return speak(`Counter ${c.name} created.`);}
      const expense=/\b(spent|spend|paid|expense|bought|purchase)\b/.test(q), income=/\b(received|earned|salary|income|got paid|credit)\b/.test(q);
      if(expense||income){const amount=parseAmount(raw);if(!amount)return speak('Tell me the amount, for example: I spent 350 on petrol.');const account=findAccount(q);if(!account){state.pendingAccount={text:raw,amount,type:income?'credit':'debit'};return speak(`Which account should I use? ${ZenithCore.cache.ensureAccounts().map(a=>a.name).join(', ')}.`);}const categories=ZenithCore.cache.getSettings()?.categories||[];let category='Other expenses';const hits=categories.map(c=>typeof c==='string'?c:c.name).filter(Boolean);const hit=hits.find(c=>q.includes(c.toLowerCase()));if(hit)category=hit;else if(/petrol|fuel|diesel/.test(q))category=hits.find(c=>/fuel/i.test(c))||'Fuel';else if(/food|lunch|dinner|breakfast/.test(q))category=hits.find(c=>/food/i.test(c))||'Food';else if(income&&/salary/.test(q))category=hits.find(c=>/salary/i.test(c))||'Salary';const reason=raw.replace(/^(jarvis[,.]?\s*)?/i,'').trim();const e=ZenithCore.cache.addEntry({amount,type:income?'credit':'debit',category,reason,account:account.id});return speak(`${income?'Income':'Expense'} of ${money(e.amount)} logged to ${account.name}.`);}
      if(state.pendingAccount){const account=findAccount(q);if(account){const p=state.pendingAccount;state.pendingAccount=null;const e=ZenithCore.cache.addEntry({amount:p.amount,type:p.type,category:'Other expenses',reason:p.text,account:account.id});return speak(`${p.type==='credit'?'Income':'Expense'} of ${money(e.amount)} logged to ${account.name}.`);}}
      return speak(`I heard: ${raw}. I can currently handle balances, transactions, counters, and Cache entries.`);
    }catch(e){return speak(e.message||'Something went wrong.');}
  }
  function startVoice(){if(!SpeechRecognition)return speak('Voice input is not supported by this browser. You can still type commands.');if(state.listening)return;const r=new SpeechRecognition();r.lang=navigator.language||'en-IN';r.interimResults=false;r.maxAlternatives=1;r.onstart=()=>{state.listening=true;$('jarvisState').textContent='Listening';$('jarvisMic').classList.add('listening');};r.onresult=e=>process(e.results[0][0].transcript);r.onerror=e=>{state.listening=false;$('jarvisMic').classList.remove('listening');$('jarvisState').textContent='Ready';speak(e.error==='not-allowed'?'Microphone permission was denied.':`Voice input error: ${e.error}.`);};r.onend=()=>{state.listening=false;$('jarvisMic').classList.remove('listening');if(!state.speaking)$('jarvisState').textContent='Ready';};r.start();}
  function refresh(){if(typeof renderStreak==='function')renderStreak();if(typeof renderCacheSnippet==='function')renderCacheSnippet();if(typeof renderCountersSnippet==='function')renderCountersSnippet();}
  document.addEventListener('DOMContentLoaded',()=>{
    if (typeof window.ZenithCore === 'undefined') {
      console.error('JARVIS: zenith-core.js failed to load.');
      const wrap=document.querySelector('.wrap');
      if (wrap) { const error=document.createElement('div'); error.style.cssText='margin:18px 0;padding:14px;border:1px solid #5a2525;border-radius:12px;color:#ff8a8a;background:#180d0d;font:12px sans-serif;'; error.textContent='JARVIS could not load Zenith Core. Make sure zenith-core.js is in the same folder as index.html.'; wrap.prepend(error); }
      return;
    }
    const box=document.createElement('section');box.id='jarvisPanel';box.innerHTML=`<div class="jarvis-head"><div><div class="jarvis-kicker">PERSONAL AI</div><h2>JARVIS</h2></div><div id="jarvisState">Ready</div></div><div class="jarvis-screen"><div class="jarvis-transcript" id="jarvisTranscript">Awaiting command.</div><div class="jarvis-reply" id="jarvisReply">How can I help?</div></div><div class="jarvis-controls"><input id="jarvisInput" autocomplete="off" placeholder="Try: show my balance"><button id="jarvisSend">Send</button><button id="jarvisMic" aria-label="Use microphone">🎙</button><button id="jarvisStop" aria-label="Stop voice">■</button></div><div class="jarvis-hints">“show my balance” · “list counters” · “increment gym” · “I spent ₹350 on petrol”</div>`;
    const wrap=document.querySelector('.wrap');wrap.insertBefore(box,wrap.querySelector('.section-label'));
    $('jarvisSend').onclick=()=>{const v=$('jarvisInput').value.trim();$('jarvisInput').value='';process(v);};$('jarvisInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('jarvisSend').click();});$('jarvisMic').onclick=startVoice;$('jarvisStop').onclick=()=>{if(window.speechSynthesis)window.speechSynthesis.cancel();state.speaking=false;$('jarvisState').textContent='Ready';};
    if(!SpeechRecognition)$('jarvisMic').title='Voice input unavailable in this browser';
    window.addEventListener('zenith:data',refresh);ZenithCore.on('cache:changed',refresh);ZenithCore.on('counters:changed',refresh);
  });
})();
