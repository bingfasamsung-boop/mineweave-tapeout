'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const script=read('overrides/owner-bsc.js');
const app=require('./owner-bsc.cjs')(read('source-v134/miners/mainnet-app.js'));
const C=require('../source-v134/miners/mainnet-core.js');
const V=require('../source-v134/miners/mainnet-view.js');
const H=require('../source-v134/miners/bem-history.js');
const ShareTradeView=require('../source-v134/miners/share-trades.js');
const addr=n=>'0x'+String(n).repeat(40),hash=n=>'0x'+String(n).repeat(64);
const account=addr(1),other=addr(2),zero=addr(0),p=C.protocols[56];
const contracts={exchange:addr(3),shares:addr(4),campaigns:addr(5)};
const records={exchange:{address:contracts.exchange,name:'MinerShareExchangeV3'},shares:{address:contracts.shares,name:'MinerSharesV2'}};
const manifest={networks:{56:{records,release:'issued-market-v3'}}};
const income={schema:'bem-income-v1',chainId:56,readOnly:true,wallet:account,sharesAddress:contracts.shares,bemAddress:p.bem,
  complete:true,confirmedBlock:100,targetBlock:100,confirmations:12,hasMore:false,filters:{page:0,days:0,series:''},totalRows:1,pageSize:20,
  miners:[],summary:{received:'100000000',pending:'0',receivedCount:1,pendingCount:0},
  rows:[{hash:hash(1),blockHash:hash(2),logIndex:0,id:hash(1)+':0',series:'5',block:90,timestamp:100,status:'received',
    delivered:true,amount:'100000000',name:'TapeOut',collection:p.tapeOut,tokenId:'8',total:10}]};
