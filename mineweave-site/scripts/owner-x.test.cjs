'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const E=require('../source-v134/miners/ethers.js');
const file=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const account='0x'+'1'.repeat(40),other='0x'+'2'.repeat(40),code='0x600100',hash=E.keccak256(code);
function fixture(){
  const manifest=JSON.parse(file('xlayer/business/markets.json'));
  const ids={};
  for(const [f,v] of Object.entries(manifest.families))for(const [k,ref] of Object.entries(v.contracts)){
    ref.runtimeHash=hash;ids[ref.address.toLowerCase()]=f+'/'+k;
  }
  let active=account;
  const calls=[],opened=[],errors=[],events=new EventTarget();
  const reader={block:'3000',timestamp:1000,hash};
  const root=vm.createContext({ethers:E,document:{documentElement:{lang:'en'}},AbortController,Event,queueMicrotask,URL,setTimeout:fn=>setImmediate(fn),clearTimeout:clearImmediate,
    addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),
    MineWeaveWallet:{snapshot:()=>({status:'connected',address:active})},
    MineWeaveRead:{blockReader:async(signal,options)=>{assert(options.batch);return reader;}},
    MineWeaveXReader:async()=>reader,location:new URL('https://local.example/xlayer/'),
    localStorage:{getItem:()=>null},fetch:async()=>({ok:true,json:async()=>manifest})});
  root.window=root;
  const run=name=>vm.runInContext(file(name),root,{filename:name});
  for(const name of ['abi','catalog','operations','loan-catalog','loan-operations'])run('xlayer/business/'+name+'.js');
  run('xlayer/market-views.js');run('xlayer/firsto-abi.js');run('xlayer/business/business.js');
  const {collections,fixed}=root.MineWeaveBusinessOperations;
  const methods=new E.Interface([
    'function nextSeries() view returns(uint256)','function balanceOf(address) view returns(uint256)',
    'function ownerOf(uint256) view returns(address)','function claimable(address) view returns(uint256)',
    'function refundedTotal(uint256,address) view returns(uint256)','function credit(address,address) view returns(uint256)',
    'function nativeCredit(address) view returns(uint256)','function released() view returns(bool)',
    'function retryPayment(uint256,address)','function withdrawCredit(address,address)'
  ]);
  const abis=[methods,...[...Object.values(root.MineWeaveBusinessAbi),...Object.values(root.MineWeaveMarketViews),...Object.values(root.MineWeaveLoanCatalog.abi)].map(a=>new E.Interface(a))];
  const decode=data=>abis.map(i=>({i,q:i.parseTransaction({data})})).find(t=>t.q);
  reader.call=async(method,[tx],anchored=true)=>{
    try{
      if(method==='eth_getCode')return code;
      if(method==='eth_getBalance')return '0x10';
      if(method==='eth_gasPrice')return '0x1';
      if(method==='eth_estimateGas'){calls.push({method,tx});return '0x1';}
      if(method==='eth_getBlockByNumber')return {number:tx,timestamp:'0x3e6',hash};
      if(method==='eth_getLogs'){
        assert.equal(anchored,false);
        assert(BigInt(tx.toBlock)-BigInt(tx.fromBlock)<100n);
        calls.push({method,tx});
        if(tx.address===collections.fab&&BigInt(tx.toBlock)===3000n)return [7n,9n].map(id=>({address:tx.address,topics:[tx.topics[0],E.ZeroHash,tx.topics[2],E.toBeHex(id,32)],blockNumber:'0xbb7'}));
        if(Array.isArray(tx.address)&&tx.address.includes(manifest.families.fab.contracts.shares.address.toLowerCase())&&[2989n,2489n].includes(BigInt(tx.toBlock))){
          const i=new E.Interface(['event Payment(uint256 indexed series,address indexed to,uint256 amount,bool delivered)']);
          return [true,false].map((v,index)=>({...i.encodeEventLog('Payment',[1,account,123n,v]),blockHash:hash,blockNumber:tx.toBlock,transactionHash:BigInt(tx.toBlock)===2989n?hash:E.ZeroHash,logIndex:E.toQuantity(index),address:manifest.families.fab.contracts.shares.address}));
        }
        return [];
      }
      assert.equal(method,'eth_call');
      const {i,q}=decode(tx.data),[id]=q.args,name=q.name,target=ids[tx.to.toLowerCase()],fab=manifest.families.fab.contracts;
      calls.push({name,args:q.args,target});
      let out=[0n];
      if(name==='balanceOf'){
        if(q.args.length===2)out=[target==='fab/shares'&&q.args[1]===1n?3n:0n];
        else out=[tx.to===collections.fab?1n:0n];
      }else if(name==='nextSeries')out=[target==='fab/shares'?46n:1n];
      else if(name==='seriesInfo')out=[collections.fab,8n,3n,account,false];
      else if(name==='expected')out=[50000000n];
      else if(name==='ownerOf')out=[id===7n?account:other];
      else if(name==='debt')out=[target==='fab/shares'&&id===4n?100000000n:0n];
      else if(name==='nextLoan')out=[target==='fab/minerLending'?12n:1n];
      else if(name==='loan')out=[[id===1n?account:other,other,other,[0,collections.fab,1,1,hash,fixed.FAB[0],20,23,86400,1500,true],hash,23,1200,1200,2,false]];
      else if(name==='foreclosureAt')out=[1500n];
      else if(name==='nextCampaign')out=[target.startsWith('fab/')?2n:1n];
      else if(name==='campaigns')out=[other,collections.fab,7,1,other,100,5,1,1200,true,3,2,50,0,0,hash];
      else if(name==='paidIn')out=[50n];
      else if(name==='refundedTotal')out=[50n];
      else if(name.startsWith('next'))out=[1n];
      else if(name==='readOwned')out=[[],[],0n];
      else if(name==='proceeds')out=[target==='rig/hLending'&&q.args[1]===E.getAddress(fixed.BEM[0])?3000n:0n];
      else if(name==='credits')out=[target==='fab/spot'?100000000n:0n];
      else if(name==='claimable')out=[200000000n];
      else if(name==='credit'||name==='nativeCredit')out=[reader.noCredit?0n:100000000n];
      else if(name==='shares')out=[fab.shares.address];
      else if(name==='factory')out=[fab.factory.address];
      else if(name==='mining')out=[fab.adapter.address];
      else if(name==='bem')out=[fixed.FAB[0]];
      else if(name==='market')out=[target==='fab/shares'?fab.exchange.address:target==='fab/firstoCampaigns'?fab.firstoBook.address:fab.whole.address];
      if(name==='loan')return new E.Interface(root.MineWeaveMarketViews.minerLoan).encodeFunctionResult(name,out);
      return i.encodeFunctionResult(q.fragment,out);
    }catch(err){errors.push(err);throw err;}
  };
  root.MineWeaveOwnerDesk={state:()=>({family:'fab',markets:manifest,entries:root.MineWeaveBusiness.catalog().map(x=>({...x,availableFamilies:x.families}))}),open:(...args)=>opened.push(args)};
  run('overrides/owner-x.js');
  return {root,manifest,calls,errors,opened,reader,decode,switch:()=>{active=other;root.dispatchEvent(new Event('mineweave-wallet-change'));}};
}
test('X owner scans cover both markets, older loans and share debt, IDs and real delivered events',async()=>{
  const {root,opened,calls,errors}=fixture(),ctl=new AbortController();
  let state,resolve;
  await root.MWOwner.load({account,signal:ctl.signal,publish:s=>{state=s;if(!s.partial)resolve?.();}});
  assert.deepEqual(errors,[]);
  assert(state.partial&&state.more);
  assert.equal(state.tasks.filter(t=>t.kind==='refund').length,2);
  assert(state.tasks.some(t=>t.kind==='loan'&&t.due===1200));
  assert(state.tasks.some(t=>t.id==='rig/hloan.proceeds/BEM/BEM'));
  assert.equal(state.tasks.filter(t=>t.id.includes('spot.withdraw')).length,2);
  assert.equal(state.activity.length,1);
  assert.equal(state.rewards.find(r=>r.id==='fab/farm').amount,'2');
  assert.equal(calls.filter(c=>c.name==='ownerOf').length,2);
  const completed=new Promise(r=>resolve=r);
  state.more();await completed;
  assert.equal(calls.filter(c=>c.name==='balanceOf'&&c.target==='fab/shares').length,45);
  assert.equal(state.rewards.find(r=>r.id==='fab/shares/1').amount,'0.5');
  assert.equal(state.rewards.find(r=>r.id==='fab/debt/4').amount,'1');
  assert(state.historyMore);
  await state.historyMore();
  assert.equal(state.activity.length,2);assert.equal(new Set(state.activity.map(r=>r.id)).size,2);
  state.tasks.find(t=>t.id==='rig/hloan.proceeds/BEM/BEM').run();
  assert.equal(opened[0][0],account);assert.equal(opened[0][1],'rig');assert.equal(opened[0][2],'hloan.proceeds');
  assert.equal(opened[0][3].asset,'BEM');
  ctl.abort();
});
test('account changes stop publication, failed reads remain partial',async()=>{
  const x=fixture(),ctl=new AbortController();
  let count=0;
  x.root.MWOwner.watch({account,keys:['shares/fab'],signal:ctl.signal,publish:()=>count++});
  const before=count;
  x.switch();await new Promise(r=>setImmediate(r));assert.equal(count,before);
  ctl.abort();
  const y=fixture(),controller=new AbortController();
  y.reader.call=async()=>{throw Error('offline');};
  let state;
  await y.root.MWOwner.load({account,signal:controller.signal,publish:s=>state=s});
  assert(state.partial);assert(state.note.includes('failed'));assert(!state.assets.length);controller.abort();
});
test('campaign notices require participation and positive receipts, and current bids carry the shortcut type',async()=>{
  const {root,reader,manifest,decode}=fixture(),controller=new AbortController(),original=reader.call;
  const groups=new E.Interface(root.MineWeaveMarketViews.groups),orders=new E.Interface(root.MineWeaveMarketViews.shares);
  const {campaigns,firstoCampaigns,exchange}=manifest.families.fab.contracts;
  reader.call=async(method,args,anchor)=>{
    if(method==='eth_call'){
      const tx=args[0],{q}=decode(tx.data);
      if(tx.to===exchange.address&&q.name==='nextBid')return orders.encodeFunctionResult('nextBid',[2]);
      if(tx.to===exchange.address&&q.name==='bids')return orders.encodeFunctionResult('bids',[account,E.ZeroAddress,1,2,3,4000,6,false]);
      const local=tx.to===campaigns.address;
      if(local||tx.to===firstoCampaigns.address){
        if(q.name==='nextCampaign')return groups.encodeFunctionResult('nextCampaign',[3]);
        if(q.name==='campaigns')return groups.encodeFunctionResult('campaigns',[other,root.MineWeaveBusinessOperations.collections.fab,7,1,other,100,5,1,1200,true,local?2:4,5,50,0,local?8:0,hash]);
        if(q.name==='paidIn')return groups.encodeFunctionResult('paidIn',[local&&q.args[0]===1n?50n:0n]);
        if(q.name==='refundedTotal')return E.toBeHex(q.args[0]===1n?50n:0n,32);
      }
    }
    return original(method,args,anchor);
  };
  let state;
  await root.MWOwner.load({account,signal:controller.signal,publish:s=>state=s});
  assert.deepEqual(state.notices.map(n=>n.id).join(','),'fab/groups/1/issued,fab/firstoGroups/1/refunded');
  assert.equal(state.tasks.filter(t=>t.type==='bid').length,1);
  assert.equal(state.tasks.filter(t=>t.kind==='refund').length,0);controller.abort();
});
test('non-enumerable FAB ownership is found through a balance increase and rechecked at the pinned block',async()=>{
  const {root,reader}=fixture(),controller=new AbortController();
  const original=reader.call,collection=root.MineWeaveBusinessOperations.collections.fab;
  let ownerChecks=0,logCalls=0,historical=0;
  reader.block='200000';
  reader.call=async(method,args,anchor)=>{
    if(method==='eth_getLogs'){
      logCalls++;
      const [q]=args;
      const first=BigInt(q.fromBlock),last=BigInt(q.toBlock);
      if(last-first>49n)throw Error('small provider range');
      if(first<=111111n&&last>=111111n)return [9n,7n].map(id=>({address:collection,topics:[q.topics[0],E.ZeroHash,q.topics[2],E.toBeHex(id,32)],blockNumber:E.toQuantity(111111)}));
      return [];
    }
    if(method==='eth_call'&&anchor===false){
      historical++;assert.equal(args[0].to,collection);
      return E.toBeHex(BigInt(args[1])<111111n?0n:1n,32);
    }
    if(method==='eth_call'&&args[0].data.startsWith('0x6352211e'))ownerChecks++;
    return original(method,args,anchor);
  };
  const result=await new Promise(resolve=>root.MWOwner.watch({account,signal:controller.signal,keys:['whole/fab'],publish:s=>{if(!s.loading)resolve(s);}}));
  assert.equal(result.partial,false);assert.deepEqual([...result.parts[0].rows],[7n]);
  assert.equal(ownerChecks,2);assert(logCalls<=27);assert(historical>0&&historical<32);
  controller.abort();
});
test('local receipt hints merge by log index and reject other wallets and noncanonical blocks',async()=>{
  const {root,reader,manifest}=fixture(),controller=new AbortController(),original=reader.call;
  const alt='0x'+'7'.repeat(64),mismatch='0x'+'8'.repeat(64);
  root.localStorage.getItem=()=>JSON.stringify([{hash},{hash:alt},{hash:mismatch}]);
  const pay=new E.Interface(['event Payment(uint256 indexed series,address indexed to,uint256 amount,bool delivered)']);
  let requests=0;
  reader.call=async(method,args,anchor)=>{
    if(method!=='eth_getTransactionReceipt')return original(method,args,anchor);
    requests++;
    const receipt={transactionHash:args[0],status:'0x1',from:args[0]===alt?other:account,blockHash:args[0]===mismatch?mismatch:hash,blockNumber:E.toQuantity(2989n)};
    return {...receipt,logs:[0,3].map(index=>({...receipt,...pay.encodeEventLog('Payment',[1,account,123n,true]),logIndex:E.toQuantity(index),address:manifest.families.fab.contracts.shares.address}))};
  };
  const state=await new Promise(resolve=>root.MWOwner.watch({account,signal:controller.signal,keys:['history/fab'],publish:s=>{if(!s.loading)resolve(s);}}));
  assert.equal(requests,3);assert(state.error);
  assert.equal(state.parts[0].rows.length,2);
  assert(state.parts[0].rows.every(r=>r.hash===hash));
  controller.abort();
});
test('payout previews verify bindings, exact destination and amount, and reject missing credits',async()=>{
  const {root,calls,errors,manifest,reader,decode}=fixture();
  const engine=await root.MineWeaveBusiness.start({provider:{request:async({method})=>{
    if(method==='eth_chainId')return '0xc4';if(method==='eth_accounts')return [account];throw Error(method);
  }}});
  const contracts=manifest.families.fab.contracts;
  for(const [id,key,input,fn] of [['shares.withdraw','exchange',{asset:'FMM'},'withdrawCredit(address,address)'],
    ['shares.retry','shares',{id:'4'},'retryPayment(uint256,address)'],['campaign.withdraw','campaigns',{},'withdrawCredit()'],
    ['firsto.withdraw','firstoCampaigns',{},'withdrawCredit()']]){
    const preview=await engine.preview(id,{family:'fab',...input});
    assert.equal(preview.kind,'action');
    const tx=calls.filter(x=>x.method==='eth_estimateGas').at(-1).tx;
    assert.equal(tx.from,account);assert.equal(tx.to,E.getAddress(contracts[key].address));assert.equal(tx.value,'0x0');
    const {q}=decode(tx.data);assert.equal(q.signature,fn);
    if(q.args.length)assert.equal(q.args[1],account);
  }
  reader.noCredit=true;
  await assert.rejects(engine.preview('shares.withdraw',{family:'fab',asset:'FAB'}),/待领取/);
  await assert.rejects(engine.preview('shares.withdraw',{family:'fab',asset:'BEM'}),/有效/);
  await assert.rejects(engine.preview('shares.redeem',{family:'fab',id:'2'}),/集齐/);
  assert.deepEqual(errors,[]);
});
