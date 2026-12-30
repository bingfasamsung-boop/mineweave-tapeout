/* Wallet-only views use one anchored, read-only session. No provider requests or persisted addresses. */
(function(root){
  'use strict';
  const E=root.ethers,desk=root.MineWeaveOwnerDesk,{collections,fixed}=root.MineWeaveBusinessOperations;
  const tr=(zh,en)=>document.documentElement.lang==='en'?en:zh;
  const same=(a,b)=>!!a&&!!b&&String(a).toLowerCase()===String(b).toLowerCase();
  const getAccount=()=>{const wallet=root.MineWeaveWallet?.snapshot();return wallet?.status==='connected'?wallet.address:'';};
  const getFamily=()=>desk.state().family;
  const families=['fab','rig'],farm='0x60237d39e8A753719a09D3b36E57ee5A97399Cb7';
  const coin=f=>f==='fab'?'FAB':'BEM', unit=s=>s==='BEM'?'X-BEM':s, name=f=>f==='fab'?'FAB':'RIG';
  const fmt=(n,s)=>n==null?null:E.formatUnits(n,fixed[s][1]).replace(/\.0$/,'');
  const symbol=a=>Object.keys(fixed).find(s=>same(a,fixed[s][0]));
  const quotes=f=>f==='fab'?['FAB','FMM']:['BEM','OKB'];
  const debt=f=>f==='fab'?['USD₮0','FAB','FMM']:['USD₮0','BEM'];
  const extra=new E.Interface([
    'function credit(address,address) view returns(uint256)','function credit(address) view returns(uint256)',
    'function debt(uint256,address) view returns(uint256)','function nativeCredit(address) view returns(uint256)',
    'function credits(address,address) view returns(uint256)','function proceeds(address,address) view returns(uint256)',
    'function claimable(address) view returns(uint256)','function nextSeries() view returns(uint256)',
    'function refundedTotal(uint256,address) view returns(uint256)','function balanceOf(address) view returns(uint256)',
    'function tokenOfOwnerByIndex(address,uint256) view returns(uint256)','function ownerOf(uint256) view returns(address)',
    'function released() view returns(bool)','function foreclosureAt(uint256) view returns(uint256)'
  ]);
  const abi={extra,ledger:new E.Interface(root.MineWeaveBusinessAbi.FabMinerShares)};
  for(const [key,list] of Object.entries(root.MineWeaveMarketViews))abi[key]=new E.Interface(list);
  async function read(reader,address,kind,method,args=[]){
    const i=abi[kind],data=i.encodeFunctionData(method,args),raw=await reader.call('eth_call',[{to:address,data}]);
    const values=i.decodeFunctionResult(method,raw);
    return values.length===1?values[0]:values;
  }
  const listeners=new Set();
  let session;
  function current(s){return s===session&&!s.signal.aborted&&same(s.account,getAccount());}
  function notify(s){
    if(!current(s))return;
    for(const w of listeners)if(!w.signal.aborted&&same(w.account,s.account)){
      const parts=w.keys.map(k=>s.parts.get(k)).filter(Boolean);
      const loading=parts.length<w.keys.length||parts.some(p=>p.loading);
      const more=parts.filter(p=>p.more&&p.kind!=='history'),older=parts.filter(p=>p.more&&p.kind==='history');
      const advance=queue=>!loading&&queue.length?()=>{if(current(s)&&!w.signal.aborted)return run(s,queue);}:null;
      w.publish({parts,reader:s.reader,error:s.error||parts.some(p=>p.error),loading:!s.error&&loading,
        partial:!!(s.error||loading||more.length||parts.some(p=>p.error)),
        more:advance(more),historyMore:advance(older)});
    }
  }
  function reset(){
    session?.controller.abort();session=null;
    if(listeners.size)start();
  }
  function watch({keys,account,signal,publish}){
    if(signal.aborted||!same(account,getAccount()))return;
    const w={keys,account,signal,publish};
    listeners.add(w);
    signal.addEventListener('abort',()=>{
      listeners.delete(w);
      if(!listeners.size)queueMicrotask(()=>{if(!listeners.size)reset();});
    },{once:true});
    start();
  }
  function start(){
    const {markets,registryFailed}=desk.state(),account=getAccount();
    if(!account||!listeners.size||(!markets&&!registryFailed))return;
    if(!same(session?.account,account)||session.markets!==markets){
      session?.controller.abort();
      const controller=new AbortController(),signal=controller.signal;
      const s=session={account,controller,signal,markets,parts:new Map(),checked:new Map(),queue:[],active:0,minerHints:new Set()};
      if(!markets){s.error=true;notify(s);return;}
      root.MineWeaveRead.blockReader(signal,{batch:true}).then(reader=>{
        if(!current(s))return;s.reader=reader;start();
      },()=>{s.error=true;notify(s);});
    }
    const s=session;
    if(!s.reader){notify(s);return;}
    const parts=[];
    for(const w of listeners)if(same(w.account,account))for(const k of w.keys)if(!s.parts.has(k)){
      const [kind,family]=k.split('/');
      const part={kind,family,rows:[],scanned:0,cursors:new Map(),error:false};
      parts.push(part);s.parts.set(k,part);
    }
    run(s,parts);
  }
  // Two jobs at most. Each paged market advances independently even if a sibling fails.
  function run(s,parts){
    for(const p of parts)if(!p.loading){
      p.loading=true;p.more=false;s.queue.push(p);
      p.done=new Promise(resolve=>{p.finish=resolve;});
    }
    notify(s);
    function pump(){
      while(current(s)&&s.active<2&&s.queue.length){
        const p=s.queue.shift();s.active++;
        scan(s,p).catch(()=>{p.error=true;}).finally(()=>{
          p.loading=false;s.active--;p.finish();if(current(s)){notify(s);pump();}
        });
      }
    }
    pump();
    return Promise.all(parts.map(p=>p.done));
  }
  function checked(s,family,key){
    const ref=s.markets.families[family]?.contracts?.[key];
    if(!ref?.runtimeHash||!ref.address)return Promise.reject(Error('UNKNOWN_MARKET'));
    const id=ref.address+ref.runtimeHash;
    if(!s.checked.has(id))s.checked.set(id,s.reader.call('eth_getCode',[ref.address]).then(code=>{
      if(code==='0x'||!same(E.keccak256(code),ref.runtimeHash))throw Error('WRONG_CODE');
      return ref.address;
    }));
    return s.checked.get(id);
  }
  async function settled(p,items,fn){
    const rows=await Promise.allSettled(items.map(async i=>fn(i)));
    if(rows.some(r=>r.status==='rejected'))p.error=true;
    return rows.flatMap(r=>r.status==='fulfilled'&&r.value!=null?[r.value]:[]);
  }
  async function scan(s,p){
    const {reader:r,account:a}=s,{kind,family:f}=p;
    const contracts=s.markets.families[f].contracts;
    if(kind==='whole')return owned(s,p);
    if(kind==='balances'){
      const pool=await checked(s,f,'hashpool');
      p.rows=await settled(p,[...debt(f).filter(q=>q!=='USD₮0'||f==='fab'),'H',...(f==='fab'?['OKB']:[])],async asset=>{
        const value=asset==='OKB'?BigInt(await r.call('eth_getBalance',[a])):await read(r,asset==='H'?pool:fixed[asset][0],'extra','balanceOf',[a]);
        return {asset,value};
      });return;
    }
    if(kind==='cash')return cash(s,p);
    if(kind==='history')return history(s,p);
    const scans=[];
    const add=(mode,key,type,counter,method)=>scans.push({mode,key,type,counter,method});
    if(kind==='shares')add('shares','shares','extra','nextSeries');
    if(kind==='groups'){
      add('groups','campaigns','groups','nextCampaign','campaigns');
      if(contracts.firstoCampaigns)add('firstoGroups','firstoCampaigns','groups','nextCampaign','campaigns');
    }
    if(kind==='orders'){
      add('asks','exchange','shares','nextOrder','orders');add('bids','exchange','shares','nextBid','bids');
      add('whole','whole','whole','nextListing','listingView');
      if(p.spot!==null)try{
        const address=await checked(s,f,'spot');
        const data=await read(r,address,'spot','readOwned',[a,p.spot||0n,20]);
        data.rows.forEach((row,i)=>{if(row.status===1n&&same(row.maker,a))p.rows.push({mode:'spot',row,id:data.ids[i]});});
        p.spot=data.next||null;p.more=!!p.spot;
      }catch{p.error=true;}
    }
    if(kind==='loans'){
      for(const [key,base] of [['minerLending','miner'],['hLending','h'],['lendingFab','fab'],['lendingFmm','fmm'],['lendingBem','bem']]){
        if(key.startsWith('lending')&&!contracts[key])continue;
        const type=base==='miner'?'minerLoan':'loan';
        add(base+'Loan',key,type,'nextLoan','loan');add(base+'Offer',key,type,'nextOffer','offer');
      }
    }
    const streams=await settled(p,scans,async spec=>{
      const address=await checked(s,f,spec.key);
      if(!p.cursors.has(spec.mode))p.cursors.set(spec.mode,(await read(r,address,spec.type,spec.counter))-1n);
      return {...spec,address};
    });
    // Fairly interleave markets. A click continues from the last ID, without rescanning.
    for(let batch=0;batch<4&&current(s);batch++){
      const work=[];
      while(work.length<10){
        const before=work.length;
        for(const st of streams){
          const id=p.cursors.get(st.mode);if(id<=0n)continue;
          work.push({...st,id});p.cursors.set(st.mode,id-1n);if(work.length===10)break;
        }
        if(work.length===before)break;
      }
      if(!work.length)break;
      const rows=await settled(p,work,async({id,address,mode,type,method})=>{
        const get=(key,args=[id],k=type)=>read(r,address,k,key,args);
        if(kind==='shares'){
          const [held,unpaid]=await Promise.all([get('balanceOf',[a,id],'ledger'),get('debt',[id,a])]);
          if(!held&&!unpaid)return;
          let info,earn;
          if(held){
            info=await get('seriesInfo',[id],'ledger');
            if(!same(info.collection,collections[f])||info.redeemed||info.total<held)throw Error('SERIES');
            try{earn=await get('expected',[id,a],'ledger');}catch{p.error=true;}
          }
          return {id,held,info,earn,unpaid};
        }
        const row=await get(method);
        if(kind==='loans'){
          const borrower=same(row.borrower,a);
          if(!borrower&&!same(row.lender,a))return;
          const record={id,row,mode};
          try{
            if(method==='loan'&&row.status===2n)record.cutoff=await get('foreclosureAt',[id],'extra');
            if(method==='loan'&&row.status===3n&&borrower)record.available=type==='minerLoan'?
              (await read(r,row.vault,'extra','released')?0n:1n):await get('collateralNow');
            if((method==='offer'&&symbol(row.terms.loanToken)==='FMM')||(mode==='fmmLoan'&&borrower)){
              const [pending,paid]=await Promise.all([read(r,farm,'extra','claimable',[row.vault]),read(r,fixed.FAB[0],'extra','balanceOf',[row.vault])]);
              record.farm=pending+paid;
            }
          }catch{p.error=true;}
          return record;
        }
        if(kind==='groups'){
          const owner=same(row.initiator,a);
          let paid,refund;
          try{
            paid=await get('paidIn',[id,a]);
            if(!paid&&row.state>=3n)refund=await get('refundedTotal',[id,a],'extra');
          }catch{p.error=true;}
          if(owner||paid||refund)return {id,row,mode,paid,refund,owner};
          return;
        }
        if(!same(mode==='bids'?row.buyer:row.seller,a))return;
        if(mode==='whole'?!row.valid:mode==='asks'?row.cancelled||!row.remaining:row.closed||!row.remaining)return;
        const record={id,row,mode};
        if(mode!=='whole'){
          try{
            const ledger=await checked(s,f,'shares');
            record.info=await read(r,ledger,'ledger','seriesInfo',[row.series]);
            if(mode==='asks')record.available=await get('orderAvailable');
          }catch{p.error=true;}
        }
        return record;
      });
      p.rows.push(...rows);p.scanned+=work.length;
      if(work.length<10)break;
      notify(s);
    }
    p.more=p.more||[...p.cursors.values()].some(n=>n>0n);
  }
  // Log reads have a lower rate limit than ordinary calls. Share the budget
  // across earnings, receipt lookups and miner discovery, including retries.
  function logRequest(s,query){
    if(!current(s))return Promise.reject(Error('STALE_WALLET'));
    if(!s.logQueue){
      s.logQueue=[];s.nextLog=0;
      s.signal.addEventListener('abort',()=>{
        clearTimeout(s.logTimer);
        for(const job of s.logQueue.splice(0))job.reject(Error('STALE_WALLET'));
      },{once:true});
    }
    const flush=()=>{
      s.logTimer=null;
      if(!current(s))return;
      s.nextLog=Date.now()+1150;
      for(const {query,resolve,reject} of s.logQueue.splice(0,4))
        s.reader.call('eth_getLogs',[query],false).then(resolve,reject);
      if(s.logQueue.length)s.logTimer=setTimeout(flush,1150);
    };
    return new Promise((resolve,reject)=>{
      s.logQueue.push({query,resolve,reject});
      if(!s.logTimer)s.logTimer=setTimeout(flush,Math.max(0,s.nextLog-Date.now()));
    });
  }
  // Both registered RPCs restrict a single log filter to 100 blocks.
  async function logs(s,address,topics,from,to,retry=true){
    const q={address,topics,fromBlock:E.toQuantity(from),toBlock:E.toQuantity(to)};
    let rows;
    try{rows=await logRequest(s,q);}
    catch(error){
      if(!retry||to<=from||!current(s))throw error;
      const mid=(from+to)/2n;
      return (await Promise.all([logs(s,address,topics,from,mid,false),logs(s,address,topics,mid+1n,to,false)])).flat();
    }
    if(!Array.isArray(rows)||rows.length>1000)throw Error('LOG_RANGE');
    const match=(value,filter)=>Array.isArray(filter)?filter.some(t=>same(t,value)):same(value,filter);
    for(const row of rows)if(row.removed||!match(row.address,address)||BigInt(row.blockNumber)<from||BigInt(row.blockNumber)>to||
      topics.some((t,i)=>t&&!match(row.topics[i],t)))throw Error('INVALID_LOG');
    return rows;
  }
  async function confirmIds(s,p,ids){
    const candidates=[...new Set(ids)].filter(id=>!p.seen.has(id));
    if(candidates.length>30)p.error=true;
    for(let n=0;n<Math.min(30,candidates.length)&&current(s)&&BigInt(p.rows.length)<p.count;n+=10){
      const batch=candidates.slice(n,n+10);
      p.rows.push(...await settled(p,batch,async id=>{
        if(same(await read(s.reader,collections.fab,'extra','ownerOf',[id]),s.account))return id;
      }));
      batch.forEach(id=>p.seen.add(id));
    }
  }
  // Locate recent increases in NFT balance without assuming it is monotonic.
  // Historical balances are only hints. Every ID must pass ownerOf at our anchor.
  async function findAcquisition(s,p,topics){
    const top=BigInt(s.reader.block),address=collections.fab;
    const data=extra.encodeFunctionData('balanceOf',[s.account]);
    const narrow=async(left,right)=>{
      const samples=Array.from({length:5},(_,i)=>left.block+(right.block-left.block)*BigInt(i+1)/6n);
      const values=await Promise.all(samples.map(async block=>{
        const result=await s.reader.call('eth_call',[{to:address,data},E.toQuantity(block)],false);
        return {block,count:extra.decodeFunctionResult('balanceOf',result)[0]};
      }));
      const points=[left,...values,right];
      for(let i=1;i<points.length;i++)if(points[i].count>points[i-1].count)p.windows.push([points[i-1],points[i]]);
    };
    if(!p.windows){
      p.windows=[];
      const block=top>120000n?top-120000n:0n;
      const result=await s.reader.call('eth_call',[{to:address,data},E.toQuantity(block)],false);
      await narrow({block,count:extra.decodeFunctionResult('balanceOf',result)[0]},{block:top,count:p.count});
    }
    while(p.windows.length&&current(s)){
      const [left,right]=p.windows.pop();
      if(right.block-left.block>100n){await narrow(left,right);continue;}
      const events=await logs(s,address,topics,left.block+1n,right.block);
      await confirmIds(s,p,events.map(l=>BigInt(l.topics[3])));break;
    }
  }
  async function owned(s,p){
    const {account,reader}=s,address=collections[p.family];
    p.count??=await read(reader,address,'extra','balanceOf',[account]);
    if(!p.count)return;
    if(p.family==='rig'){
      const indices=[];
      while(BigInt(p.scanned)<p.count&&indices.length<20)indices.push(p.scanned++);
      p.rows.push(...await settled(p,indices,i=>read(reader,address,'extra','tokenOfOwnerByIndex',[account,i])));
      p.more=BigInt(p.scanned)<p.count;return;
    }
    // This collection is not enumerable. Incoming events identify candidates only.
    p.seen??=new Set();p.to??=BigInt(reader.block);
    const topics=[E.id('Transfer(address,address,uint256)'),null,E.zeroPadValue(account,32)];
    await confirmIds(s,p,s.minerHints);
    if(BigInt(p.rows.length)<p.count&&current(s)){
      const windows=[];
      for(let i=0;i<8&&p.to>=0n;i++){
        const from=p.to>99n?p.to-99n:0n;windows.push([from,p.to]);p.to=from-1n;
      }
      const found=await settled(p,windows,([from,to])=>logs(s,address,topics,from,to));
      await confirmIds(s,p,found.flat().map(l=>BigInt(l.topics[3])));
    }
    if(BigInt(p.rows.length)<p.count&&current(s)){
      try{await findAcquisition(s,p,topics);}catch{p.windows=[];} // Archive state can be pruned.
    }
    p.more=BigInt(p.rows.length)<p.count&&p.to>=0n;
    if(!p.more&&BigInt(p.rows.length)!==p.count)p.error=true;
  }
  async function cash(s,p){
    const {account:a,reader}=s,f=p.family,contracts=s.markets.families[f].contracts;
    const calls=[];
    const add=(key,method,args,asset,action,params={})=>calls.push({key,method,args,asset,action,params});
    add('whole','credit(address)',[a],'OKB','whole.withdraw');
    add('campaigns','nativeCredit',[a],'OKB','campaign.withdraw');
    if(contracts.firstoCampaigns)add('firstoCampaigns','nativeCredit',[a],'OKB','firsto.withdraw');
    for(const asset of new Set([...quotes(f),'OKB']))add('exchange','credit(address,address)',[fixed[asset][0],a],asset,'shares.withdraw',{asset});
    for(const asset of quotes(f))add('spot','credits',[a,fixed[asset][0]],asset,'spot.withdraw',{asset});
    for(const [key,prefix] of [['minerLending','rights'],['hLending','hloan']])for(const asset of debt(f))
      add(key,'proceeds',[a,fixed[asset][0]],asset,prefix+'.proceeds',{asset});
    for(const [asset,key] of Object.entries(root.MineWeaveBusinessOperations.collateralMarkets))if(contracts[key])
      add(key,'proceeds',[a,fixed['USD₮0'][0]],'USD₮0','loan.proceeds',{asset});
    add('hashpool','fundedClaim',[a],coin(f),'hash.claim');
    if(f==='fab')add('farm','claimable',[a],'FAB','farm');
    p.rows=await Promise.all(calls.map(async c=>{
      try{
        const address=c.key==='farm'?farm:await checked(s,f,c.key);
        c.value=await read(reader,address,c.key==='hashpool'?'hash':'extra',c.method,c.args);
      }catch{p.error=true;}
      return c;
    }));
  }
  const receipts=new E.Interface([
    'event Payment(uint256 indexed series,address indexed to,uint256 amount,bool delivered)',
    'event Claimed(address indexed user,uint256 amount,uint256 unpaid)',
    'event Refund(uint256 indexed id,address indexed to,uint256 amount,bool delivered,bool wrapped)'
  ]);
  const topic=event=>receipts.getEvent(event).topicHash;
  function receiptPointers(account){
    const rows=[];
    for(const f of families)try{
      const saved=JSON.parse(root.localStorage.getItem('mw.daily.1.'+f+':'+account.toLowerCase()+'.tx'));
      if(Array.isArray(saved))rows.push(...saved.filter(row=>E.isHexString(row?.hash,32)));
    }catch{}
    return [...new Set(rows.sort((a,b)=>Number(b.ts)-Number(a.ts)).map(r=>r.hash.toLowerCase()))];
  }
  async function history(s,p){
    const reader=s.reader,head=BigInt(reader.block),user=E.zeroPadValue(s.account,32);
    // The local ledger is a list of hints only. Require the same confirmation
    // depth as business.resume and a matching canonical block before counting.
    p.to??=head-11n;p.saved??=receiptPointers(s.account);p.seen??=new Set();
    const sources=new Map();
    await settled(p,families.flatMap(f=>['shares','hashpool','campaigns','firstoCampaigns']
      .filter(k=>k!=='firstoCampaigns'||s.markets.families[f].contracts[k]).map(k=>[f,k])),async([f,k])=>{
      const address=await checked(s,f,k);
      sources.set(address.toLowerCase(),{f,event:k==='shares'?'Payment':k==='hashpool'?'Claimed':'Refund',firsto:k==='firstoCampaigns'});
    });
    const refs=events=>[...sources].filter(([,ref])=>events.includes(ref.event)).map(([address])=>address);
    // Two wallet filters per interval cover both families and both campaign sources.
    const ranges=[],limit=p.from!=null?10:5;
    for(let i=0;i<limit&&p.to>=0n;i++){
      const from=p.to>99n?p.to-99n:0n;
      ranges.push([from,p.to]);p.from=from;p.to=from-1n;
    }
    const blocks=new Map();
    const canonical=(number,hash)=>{
      const tag=E.toQuantity(number);
      if(!blocks.has(tag))blocks.set(tag,reader.call('eth_getBlockByNumber',[tag,false],false));
      return blocks.get(tag).then(block=>{
        if(!same(block?.hash,hash)||BigInt(block.number)!==BigInt(number)||!block.timestamp)throw Error('REORG');
        return Number(BigInt(block.timestamp));
      });
    };
    const accept=async l=>{
      const source=sources.get(l.address?.toLowerCase());
      if(!source||!same(l.topics?.[0],topic(source.event)))return;
      const {f,event,firsto}=source;
      const args=receipts.decodeEventLog(event,l.data,l.topics);
      if(!same(args.to||args.user,s.account)||!args.amount||args.delivered===false)return;
      if(l.removed||!E.isHexString(l.transactionHash,32)||!E.isHexString(l.blockHash,32)||BigInt(l.blockNumber)>head-11n)throw Error('UNVERIFIED_EVENT');
      const id=l.transactionHash.toLowerCase()+':'+E.toQuantity(l.logIndex);
      if(p.seen.has(id))return;
      const ts=await canonical(l.blockNumber,l.blockHash);
      if(p.seen.has(id))return;
      p.seen.add(id);
      p.rows.push({id,f,event,firsto,hash:l.transactionHash,ts,series:args.series??args.id,value:args.amount,wrapped:args.wrapped});
    };
    const local=await settled(p,p.saved.splice(0,6),async hash=>{
      const receipt=await reader.call('eth_getTransactionReceipt',[hash],false);
      if(!same(receipt?.from,s.account)||!same(receipt.transactionHash,hash)||BigInt(receipt.status)!==1n||
        BigInt(receipt.blockNumber)>head-11n||!Array.isArray(receipt.logs))return;
      await canonical(receipt.blockNumber,receipt.blockHash);
      return receipt.logs.filter(l=>{
        if(l.removed||!same(l.transactionHash,hash)||!same(l.blockHash,receipt.blockHash)||l.blockNumber!==receipt.blockNumber)return false;
        if(same(l.address,collections.fab)&&l.topics?.length===4&&same(l.topics[0],E.id('Transfer(address,address,uint256)'))&&same(l.topics[2],user))
          s.minerHints.add(BigInt(l.topics[3]));
        return sources.has(l.address.toLowerCase());
      });
    });
    await settled(p,local.flat(),accept);
    for(let i=0;i<ranges.length&&current(s);i+=5){
      const filters=ranges.slice(i,i+5).flatMap(([from,to])=>[
        [refs(['Payment','Refund']),[[topic('Payment'),topic('Refund')],null,user],from,to],
        [refs(['Claimed']),[topic('Claimed'),user],from,to]
      ]).filter(([addresses])=>addresses.length);
      const found=await settled(p,filters,filter=>logs(s,...filter));
      const hits=found.flat();
      if(hits.length>40)p.error=true;
      for(let j=0;j<Math.min(40,hits.length);j+=10)await settled(p,hits.slice(j,j+10),accept);
    }
    p.more=p.to>=0n||p.saved.length>0;
  }
  function snapshot(account,state){
    const {reader,parts,partial,loading,error,more,historyMore}=state;
    const tasks=[],rewards=[],activity=[],assets=[],notices=[],entries=desk.state().entries;
    for(const p of parts){
      const f=p.family,label=name(f),asset=coin(f),h=unit(asset)+'-H';
      const action=(id,params={},caption=tr('查看','Review'))=>entries.some(e=>e.id===id&&e.availableFamilies.includes(f))
        ?{action:caption,run:()=>desk.open(account,f,id,params)}:{};
      const add=(id,kind,title,detail,op,params,due,type)=>tasks.push({id:f+'/'+id,kind,title:label+' · '+title,detail,...action(op,params),...(due?{due:Number(due)}:{}),...(type?{type}:{})});
      const earn=(id,title,value,control)=>rewards.push({id:f+'/'+id,title,asset:unit(asset),amount:fmt(value,asset),...control});
      if(p.kind==='balances')for(const item of p.rows)assets.push({title:tr('钱包余额','Wallet'),asset:item.asset==='H'?h:unit(item.asset),
        amount:item.asset==='H'?E.formatUnits(item.value,18):fmt(item.value,item.asset)});
      if(p.kind==='whole'&&p.count!=null)assets.push({title:label,asset:f==='rig'?tr('矿机凭证','vouchers'):tr('原生矿机','miners'),amount:String(p.count)});
      if(p.kind==='shares'){
        const held=p.rows.reduce((sum,row)=>sum+row.held,0n);
        if(held||(!p.loading&&!p.error&&!p.more))assets.push({title:label,asset:tr('份额','shares'),amount:String(held)});
      }
      for(const item of p.rows){
        const {id,row,mode}=item,params={id:String(id)},key=mode+'/'+id;
        if(p.kind==='cash'){
          const {action:op,value,params:args,asset:s}=item;
          if(op==='hash.claim')earn(op,h+tr(' 已到账可领',' funded income'),value,value?action(op):{});
          else if(op==='farm')earn(op,tr('FMM 矿场可领','FMM farm claimable'),value,{action:'IGNIX ↗',run:()=>root.open('https://ignix.bot/launch?token=0x5fdcd2c722df3e42702a2de13384fe02c32ceeee','_blank','noopener,noreferrer')});
          else if(value){
            const title={
              'whole.withdraw':tr('整机出售款','Miner sale'),
              'shares.withdraw':tr('份额交易款','Share settlement'),
              'spot.withdraw':h+tr(' 交易款',' settlement'),
              'campaign.withdraw':tr('拼单待收款','Group buy credit'),
              'firsto.withdraw':tr('Firsto 待收款','Firsto credit'),
              'rights.proceeds':tr('矿权借贷待收款','Miner loan proceeds'),
              'hloan.proceeds':h+tr(' 借贷待收款',' loan proceeds'),
              'loan.proceeds':unit(args.asset)+tr(' 抵押借贷待收款',' loan proceeds')
            }[op];
            add(op+'/'+s+'/'+args.asset,'income',title,fmt(value,s)+' '+unit(s),op,args);
          }
        }else if(p.kind==='shares'){
          if(item.held)earn('shares/'+id,label+tr(' 份额预计收益 #',' estimated share income #')+id,item.earn,item.earn?action('shares.claim',params):{});
          if(item.unpaid)earn('debt/'+id,label+tr(' 未到账收益 #',' unpaid share income #')+id,item.unpaid,action('shares.retry',params));
          if(item.held&&item.held===item.info.total)add('redeem/'+id,'other',tr('集齐份额 #','Complete series #')+id,tr('可核对赎回矿机 #','Review redemption for miner #')+item.info.tokenId,'shares.redeem',params);
        }else if(p.kind==='groups'){
          const source=mode==='firstoGroups'?'firsto':'campaign',refund=row.state===3n,ended=row.deadline<=reader.timestamp;
          const op=refund?'refund':ended?'end':item.owner&&row.sold===row.parts?'complete':null;
          const title=(source==='firsto'?'Firsto ':'')+tr('拼单 #','Group #')+id;
          const group=label+' · '+(source==='firsto'?'Firsto':'MineWeave')+' #'+id;
          if(row.state===2n&&item.paid>0n&&row.series>0n)notices.push({
            id:f+'/'+key+'/issued',title:group+tr(' · 购机成功',' · Purchase complete'),
            detail:tr('矿机 #','Miner #')+row.tokenId+tr(' · 已发行份额系列 #',' · Issued series #')+row.series});
          if((refund||row.state===4n)&&item.refund>0n)notices.push({
            id:f+'/'+key+'/refunded',title:group+tr(' · 合约已退款',' · Refund paid'),
            detail:fmt(item.refund,'OKB')+tr(' OKB 等值 · 以原出资钱包到账币种为准',' OKB equivalent · Check the original wallet for the payout token')});
          if(![0n,3n].includes(row.state)||refund&&!item.paid&&!item.owner)continue;
          add(key,refund?'refund':'order',title,[refund?tr('待退款','Refund pending'):ended?tr('到期可结束','Expired'):op?tr('满额待购机','Ready to buy'):tr('募集进行中','Funding'),row.sold+'/'+row.parts,item.paid?fmt(item.paid,'OKB')+' OKB':''].filter(Boolean).join(' · '),op?source+'.'+op:null,params,refund?null:row.deadline);
        }else if(p.kind==='loans'){
          const s=symbol(row.terms.loanToken);if(!s)continue;
          const prefix=mode.startsWith('miner')?'rights':mode.startsWith('h')?'hloan':'loan';
          if(prefix==='loan')params.asset=mode.startsWith('fab')?'FAB':mode.startsWith('fmm')?'FMM':'BEM';
          const offer=mode.endsWith('Offer'),borrower=same(account,row.borrower),cash=fmt(row.repayment||row.terms.repayment,s)+' '+unit(s);
          const title=(prefix==='rights'?tr('矿权','Miner rights'):prefix==='hloan'?h:unit(params.asset))+' '+(offer?tr('出借单','Offer'):borrower?tr('借入','Borrowed'):tr('借出','Lent'))+' #'+id;
          if(item.farm)earn(key,title+tr(' 矿场可领',' farm income'),item.farm,action(offer?prefix+'.fundingIncome':'loan.farm',params));
          if(row.status===1n)add(key,'order',title,tr('可撤回','Cancellable')+' · '+cash,prefix+(offer?'.cancelOffer':'.cancel'),params,row.terms.offerExpiry);
          else if(!offer&&row.status===2n){
            const expired=item.cutoff&&item.cutoff<=reader.timestamp;
            const op=!item.cutoff?null:expired?!borrower?prefix+'.foreclose':null:borrower?prefix+'.repay':null;
            add(key,'loan',title,cash+' · '+(!item.cutoff?tr('宽限期待核对','Grace period unverified'):expired?tr('已过宽限期','Grace period ended'):tr('到期本息','Total due')),op,params,row.dueAt);
          }else if(!offer&&borrower&&row.status===3n&&item.available>0n)add(key,'loan',title,tr('待取回抵押物','Collateral ready'),prefix+(prefix==='loan'?'.withdraw':'.return'),params);
        }else if(p.kind==='orders'){
          const op={spot:'spot.cancel',whole:'whole.cancel',asks:'shares.cancel',bids:'shares.cancelBid'}[mode];
          const title=mode==='whole'?tr('整机挂单','Miner listing'):mode==='spot'?h+tr(' 委托',' order'):mode==='asks'?tr('份额卖单','Share ask'):tr('份额买单','Share bid');
          const s=mode==='whole'?'OKB':symbol(row.asset);
          const bid=mode==='bids'||mode==='spot'&&row.bid;
          if(s)add(key,'order',title+' #'+id,fmt(row.price??row.unitPrice,s)+' '+unit(s)+' · '+tr('可撤回','Cancellable'),op,params,row.deadline||row.expiry,bid?'bid':undefined);
        }else if(p.kind==='history'){
          const symbol=coin(item.f),ticker=unit(symbol),refund=item.event==='Refund';
          activity.push({id,hash:item.hash,ts:item.ts,kind:refund?'refund':'income',
            asset:refund?(item.wrapped?'WOKB':'OKB'):ticker,amount:fmt(item.value,refund?'OKB':symbol),
            title:refund?name(item.f)+(item.firsto?' Firsto':'')+tr(' 拼单退款 #',' refund #')+item.series:
              item.event==='Claimed'?ticker+'-H'+tr(' 收益',' income'):name(item.f)+tr(' 份额收益 #',' share income #')+item.series});
        }
      }
    }
    const historyPart=parts.find(p=>p.kind==='history');
    const note=[tr('FAB 与 RIG 合计','FAB + RIG combined'),loading?tr('分批核对中','Checking records'):null,error?tr('部分记录未读到，请刷新','Some reads failed. Refresh to retry.'):null,
      more?tr('还有较早记录待查','Older records remain'):null,reader?tr('区块 ','Block ')+reader.block:null,
      historyPart?.from!=null?tr('流水范围 ','History ')+historyPart.from+'–'+(BigInt(reader.block)-11n)+tr(' 及本机已核验回执',' + verified local receipts'):null].filter(Boolean).join(' · ');
    return {partial,note,tasks,rewards,assets,activity,more,historyMore,notices};
  }
  function load({account,signal,publish}){
    const keys=['cash','balances','shares','loans','groups'].flatMap(k=>families.map(f=>k+'/'+f))
      .concat(['history/fab','orders/fab','orders/rig','whole/fab','whole/rig']);
    return new Promise(resolve=>{
      if(signal.aborted||!same(account,getAccount()))return resolve();
      signal.addEventListener('abort',()=>resolve(),{once:true});
      watch({keys,account,signal,publish:state=>{publish(snapshot(account,state));if(!state.loading)resolve();}});
    });
  }
  root.addEventListener('mineweave-wallet-change',reset);
  root.addEventListener('mw-x-registry',start);
  root.addEventListener('mw-owner-refresh',reset);
  root.MWOwner=Object.freeze({getAccount,getFamily,load,watch,reset});
  root.dispatchEvent(new Event('mw-owner-ready'));
})(window);
