'use strict';

// Loaded after the classic miner application. Read through its verified customer
// endpoints. Every financial action goes back through the existing review UI.
(function (root) {
  const L = (zh, en) => /^en\b/i.test(document.documentElement.lang) ? en : zh;
  const ok = value => { if (!value) throw Error(L('记录未核验，请刷新后重试。', 'Could not verify this record. Refresh and retry.')); };
  const same = (a,b) => /^0x[0-9a-f]{40}$/i.test(a) && a.toLowerCase() === String(b).toLowerCase();
  const uint = x => { ok(/^\d{1,78}$/.test(String(x))); return BigInt(x); };
  const integer = x => { const n = Number(uint(x)); ok(Number.isSafeInteger(n) && n > 0); return n; };
  const units = (value,asset='BEM') => {
    const n = uint(value), d = asset === 'BEM' ? 8 : 18, base = 10n ** BigInt(d);
    const f = String(n%base).padStart(d,'0').replace(/0+$/, '');
    return String(n/base) + (f ? '.'+f : '');
  };
  const token = addr => { ok(same(addr,ethers.ZeroAddress) || same(addr,protocol().bem)); return same(addr,protocol().bem)?'BEM':'BNB'; };
  const miner = s => V.minerName(s.collection,protocol()) + ' #' + s.tokenId;
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  const getAccount = () => chain===56 && !isManagement() && walletState.status==='connected' && account ? account : '';
  const toast = error => notice(V.friendlyError(error),true);
  const action = (label,fn) => ({action:label,run:fn});
  const routes = {h:'/api/hashpool-next/app/',miner:'/api/miner-collateral/app/'};
  let current, openIncome;

  function checkIdle() {
    const host = workspaceActive?.host;
    if (busy || operationJob || host?.getAttribute('aria-busy')==='true' || host?.querySelector('dialog[open]'))
      throw Error(L('请先处理当前操作。','Finish the current action first.'));
  }
  // Navigate to the existing review controls. Never click a transaction button.
  function openP2P(mode,scope,asset,cursor) {
    checkIdle();
    ok(P2PView.preferences(localStorage,account,{mode,scope,asset,cursor:String(cursor)}));
    if (view==='p2p') { workspaceDispose(); render(); }
    else location.hash='p2p';
  }
  function initialTab(area) {
    if (area==='power' && openIncome && flowCurrent(openIncome)) {
      openIncome=null;
      return 'earnings';
    }
    return 'inventory';
  }
  async function openH(target) {
    checkIdle();
    const ctx=flowContext();
    openIncome=ctx;
    myWorkspaceSection='power';
    if (view==='my') { workspaceDispose(); render(); }
    else location.hash='my';
    // Walk only the read-only pages the owner asked to see. Stop on navigation,
    // changed cursor, stale response or wallet switch. No claim is pre-submitted.
    const end=Date.now()+45000;
    let next='1', host;
    while(Date.now()<end && location.hash==='#my' && flowCurrent(ctx)) {
      await pause(140);
      if(!flowCurrent(ctx) || view!=='my' || myWorkspaceSection!=='power')return;
      if(!host)host=workspaceActive?.host;
      if(!host || host!==workspaceActive?.host)return;
      const state=workspaceActive.apps[0]?.getState?.();
      if(!state || state.tab!=='earnings')return;
      if(state.busy || !state.state)continue;
      if(String(state.cursor)!==next)return;
      if(next===String(target)) { host.querySelector('.hn-toolbar')?.scrollIntoView({block:'center'}); return; }
      const button=host.querySelector('[data-hn-action="next"]');
      if(!button || button.disabled || !state.state.next || uint(state.state.next)>uint(target))break;
      next=String(state.state.next);
      button.click();
    }
    if(flowCurrent(ctx) && view==='my')notice(L('该批次已变化，请刷新收益。','This batch changed. Refresh earnings.'),true);
  }

  function shareCard(s,html) {
    const missing=s.total-s.held;
    return missing>0 ? html.replace('同机在售份额',L('凑齐整机 · 还差 '+missing+' 份','Complete miner · '+missing+' to go')):html;
  }
  function collect(s) {
    if(!s?.held || s.held>=s.total || !getAccount())return '';
    const n=s.total-s.held;
    return '<p>'+esc(L('还差 '+n+' 份可凑齐整机。按币种查找同一凭证的全部挂单，逐笔核对后购买。','Find the remaining '+n+' shares by currency. Review each purchase separately.'))+'</p><div class="actions">'+
      ['BNB','BEM'].map(a=>btn(L('查找 '+a+' 挂单','Find '+a+' listings'),'lowest',s.id+':'+(a==='BNB'?ethers.ZeroAddress:protocol().bem))).join('')+'</div>';
  }

  // Show the warning inside the editable form so the existing draft machinery
  // keeps recipient, quantity and price when the owner elects to harvest first.
  async function remind(node,origin,context,persist) {
    if(!getAccount() || !['gift','list','acceptBid'].includes(origin?.action) || !flowCurrent(context))return;
    const box=document.createElement('div');
    box.className='note warning';
    box.textContent=L('未分发的 BEM 随份额转移，已分配的待到账款仍归原受益人。','Undistributed BEM moves with the shares. Allocated payments stay with the original beneficiary.');
    node.prepend(box);
    try {
      const id=integer(origin.id);
      const series=origin.action==='acceptBid'?integer((await contract('exchange').bids(id)).series):id;
      if(!node.isConnected || !flowCurrent(context))return;
      const expected=uint(await contract('shares').expected(series,context.account));
      if(!node.isConnected || !flowCurrent(context))return;
      box.append(document.createTextNode(L(' 当前预计可收 ',' Estimated now ') + units(expected)+' BEM'));
      if(!expected || data?.paused || seriesById(series)?.quarantined)return;
      const b=document.createElement('button');
      b.type='button'; b.className='btn secondary';
      b.textContent=L('先收 BEM，保留填写内容','Claim BEM first and save draft');
      box.append(b);
      b.addEventListener('click',async()=>{
        if(busy || !flowCurrent(context) || !node.isConnected || node.querySelector('[type=submit]')?.disabled)return;
        const submit=node.querySelector('[type=submit]');
        b.disabled=submit.disabled=true;
        try {
          persist();
          await handle('claim',String(series),{action:origin.action,id:String(id)});
        } catch(error) { toast(error); }
        finally { if(node.isConnected)b.disabled=submit.disabled=false; }
      });
    }catch { if(node.isConnected && flowCurrent(context))box.append(document.createTextNode(L(' 暂时无法核对金额。',' Amount unavailable.'))); }
  }
  function afterHarvest(options) {
    const follow=options.metadata?.ownerFollow,ctx=options.context;
    if(!follow || !ctx || !flowCurrent(ctx) || options.metadata.kind!=='harvest')return;
    const batch=follow.action==='batch';
    if(batch ? (options.metadata.mode!=='batch' || !Array.isArray(follow.remaining) || !follow.remaining.length || follow.remaining.some(id=>!/^[1-9]\d*$/.test(id)))
      : (options.metadata.mode!=='claim' || !['list','gift','acceptBid'].includes(follow.action) || !/^[1-9]\d*$/.test(follow.id)))return;
    const host=document.querySelector('#dialog-body');
    if(!host)return;
    const b=document.createElement('button');
    b.type='button'; b.className='btn';
    b.textContent=batch ? L('核对下一批份额收益','Review next batch') : follow.action==='gift'?L('继续转赠','Resume gift'):L('继续出售','Resume sale');
    b.addEventListener('click',async()=>{
      if(busy || !flowCurrent(ctx))return;
      b.disabled=true;
      try { await handle(follow.action,follow.id||'',batch?follow:undefined); }
      catch(error) { toast(error); }
      finally { if(b.isConnected)b.disabled=false; }
    });
    host.append(b);
  }

  // Closed bids have no reliable timestamp in the contract storage. Keep them
  // out of transaction history. Only actual fills come from the trade index.
  let book;
  const bidsLabel=()=>L('我的求购','My bids');
  function bidBook(ctx) {
    const identity=[ctx.account.toLowerCase(),ctx.walletVersion,ctx.exchange,ctx.block].join(':');
    if(book?.identity===identity)return book;
    const b={identity,rows:[],total:null,left:null,complete:false};
    book=b;
    return b;
  }
  async function readBids(ctx,b) {
    if(b.complete)return;
    if(b.job)return b.job;
    b.job=(async()=>{
      const exchange=contract('exchange'),at={blockTag:ctx.block};
      ok(same(exchange.target,ctx.exchange) && Number((await provider.getNetwork()).chainId)===56 && ctx.active());
      if(b.left===null) {
        b.total=integer(await exchange.nextBid(at))-1;
        b.left=b.total;
      }
      const stop=Math.max(0,b.left-12);
      while(b.left>stop && ctx.active()) {
        const ids=b.left-stop>1?[b.left,b.left-1]:[b.left];
        const values=await Promise.all(ids.map(id=>exchange.bids(id,at)));
        ok(ctx.active());
        const rows=[];
        for(let i=0;i<ids.length;i++) {
          const v=values[i];
          ok(same(v.buyer,v.buyer));
          if(!same(v.buyer,ctx.account))continue;
          const series=integer(v.series),asset=token(v.asset),deadline=integer(v.deadline),closed=v.closed;
          const remaining=Number(uint(v.remaining)),escrow=uint(v.escrow);
          ok(typeof closed==='boolean' && remaining<=20 && uint(v.unitPrice)>0n && (closed?escrow===0n:remaining>0 && escrow>0n));
          rows.push({id:ids[i],series,asset,remaining,deadline,closed,price:units(v.unitPrice,asset),amount:units(escrow,asset)});
        }
        b.rows.push(...rows);
        b.left-=ids.length;
      }
      b.complete=b.left===0;
    })().finally(()=>{b.job=null;});
    return b.job;
  }
  function bidLine(v) {
    const s=seriesById(v.series);
    const identity=s?miner(s):L('凭证 #','Series #')+v.series;
    return identity+' · '+v.price+' '+v.asset+L(' / 份',' / share')+' · '+
      (v.closed?(v.remaining?L('已关闭','Closed'):L('已成交','Filled')):
        L('剩余 '+v.remaining+' 份 · 锁定 ','Open '+v.remaining+' · Locked ')+v.amount+' '+v.asset);
  }
  async function bids() {
    try {
      checkIdle();
      if(!getAccount())return handle('connect');
      if(!data?.ready) { notice(L('请等待市场读取完成。','Waiting for market data.')); return; }
      const ctx=context(),b=bidBook(ctx);
      open(bidsLabel(),'<section data-owner-book></section>');
      const host=document.querySelector('[data-owner-book]');
      const active=ctx.active;
      ctx.active=()=>active() && host.isConnected && document.querySelector('#dialog').open;
      async function show(read) {
        if(!ctx.active())return;
        let failed=false;
        if(read || b.job) {
          host.textContent=L('正在核对当前市场的求购记录…','Checking bids on the current exchange…');
          try { await readBids(ctx,b); }catch { failed=true; }
        }
        if(!ctx.active())return;
        const now=Math.max(Math.floor(Date.now()/1000),ctx.snapshot.timestamp);
        host.innerHTML='<p>'+esc(L('仅当前份额市场 · 确认区块 ','Current exchange · Confirmed block ')+ctx.block)+
          (b.left===null?'':' · '+(b.total-b.left)+' / '+b.total)+'</p>'+
          (b.rows.length?'':b.complete?'<p>'+esc(L('当前市场没有本人求购。','No bids for this wallet.'))+'</p>':'')+
          b.rows.map(v=>'<section class="card"><strong>#'+v.id+' · '+esc(bidLine(v))+'</strong>'+
            row(L('到期','Expiry'),new Date(v.deadline*1000).toLocaleString())+
            (v.closed?'':btn(v.deadline<=now?L('取回过期锁款','Recover expired bid'):L('撤销并退回未成交款','Cancel and recover funds'),'cancelBid',v.id))+'</section>').join('')+
          (b.complete?'':'<p class="muted">'+esc(failed?L('读取中断，已保留核验结果。','Read interrupted. Verified records retained.'):L('还未读完，未显示不代表没有求购。','More bids remain to be checked.'))+'</p><button type="button" class="btn" data-owner-more>'+esc(L('继续核对','Check more'))+'</button>');
        host.querySelector('[data-owner-more]')?.addEventListener('click',()=>void show(true),{once:true});
      }
      await show(b.total===null);
    }catch(error) { toast(error); }
  }

  function context(signal) {
    const c={...flowContext(),signal,block:integer(data.index.block),snapshot:data,exchange:data.contracts.exchange,campaign:data.contracts.campaigns};
    C.assertIssuedState(data,manifest,56);
    c.active=()=>!signal?.aborted && flowCurrent(c) && same(c.account,getAccount()) &&
      data?.ready && same(c.exchange,data.contracts.exchange) && same(c.campaign,data.contracts.campaigns);
    c.get=async url=>{
      ok(c.active());
      const cancel=typeof AbortSignal.any==='function' && signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):undefined;
      const response=await api(url,cancel?{signal:cancel}:undefined);
      ok(c.active());
      return response;
    };
    return c;
  }
  function wants(kind) {
    return !!current?.kinds.has(kind) && current.active();
  }
  function notifyOwner(id,title,detail) {
    root.dispatchEvent(new CustomEvent('mw:notice',{detail:{id,title,detail}}));
  }
  // Receipt evidence must resolve to this wallet and a known campaign contract.
  // A contribution or a refund request by itself proves neither delivery.
  function groupReceipt(options,hash) {
    try {
      const {result:r,context:c,approvalOnly}=options;
      if(approvalOnly || !r?.confirmed || !c || !flowCurrent(c) || !same(c.account,getAccount()) ||
        !same(r.transactionFrom,c.account) || !/^0x[0-9a-f]{64}$/i.test(hash))return;
      const target=r.transactionTo;
      const original=same(target,c.campaignAddress) && same(target,manifest.networks[56].records.campaigns?.address);
      if(!original && !Firsto.interfaces()[target.toLowerCase()]?.hasEvent('CampaignCreated'))return;
      const name=original?'TapeOut':'Firsto';
      for(const v of r.nativePayments||[]) {
        if(!same(v.emitter,target) || !same(v.to,c.account) || ![0,1].includes(v.kind) || v.delivered!==true || uint(v.amount)===0n)continue;
        notifyOwner('refund:'+hash+':'+integer(v.campaign),L('拼单退款到账','Campaign refund received'),
          name+' #'+v.campaign+' · '+units(v.amount,'BNB')+(v.wrapped?' WBNB':' BNB'));
      }
      for(const v of r.shareTransfers||[]) {
        if(!same(v.emitter,c.sharesAddress) || !same(v.from,target) || !same(v.to,c.account) || !uint(v.quantity))continue;
        notifyOwner('delivery:'+hash+':'+integer(v.series),L('拼单份额到账','Campaign shares received'),
          name+' · '+L('凭证 #','Series #')+v.series+' × '+uint(v.quantity));
      }
    }catch { /* Notifications never interrupt receipt handling. */ }
  }
  function groupOutcomes(ctx) {
    // The confirmed campaign snapshot also covers jobs run by an executor.
    // Announce the group outcome, not a wallet payment without its receipt.
    if(!ctx.active())return;
    for(const p of ctx.snapshot.campaigns||[]) {
      if(![2,4].includes(p.state) || !Number.isSafeInteger(p.id) || p.id<1 ||
        !Number.isSafeInteger(p.myUnits) || p.myUnits<=0 || p.myUnits>p.parts ||
        (p.contract && !same(p.contract,ctx.campaign)) || p.source==='firsto' ||
        ![protocol().tapeOut,protocol().behemoth].some(a=>same(a,p.collection)))continue;
      notifyOwner('campaign:'+ctx.campaign+':'+p.id+':'+p.state,
        p.state===2?L('拼单采购完成','Group purchase completed'):L('拼单退款流程完成','Campaign refund process completed'),
        miner(p)+' · #'+p.id+' · '+L('认购 ','Subscribed ')+p.myUnits+' · '+L('核验区块 ','Verified block ')+ctx.block);
    }
  }
  async function load({account:address,signal,publish}) {
    if(!same(address,getAccount()) || signal?.aborted)return;
    const version=walletVersion;
    for(let i=0;i<100 && !data?.ready;i++) {
      if(signal?.aborted || version!==walletVersion || !same(address,getAccount()) || loadFailure)break;
      await pause(200);
    }
    if(signal?.aborted || version!==walletVersion || !same(address,getAccount()))return;
    if(!data?.ready) {
      publish({partial:true,tasks:[],rewards:[],activity:[],note:L('市场快照未就绪，请稍后刷新。','Market snapshot unavailable. Refresh to retry.')});
      return;
    }
    const ctx=context(signal),live=ctx.active;
    current=ctx;
    ctx.active=()=>current===ctx && live();
    ctx.kinds=new Set();
    const tasks=new Map(),rewards=new Map(),activity=new Map(),assets=new Map(),sources=[];
    const holding=(key,title,amount,asset)=>assets.set(key,{title,amount,asset});
    for(const [key,asset] of [['balance','BNB'],['bemBalance','BEM']]) {
      if(/^\d{1,78}$/.test(ctx.snapshot[key]))holding(key,L('钱包余额','Wallet'),units(ctx.snapshot[key],asset),asset);
    }
    const task=(id,title,detail,kind,cta={},due)=>tasks.set(id,{id,title,detail,kind,...cta,...(due?{due}:{})});
    const reward=(id,title,n,cta={})=>rewards.set(id,{id,title,asset:'BEM',amount:n==null?null:units(n),...cta});
    const run=(label,fn)=>action(label,async()=>{
      try {
        ok(live());
        checkIdle();
        await fn();
      }catch(error) { toast(error); }
    });
    const go=(label,a,id='')=>run(label,()=>handle(a,String(id)));
    const source=(label,read)=>sources.push({label,read,complete:false});
    const nextPage=Symbol('next');
    const now=Math.max(Math.floor(Date.now()/1000),ctx.snapshot.timestamp);
    let working=false;
    function emit() {
      if(!ctx.active())return;
      const left=sources.filter(s=>!s.complete);
      const errors=left.filter(s=>s.error);
      const note=errors.length?L('暂未核验 ','Unavailable ')+errors.map(s=>s.label).join(' · '):
        left.length?(working?L('核对中 ','Checking '):L('尚未读完 ','More to check '))+left.map(s=>s.label).join(' · '):'';
      publish({tasks:[...tasks.values()],rewards:[...rewards.values()],activity:[...activity.values()],assets:[...assets.values()],partial:!!left.length,note,
        more:!working && left.length ? advance:undefined});
    }
    async function advance() {
      if(working || !ctx.active())return;
      working=true;
      const queue=sources.filter(s=>!s.complete);
      emit();
      async function worker() {
        while(queue.length && ctx.active()) {
          const s=queue.shift();
          s.error=false;
          try {
            // Only advance rows with a verified next page. Never retry errors,
            // unavailable rows or paused owner queries in this automatic pass.
            for(let round=0;round<3 && ctx.active();round++) {
              const result=await s.read();
              if(result!==nextPage) { s.complete=!!result; break; }
              if(document.hidden || round===2)break;
              emit();
              await pause(120);
            }
          }
          catch { s.error=true; }
          emit();
        }
      }
      try { await Promise.all([worker(),worker(),worker()]); }
      finally { working=false; emit(); }
    }

    source(L('待处理款','Credits'),async()=>{
      const snapshot=ctx.snapshot;
      const pending=pendingOperation(),receipt=pendingReceipt();
      if(pending || MinerReceiptFlow.unresolved(receipt,56,ctx.account))
        task('receipt',L('原交易待核验','Pending transaction'),L('先查原交易，避免重复提交。','Verify before submitting again.'),'other',
          go(L('查进度','Check status'),pending && !pending.hash?'operationProgress':'checkReceipt'));
      const recover=go(L('核对收款','Review credits'),'pendingFunds');
      for(const [key,title] of [['credits',L('交易待到账款','Market credits')],['legacyCredits',L('旧版待提取款','Legacy credits')]]) {
        for(const v of snapshot[key])if(uint(v.amount)>0n) {
          const asset=token(v.asset);
          task(key+asset,title,units(v.amount,asset)+' '+asset,'refund',recover);
        }
      }
      if(uint(snapshot.campaignCredit)>0n)task('campaign-credit',L('拼单待收款','Campaign credit'),units(snapshot.campaignCredit,'BNB')+' BNB','refund',recover);
      return true;
    });

    // Share the main app's range scanner. It already validates the 12-confirmation
    // cursor, chain, owner and all three contract addresses before publishing rows.
    async function customers(kind) {
      ctx.kinds.add(kind);
      try {
        let q=customerQuery(kind);
        if(!q.running && (!q.result?.complete || q.result.block<ctx.block || q.status!=='ready'))
          await loadCustomerQuery(kind,!!q.result?.complete);
        for(let i=0;i<160 && customerQuery(kind).running && ctx.active();i++)await pause(150);
        q=customerQuery(kind);
        ok(ctx.active() && q.result && q.result.block>=ctx.block);
        return q.result;
      } finally { ctx.kinds.delete(kind); }
    }
    source(L('份额','Shares'),async()=>{
      const r=await customers('series');
      let sum=0n,count=0,held=0n;
      for(const s of r.rows) {
        const debt=uint(s.debt);
        if(!s.redeemed)held+=uint(s.held);
        if(debt>0n)task('debt-'+s.id,L('已分配 BEM 待到账','Allocated BEM pending'),miner(s)+' · '+units(debt)+' BEM','income',go(L('重试到账','Retry payment'),'retry',s.id));
        if(!s.held || s.redeemed || s.quarantined || r.paused || ctx.snapshot.paused)continue;
        const expected=uint(s.expected);
        if(expected>0n) { sum+=expected; count++; }
      }
      holding('shares',r.complete?L('矿机份额','Miner shares'):L('已核验份额','Verified shares'),String(held),L('份','shares'));
      if(count)reward('shares',L('份额预计可收 · '+count+' 台','Shares · '+count+' miners'),sum,go(L('分批核对','Review batches'),'batch'));
      return r.complete;
    });
    source(L('拼单','Campaigns'),async()=>{
      groupOutcomes(ctx);
      const r=await customers('tasks');
      for(const p of r.rows) {
        const refund=p.state===3 && uint(p.paidIn)>0n;
        task('campaign-'+p.source+'-'+p.id,refund?L('拼单退款待核对','Check campaign refund'):L('拼单待处理','Campaign follow-up'),
          miner(p)+(refund?' · '+units(p.paidIn,'BNB')+' BNB':'')+' · #'+p.id,refund?'refund':'other',
          go(L('查看进度','Review'),p.source==='firsto'?'firstoCampaign':'campaign',p.id));
      }
      return r.complete;
    });

    let ownedReset=false;
    source(L('整机','Whole miners'),async()=>{
      // Reuse any in-progress inventory pass. An independent query never writes
      // into the live inventory, which has its own ticket and reset lifecycle.
      let r=ownedView.result;
      const scanning=ownedView.status==='loading'||ownedView.autoSearching;
      if(scanning && !r)return false;
      if(!scanning && (ownedReset || !r?.complete || r.detailsPending || r.block<ctx.block)) {
        r=await ctx.get('/api/owned-miners?chain=56&address='+ctx.account+'&reset='+(ownedReset?1:0)+'&kind=progressive');
      }
      V.ownedResponse(r,viewContext());
      ownedReset=r.block<ctx.block || !!r.exhausted && !r.complete;
      if(r.block<ctx.block)return false;
      holding('whole',L('钱包整机','Whole miners'),String(r.total),L('台','miners'));
      let known=true;
      for(const m of r.rows) {
        if(m.activeSeries==null || m.activeSeries==='0' && m.pendingBem==null)known=false;
        if(m.activeSeries!=='0' || m.pendingBem==null || uint(m.pendingBem)===0n)continue;
        const key=m.collection+':'+m.tokenId;
        reward('whole-'+key,L('整机 · ','Whole · ')+miner(m),m.pendingBem,go(L('核对领取','Review claim'),'wholeClaim',key));
      }
      if(!scanning && (r.detailsPending || !r.complete && !r.exhausted))return nextPage;
      return r.complete && !r.detailsPending && known;
    });
    const bidState=bidBook(ctx);
    source(bidsLabel(),async()=>{
      await readBids(ctx,bidState);
      for(const v of bidState.rows)if(!v.closed)task('bid-'+v.id,bidsLabel()+' #'+v.id,bidLine(v),'order',
        go(v.deadline<=now?L('取回过期锁款','Recover locked funds'):L('撤销求购','Cancel bid'),'cancelBid',v.id),v.deadline);
      return bidState.complete;
    });

    // Keep separate cursors for the two lending contracts: loan numbers overlap.
    // Match each snapshot to the version pins used by HashpoolNextUI.
    const status={};
    async function snapshot(module,tab,cursor) {
      const prefix=routes[module];
      if(!status[module])status[module]=ctx.get(prefix+'status').catch(error=>{ delete status[module]; throw error; });
      const s=await status[module],ext=module==='miner';
      ok(s.chainId===56 && s.planHash && (ext?
        s.planHash===MinerCollateralCore.P.planHash && s.artifactHash===MinerCollateralCore.P.artifactHash:
        s.deployed && s.artifactHash===HashpoolSigningCore.ARTIFACT_SHA256));
      const r=await ctx.get(prefix+'snapshot?'+new URLSearchParams({tab,cursor,account:ctx.account}));
      ok(same(r.account,ctx.account) && (r.chainId===56 || ext && r.chainId==null) &&
        (r.planHash===s.planHash || ext && r.planHash==null) && (r.artifactHash===s.artifactHash || ext && r.artifactHash==null));
      ok(!r.next || uint(r.next)>uint(cursor));
      if(!ext && r.myH!=null)holding('h',L('钱包算力','Wallet hashrate'),units(r.myH,'H'),'H');
      if(!ext && r.myUsdt!=null)holding('usdt',L('钱包余额','Wallet'),units(r.myUsdt,'USDT'),'USDT');
      return r;
    }
    let hCursor='1';
    source(L('H 池收益','H pool'),async()=>{
      const cursor=hCursor,r=await snapshot('h','earnings',cursor);
      ok(Array.isArray(r.rows) && r.rows.length<=16);
      const cta=run(L('查看领取','Review claims'),()=>openH(cursor));
      let partial=false, sum=0n;
      const ids=new Set();
      for(const v of r.rows) {
        if(v.unavailable || v.claimable==null) { partial=true; continue; }
        const id=String(uint(v.id));
        ok(!ids.has(id)); ids.add(id);
        sum+=uint(v.claimable);
      }
      if(r.claimableComplete)ok(!partial && sum===uint(r.pageClaimable));
      if(r.prior!=null && uint(r.prior)>0n)
        reward('h-prior',L('转换前收入','Pre-conversion income'),r.prior,cta);
      if(sum)reward('h-'+cursor,L('H 池收益 · 从 #','H pool · from #')+cursor,sum,cta);
      if(partial || !r.claimableComplete || r.prior==null)return false;
      if(r.next)hCursor=String(r.next);
      return !r.next;
    });

    for(const module of ['h','miner']) {
      const ext=module==='miner',label=ext?L('矿机抵押','Miner collateral'):L('H / BEM 借贷','H / BEM loans');
      let cursor='1';
      source(label,async()=>{
        const start=cursor,r=await snapshot(module,'p2p',start);
        let partial=false;
        const cta=(asset,mode,scope)=>run(L('查看借贷','Review loans'),()=>openP2P(mode,scope,asset,start));
        for(const asset of ['BEM','USDT']) {
          const n=r[(ext?'proceeds':'lending')+(asset==='BEM'?'Bem':'Usdt')];
          if(n!=null && uint(n)>0n)task(module+'-credit-'+asset,label+' · '+L('待收款','Proceeds'),units(n,asset)+' '+asset,'refund',cta(asset,'lend','history'));
        }
        for(const type of ['loans','offers']) {
          ok(Array.isArray(r[type]));
          for(const item of r[type]) {
            if(item.unavailable) { partial=true; continue; }
            const v=item.value,offer=type==='offers',borrower=!offer && same(v.borrower,ctx.account);
            if(!borrower && !same(v.lender,ctx.account))continue;
            const status=Number(v.status),active=!offer && status===2,release=borrower && status===3 && !item.released;
            if(!active && !release && status!==1)continue;
            const asset=item.loanAsset;
            ok(['USDT','BEM'].includes(asset) && /^(?:m:)?[1-9]\d{0,77}$/.test(String(item.id)));
            const amount=active?(v.repayment || v.terms.repayment):v.terms.principal;
            const due=active?integer(v.dueAt):status===1 && v.terms.offerExpiry?integer(v.terms.offerExpiry):undefined;
            const state=release?L('待取回抵押物','Collect collateral'):
              active?(borrower?L('我的借款','Borrowed'):L('我的出借','Lent')):offer?L('出借资金托管中','Open lend offer'):L('借款申请','Loan request');
            const alert=item.risk?.warning?L(' · 抵押率预警',' · Collateral alert'):active && due<=now?L(' · 已到期',' · Due'):'';
            task(module+'-'+type+'-'+item.id,state+' #'+item.id+alert,label+' · '+(active?L('到期本息 ','Repayment '):L('本金 ','Principal '))+units(amount,asset)+' '+asset,
              'loan',cta(asset,borrower?'borrow':'lend',release?'collateral':'mine'),due);
          }
        }
        if(partial)return false;
        if(r.next) { cursor=String(r.next); return nextPage; }
        return true;
      });
    }

    if(root.HashpoolSpotCore){
      const spot=root.HashpoolSpotCore,base='/api/h-spot/app/',review=run(L('查看委托','Review orders'),()=>{location.hash='hashpool';});
      const verified=r=>ok(r.chainId===56&&r.artifactHash===spot.P.artifactHash&&same(r.account,ctx.account));
      let cursor='0';
      source(L('算力交易','Hashrate orders'),async()=>{
        const r=await ctx.get(base+'owned?'+new URLSearchParams({account:ctx.account,cursor}));
        verified(r);ok(Array.isArray(r.rows)&&r.rows.length<=16);uint(r.next);
        for(const o of r.rows){
          ok(same(o.maker,ctx.account)&&typeof o.bid==='boolean');
          if(uint(o.status)!==1n)continue;
          const left=uint(o.quantity)-uint(o.filled),asset=spot.symbol(o.asset);
          ok(left>0n&&asset!=='UNKNOWN');
          task('spot-'+uint(o.id),(o.bid?L('算力买单','Hashrate buy'):L('算力卖单','Hashrate sell'))+' #'+o.id,
            units(left,'H')+' H · '+units(o.price,asset)+' '+asset+'/H','order',o.bid?{...review,type:'bid'}:review,integer(o.expiry));
        }
        cursor=String(r.next);return cursor==='0';
      });
      source(L('算力交易款','Hashrate payments'),async()=>{
        const r=await ctx.get(base+'wallet?'+new URLSearchParams({account:ctx.account}));
        verified(r);
        for(const [asset,n] of [['BEM',r.creditBem],['BNB',r.creditBnb]])if(uint(n)>0n)
          task('spot-credit-'+asset,L('算力交易待收款','Hashrate credit'),units(n,asset)+' '+asset,'refund',review);
        return true;
      });
    }
    // Only use settled transfers in the income chart and net amounts in the
    // activity list. "pending" rows may already be represented by share debts.
    let incomePage=0,tradePage=0;
    source(L('到账记录','Income history'),async()=>{
      const filters={series:'',days:0,page:incomePage};
      const r=await ctx.get('/api/bem-history?chain=56&address='+ctx.account+'&page='+incomePage+'&series=&days=0');
      H.validate(r,{...incomeContext(),filters});
      ok(r.filters.page===incomePage && r.filters.series==='' && r.filters.days===0);
      for(const v of r.rows)if(v.delivered)activity.set(v.id,{id:v.id,ts:v.timestamp,asset:'BEM',amount:units(v.amount),
        title:L('份额收益到账','Share income'),kind:'income',detail:v.name+' #'+v.tokenId,hash:v.hash});
      if(r.complete && r.hasMore)incomePage++;
      return r.complete && !r.hasMore;
    });
    source(L('成交记录','Trades'),async()=>{
      const filters={scope:'mine',asset:'all',miner:'',days:0,page:tradePage};
      const r=await ctx.get('/api/share-trades?chain=56&scope=mine&asset=all&miner=&days=0&page='+tradePage+'&address='+ctx.account);
      ShareTradeView.validate(r,{...tradeContext(),filters});
      for(const v of r.rows) {
        const buy=same(v.buyer,ctx.account),asset=token(v.asset);
        activity.set(v.id,{id:v.id,ts:v.timestamp,asset,amount:units(buy?v.payment:v.sellerNet,asset),kind:buy?'buy':'sell',hash:v.hash,
          position:'Shares #'+v.tokenId+' · Series #'+v.series,quantity:String(v.quantity),
          title:buy?L('买入份额','Bought shares'):L('卖出份额','Sold shares'),detail:v.name+' #'+v.tokenId+' × '+v.quantity+
            (v.kind==='bid'?L(' · 求购 #',' · Bid #')+v.ref:'')});
      }
      if(r.complete && r.hasMore)tradePage++;
      return r.complete && !r.hasMore;
    });
    await advance();
  }

  // A short-lived display copy only. No addresses, order IDs, handlers or
  // contract objects are restored into the live market from browser storage.
  const marketKey='mineweave:56:public-listings:v1';
  const stockKey=()=>marketKey+':watch:'+(getAccount().toLowerCase()||'guest');
  function watching() {
    try { return Number(localStorage.getItem(stockKey()))||0; }catch { return 0; }
  }
  function emptyConfirmed() {
    if(chain!==56 || marketMine || marketQuery || marketAsset!=='all' || !data?.ready)return false;
    const q=customerQuery('orders');
    return q.status==='ready' && q.result?.complete && q.result?.readOnly && q.result.rows.length===0;
  }
  function stockToggle() {
    if(!emptyConfirmed())return;
    try {
      if(watching())localStorage.removeItem(stockKey());
      else localStorage.setItem(stockKey(),String(integer(customerQuery('orders').result.block)));
      paintCustomerQuery('orders');
    }catch { notice(L('无法保存提醒，请检查本机存储。','Cannot save the alert. Check browser storage.'),true); }
  }
  function saveMarket(r) {
    try {
      if(chain!==56 || r.chainId!==56 || !r.readOnly || !r.complete || r.mine || r.asset!=='all' || r.query)return;
      const rows=r.rows.filter(o=>o.available>0).slice(0,6).map(o=>({
        pool:same(o.collection,protocol().tapeOut)?'TapeOut':'Behemoth',
        tokenId:String(uint(o.tokenId)),asset:token(o.asset),price:String(uint(o.unitPrice)),
        available:integer(o.available),deadline:integer(o.deadline)
      }));
      localStorage.setItem(marketKey,JSON.stringify({at:Date.now(),block:integer(r.block),rows,empty:r.rows.length===0}));
      const start=watching();
      if(!start || r.block<=start || !r.rows.some(o=>o.available>0 && Number(o.deadline)*1000>Date.now() && !same(o.seller,getAccount())))return;
      const title=L('份额市场有货了','Shares are available');
      notifyOwner('stock:56:'+start,title,L('已核验到可购买挂单 · 区块 ','Listings found · Block ')+r.block);
      localStorage.removeItem(stockKey());
      if(view==='market' && !busy && !document.querySelector('dialog[open]'))notice(title);
    }catch { /* Private browsing can disable storage. Live reads remain active. */ }
  }
  function marketPreview() {
    try {
      if(chain!==56 || marketMine || marketQuery || marketAsset!=='all' || isManagement())return '';
      const raw=localStorage.getItem(marketKey);
      if(!raw || raw.length>4096)return '';
      const {at,block,rows,empty}=JSON.parse(raw),age=Date.now()-integer(at);
      if(age<0 || age>300000 || !Array.isArray(rows) || rows.length>6)return '';
      const cells=rows.filter(v=>integer(v.deadline)*1000>Date.now()).map(v=>{
        ok(['TapeOut','Behemoth'].includes(v.pool) && ['BNB','BEM'].includes(v.asset) && integer(v.available)<=20);
        return row(v.pool+' #'+uint(v.tokenId),units(v.price,v.asset)+' '+v.asset+L(' / 份',' / share')+' × '+v.available);
      }).join('');
      if(!cells && !(empty===true && rows.length===0))return '';
      return '<section class="card" data-mw-preview role="status"><strong>'+
        esc(L('上次在售快照 · 只读','Previous listings · Read only'))+
        '</strong><p class="muted">'+esc(new Date(at).toLocaleString()+' · '+L('区块 ','Block ')+integer(block))+'</p>'+
        (cells||'<p>'+esc(L('上次核验时没有在售份额。','No shares were listed at the last check.'))+'</p>')+
        '<p class="muted">'+esc(L('正在核对最新挂单，更新后可购买。','Checking live listings before purchases are available.'))+'</p></section>';
    }catch { return ''; }
  }
  function emptyMarket() {
    const watch=emptyConfirmed()?'<p>'+esc(L('下次查看全部挂单时，有货会在本站提醒一次。','Get one in-app alert when a later check of all listings finds shares.'))+'</p>'+
      btn(watching()?L('取消到货提醒','Cancel availability alert'):L('有货提醒我','Notify me when available'),'ownerStock'):'';
    return watch+'<p>'+esc(L('可在选矿页面收藏矿机并设置到价提醒。','Save miners or set price alerts in the picker.'))+'</p><div class="actions">'+
      btn(L('选矿机开团','Start a group'),'live','','')+btn(L('Firsto 市场','Firsto market'),'firstoMarket')+'</div>';
  }
  const preview=marketPreview();
  if(preview && !data && view==='market') {
    document.querySelector('[data-phk-initial] [data-fp-route="market"]')?.insertAdjacentHTML('afterbegin',preview);
  }
  root.MWOwner=Object.freeze({getAccount,load,wants,initialTab,bidsLabel,bids,shareCard,collect,remind,afterHarvest,marketPreview,saveMarket,emptyMarket,stockToggle,groupReceipt});
})(globalThis);
