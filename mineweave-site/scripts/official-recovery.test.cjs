'use strict';
const { test }=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const js=fs.readFileSync(path.join(__dirname,'../overrides/official-recovery.js'),'utf8');
const cfg=require('../dist/miners/mainnet-core.js').protocols[56];
const {pins}=require('../dist/miners/whole-miner.js');
const V=require('../dist/miners/mainnet-view.js');
const hash='0x'+'ab'.repeat(32),context={chain:56,protocol:cfg};
function fixture(options={}){
  const rows=Array.from({length:11},(_,index)=>({id:String(100-index),collection:cfg.behemoth,tokenId:String(index+1),sourcePriceWei:'100',priceWei:null,dailyBem:null,pendingBemAtomic:null,eligible:null,queued:true,writeEnabled:false}));
  const source={schema:'official-miner-catalog-v1',chainId:56,writeEnabled:false,session:'a'.repeat(36),confirmations:12,addresses:cfg,total:rows.length,scanned:0,failed:0,rows,complete:false};
  const panel={source},calls=[];
  let blocks=0,active=true;
  const provider={
    send:async(method)=>{assert.equal(method,'eth_chainId');return options.chain||'0x38';},
    getBlockNumber:async()=>112,
    getBlock:async(n)=>({number:n,hash:options.reorg&&blocks++%2?hash.replace('ab','00'):hash,timestamp:1}),
    getCode:async address=>options.changed?'changed':address===cfg.mining?pins.mining.codeHash:address===cfg.lens?pins.lens.codeHash:pins.mining.implementationCodeHash,
    getStorage:async address=>'0x'+'0'.repeat(24)+(address===cfg.mining?pins.mining:pins.lens).implementation.slice(2),
    destroy(){calls.push('destroy');}
  };
  const methods={
    currentRate:()=>1n,totalVerifWeight:()=>1n,totalUnverWeight:()=>2n,paused:()=>false,decimals:()=>8n,
    listingView(id,tag){
      assert.equal(tag.blockTag,100);
      if(options.stop)active=false;
      if(options.offline)throw Error('timeout');
      return {tokenId:BigInt(101-Number(id)),circuits:cfg.behemoth,seller:cfg.lens,price:100n,feeBps:25n,valid:true};
    },
    minerKey:(_,id)=>id,getMiner:id=>({circuits:id<=9n?cfg.tapeOut:cfg.behemoth,circuitId:id,status:1n,taskId:1n,verifWeight:2n,optimal:false}),
    ownerOf:()=>cfg.lens,getApproved:id=>id===10n?cfg.market:cfg.lens,isApprovedForAll:()=>false,refsEligible:()=>true,pendingLive:()=>1n
  };
  const sandbox={
    ethers:{FetchRequest:class{},JsonRpcProvider:class{constructor(){calls.push('read');return provider;}},Contract:class{constructor(){return methods;}},keccak256:x=>x,solidityPackedKeccak256:(_,args)=>args[1]},
    Whole:{pins,daily:()=>'4'},C:{protocols:{56:cfg}},V,viewContext:()=>context,document:{hidden:options.hidden},chain:56,
    officialCurrent:()=>active,api:async url=>{calls.push(url);throw Object.assign(Error('read'),{status:options.status||503,code:'READ_UNAVAILABLE'});}
  };
  vm.runInNewContext(js,sandbox);
  return {panel,calls,next:()=>sandbox.mwNextOfficial(panel)};
}
test('nine consecutive identity mismatches do not stall later verified listings',async()=>{
  const f=fixture(),panel=f.panel,original=panel.source;
  const first=await f.next();
  assert.equal(first.failed,9);
  assert.equal(first.scanned,9);
  assert.equal(first.complete,false);
  assert.ok(first.rows.slice(0,9).every(row=>!row.queued&&row.eligible===null&&row.priceWei===null&&row.writeEnabled===false));
  assert.equal(original.scanned,0);
  assert.ok(original.rows.every(row=>row.queued));
  panel.source=first;
  const last=await f.next();
  assert.equal(last.scanned,11);
  assert.equal(last.complete,true);
  assert.equal(last.failed,9);
  assert.equal(last.rows[9].eligible,true);
  assert.equal(last.rows[10].eligible,false);
  assert.equal(f.calls.filter(s=>s.startsWith('/api/')).length,1);
  assert.equal(f.calls.filter(s=>s==='destroy').length,2);
});
test('wrong chain, reorg, failed pins or total provider outage leave the cursor unchanged',async()=>{
  for(const options of [{chain:'0x1'},{reorg:true},{changed:true},{offline:true}]){
    const f=fixture(options);
    await assert.rejects(f.next(),/部分矿机尚未核验/);
    assert.equal(f.panel.source.scanned,0);
    assert.equal(f.panel.localRecovery,undefined);
    assert.equal(f.calls.filter(s=>s==='read').length,cfg.rpcs.length);
  }
});
test('ignore stale views, pause in background, never recover a non-503 or request wallet access',async()=>{
  for(const options of [{stop:true},{hidden:true}]){
    const f=fixture(options);
    assert.equal(await f.next(),undefined);
    assert.equal(f.panel.source.scanned,0);
    if(options.hidden)assert.equal(f.calls.length,1);
  }
  const f=fixture({status:429});
  await assert.rejects(f.next(),/read/);
  assert.equal(f.calls.length,1);
  assert.doesNotMatch(js,/eth_send|eth_sign|ethereum\.|getSigner|signTransaction|personal_sign/);
});
