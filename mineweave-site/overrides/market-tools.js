'use strict';
(function(root){
  const L=(z,e)=>document.documentElement.lang.startsWith('en')?e:z;
  // The fixed bottom menu and mobile keyboard can cover the last focused
  // input even when a browser considers it in view. Leave dialogs alone.
  if(root.document?.addEventListener){
    let frame=0;
    const reveal=()=>{
      if(frame||root.innerWidth>760)return;
      if(!document.activeElement?.matches('.hs-input input'))return;
      frame=root.requestAnimationFrame(()=>{
        frame=0;
        const field=document.activeElement;
        if(!field?.matches('.hs-input input')||!field.isConnected||field.closest('dialog,[role="dialog"]')||root.innerWidth>760)return;
        const v=root.visualViewport,y=v?.offsetTop||0;
        const nav=document.querySelector('.sidebar nav')?.getBoundingClientRect();
        const low=Math.min(y+(v?.height||root.innerHeight),nav?.height&&nav.top>root.innerHeight/2?nav.top:root.innerHeight);
        const r=field.getBoundingClientRect();
        const high=y+76;
        if(r.height>0&&low-high>r.height+16&&(r.bottom>low-14||r.top<high)){
          root.scrollBy({top:Math.round((r.top+r.bottom-low-high)/2),behavior:'instant'});
        }
      });
    };
    document.addEventListener('focusin',reveal);
    document.addEventListener('input',reveal);
    root.visualViewport?.addEventListener('resize',reveal);
  }
  const D=10n**18n;
  const parse=(s,d)=>{try{return /^\d{1,50}(?:\.\d{0,18})?$/.test(s)?root.ethers.parseUnits(s,d):0n;}catch{return 0n;}};
  function estimate(rows,account,buy,limit,size,now){
    let matched=0n,gross=0n,fee=0n,available=0n,best=0n,steps=0,blocked=false;
    for(const r of rows){
      if(r.visible===false||Number(r.status)!==1||Number(r.expiry)<now||BigInt(r.filled)>=BigInt(r.quantity))continue;
      const p=BigInt(r.price),n=BigInt(r.quantity)-BigInt(r.filled);
      if(account&&String(r.maker).toLowerCase()===account.toLowerCase()){
        if(!limit||(buy?limit>=p:limit<=p))blocked=true;
        break;
      }
      if(++steps>8)break;
      if(!best)best=p;
      if(limit&&(buy?p>limit:p<limit))break;
      const take=size-matched<n?size-matched:n,amount=p*take/D;
      available+=n;
      if(amount>0n){matched+=take;gross+=amount;fee+=amount/200n;}
    }
    return {best,matched,available,gross,fee,net:buy?gross+fee:gross-fee,remaining:size-matched,blocked,limited:steps>8};
  }
  const node=(tag,txt,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el;};
  const btn=(text,fn)=>{const b=node('button',text,'mw-lite');b.type='button';b.onclick=e=>{e.preventDefault();e.stopPropagation();fn();};return b;};
  const fmt=(v,d)=>root.ethers.formatUnits(v,d).replace(/\.0$/,'');
  function date(t){
    const ms=Number(t)*1000,day=new Date(ms),age=Math.max(0,Math.floor((Date.now()-ms)/60000));
    return day.toLocaleString(L('zh-CN','en-GB'),{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})+' · '+
      (age<1?L('刚刚','now'):age<60?age+L('分钟前','m ago'):age<1440?Math.floor(age/60)+L('小时前','h ago'):Math.floor(age/1440)+L('天前','d ago'));
  }
  function fill(el,value){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}
  const tickets=new WeakMap(),plans=new WeakMap(),seenAt=new WeakMap();
  const notice=detail=>root.dispatchEvent(new CustomEvent('mw:notice',{detail}));
  const keyOf=(symbol,pair,side,account)=>['mw.limit',symbol,pair,side,account?.toLowerCase()||'public'].join('.');
  function paint(t){
    tickets.set(t.host,t);
    const {host,side,pair,unit,symbol,price,quantity,rows,decimals:d,account}=t;
    const grid=host.querySelector('.hs-workspace'), anchor=host.querySelector('.hs-types');
    if(!anchor||!grid)return;
    grid.classList.toggle('mw-thin',(t.trades?.length||0)<2);
    let box=grid.querySelector('.mw-depth');
    if(!box){box=node('div',null,'mw-depth');box.translate=false;anchor.after(box);}
    const buy=side==='buy',p=parse(price.value.trim(),d),q=parse(quantity.value.trim(),18);
    const now=Math.max(Math.floor(Date.now()/1000),Number(t.stamp)||0);
    if(Array.isArray(rows)&&!seenAt.has(rows))seenAt.set(rows,now);
    const fresh=!t.stale&&Array.isArray(rows)&&now-(Number(t.stamp)||seenAt.get(rows))<90;
    const z=estimate(fresh?rows:[],account,buy,p,q,now),k=keyOf(symbol,pair,side,account);
    const main=node('div',null,'mw-line'),frag=document.createDocumentFragment();
    let target='';try{target=localStorage.getItem(k)||'';}catch{}
    if(z.best&&target&&parse(target,d)>0n&&(buy?z.best<=parse(target,d):z.best>=parse(target,d))){
      notice({id:k+'-'+target,title:L('已到目标价','Price reached'),detail:symbol+' / '+unit+' · '+fmt(z.best,d)+' '+unit});
      try{localStorage.removeItem(k);}catch{}target='';
    }
    if(z.best){
      main.append(btn((buy?L('最低卖价 ','Best ask '):L('最高买价 ','Best bid '))+fmt(z.best,d)+' '+unit,()=>fill(price,fmt(z.best,d))));
    }else main.append(node('span',!fresh?(t.stale||rows?L('盘口更新中','Updating book'):L('读取盘口中','Loading book')):z.blocked?L('对手盘有本人的挂单','Own order in book'):t.partial?L('本批无对手单','No match in this batch'):buy?L('暂无卖单，可挂单等待','No asks · place a limit order'):L('暂无买单，可挂单等待','No bids · place a limit order')));
    const watch=btn(target?L('取消提醒 ','Remove ')+target:L('到价提醒','Price alert'),()=>{
      try{
        if(target)localStorage.removeItem(k);
        else if(p>0n)localStorage.setItem(k,fmt(p,d));
        else{price.focus();box.append(node('span',L('先在价格栏填写目标价','Enter a target price first')));return;}
        paint(t);
      }catch{box.append(node('span',L('浏览器未开启本地存储','Local storage unavailable')));}
    });
    watch.title=L('按输入价格，在本交易页打开时提醒','Uses your price while this market is open');
    main.append(watch);frag.append(main);
    if(fresh&&z.best)frag.append(node('span',(p?L('按此价格可匹配约 ','Within limit ≈ '):L('已读盘口可匹配约 ','Visible depth ≈ '))+fmt(z.available,18)+' '+symbol));
    if(fresh&&p&&q){
      const fee=fmt(z.fee,d),value=fmt(z.net,d);
      frag.append(node('strong',L('预计成交 ','Est. fill ')+fmt(z.matched,18)+' '+symbol+' · '+(buy?L('支出 ','Pay '):L('实收 ','Receive '))+value+' '+unit));
      frag.append(node('span',L('含交易费 ','Incl. fee ')+fee+' '+unit+L(' · 余量 ',' · Left ')+fmt(z.remaining,18)+' '+symbol));
      if(z.remaining&&buy)frag.append(node('span',L('余量按限价预留约 ','Remaining reserve ≈ ')+fmt((z.remaining*p/D)*201n/200n,d)+' '+unit));
      if(z.blocked)frag.append(node('span',L('遇本人挂单可能停止撮合','Self-trade protection may stop matching')));
    }
    if(t.partial||z.limited)frag.append(node('span',L('仅估算当前可读前 8 档','Estimate for up to 8 visible orders')));
    if(target)frag.append(node('span',(buy?'≤ ':'≥ ')+target+' '+unit+L(' · 本页打开时提醒',' · While this market is open')));
    const identity=[symbol,account,pair,side].join('/');
    if(box.dataset.market!==identity||box.innerHTML!==Array.from(frag.childNodes).map(n=>n.outerHTML).join('')){
      box.dataset.market=identity;box.replaceChildren(frag);
    }
  }
  function orders({host,where,scope,symbol,account,rows,partial}){
    if(!where)return;
    host.querySelector('.mw-bulk')?.remove();
    if(!account||scope==='trades')return;
    const id=symbol+':'+account.toLowerCase();
    if(root.MWOwner?.getAccount()?.toLowerCase()===account.toLowerCase()){
      try{
        const key='mw.fills.'+id,previous=JSON.parse(localStorage.getItem(key)||'{}');
        let changed=false;
        for(const o of rows){
          if(o.maker?.toLowerCase()!==account.toLowerCase())continue;
          const ref=String(o.id),amount=BigInt(o.filled);
          if(previous[ref]!=null&&amount>BigInt(previous[ref]))notice({
            id:'fill:'+id+':'+ref+':'+amount,title:amount===BigInt(o.quantity)?L('全部成交','Filled'):L('部分成交','Partially filled'),
            detail:'#'+ref+' · '+(o.bid?L('买入 ','Bought '):L('卖出 ','Sold '))+fmt(amount-BigInt(previous[ref]),18)+' '+symbol
          });
          if(previous[ref]==null||amount>BigInt(previous[ref])){previous[ref]=String(amount);changed=true;}
        }
        if(changed)localStorage.setItem(key,JSON.stringify(Object.fromEntries(Object.entries(previous).slice(-300))));
      }catch{}
    }
    let plan=plans.get(host);
    if(plan?.id!==id){plan={id};plans.set(host,plan);}
    const byId=new Map(rows.map(o=>[String(o.id),o]));
    const buttons=[...where.querySelectorAll('[data-hs-cancel],[data-mw-cancel]')];
    const find=b=>byId.get(b.dataset.hsCancel||b.dataset.mwCancel);
    const bar=node('div',null,'mw-bulk');bar.translate=false;
    const refresh=()=>orders({host,where,scope,symbol,account,rows,partial});
    function restore(o){
      const t=tickets.get(host),s=host.querySelector('#hs-pair,[data-xspot="pair"]');
      if(!t||!s||!o.pair||t.account?.toLowerCase()!==account.toLowerCase()||t.symbol!==symbol)return;
      if(s.value!==o.pair){s.value=o.pair;s.dispatchEvent(new Event('change',{bubbles:true}));}
      host.querySelector('[data-hs-side="'+(o.bid?'buy':'sell')+'"]')?.click();
      host.querySelector('[data-hs-kind="limit"]')?.click();
      fill(t.quantity,fmt(BigInt(o.quantity)-BigInt(o.filled),18));fill(t.price,fmt(o.price,o.decimals));t.price.focus();t.price.select();plan.edit=null;refresh();
    }
    for(const b of buttons){
      const o=find(b);if(!o)continue;
      const parent=b.parentElement;
      parent.querySelector('.mw-reprice')?.remove();
      const edit=btn(L('撤单改价','Cancel & edit'),()=>{plan.edit=String(o.id);b.click();});
      edit.classList.add('mw-reprice');edit.translate=false;edit.disabled=b.disabled;parent.append(edit);
      if(plan.edit===String(o.id)&&!b.disabled)edit.title=L('确认撤单后可重新填写','Refill after confirmed cancellation');
    }
    if(plan.edit){
      const row=byId.get(plan.edit);
      if(row&&Number(row.status)===3&&BigInt(row.quantity)>BigInt(row.filled)){
        bar.append(btn('#'+plan.edit+L(' 已撤，填入剩余数量改价',' cancelled · edit remainder'),()=>restore(row)));
      }else if(row&&Number(row.status)!==1)plan.edit=null;
    }
    if(scope==='current'&&buttons.length>=1){
      const live=buttons.filter(b=>find(b));
      if(plan.queue){
        const open=live.filter(b=>plan.queue.includes(String(find(b).id)));
        if(open.length)bar.append(btn(L('核对撤单 ','Review cancellation ')+'#'+find(open[0]).id+' · '+open.length+L(' 笔待处理',' left'),()=>open[0].click()),
          btn(L('结束','Stop'),()=>{plan.queue=null;refresh();}));
        else plan.queue=null;
      }
      if(!plan.queue&&live.length>1)bar.append(btn((partial?L('撤销本批','Cancel this batch'):L('撤销全部','Cancel all'))+' ('+live.length+')',()=>{
        plan.queue=live.map(b=>String(find(b).id));refresh();
      }));
      if(plan.queue)bar.append(node('span',L('逐笔确认，撤单成功后再处理下一笔','Confirm each cancellation in your wallet')));
    }
    if(bar.childElementCount)where.before(bar);
  }
  const safe=fn=>args=>{try{return fn(args);}catch{}};
  root.MWSpot=Object.freeze({paint:safe(paint),orders:safe(orders),date,estimate});
})(globalThis);