const context=(options={})=>{
  const result=[],calls=[],opened=[],notices=[];
  const stage={planHash:'plan',artifactHash:'art',deployed:true,chainId:56,account};
  const h={...stage,rows:[{id:3,claimable:'123456789'}],prior:'10',pageClaimable:'123456789',claimableComplete:true};
  const loan={id:1,loanAsset:'USDT',value:{borrower:account,lender:other,status:2,dueAt:'2000000000',
    terms:{principal:'1000000000000000000',repayment:'1100000000000000000'}}};
  const state={account,chain:56,walletVersion:1,walletState:{status:'connected'},C,V,H,ShareTradeView,manifest,URLSearchParams,AbortSignal,setTimeout,
    document:{documentElement:{lang:options.lang||'zh-CN'}},protocol:()=>p,ethers:{ZeroAddress:zero},isManagement:()=>false,
    flowContext:()=>({account:state.account,walletVersion:state.walletVersion,chain:state.chain}),
    flowCurrent:c=>c.account===state.account && c.walletVersion===state.walletVersion && c.chain===state.chain,
    viewContext:()=>({chain:56,account,protocol:p}),incomeContext:()=>({chain:56,account,sharesAddress:contracts.shares,bemAddress:p.bem}),
    tradeContext:()=>({chain:56,account,protocol:p,sharesAddress:contracts.shares,sources:[]}),
    data:{ready:true,chainId:56,contracts,index:{block:100},timestamp:100,series:[],orders:[],credits:[{asset:zero,amount:'1'}],legacyCredits:[],campaignCredit:'0'},
    provider:{getNetwork:()=>({chainId:56})},contract:()=>({target:contracts.exchange,nextBid:()=>14n,bids:async(id,at)=>{
      calls.push(id);assert.equal(at.blockTag,100);
      return {buyer:id===3?other:account,unitPrice:10n,series:5n,deadline:123n,asset:p.bem,closed:id===4,
        remaining:id===4?0n:1n,escrow:id===4?0n:11n};
    }}),customerQuery:kind=>({status:'ready',result:{block:100,complete:true,rows:kind==='tasks'?[]:[
      {id:1,held:1,expected:'12345678901234567890123456789',debt:'0'},
      {id:5,held:0,expected:'0',debt:'123',collection:p.tapeOut,tokenId:'7'},
      {id:9,held:1,expected:'123',debt:'0',quarantined:true}]}}),
    HashpoolSigningCore:{ARTIFACT_SHA256:'art'},MinerCollateralCore:{P:stage},
    ownedView:{},seriesById:()=>undefined,pendingOperation:()=>null,pendingReceipt:()=>null,MinerReceiptFlow:{unresolved:()=>false},
    busy:false,operationJob:null,workspaceActive:null,handle:(...args)=>opened.push(args),notice:t=>notices.push(t),
    api:async url=>{
      if(url.includes('/owned-miners'))return {chainId:56,wallet:account,readOnly:true,block:100,total:1,found:1,complete:true,
        rows:[{owner:account,collection:p.tapeOut,tokenId:'4',eligible:true,eligibilityKnown:true,activeSeries:'0',pendingBem:'999'}]};
      if(url.includes('/status'))return stage;
      if(url.includes('tab=earnings'))return options.bad?{...h,account:other}:h;
      if(url.includes('tab=p2p'))return {...stage,offers:[],loans:[loan]};
      if(url.includes('bem-history'))return options.bad?{...income,wallet:other}:income;
      if(url.includes('share-trades'))return {schema:'share-trades-v1',chainId:56,readOnly:true,sharesAddress:contracts.shares,wallet:account,
        confirmations:12,confirmedBlock:100,targetBlock:100,complete:true,pageSize:20,totalRows:0,rows:[],sources:[],hasMore:false,
        filters:{scope:'mine',asset:'all',miner:'',days:0,page:0}};
      throw Error(url);
    }};
  vm.runInNewContext(script,state);
  const ctrl=new AbortController();
  return {state,calls,opened,notices,result,ctrl,load:()=>state.MWOwner.load({account,signal:ctrl.signal,publish:r=>result.push(r)})};
};
test('standalone BSC hooks preserve checks and stop the batch scan at four',async()=>{
  assert.doesNotThrow(()=>new vm.Script(app));
  assert.match(app,/await provider\.call\(/);
  assert.match(app,/if\(harvested\?\.success\)globalThis\.MWOwner\?\.afterHarvest/);
  assert.doesNotMatch(script,/sendTransaction|eth_requestAccounts|personal_sign/);
  const branch=app.slice(app.indexOf("if(action==='batch')"),app.indexOf("if(action==='more')"));
  const checked=[];
  let meta;
  const execute=async ownerFollow=>vm.runInNewContext('(async()=>{'+branch+'})()',{
    action:'batch',account,ownerFollow,field:()=>'',localStorage:{getItem(){},setItem(){}},form:(_a,_b,submit)=>submit({minimum:'0'}),C,V,
    row:()=>'',seriesById:()=>({tokenId:1}),amount:()=>'',protocol:()=>p,transaction:(_a,_b,_c,m)=>{meta=m;},
    customerSeries:()=>Array.from({length:6},(_,i)=>({id:i+1,held:1})),
    shares:{expected:async id=>{checked.push(id);return 1n;}}});
  await execute();
  assert.deepEqual(checked,[1,2,3,4]);
  assert.deepEqual([...meta.ownerFollow.remaining],['5','6']);
  await execute(meta.ownerFollow);
  assert.deepEqual(checked,[1,2,3,4,5,6]);
});
test('bounded owner reads include prior beneficiary debts, separate proceeds, past receipts and two lending modules',async()=>{
  const f=context();
  await f.load();
  const first=f.result.at(-1);
  assert.equal(first.partial,true);
  assert.equal(f.calls.length,12);
  await first.more();
  const r=f.result.at(-1);
  assert.equal(r.partial,false,r.note);
  assert.equal(f.calls.length,13);
  assert.equal(r.rewards.find(t=>t.id==='shares').amount,'123456789012345678901.23456789');
  assert.equal(r.rewards.find(t=>t.id==='h-1').amount,'1.23456789');
  assert.equal(r.rewards.length,4);
  assert.equal(r.assets.find(a=>a.asset==='份').amount,'2');
  assert.equal(r.assets.find(a=>a.asset==='台').amount,'1');
  assert.equal(r.activity.length,1);
  assert.equal(r.activity[0].amount,'1');
  assert.equal(r.tasks.filter(t=>t.kind==='loan').length,2);
  assert.equal(r.tasks.filter(t=>t.kind==='order').length,11);
  assert.equal(r.tasks.filter(t=>t.kind==='refund')[0].detail,'0.000000000000000001 BNB');
  assert.equal(f.opened.length,0);
  await r.tasks.find(t=>t.id==='debt-5').run();
  assert.deepEqual(f.opened,[['retry','5']]);
  f.state.walletVersion++;
  await r.tasks.find(t=>t.id==='bid-1').run();
  assert.equal(f.opened.length,1);
  assert.equal(f.notices.length,1);
});
test('mismatched snapshots are withheld, language switches and abort stops continuation',async()=>{
  const f=context({bad:true,lang:'en'});
  await f.load();
  const r=f.result.at(-1);
  assert.equal(r.partial,true);
  assert.match(r.note,/Unavailable/);
  assert.equal(r.activity.length,0);
  assert.equal(r.rewards.some(t=>t.id.startsWith('h-')),false);
  assert.equal(f.state.MWOwner.bidsLabel(),'My bids');
  f.ctrl.abort();
  const count=f.result.length;
  await r.more();
  assert.equal(f.result.length,count);
  f.state.chain=196;
  assert.equal(f.state.MWOwner.getAccount(),'');
});
test('recent market hint never stores owner or order data and cannot trigger a trade',()=>{
  const {state}=context();
  let saved=null;
  Object.assign(state,{marketQuery:'',marketMine:false,marketAsset:'all',localStorage:{
    getItem:()=>saved,setItem:(_key,value)=>{saved=value;}
  },row:(label,amount)=>label+' '+amount,esc:String});
  const r={chainId:56,readOnly:true,complete:true,mine:false,asset:'all',query:'',block:345,address:account,
    rows:[{collection:p.tapeOut,id:23456,tokenId:'7',seller:other,asset:p.bem,unitPrice:'30',available:3,deadline:Math.floor(Date.now()/1000)+1000}]};
  state.MWOwner.saveMarket({...r,mine:true});
  assert.equal(saved,null);
  state.MWOwner.saveMarket(r);
  assert.ok(!saved.includes(other) && !saved.includes(account) && !saved.includes('"id"'));
  assert.match(state.MWOwner.marketPreview(),/TapeOut #7/);
  assert.doesNotMatch(state.MWOwner.marketPreview(),/data-action|<button|<a\s/);
  state.marketMine=true;
  assert.equal(state.MWOwner.marketPreview(),'');
  state.marketMine=false;
  const parsed=JSON.parse(saved);
  saved=JSON.stringify({...parsed,at:Date.now()-301000});
  assert.equal(state.MWOwner.marketPreview(),'');
  saved=JSON.stringify({...parsed,rows:[{...parsed.rows[0],pool:'<img src="x">'}]});
  assert.equal(state.MWOwner.marketPreview(),'');
});

test('integrated mainnet hooks cover disconnected market, wallet reset, fee-inclusive refund and owner check', async()=>{
  const once=(text,a,b)=>{assert.equal(text.split(a).length,2);return text.replace(a,b);};
  let source=require('../overrides/customer-reads.cjs')(read('source-v134/miners/mainnet-app.js'),once);
  source=require('./xlayer-site.cjs').integrateApp(source,once);
  source=require('./discover.cjs')('mainnet-app.js',require('./owner-bsc.cjs')(source));
  assert.doesNotThrow(()=>new vm.Script(source));
  const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+1));
  const f=context(),s=f.state,attempts=[];
  const original=s.data;
  const exchange={bids:async()=>({buyer:s.account,escrow:201000000n,remaining:2n,closed:false,asset:p.bem})};
  Object.assign(s,{view:'my',account:undefined,walletState:{status:'idle'},marketMine:false,marketQuery:'',marketAsset:'all',
    esc:String,contract:()=>exchange,amount:n=>C.formatUnits(n,8),symbol:()=> 'BEM',transaction:(_title,_steps,msg)=>attempts.push(msg),
    walletContext:async()=>{},walletReady:false,selectedWallet:undefined,walletVersion:0,provider:null,signer:null,
    receiptView:null,syncStatus:{},generation:0,ownedTicket:0,historyTicket:0,tradeTicket:0,stateReceivedAt:0,paintWallet(){},
    dataSync:{reset(){}},resetCustomerQueries(){},$:()=>({close(){}})});
  s.ethers.BrowserProvider=function(){};
  s.ethers.JsonRpcSigner=function(){};
  const code=slice('const btn=','const field=')+slice('function marketMarkup(','function campaignsMarkup(')+
    slice('function walletChanged(','async function refresh(')+
    'async function cancel(numeric,exchange){const action="cancelBid";'+slice("if(action==='cancelBid'){","if(action==='withdraw'||")+'}';
  vm.runInNewContext(code,s);
  assert.equal(s.MWOwner.getAccount(),'');
  assert.doesNotMatch(s.marketMarkup(true),/ownerBids/);
  s.walletChanged({status:'connected',address:account,wallet:{provider:{}},chainId:56});
  assert.equal(s.data,undefined);
  assert.equal(s.MWOwner.getAccount(),account);
  s.data=original;
  assert.match(s.marketMarkup(true),/ownerBids/);
  await s.cancel(7,exchange);
  assert.match(attempts[0],/2\.01 BEM/);
  await assert.rejects(s.cancel(7,{bids:async()=>({buyer:other,escrow:1n})}));
  assert.equal(attempts.length,1);
  await f.load();
  s.walletChanged({status:'idle'});
  assert.equal(s.MWOwner.getAccount(),'');
  assert.equal(s.data,undefined);
  await f.result.at(-1).tasks.find(t=>t.id==='debt-5').run();
  assert.equal(f.opened.length,0);
});
test('progressive loans preserve the original query cursor, direction and asset',async()=>{
  const f=context(),s=f.state,api=s.api;
  const prefs=[];
  Object.assign(s,{localStorage:{},location:{},view:'my',P2PView:{preferences:(_storage,who,v)=>{prefs.push([who,v]);return v;}}});
  s.api=async url=>{
    const r=await api(url);
    if(!url.includes('tab=p2p') || !url.includes('hashpool-next'))return r;
    const later=url.includes('cursor=20');
    return {...r,loans:[{...r.loans[0],id:later?20:1}],next:later?null:'20'};
  };
  await f.load();
  assert.equal(f.result.at(-1).partial,true);
  await f.result.at(-1).more();
  const loan=f.result.at(-1).tasks.find(t=>t.id==='h-loans-20');
  assert.equal(loan.due,2000000000);
  assert.match(loan.detail,/1.1 USDT/);
  await loan.run();
  assert.equal(s.location.hash,'p2p');
  assert.equal(prefs[0][0],account);
  assert.deepEqual({...prefs[0][1]},{mode:'borrow',scope:'mine',asset:'USDT',cursor:'20'});
});
function mockNotices(state) {
  const events=[];
  state.CustomEvent=class {constructor(type,options){ this.type=type; this.detail=options.detail; }};
  state.dispatchEvent=e=>{if(e.type==='mw:notice')events.push(e.detail);};
  return events;
}
test('read-only empty preview and one-shot stock alert require a later unfiltered inventory check',()=>{
  const {state}=context(),events=mockNotices(state),store=new Map();
  const empty={chainId:56,readOnly:true,complete:true,mine:false,asset:'all',query:'',block:102,address:account,rows:[]};
  const listing={collection:p.tapeOut,id:23456,tokenId:'7',seller:other,asset:p.bem,unitPrice:'30',available:3,deadline:Math.floor(Date.now()/1000)+1000};
  const filled={...empty,block:104,rows:[listing]};
  Object.assign(state,{view:'market',marketQuery:'',marketMine:false,marketAsset:'all',localStorage:{
    getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)
  },row:(label,amount)=>label+' '+amount,esc:String,customerQuery:()=>({status:'ready',result:empty}),
    btn:(label,action)=>label+action,paintCustomerQuery:()=>{}});
  state.document.querySelector=()=>null;
  const owner=state.MWOwner;
  owner.saveMarket(empty);
  assert.match(owner.marketPreview(),/上次核验时没有在售份额/);
  assert.doesNotMatch(owner.marketPreview(),/data-action|<button/);
  assert.match(owner.emptyMarket(),/有货提醒我/);
  owner.stockToggle();
  assert.match(owner.emptyMarket(),/取消到货提醒/);
  for(const overrides of [{block:102},{mine:true},{query:'a'},{asset:'bem'},{complete:false},{rows:[{...listing,seller:account}]}])
    owner.saveMarket({...filled,...overrides});
  state.account=other;owner.saveMarket({...filled,rows:[{...listing,seller:account}]});
  state.account=account;
  assert.equal(events.length,0);
  owner.saveMarket(filled);
  owner.saveMarket(filled);
  assert.equal(events.length,1);
  assert.match(events[0].title,/有货/);
  assert.match(owner.emptyMarket(),/有货提醒我/);
});
test('confirmed campaign results distinguish delivery from campaign status and ignore unmatched recipients',async()=>{
  const f=context(),s=f.state,events=mockNotices(s);
  s.manifest={networks:{56:{...manifest.networks[56],records:{...records,campaigns:{address:contracts.campaigns}}}}};
  const c={...s.flowContext(),campaignAddress:contracts.campaigns,sharesAddress:contracts.shares};
  const result={confirmed:true,transactionFrom:account,transactionTo:contracts.campaigns,nativePayments:[
    {kind:1,amount:'4',to:account,delivered:true,wrapped:true,emitter:contracts.campaigns,campaign:'8'},
    {kind:1,amount:'4',to:other,delivered:true,emitter:contracts.campaigns,campaign:'9'},
    {kind:1,amount:'4',to:account,delivered:false,emitter:contracts.campaigns,campaign:'7'}
  ],shareTransfers:[{emitter:contracts.shares,from:contracts.campaigns,to:account,series:'10',quantity:'3'}]};
  s.MWOwner.groupReceipt({result:{...result,confirmed:false},context:c},hash(6));
  s.MWOwner.groupReceipt({result,context:c,approvalOnly:true},hash(6));
  assert.equal(events.length,0);
  s.MWOwner.groupReceipt({result,context:c},hash(6));
  assert.equal(events.length,2);
  assert.match(events[0].detail,/WBNB/);
  assert.match(events[1].detail,/10 × 3/);
  const campaign={id:1,state:2,parts:5,myUnits:2,collection:p.tapeOut,tokenId:'7'};
  s.data.campaigns=[campaign,{...campaign,id:2,state:4},{...campaign,id:3,myUnits:0},{...campaign,id:4,state:3}];
  await f.load();
  assert.equal(events.length,4);
  assert.match(events[2].title,/采购完成/);
  assert.match(events[3].title,/退款流程完成/);
  assert.doesNotMatch(events[3].title,/到账/);
});
test('automatic loan lookup stops after three pages per pass, then resumes at the saved cursor',async()=>{
  const f=context(),s=f.state,api=s.api,cursors=[];
  s.api=async url=>{
    const r=await api(url);
    if(!url.includes('tab=p2p') || !url.includes('hashpool-next'))return r;
    const id=Number(new URLSearchParams(url.split('?')[1]).get('cursor'));
    cursors.push(id);
    return {...r,loans:[{...r.loans[0],id}],next:id<4?String(id+1):null};
  };
  await f.load();
  assert.deepEqual(cursors,[1,2,3]);
  assert.equal(f.result.at(-1).partial,true);
  await f.result.at(-1).more();
  assert.deepEqual(cursors,[1,2,3,4]);
  assert.equal(f.result.at(-1).partial,false);
});
