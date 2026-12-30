'use strict';
(function(root){
  const SCALE=10n**18n;
  const raw=v=>{
    if(!/^\d{1,60}(?:\.\d{1,18})?$/.test(String(v)))throw Error('NUMBER');
    const [a,b='']=String(v).split('.');
    return BigInt(a)*SCALE+BigInt(b.padEnd(18,'0'));
  };
  function value(n){return n<0n?'-'+value(-n):String(n/SCALE)+('.'+String(n%SCALE).padStart(18,'0')).replace(/\.?0+$/,'');}
  function ledger(entries){
    const book=new Map();
    for(const e of entries){
      const k=JSON.stringify([e.position,e.asset]),qty=raw(e.quantity),total=raw(e.total),fee=raw(e.fee||'0');
      if(!e.position||!e.asset||!qty||!['buy','sell','income','mark'].includes(e.kind))throw Error('NUMBER');
      const p=book.get(k)||{position:e.position,asset:e.asset,qty:0n,basis:0n,realized:0n,income:0n,mark:null};
      if(e.kind==='buy'){p.qty+=qty;p.basis+=total+fee;}
      else if(e.kind==='income')p.income+=total-fee;
      else if(e.kind==='mark')p.mark=total;
      else{
        if(qty>p.qty)throw Error('EXCESS');
        const basis=p.basis*qty/p.qty;p.qty-=qty;p.basis-=basis;p.realized+=total-fee-basis;
      }
      book.set(k,p);
    }
    return [...book.values()];
  }
  function income(rows,now=new Date()){
    const day=new Date(now);day.setHours(0,0,0,0);
    const since=n=>new Date(day.getFullYear(),day.getMonth(),day.getDate()-n).getTime();
    const cuts=[0,1,6,29].map(since),out=new Map();
    for(const r of rows){
      if(r.kind!=='income'||r.amount==null||!r.asset||!Number.isFinite(+r.ts)||r.ts<=0||r.ts*1000>now.getTime())continue;
      const t=r.ts*1000,a=out.get(r.asset)||[0n,0n,0n,0n,0n],n=raw(r.amount);
      if(t>=cuts[0])a[0]+=n;else if(t>=cuts[1])a[1]+=n;
      if(t>=cuts[2])a[2]+=n;if(t>=cuts[3])a[3]+=n;a[4]+=n;out.set(r.asset,a);
    }
    return out;
  }
  if(typeof document==='undefined'){if(typeof module==='object')module.exports={value,raw,ledger,income};return;}
  const owner=root.MWOwner,content=document.querySelector('main#content');
  if(!owner||!content)return;
  const L=(zh,en)=>document.documentElement.lang.startsWith('en')?en:zh;
  const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
  const btn=(txt,fn,cls='mw-lite')=>{const n=el('button',txt,cls);n.type='button';n.onclick=fn;return n;};
  const small=t=>el('small',t,'md-note'),line=(...a)=>{const n=el('div',null,'md-line');n.append(...a);return n;};
  const section=()=>el('div',null,'md-box');
  const x=location.pathname.startsWith('/xlayer/');
  const family=()=>x?(owner.getFamily?.()==='rig'?'rig':'fab'):'bsc';
  const net=()=>({fab:'X Layer · FAB',rig:'X Layer · X-BEM',bsc:'BSC · BEM'}[family()]);
  const address=v=>/^0x[\da-f]{40}$/i.test(v||'')?v.toLowerCase():'';
  const get=()=>address(owner.getAccount?.());
  const scope=()=>family()+':'+(get()||'guest');
  const label=()=>net()+(get()?' · '+get().slice(0,6)+'…'+get().slice(-4):'');
  const key=(part,who=scope())=>'mw.daily.1.'+who+'.'+part;
  const read=k=>{try{const a=JSON.parse(localStorage.getItem(k));return Array.isArray(a)?a.filter(x=>x&&typeof x==='object'):[];}catch{return [];}};
  const save=(k,a)=>{try{localStorage.setItem(k,JSON.stringify(a));return true;}catch{return false;}};
  const now=()=>Math.floor(Date.now()/1000);
  const when=t=>new Date(+t*1000).toLocaleString(L('zh-CN','en-GB'),{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const safeHash=h=>/^0x[0-9a-f]{64}$/i.test(h||'');
  function kind(action){
    return /loan|p2p|lending|repay|rights\.|借|还款|抵押/i.test(action)?'loan':/refund|withdraw|退款|取回/i.test(action)?'refund':
      /cancel|撤单|撤销/i.test(action)?'cancel':/transfer|gift|转账|赠送/i.test(action)?'transfer':
      /deposit|redeem|转换|转入|赎回|兑换/i.test(action)?'conversion':/acceptBid|sell|list|卖|上架/i.test(action)?'sell':/buy|bid|shares\.fill|买|求购/i.test(action)?'buy':
      /claim|harvest|领取/i.test(action)?'claim':'other';
  }
  const kinds=()=>({all:L('全部','All'),income:L('收益','Income'),buy:L('买入','Buy'),sell:L('卖出','Sell'),cancel:L('撤单','Cancel'),conversion:L('兑换','Convert'),transfer:L('转账','Transfer'),loan:L('借贷','Loans'),refund:L('退款与收款','Payments'),claim:L('领取','Claim'),other:L('其他','Other')});
  const tabs=()=>({home:L('总览','Overview'),todo:L('待办','Tasks'),income:L('收益','Income'),history:L('明细','History'),cost:L('组合','Portfolio'),alerts:L('提醒','Alerts')});
  const bar=el('section',null,'md-bar'),dlg=el('dialog',null,'md-dialog'),head=el('div',null,'md-head'),nav=el('div',null,'md-tabs'),body=el('div',null,'md-body');
  dlg.setAttribute('aria-labelledby','md-title');dlg.id='mw-daily';dlg.translate=false;bar.translate=false;
  content.before(bar);dlg.append(head,nav,body);document.body.append(dlg);
  let state='',data=null,busy=false,controller,stamp=0,error='',page='home',filter='all',limit=35,rendering=0,nextLoad=0;
  const onMine=()=>['#my','#earnings','#trades'].includes(location.hash);
  const status=()=>error||data?.note||(busy?L('正在核对钱包资产…','Checking wallet…'):data?.partial?L('部分记录尚未读完','Partial results'):stamp?L('已更新 ','Updated ')+when(stamp):'');
  const alerts=()=>read(key('alerts'));
  function notify({id,title,detail},who=scope()){
    if(!id||!title)return;
    const k=key('alerts',who),a=read(k);
    if(a.some(v=>v.id===id))return;
    a.unshift({id,title:String(title),detail:String(detail||''),ts:now(),seen:false});
    if(save(k,a.slice(0,150))&&who===state)renderSoon();
  }
  function record(wallet,hash,action,input,outcome){
    try{
      if(!address(wallet)||!safeHash(hash))return;
      const f=x?input?.family:'bsc';if(!['bsc','fab','rig'].includes(f))return;
      const who=f+':'+address(wallet),k=key('tx',who),a=read(k);
      if(a.some(v=>v.hash===hash))return;
      const category=kind(action||''),title=(kinds()[category]||kinds().other)+L(' · 交易已确认',' · Confirmed');
      const detail=({filled:L('已全部成交','Fully filled'),'partial-resting':L('部分成交，剩余挂单','Partly filled, remainder posted'),resting:L('挂单已发布','Order posted'),cancelled:L('撤单成功','Cancelled')})[outcome]||net();
      a.unshift({id:hash,hash,ts:now(),kind:category,title,detail});save(k,a.slice(0,500));
      notify({id:hash,title,detail},who);if(who===state)nextLoad=0;
    }catch{}
  }
  root.MWDaily=Object.freeze({record,open:tab=>open(tab in tabs()?tab:'home')});
  root.addEventListener('mw:notice',e=>notify(e.detail||{}));
  function history(){
    if(!get())return [];
    const rows=[...(data?.activity||[])],seen=new Set(rows.map(v=>v.hash?.toLowerCase()).filter(Boolean));
    const local=x?['fab','rig'].flatMap(f=>read(key('tx',f+':'+get()))):read(key('tx'));
    if(!x)for(const r of read('miner-mainnet-receipts')){
      if(Number(r.chain)!==56||address(r.account)!==get()||!safeHash(r.hash))continue;
      local.push({hash:r.hash,id:r.hash,title:r.title,kind:kind(r.title),detail:r.status,ts:Math.floor(Date.parse(r.time)/1000)});
    }
    for(const r of local)if(safeHash(r.hash)&&!seen.has(r.hash.toLowerCase())){seen.add(r.hash.toLowerCase());rows.push(r);}
    return rows.sort((a,b)=>Number(b.ts)-Number(a.ts));
  }
  function inspect(snapshot){
    for(const r of snapshot.notices||[])notify(r);
    for(const t of snapshot.tasks||[]){
      const due=Number(t.due||0),days=Math.ceil((due-now())/86400);
      if(due&&days<=3)notify({id:'due:'+t.id+':'+due+':'+Math.max(days,0),title:days<=0?L('已到期','Due'):L('即将到期','Due soon'),detail:t.title+' · '+when(due)});
      else if(t.kind==='refund'||t.kind==='income')notify({id:'due:'+t.id+':'+t.detail,title:t.title,detail:t.detail});
    }
    for(const r of snapshot.activity||[])if(['buy','sell','refund','income','campaign'].includes(r.kind)&&r.ts>now()-86400*3)
      notify({id:r.hash||r.id,title:r.title,detail:[r.amount,r.asset,r.detail].filter(Boolean).join(' ')});
  }
  function load(force=false){
    const who=scope(),account=get();
    if(!account||who!==state||(!force&&(busy||Date.now()<nextLoad)))return;
    controller?.abort();controller=new AbortController();
    const signal=controller.signal;
    busy=true;error='';nextLoad=Date.now()+90000;renderSoon();
    root.dispatchEvent(new CustomEvent('mw-owner-refresh'));
    const current=()=>!signal.aborted&&scope()===who;
    const publish=d=>{if(!current())return;data=d;stamp=now();inspect(d);renderSoon();};
    Promise.resolve().then(()=>owner.load({account,signal,publish})).catch(()=>{
      if(current())error=L('读取中断，已保留本次核对结果。','Read interrupted. Verified results retained.');
    }).finally(()=>{if(current()){busy=false;renderSoon();}});
  }
  function end(){if(dlg.open)dlg.close();}
  function checked(callback,who=state){return ()=>{if(who!==state||who!==scope()){end();sync();return;}return callback();};}
  function card(title,detail,action,run){
    const n=el('div',null,'md-row'),left=el('div');
    left.append(el('strong',title));if(detail)left.append(small(detail));n.append(left);
    if(action&&run)n.append(btn(action,checked(()=>{end();run();})));
    return n;
  }
  function metric(name,v){const n=el('div',null,'md-metric');n.append(small(name),el('strong',v));return n;}
  function assets(summary=false){
    const grid=el('div',null,'md-grid');
    const rows=[...(data?.assets||[])];
    const rank=r=>/台|份|矿机|凭证|miners|shares|vouchers/.test(r.asset)?0:/^(H|FAB-H|X-BEM-H)$/.test(r.asset)?1:2;
    const visible=summary?rows.filter(r=>rank(r)<2&&(!x||r.title==='FAB'&&family()==='fab'||r.title==='RIG'&&family()==='rig'||r.asset===(family()==='rig'?'X-BEM-H':'FAB-H'))):rows;
    for(const a of visible.sort((a,b)=>rank(a)-rank(b))){
      const full=(a.amount??'—')+' '+(a.asset||'');
      const shortened=String(a.amount??'—').replace(/^(\d+\.\d{6})\d+$/,'$1…');
      const box=metric(a.title,summary?shortened+' '+(a.asset||''):full);box.title=full;
      grid.append(box);
    }
    return grid;
  }
  function pending(){
    const sums=new Map();
    for(const r of data?.rewards||[])if(r.amount!=null&&r.asset)try{sums.set(r.asset,(sums.get(r.asset)||0n)+raw(r.amount));}catch{}
    return [...sums].map(([s,v])=>value(v)+' '+s).join(' · ');
  }
  function drawBar(){
    const tasks=data?.tasks?.length||0,count=alerts().filter(a=>!a.seen).length;
    document.querySelector('.sidebar nav a[href="#my"]')?.classList.toggle('mw-unread',count>0);
    bar.hidden=!onMine();if(bar.hidden)return;
    const top=line(el('strong',L('我的资产','My assets')),small(label()));
    const items=el('div',null,'md-links');
    for(const [k,v] of Object.entries(tabs()))items.append(btn(v+(k==='todo'&&tasks?' '+tasks:k==='alerts'&&count?' '+count:''),()=>open(k)));
    const grid=assets(true),sum=pending();
    if(sum)grid.prepend(metric(x?L('两系列预计可领','Both series · Est.'):L('预计可领','Pending estimate'),sum));
    const few=[...grid.children].slice(0,4);grid.replaceChildren(...few);
    const nodes=[top];if(grid.childElementCount)nodes.push(grid);
    if(get()&&(error||busy||data?.partial))nodes.push(small(error||(busy?L('正在核对资产…','Checking assets…'):L('部分记录待核对 · 查看总览','Partial results · See overview'))));
    nodes.push(items);bar.replaceChildren(...nodes);
  }
  function drawTasks(max=Infinity){
    let rows=[...(data?.tasks||[])].sort((a,b)=>(Number(a.due)||Infinity)-(Number(b.due)||Infinity));
    if(filter==='bids')rows=rows.filter(r=>r.type==='bid'||String(r.id).startsWith('bid-'));
    if(!rows.length&&max===Infinity)body.append(small(empty(L('当前没有待办','No tasks'))));
    for(const r of rows.slice(0,max)){
      const due=r.due?(r.due<=now()?L('已到期 ','Due '):L('到期 ','Due '))+when(r.due)+' · ':'';
      body.append(card(r.title,due+(r.detail||''),r.action,r.run));
    }
  }
  const empty=msg=>busy||data?.partial||!data?L('当前已核对范围内暂无记录','No records in checked results'):msg;
  function drawIncome(){
    const sum=pending();
    if(sum)body.append(metric(L('预计可领 · 各来源分别核对','Pending estimate · Review by source'),sum));
    for(const r of data?.rewards||[])body.append(card(r.title,[r.amount??'—',r.asset,r.detail].filter(Boolean).join(' '),r.action,r.run));
    body.append(el('h3',L('实际到账','Received')),small(L('按本地日期统计已核验的收益记录。未覆盖来源不计入，领取交易和转账不会重复累加。','Verified income by local date. Excludes missing sources, claim transactions and transfers.')));
    const stats=income(history());
    if(!stats.size)body.append(small(empty(L('暂无已核验收益记录','No verified income records'))));
    for(const [token,values] of stats){
      const names=[L('今天','Today'),L('昨天','Yesterday'),L('近 7 天','7 days'),L('近 30 天','30 days'),L('已读累计','Total read')],grid=el('div',null,'md-grid');
      values.forEach((v,i)=>grid.append(metric(names[i],value(v)+' '+token)));body.append(grid);
    }
    body.append(btn(L('查看收益明细','Income details'),()=>{filter='income';open('history');}));
  }
  function select(items,current){
    const n=el('select');for(const [id,v] of Object.entries(items))n.add(new Option(v,id));n.value=current;return n;
  }
  function drawHistory(){
    const picker=select(kinds(),filter);picker.setAttribute('aria-label',L('记录类别','Category'));
    picker.onchange=()=>{filter=picker.value;limit=35;draw();};
    body.append(line(picker,btn(L('重置筛选','Reset'),()=>{filter='all';draw();})),small(L('链上已核验记录与本机操作，按当前钱包和系列显示。','Verified records and local actions for this wallet and family.')));
    const rows=history().filter(r=>filter==='all'||r.kind===filter);
    if(!rows.length)body.append(small(empty(L('没有匹配记录','No matching records'))));
    for(const r of rows.slice(0,limit)){
      const n=card(r.title,[r.ts?when(r.ts):'',r.amount!=null?r.amount+' '+r.asset:'',r.detail].filter(Boolean).join(' · '));
      if(safeHash(r.hash)){
        const a=el('a',L('查看','View'),'mw-lite');a.href=(x?'https://www.oklink.com/xlayer/tx/':'https://bscscan.com/tx/')+r.hash;a.rel='noopener noreferrer';a.target='_blank';n.append(a);
      }
      if(r.position&&r.quantity&&r.amount&&['buy','sell'].includes(r.kind))n.append(btn(L('记账','Import'),checked(()=>{open('cost');drawCost(r);})));
      body.append(n);
    }
    if(rows.length>limit)body.append(btn(L('更多','More'),()=>{limit+=35;draw();}));
  }
  function drawCost(imported){
    body.replaceChildren();
    const k=key('book'),entries=read(k),labels={buy:L('买入','Buy'),sell:L('卖出','Sell'),income:L('收益','Income'),mark:L('参考单价','Mark price')};
    const currencies={bsc:['BNB','BEM','USDT'],fab:['OKB','FAB','FMM','USD₮0'],rig:['OKB','X-BEM','USD₮0']}[family()];
    const preset=imported?.asset||entries.at(-1)?.asset;if(preset&&!currencies.includes(preset))currencies.push(preset);
    const form=el('form',null,'md-grid'),pos=el('input'),type=select(labels,imported?.kind||'buy'),currency=select(Object.fromEntries(currencies.map(v=>[v,v])),preset||currencies[0]);
    const qty=el('input'),sum=el('input'),fee=el('input'),warning=small('');
    warning.setAttribute('role','alert');warning.classList.add('md-error');
    pos.placeholder=family()==='fab'?'FAB-H':family()==='rig'?'X-BEM-H':'H';pos.maxLength=70;
    pos.value=imported?.position||entries.at(-1)?.position||'';qty.value=imported?.quantity||'';sum.value=imported?.amount||'';fee.placeholder='0';
    for(const field of [qty,sum,fee])field.inputMode='decimal';
    for(const [a,b] of [[L('组合名称或矿机编号','Position / miner ID'),pos],[L('类型','Type'),type],[L('数量','Quantity'),qty],[L('结算币','Currency'),currency],[L('总额','Total'),sum],[L('额外费用','Extra fees'),fee]]){
      const field=el('label');field.append(el('span',a),b);form.append(field);
    }
    type.onchange=()=>{
      const mark=type.value==='mark';qty.parentElement.hidden=mark||type.value==='income';fee.parentElement.hidden=mark;
      sum.previousElementSibling.textContent=mark?labels.mark:L('总额','Total');
    };type.onchange();
    const add=btn(L('保存记录','Save entry'),()=>{},'md-primary');add.type='submit';form.append(add);
    form.onsubmit=ev=>{
      ev.preventDefault();checked(()=>{
        try{
          if(imported?.id&&entries.some(v=>v.ref===imported.id))throw Error('DUP');
          const e={position:pos.value.trim(),kind:type.value,asset:currency.value,quantity:qty.parentElement.hidden?'1':qty.value.trim(),total:sum.value.trim(),fee:fee.parentElement.hidden?'0':fee.value.trim()||'0',ts:now(),ref:imported?.id};
          if(!raw(e.total)&&e.kind!=='mark')throw Error('NUMBER');
          const next=entries.concat(e);ledger(next);
          if(JSON.stringify(read(k))!==JSON.stringify(entries))throw Error('CHANGED');
          if(!save(k,next))throw Error('STORE');drawCost();
        }catch(err){
          warning.textContent=({EXCESS:L('卖出超过该组合与币种的持仓，请先补充买入记录。','Insufficient units for this position and currency.'),DUP:L('这笔成交已记账','Already imported'),STORE:L('无法保存，请检查浏览器存储。','Storage unavailable'),CHANGED:L('记录已变化，请重新打开组合。','Reopen the updated portfolio.')})[err.message]||L('请填名称和有效数字，最多 18 位小数。','Enter a name and valid amounts with up to 18 decimals.');
        }
      })();
    };
    body.append(small(L('本机账本 · 只统计已记账项目。按同名组合和币种计算移动平均成本，已实现盈亏已扣录入费用，收益另列。','Local ledger of recorded entries. Moving average by position and currency. Realized P&L includes entered fees. Income shown separately.')));
    if(imported)body.append(small(L('已填入成交总支出或净实收，勿重复填交易费。','Uses paid or net received amount. Do not enter trading fees twice.')));
    const list=el('datalist');list.id='md-positions';pos.setAttribute('list',list.id);body.append(list);
    try{
      const book=ledger(entries);
      for(const p of book){
        list.append(new Option(p.position,p.position));
        const item=section(),stats=el('div',null,'md-grid');
        item.append(el('strong',p.position+' · '+p.asset));
        stats.append(metric(L('持有','Quantity'),value(p.qty)),metric(L('剩余成本','Cost basis'),value(p.basis)),metric(L('平均成本','Average cost'),p.qty?value(p.basis*SCALE/p.qty):'—'),metric(L('已实现盈亏','Realized P&L'),value(p.realized)),metric(L('收入','Income'),value(p.income)));
        if(p.mark!==null&&p.qty)stats.append(metric(L('浮动盈亏 · 手填价 ','Unrealized at ')+value(p.mark),value(p.qty*p.mark/SCALE-p.basis)));
        item.append(stats);body.append(item);
      }
    }catch{body.append(small(L('本地数据异常，未计算合计','Local entries could not be totaled')));}
    body.append(form,warning);
    if(entries.length){
      const undo=btn(L('撤销最后一笔','Undo latest'),checked(()=>{if(JSON.stringify(read(k))===JSON.stringify(entries)&&save(k,entries.slice(0,-1)))drawCost();}));
      const exp=btn(L('导出账本','Export'),()=>{const a=el('a');a.download='mineweave-'+family()+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(entries,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);});
      body.append(line(undo,exp));
      for(const r of entries.slice(-30).reverse())body.append(card(r.position+' · '+labels[r.kind],when(r.ts)+' · '+r.quantity+' / '+r.total+' '+r.asset+' · '+L('费 ','Fee ')+r.fee));
    }
  }
  function draw(){
    if(!dlg.open)return;
    const title=el('h2',L('我的资产','My assets'));title.id='md-title';
    head.replaceChildren(title,btn(L('关闭','Close'),end));
    nav.replaceChildren(...Object.entries(tabs()).map(([id,name])=>{
      const b=btn(name,()=>{filter='all';open(id);});b.setAttribute('aria-pressed',String(page===id));return b;
    }));
    body.replaceChildren();
    body.append(line(el('strong',label()),btn(L('刷新','Refresh'),()=>load(true))));
    if(page==='alerts'){
      const rows=alerts();body.append(small(L('在本站查看对应市场或刷新资产时检查，提醒保存在本机。','Checked while viewing a market or refreshing assets. Saved on this device.')));
      if(!rows.length)body.append(small(L('暂无新提醒','No notifications yet')));
      if(rows.some(r=>!r.seen))body.append(btn(L('全部已读','Mark all read'),checked(()=>{save(key('alerts'),rows.map(r=>({...r,seen:true})));draw();drawBar();})));
      for(const r of rows)body.append(card((r.seen?'':'● ')+r.title,when(r.ts)+' · '+r.detail));
      if(get())drawTasks(5);
      return;
    }
    if(!get()){
      body.append(small(L('连接钱包后可查看资产、收益和还款提醒。','Connect to see holdings, income and due dates.')));
      const connect=document.querySelector('#connect,[data-wallet-connect],#connect-wallet');
      if(connect)body.append(btn(L('连接钱包','Connect wallet'),()=>{end();connect.click();},'md-primary'));
      return;
    }
    if(page==='cost')return drawCost();
    body.append(small(status()));
    function continueRead(field,caption){
      if(!data?.[field]||busy)return;
      body.append(btn(caption,checked(async()=>{
        if(busy||typeof data?.[field]!=='function')return;
        const old=controller,more=data[field];busy=true;renderSoon();
        try{await more();}catch{if(old===controller)error=L('读取中断，请重试。','Read interrupted. Try again.');}
        finally{if(old===controller){busy=false;renderSoon();}}
      })));
    }
    continueRead('more',L('继续核对剩余记录','Check remaining records'));
    if(page==='income'||page==='history')continueRead('historyMore',L('查询更早的收益','Check earlier income'));
    if(page==='home'){
      body.append(assets());const total=pending();
      if(total)body.append(card(L('预计可领','Estimated pending'),total,L('看收益','Income'),()=>open('income')));
      if(owner.bids)body.append(btn(L('我的求购','My bids'),checked(()=>{end();owner.bids();})));
      if(x)body.append(btn(L('我的求购','My bids'),()=>{filter='bids';open('todo');}));
      body.append(el('h3',tabs().todo));drawTasks();
    }else if(page==='todo'){
      body.append(btn(filter==='bids'?L('查看全部待办','All tasks'):L('只看求购','Bids only'),()=>{filter=filter==='bids'?'all':'bids';draw();}));
      drawTasks();
    }
    else if(page==='income')drawIncome();
    else if(page==='history')drawHistory();
  }
  function renderSoon(){
    if(rendering)return;rendering=setTimeout(()=>{rendering=0;if(scope()!==state)return sync();drawBar();if(page!=='cost')draw();},140);
  }
  function open(p){
    const newSession=!dlg.open;
    sync();page=p;limit=35;if(!dlg.open)dlg.showModal();if(newSession&&page!=='cost')load();draw();body.scrollTop=0;
  }
  function sync(){
    const current=scope();
    if(current!==state){
      controller?.abort();end();state=current;data=null;error='';nextLoad=0;busy=false;stamp=0;page='home';filter='all';body.replaceChildren();drawBar();
    }
    if(bar.hidden===onMine())drawBar();
    // Preserve manually extended records while reviewing a fixed block.
    if(!document.hidden&&onMine()&&!dlg.open)load();
  }
  root.addEventListener('hashchange',()=>{end();sync();});
  root.addEventListener('mineweave-family-change',()=>setTimeout(sync,0));
  root.addEventListener('mineweave-language-change',()=>{drawBar();if(page!=='cost')draw();if(onMine()||dlg.open)load(true);});
  document.addEventListener('visibilitychange',sync);
  dlg.addEventListener('close',()=>{if(!dlg.open){page='home';filter='all';}});
  setInterval(sync,1200);sync();
})(globalThis);
