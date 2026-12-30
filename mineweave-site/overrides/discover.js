/* Read-only miner comparison. No provider, credentials or wallet are needed. */
(function(root){
  'use strict';
  const doc=root.document, t=(zh,en)=>doc?.documentElement.lang==='en'?en:zh;
  const uint=value=>typeof value==='number'&&!Number.isSafeInteger(value)?null:
    /^(0|[1-9]\d{0,77})$/.test(String(value))?BigInt(value):null;
  function decimal(value,places=18){
    if(!/^\d{1,36}(?:\.\d{0,18})?$/.test(String(value)))return null;
    const [whole,frac='']=String(value).split('.');
    return frac.length<=places?BigInt(whole+frac.padEnd(places,'0')):null;
  }
  function format(amount,places=18){
    if(amount==null)return '—';
    const digits=String(amount).padStart(places+1,'0');
    const tail=digits.slice(-places).replace(/0+$/,'');
    return digits.slice(0,-places)+(tail?'.'+tail:'');
  }
  function normalize(row,source,protocol,family){
    const bsc=!family,firsto=source==='firsto',ask=row.ask||row;
    const id=uint(ask.tokenId),address=String(ask.collection||'').toLowerCase();
    const series=bsc?(address===protocol.tapeOut?.toLowerCase()?'TapeOut':address===protocol.behemoth?.toLowerCase()?'Behemoth':''):
      address===protocol[family]?.toLowerCase()?family.toUpperCase():'';
    if(!series||id==null||!/^0x[0-9a-f]{40}$/.test(address))return null;
    const name=series+' #'+id,coin=bsc?'BNB':'OKB',key=[bsc?56:196,source,address,id].join(':');
    const principal=uint(bsc?(firsto?row.minerPrice:row.priceWei):row.principal);
    const venue=firsto?uint(row.firstoFee):0n;
    const service=firsto||!bsc?uint(row.platformFee):principal===null?null:principal/100n;
    const target=!firsto&&bsc&&principal!==null?principal+service:uint(row.target);
    const expiry=firsto?uint(ask.expiry):null;
    const invalid=bsc&&(row.eligible!==true||row.checking||row.queued);
    const expired=expiry!==null&&expiry<=BigInt(Math.floor(Date.now()/1000));
    const priced=!invalid&&!expired&&principal>0n&&service!==null&&venue!==null&&
      (!firsto||service===principal/100n)&&target===principal+venue+service;
    const daily=bsc&&priced?uint(row.dailyBem):null;
    const weight=!bsc&&priced&&uint(row.power)>0n?uint(row.power)*10n**18n:null;
    return {key,name,id:String(id),series,source,coin,address,bsc,expired,
      principal,service,venue,expiry,price:priced?target:null,daily,weight,
      metric:bsc?daily:weight,block:uint(row.block)};
  }
  function preview(item,parts,units){
    if(!Number.isInteger(parts)||parts<1||parts>20||!Number.isInteger(units)||units<1||units>parts||!item?.price)return null;
    const scale=value=>value==null?null:value*BigInt(units)/BigInt(parts);
    return {each:item.price/BigInt(parts),sum:scale(item.price),daily:scale(item.daily),weight:scale(item.weight),
      relative:item.metric>0n?item.price*10n**(item.bsc?8n:18n)/item.metric:null};
  }
  // Keep a proportional budget conservative when the final slot carries
  // the contract's rounding remainder. This is never a transaction quote.
  function affordable(item,filters){
    if(!item?.price||item.stale||item.expired||item.absent||!filters.valid||!filters.max)return null;
    const budget=decimal(filters.max);
    if(budget===null||!Number.isInteger(filters.parts)||filters.parts<1||filters.parts>20)return null;
    const total=BigInt(filters.parts),count=budget>=item.price?total:budget*total/item.price;
    return {count:Number(count),portion:item.metric==null?null:item.metric*count/total,amount:item.price*count/total};
  }
  function compare(a,b,mode,filters){
    if(mode==='drop')return (b?.drop||0)-(a?.drop||0);
    if(mode==='unit'&&filters?.max){
      const x=affordable(a,filters)?.portion,y=affordable(b,filters)?.portion;
      if(x==null||y==null)return x!=null?-1:y!=null?1:0;
      if(x!==y)return x>y?-1:1;
    }
    const pair=item=>mode==='unit'||mode==='ratio'?(item?.metric>0n&&item.price?[item.price,item.metric]:null):
      mode==='metric'?(item?.metric!=null?[item.metric,1n]:null):item?.price?[item.price,1n]:null;
    const x=pair(a),y=pair(b);
    if(!x||!y)return x?-1:y?1:0;
    const diff=x[0]*y[1]-y[0]*x[1];
    return (diff<0n?-1:diff>0n?1:0)*(mode==='metric'?-1:1);
  }
  function orderGroups(rows,mode){
    if(!['least','near'].includes(mode))return rows;
    return rows.sort((left,right)=>{
      const a=left.row||left,b=right.row||right;
      const score=r=>mode==='near'?-BigInt(r.sold):BigInt(r.price)+BigInt(r.fee);
      const d=score(a)*BigInt(b.parts)-score(b)*BigInt(a.parts);
      return d>0n?1:d<0n?-1:0;
    });
  }
  function linkedSource(family){
    const params=new URLSearchParams(location.search);
    if(family&&params.get('mwFamily')!==family)return '';
    return params.get('mwSource');
  }
  function sharedMiner(family){
    const params=new URLSearchParams(location.search),name=params.get('mwMiner'),source=linkedSource(family);
    const match=family?/^(FAB|RIG) #\d{1,78}$/:/^(TapeOut|Behemoth) #\d{1,20}$/;
    if(!name||!match.test(name)||family&&!name.startsWith(family.toUpperCase()+' '))return '';
    if(!['firsto',family?'local':'official'].includes(source))return '';
    const attrs=family?'data-xd="action" data-xv="campaign.create"':'data-action="'+(source==='firsto'?'firstoMarket':'live')+'"';
    return '<div class="mw-discover"><strong>'+name+' · '+sourceName(source)+'</strong><button class="btn secondary" type="button" '+attrs+'>'+t('查看分享矿机','View shared miner')+'</button></div>';
  }
  function inviteButton(ctx,mode,id,tokenId){
    const source=mode==='firstoGroups'?'firstoCampaigns':'campaigns';
    const address=ctx.manifest?.families?.[ctx.family]?.contracts?.[source]?.address;
    if(!/^0x[0-9a-f]{40}$/i.test(address)||uint(id)===null||uint(tokenId)===null)return '';
    const params=new URLSearchParams({mwFamily:ctx.family,mwGroup:String(id),mwVenue:source,mwContract:address,mwToken:String(tokenId)});
    return '<button type="button" class="btn secondary" data-mw-invite-url="/xlayer/?'+params.toString().replaceAll('&','&amp;')+'#campaigns">复制邀请</button>';
  }
  async function invite(batch,ctx,checkedAddress,read,action){
    const params=new URLSearchParams(location.search),host=doc.querySelector('[data-mw-invite]');
    if(!host||!params.has('mwGroup')||params.get('mwFamily')!==ctx.family)return;
    const id=params.get('mwGroup'),source=params.get('mwVenue'),contracts=ctx.manifest.families[ctx.family].contracts;
    host.setAttribute('translate','no');host.textContent=t('核验邀请中…','Checking invitation…');
    try{
      if(!['campaigns','firstoCampaigns'].includes(source)||!uint(id)||!contracts[source]?.runtimeHash||
         params.get('mwContract')?.toLowerCase()!==contracts[source].address.toLowerCase())throw Error();
      const addr=await checkedAddress(batch.reader,contracts,source);
      const row=await read(batch.reader,addr,'groups','campaigns',[id]);
      if(!batch.isCurrent()||!host.isConnected)return;
      if(!row.listed||String(row.tokenId)!==params.get('mwToken')||!row.parts||row.sold>=row.parts||row.state!==0n||row.deadline<=batch.reader.timestamp)throw Error();
      const firsto=source==='firstoCampaigns';
      host.className='mw-discover';
      const copy=el('strong','',sourceName(firsto?'firsto':'local')+' · '+ctx.family.toUpperCase()+' #'+row.tokenId+
        ' · '+t('受邀拼单','Invitation')+' #'+id+' · '+row.sold+'/'+row.parts+' · '+format(row.price+row.fee)+' OKB');
      host.replaceChildren(copy);
      host.insertAdjacentHTML('beforeend',action(t('查看并认购','Review and join'),firsto?'firsto.join':'campaign.join',{id,quantity:'1'}));
    }catch{if(batch.isCurrent()&&host.isConnected)host.textContent=t('邀请暂无法核验或拼单已结束，请刷新核对。','Invitation unavailable or group closed. Refresh to check.');}
  }
  function matches(item,filters,pinned){
    const q=filters.query.trim().toLowerCase().replace(/[\s#]/g,'');
    if(q&&!item?.name.toLowerCase().replace(/[\s#]/g,'').includes(q))return false;
    if(filters.pinned&&!pinned)return false;
    if(filters.min){
      const floor=decimal(filters.min,item?.bsc?8:18);
      if(floor==null||item?.metric==null||item.metric<floor)return false;
    }
    if(filters.max!==''){
      const limit=decimal(filters.max);
      if(limit===null||!item?.price||!filters.valid||item.price*BigInt(filters.units)>limit*BigInt(filters.parts))return false;
    }
    return true;
  }
  const storageKey='mineweave.miner-watch.v1',saved=new Map(),observed=new WeakMap(),widgets=new WeakMap();
  function restore(){
    try{
      const entries=JSON.parse(root.localStorage.getItem(storageKey)||'[]');
      if(Array.isArray(entries))for(const e of entries.slice(0,24)){
        if(!/^(56|196):(firsto|official|local):0x[a-f0-9]{40}:\d{1,78}$/.test(e?.key)||!/^(TapeOut|Behemoth|FAB|RIG) #\d{1,78}$/.test(e.name))continue;
        if(!Number.isSafeInteger(e.at)||e.at>Date.now()||e.at<=0)continue;
        saved.set(e.key,{key:e.key,name:e.name,at:e.at,price:uint(e.price),metric:uint(e.metric),expired:e.expired===true,absent:e.absent===true,block:uint(e.block),limit:uint(e.limit)||null});
      }
    }catch{}
  }
  let localOnly=false;
  function persist(){
    try{root.localStorage.setItem(storageKey,JSON.stringify([...saved.values()],(_,v)=>typeof v==='bigint'?String(v):v));}
    catch{localOnly=true;}
  }
  function snapshot(item,at,limit=null){
    const {key,name,price,metric,block,expired}=item;
    return {key,name,price,metric,block,expired,at,limit};
  }
  function change(prev,item){
    if(!prev||prev.key!==item.key||prev.block!=null&&item.block!=null&&prev.block>item.block)return '';
    if(item.expired&&!prev.expired&&prev.price)return 'expired';
    if(!item.price||item.expired||item.stale)return '';
    if(prev.limit>0n&&item.price<=prev.limit&&(!prev.price||prev.absent||prev.expired||prev.price>prev.limit))return 'target';
    if(!prev.price||prev.expired||prev.absent)return 'available';
    return item.price<prev.price?'down':item.price>prev.price?'up':'';
  }
  // Absence is only known after the source has finished. A partial read,
  // filter, or a failed request must never be reported as a sale.
  function complete(p,source){
    for(const prev of saved.values()){
      if(!prev.price||prev.absent||prev.expired||p.items.has(prev.key))continue;
      if(!prev.key.startsWith((p.bsc?'56:':'196:')+source+':')||!p.bsc&&!prev.name.startsWith(p.family.toUpperCase()+' '))continue;
      prev.absent=true;p.changed=true;
      const title=prev.name+' · '+t('本轮未见报价','No quote this time');
      const detail=sourceName(source)+' · '+t('本次清单未见，不代表已售。','Missing from this list. Sale status unknown.');
      p.alert=title+' · '+detail;
      root.dispatchEvent(new CustomEvent('mw:notice',{detail:{id:'miner:missing:'+prev.key+':'+prev.at,title,detail}}));
    }
  }
  function observe(panel,item,at){
    const prev=saved.get(item.key);
    if(!prev||prev.at>=at||prev.block!=null&&item.block!=null&&prev.block>item.block)return;
    const event=change(prev,item);
    if(!item.price&&!event)return;
    saved.set(item.key,snapshot(item,at,prev.limit));panel.changed=true;
    if(!event)return;
    const title=item.name+' · '+({expired:t('卖单到期','Listing expired'),available:t('已读到有效报价','Quote available'),
      target:t('已达目标价','Price target reached'),down:t('含费总价下降','Total decreased'),up:t('含费总价上涨','Total increased')})[event];
    const detail=sourceName(item.source)+' · '+(event==='target'?format(item.price)+' ≤ '+format(prev.limit):
      (prev.price?format(prev.price)+' → ':'')+format(item.price))+' '+item.coin;
    panel.alert=title+' · '+detail;
    root.dispatchEvent(new CustomEvent('mw:notice',{detail:{id:'miner:'+item.key+':'+at,title,detail}}));
  }
  function sourceName(source){return source==='firsto'?'Firsto':source==='official'?t('原市场','Original'):t('本站','Local');}
  function el(tag,cls,label){
    const node=doc.createElement(tag);node.className=cls;
    if(label!=null)node.textContent=label;
    return node;
  }
  function button(label,fn){
    const node=el('button','mw-d-btn',label);node.type='button';node.onclick=fn;return node;
  }
  function field(parent,label,type,value,handler){
    const wrapper=el('label','mw-d-field'),node=el('input','');
    node.type=type;node.value=value;node.autocomplete='off';node.maxLength=80;node.oninput=handler;
    wrapper.append(el('span','',label),node);parent.append(wrapper);return node;
  }
  function labeled(parent,name,value){
    const line=el('div','mw-d-line');line.append(el('span','',name),el('strong','',value));parent.append(line);
  }
  function cost(value,item){
    return value===null?'—':(value===0n&&item.price?'< 0.000000000000000001':format(value))+' '+item.coin;
  }
  const metricName=bsc=>bsc?t('预计日产','Est. per day'):t('基础算力','Base power');
  function metric(value,bsc){
    return value==null?t('未知','Unknown'):bsc?'≈ '+format(value,8)+' BEM':format(value);
  }
  const unitLabel=bsc=>bsc?t('每单位日产成本','Cost per BEM/day'):t('每单位算力成本','Cost per power unit');
  function budgetRows(row,item,f){
    const plan=affordable(item,f);if(!plan)return;
    const title=t('预算最多可认购','Budget covers');
    labeled(row,title,plan.count+' / '+f.parts+' '+t('份','shares'));
    if(plan.count){
      labeled(row,t('按最多份数估算','At this quantity'),cost(plan.amount,item));
      labeled(row,item.bsc?t('对应预计日产','Daily estimate'):t('对应基础算力','Base power'),metric(plan.portion,item.bsc));
    }
  }
  function targetEditor(p,e,row,live){
    const controls=el('div','mw-d-target'),status=el('small','mw-d-note');
    status.setAttribute('role','status');
    const input=field(controls,t('含费总价提醒 ≤ ','Alert at total ≤ ')+p.coin,'text',e.limit?format(e.limit):'',()=>{status.textContent='';});
    input.inputMode='decimal';input.placeholder=t('留空取消','Blank to clear');input.dataset.mwPriceTarget=e.key;
    const feedback=entry=>entry.limit?
      (live&&entry.price&&entry.price<=entry.limit?t('当前已达目标价','Already at target'):t('下次读到达标价格时提醒','Alerts on next qualifying read')):
      t('已取消目标价提醒','Price target cleared');
    const submit=()=>{
      const current=saved.get(e.key),raw=input.value.trim(),limit=raw?decimal(raw):null;
      if(!current)return;
      if(raw&&!limit){status.textContent=t('请输入正数，最多 18 位小数。','Use a positive value, up to 18 decimals.');return;}
      current.limit=limit;persist();input.value=limit?format(limit):'';
      status.textContent=feedback(current)+(localOnly?t(' · 仅本次会话',' · Session only'):'');
    };
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();submit();}});
    controls.append(button(t('保存','Save'),submit));
    if(e.limit)status.textContent=feedback(e);
    row.append(controls,status);
  }
  function renderComparison(p){
    const {filters:f}=p,group=[...saved.values()].filter(e=>e.key.startsWith(p.bsc?'56:':'196:')&&(p.bsc||e.name.startsWith(p.family.toUpperCase()+' ')));
    p.summary.textContent=t('收藏对比','Saved comparison')+' · '+group.length;
    // An incremental catalogue also repaints while the user types a target.
    // Preserve the active editor until focus leaves that field.
    if(p.compare.contains(doc.activeElement)&&doc.activeElement.matches('[data-mw-price-target]'))return;
    p.compare.replaceChildren();
    p.compare.append(el('p','mw-d-note',t('收藏后，打开列表读取到新报价时提醒。仅在本浏览器保存，历史价不代表仍有货。','Saved on this browser. Alerts appear when this list reads a changed quote. Past quotes do not confirm availability.')));
    for(const e of group){
      const row=el('div','mw-d-saved'),source=e.key.split(':')[1];
      const known=p.items.get(e.key),live=known&&known.price!=null&&known.price===e.price&&!known.stale&&!e.absent&&!e.expired;
      const item={...e,bsc:p.bsc,coin:p.coin,daily:p.bsc?e.metric:null,weight:p.bsc?null:e.metric};
      const ref=f.valid?preview(item,f.parts,f.units):null;
      const header=el('div','mw-d-line');
      header.append(el('b','',e.name+' · '+sourceName(source)),button(t('移除','Remove'),()=>{saved.delete(e.key);persist();p.refresh();}));
      row.append(header,el('small','', (e.expired?t('卖单到期','Expired'):e.absent?t('本轮未见 · 历史记录','Missing · history'):live?t('本次读取','This read'):t('上次记录 · 待刷新','Last seen · refresh'))+' · '+new Date(e.at).toLocaleString(p.english?'en':'zh-CN')));
      labeled(row,t('含费总额','Total incl. fees'),cost(e.price,item));
      if(ref){
        labeled(row,f.units+'/'+f.parts+' '+t('份参考','shares'),cost(ref.sum,item));
        labeled(row,metricName(p.bsc),metric(e.metric,p.bsc));
        labeled(row,unitLabel(p.bsc),cost(ref.relative,item));
        if(live)budgetRows(row,known,f);
        else if(f.max)labeled(row,t('预算试算','Budget'),t('请先刷新来源','Refresh source first'));
      }
      targetEditor(p,e,row,live);
      p.compare.append(row);
    }
  }
  function controls(p){
    p.english=doc.documentElement.lang==='en';
    const {filters:f,host}=p;
    host.replaceChildren();host.setAttribute('translate','no');
    const bar=el('div','mw-d-bar');
    const query=field(bar,t('矿机名称或编号','Miner name or ID'),'search',f.query,()=>{f.query=query.value;p.refresh();});
    query.placeholder=p.bsc?'TapeOut / #123':p.family.toUpperCase()+' / #123';
    const budget=field(bar,t('我的预算','My budget')+' · '+p.coin,'text',f.max,()=>{f.max=budget.value.trim();p.refresh();});
    budget.inputMode='decimal';budget.placeholder=t('不限','Any');
    const amount=()=>{
      f.parts=Number(parts.value);f.units=Number(units.value);
      f.valid=!!preview({price:1n},f.parts,f.units);units.max=parts.value;
      p.refresh();
    };
    const advanced=el('details','mw-d-advanced'),more=el('div','mw-d-more');
    advanced.open=p.expanded??(root.innerWidth>650);
    advanced.ontoggle=()=>{p.expanded=advanced.open;};
    p.moreLabel=el('summary','');advanced.append(p.moreLabel,more);
    const parts=field(more,t('总份数','Split'),'number',f.parts,amount),units=field(more,t('我的份数','My shares'),'number',f.units,amount);
    for(const input of [parts,units]){input.min='1';input.max='20';input.step='1';}
    const mode=el('select','mw-d-mode');
    const entries=[['default',p.bsc?t('沿用上方排序','Use sort above'):t('最新挂牌','Recent')],['price',t('含费总价 ↑','Total ↑')],
      ['unit',p.bsc?t('同预算参考日产 ↓','Output for budget ↓'):t('同预算基础算力 ↓','Base power for budget ↓')],['metric',metricName(p.bsc)+' ↓'],
      ['ratio',unitLabel(p.bsc)+' ↑'],
      ['drop',t('最近观察到降价','Recent price drops')]];
    for(const [key,title] of entries){const opt=el('option','',title);opt.value=key;mode.append(opt);}
    mode.value=f.mode;mode.setAttribute('aria-label',t('对比排序','Compare by'));
    mode.onchange=()=>{f.mode=mode.value;p.refresh();};
    const pinned=button(t('只看收藏','Saved only'),()=>{f.pinned=!f.pinned;pinned.setAttribute('aria-pressed',String(f.pinned));p.refresh();});
    pinned.setAttribute('aria-pressed',String(f.pinned));
    const actions=el('div','mw-d-tools');
    const minimum=field(more,t('最低','Min. ')+metricName(p.bsc),'text',f.min,()=>{f.min=minimum.value.trim();p.refresh();});
    minimum.inputMode='decimal';minimum.placeholder=t('不限','Any');
    actions.append(mode,pinned,button(t('重置','Reset'),()=>{p.filters=defaults();controls(p);p.refresh();}));
    const compare=el('details','mw-d-watch');compare.open=p.open||false;compare.ontoggle=()=>{p.open=compare.open;};
    p.summary=el('summary','');p.compare=el('div','mw-d-compare');compare.append(p.summary,p.compare);
    p.feedback=el('div','mw-d-note');p.feedback.setAttribute('role','status');
    advanced.append(actions);
    host.append(bar,advanced,compare,p.feedback);
  }
  function defaults(){return {query:'',max:'',min:'',parts:10,units:1,valid:true,mode:'default',pinned:false};}
  function panel(grid,family,refresh){
    let p=widgets.get(grid);
    if(!p||p.family!==family){
      const host=el('section','mw-discover');
      p={grid,host,family,refresh,bsc:!family,coin:family?'OKB':'BNB',filters:defaults(),items:new Map()};
      if(sharedMiner(family))p.filters.query=new URLSearchParams(location.search).get('mwMiner');
      grid.before(host);widgets.set(grid,p);controls(p);
    }
    p.refresh=refresh;
    if(p.english!==(doc.documentElement.lang==='en'))controls(p);
    return p;
  }
  function finish(p,count){
    if(p.bsc&&root.IntersectionObserver&&p.grid?.isConnected)queueMicrotask(()=>{
      const dlg=p.grid.closest('dialog[open]');
      if(!dlg)return;
      const selector='#official-window-controls [data-action="officialMore"],#firsto-window-controls [data-action="firstoMore"]';
      const b=dlg.querySelector(selector);
      if(p.observed===b)return;
      p.moreObserver?.disconnect();p.observed=b;
      if(!b)return;
      const watcher=p.moreObserver=new root.IntersectionObserver(entries=>{
        if(!entries.some(entry=>entry.isIntersecting)||!dlg.open||doc.hidden||!p.grid.isConnected||!b.isConnected||b.disabled||!b.matches(selector))return;
        watcher.disconnect();b.click();
      },{root:dlg.querySelector('#dialog-body')||dlg,rootMargin:'0px 0px 260px 0px'});
      watcher.observe(b);
    });
    if(p.changed){persist();p.changed=false;}
    renderComparison(p);
    const f=p.filters;
    p.moreLabel.textContent=t('份数与排序','Shares & sort')+' · '+(f.valid?f.units+'/'+f.parts:'—')+(f.pinned||f.min||f.mode!=='default'?' ✓':'');
    const warning=!f.valid?t('总份数限 1–20，我的份数不能超过总份数。','Use 1–20 shares. Your amount cannot exceed the split.'):
      f.max!==''&&decimal(f.max)===null?t('预算请输入非负数，最多 18 位小数。','Enter a nonnegative budget with up to 18 decimals.'):
      f.min&&decimal(f.min,p.bsc?8:18)==null?t('下限格式有误。','Check the minimum value.'):
      !count&&p.items.size?t('已读取的矿机中没有匹配项。','No matches in loaded miners.'):'';
    p.feedback.textContent=[warning,p.alert,localOnly?t('仅本次会话保存。','Session storage only.'):null,
      t('仅比较已读取报价。试算含服务费，另需退款准备金和 Gas。实际以确认页为准。','Loaded quotes only. Estimates include service fees. Refund reserve and gas are extra. Check the final quote.')].filter(Boolean).join(' ');
  }
  const lastPrices=new Map();
  function register(p,row,item){
    if(!item)return;
    if(!observed.has(row))observed.set(row,Date.now());
    const at=observed.get(row);
    if(Date.now()-at>120000){item.stale=true;item.price=null;item.metric=null;}
    if(item.price){
      const prev=lastPrices.get(item.key)||saved.get(item.key);
      if(prev?.price&&prev.at<=at&&!(prev.block!=null&&item.block!=null&&prev.block>item.block)){
        if(prev.price>item.price){item.drop=at;item.old=prev.price;}
        if(prev.price===item.price){item.drop=prev.drop;item.old=prev.old;}
      }
      if(!prev||prev.at<=at)lastPrices.set(item.key,{at,price:item.price,block:item.block,drop:item.drop,old:item.old});
    }
    p.items.set(item.key,item);item.at=at;
    observe(p,item,at);
  }
  async function copyCard(p,item,box){
    const ref=p.filters.valid?preview(item,p.filters.parts,p.filters.units):null;
    const content=['MineWeave · '+(p.bsc?'BSC':'X Layer')+' · '+sourceName(item.source)+' · '+item.name,
      ref?t('含费募集总额 ','Total incl. fees ')+cost(item.price,item)+' · '+p.filters.units+'/'+p.filters.parts+' ≈ '+cost(ref.sum,item):'',
      ref?metricName(p.bsc)+' '+metric(item.metric,p.bsc):'',
      t('快照，仅供比较，请重新核价。','Snapshot only. Recheck the quote.')+' '+new Date(item.at).toISOString(),
      p.bsc?'https://firsto.ai/circuits/'+item.address+'/'+item.id:'',
      location.origin+(p.bsc?'/?chain=56':'/xlayer/?mwFamily='+p.family)+'&mwMiner='+encodeURIComponent(item.name)+'&mwSource='+item.source+'#campaigns'].filter(Boolean).join('\n');
    try{await navigator.clipboard.writeText(content);box.textContent=t('矿机卡片已复制','Miner card copied');}
    catch{const area=el('textarea','');area.value=content;area.readOnly=true;box.replaceChildren(area);area.select();}
  }
  function card(p,node,item){
    if(!node||!item)return;
    const f=p.filters,starred=saved.has(item.key);
    const key=[p.english,f.valid,f.parts,f.units,f.max,starred,item.price,item.metric,item.expired,item.stale].join('/');
    let box=node.querySelector('.mw-d-card');
    if(box?.dataset.state===key)return;
    if(!box){box=el('div','mw-d-card');const before=node.querySelector('.actions,button.primary');if(before)before.before(box);else node.append(box);}
    box.dataset.state=key;box.setAttribute('translate','no');box.replaceChildren();
    const ref=f.valid?preview(item,f.parts,f.units):null;
    if(ref){
      if(item.drop)box.append(el('small','',t('本机观察到降价 ','Observed decrease ')+cost(item.old,item)+' → '+cost(item.price,item)));
      const breakdown=el('details','mw-d-breakdown');
      breakdown.append(el('summary','',t('每份约 ','Per share ≈ ')+cost(ref.each,item)));
      labeled(breakdown,t('原价','Miner'),format(item.principal)+' '+p.coin);
      labeled(breakdown,t('来源费用','Venue fee'),format(item.venue)+' '+p.coin);
      labeled(breakdown,t('拼单服务费','Service fee'),format(item.service)+' '+p.coin);
      labeled(breakdown,t('含费总额','Funding target'),cost(item.price,item));
      labeled(breakdown,unitLabel(p.bsc),cost(ref.relative,item));
      if(!p.bsc){
        labeled(breakdown,t('整机基础算力','Whole miner base power'),metric(item.weight,false));
        labeled(breakdown,t('整机预计可转','Estimated conversion'),item.weight?format(item.weight)+(p.family==='fab'?' FAB-H':' X-BEM-H'):t('待核验','Unverified'));
      }else if(item.daily!=null)breakdown.append(el('small','',t('按当前每秒产量、矿机与全网权重估算 24 小时产量。','24-hour estimate based on the current emission rate and the miner’s share of network weight.')));
      labeled(breakdown,t('近期实际产出','Recent actual output'),t('暂无可靠记录','No verified history'));
      breakdown.append(el('small','',t('仅按份额比例估算，产出会变动。','Proportional estimate only. Output varies.')));
      box.append(breakdown);
      labeled(box,f.units+'/'+f.parts+' '+t('份约','shares ≈'),cost(ref.sum,item));
      labeled(box,t('我的','My ')+metricName(item.bsc),metric(item.bsc?ref.daily:ref.weight,item.bsc));
      budgetRows(box,item,f);
    }else if(!item.price)box.append(el('small','',item.expired||item.stale?t('已过期，请刷新','Expired. Refresh.'):t('完整报价待核验','Total pending verification')));
    const message=el('div','mw-d-note');message.setAttribute('role','status');
    const star=button(starred?t('★ 已收藏','★ Saved'):t('☆ 收藏对比','☆ Save to compare'),()=>{
      if(starred)saved.delete(item.key);
      else if(saved.size>=24){message.textContent=t('最多收藏 24 条，请先移除旧记录。','Up to 24 saved. Remove an older entry first.');return;}
      else saved.set(item.key,snapshot(item,item.at));
      persist();p.refresh();
    });
    star.setAttribute('aria-pressed',String(starred));
    const buttons=el('div','mw-d-tools');buttons.append(star,button(t('复制卡片','Copy card'),()=>copyCard(p,item,message)));
    box.append(buttons,message);
  }
  function bsc(grid,rows,source,protocol,refresh,done){
    const p=panel(grid,null,refresh),byRow=new Map();
    p.items.clear();
    for(const row of rows){
      const item=normalize(row,source,protocol);
      if(item){register(p,row,item);byRow.set(row,item);}
    }
    if(done)complete(p,source);
    return {
      rows:rows.filter(row=>{const item=byRow.get(row);return matches(item,p.filters,saved.has(item?.key));}),
      sort:input=>p.filters.mode==='default'?input:input.sort((a,b)=>compare(byRow.get(a.q||a),byRow.get(b.q||b),p.filters.mode,p.filters)),
      card:(node,row)=>card(p,node,byRow.get(row)),
      finish:count=>finish(p,count)
    };
  }
  function xlayer(grid,family){
    widgets.get(grid)?.host.remove();widgets.delete(grid);
    const nodes=[],refresh=()=>{
      const shown=nodes.filter(({node,item})=>{
        if(Date.now()-item.at>120000||item.expiry&&item.expiry<=BigInt(Math.floor(Date.now()/1000))){
          item.stale=true;item.price=null;item.metric=null;
        }
        node.hidden=!matches(item,p.filters,saved.has(item.key));
        if(!node.hidden)card(p,node,item);
        return !node.hidden;
      });
      if(p.filters.mode!=='default')shown.sort((a,b)=>compare(a.item,b.item,p.filters.mode,p.filters));
      shown.forEach(({node},i)=>{node.style.order=String(i);});
      finish(p,shown.length);
    };
    const p=panel(grid,family,refresh);refresh();
    return {add(node,row,source,protocol){
      const item=normalize(row,source,protocol,family);if(!item)return;
      register(p,row,item);nodes.push({node,item});refresh();
    },refresh,filtered:()=>!!(p.filters.query||p.filters.min||p.filters.max||p.filters.pinned),
      complete(source){complete(p,source);refresh();}};
  }
  if(typeof module==='object'&&module.exports){module.exports={normalize,format,decimal,preview,affordable,compare,matches,change,bsc,xlayer,orderGroups,inviteButton};return;}
  restore();
  doc.addEventListener('click',async event=>{
    const node=event.target.closest('[data-mw-invite-url]');if(!node)return;
    const url=location.origin+node.dataset.mwInviteUrl;
    try{await navigator.clipboard.writeText(url);node.textContent=t('邀请已复制','Invite copied');}
    catch{const area=el('textarea','');area.value=url;area.readOnly=true;node.after(area);area.select();}
  });
  root.setInterval(()=>{
    if(doc.visibilityState==='hidden')return;
    for(const grid of doc.querySelectorAll('dialog[open] #official-grid,dialog[open] [data-firsto-list]')){
      const p=widgets.get(grid);
      if(p&&[...p.items.values()].some(i=>i.price&&(Date.now()-i.at>120000||i.expiry&&Number(i.expiry)<=Date.now()/1000)))p.refresh();
    }
  },10000);
  root.addEventListener('mineweave-language-change',()=>{
    for(const node of doc.querySelectorAll('#official-grid,[data-firsto-list]')){
      const p=widgets.get(node);if(p){controls(p);p.refresh();}
    }
  });
  root.MineWeaveDiscover=Object.freeze({bsc,xlayer,linkedSource,sharedMiner,orderGroups,inviteButton,invite});
})(globalThis);
