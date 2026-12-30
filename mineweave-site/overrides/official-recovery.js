// Recovery for a stalled official BSC catalog only. Use the same 12-confirmation
// checks as live-market, with a public read provider. Never use a wallet here.
async function mwNextOfficial(panel) {
  const active=()=>officialCurrent(panel)&&!panel.paused&&chain===56;
  const source=V.officialResponse(panel.source,viewContext());
  if(!panel.localRecovery){
    try {return await api('/api/live?chain=56&cursor='+encodeURIComponent(source.session));}
    catch(error){if(error?.status!==503||error.code!=='READ_UNAVAILABLE')throw error;}
  }
  if(!active())return;
  const cfg=C.protocols[56];
  for(const url of cfg.rpcs){
    if(!active())return;
    if(document.hidden){panel.paused=true;return;}
    const request=new ethers.FetchRequest(url);
    request.timeout=7000;
    const p=new ethers.JsonRpcProvider(request,56,{staticNetwork:true,cacheTimeout:-1,batchMaxCount:10});
    try {
      const page=await mwReadOfficial(source,cfg,p,active);
      if(!active())return;
      V.officialResponse(page,viewContext());
      panel.localRecovery=true;
      return page;
    }catch{if(!active())return;}
    finally{p.destroy();}
  }
  throw Error('部分矿机尚未核验，稍后可从这里继续。');
}
async function mwReadOfficial(source,cfg,p,active){
  const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
  const check=ok=>{if(!ok)throw Error('CATALOG_READ_INCOMPLETE');};
  const [chainId,head]=await Promise.all([p.send('eth_chainId',[]),p.getBlockNumber()]);
  check(active()&&Number(chainId)===56&&Number.isSafeInteger(head)&&head>12);
  const n=head-12,block=await p.getBlock(n),tag={blockTag:n};
  check(active()&&block?.number===n&&/^0x[0-9a-f]{64}$/i.test(block.hash)&&n>=(source.block||0));
  const slot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const pin=async name=>{
    const expected=Whole.pins[name];
    const [code,raw,implementationCode]=await Promise.all([
      p.getCode(cfg[name],n),p.getStorage(cfg[name],slot,n),expected.implementationCodeHash&&p.getCode(expected.implementation,n)
    ]);
    check(ethers.keccak256(code)===expected.codeHash&&/^0x0{24}[\da-f]{40}$/i.test(raw)&&
      same('0x'+raw.slice(-40),expected.implementation)&&(!expected.implementationCodeHash||ethers.keccak256(implementationCode)===expected.implementationCodeHash));
  };
  const contract=(address,abi)=>new ethers.Contract(address,abi,p);
  const mining=contract(cfg.mining,Whole.abi),market=contract(cfg.market,['function listingView(uint256) view returns(address seller,address circuits,uint256 tokenId,uint96 price,uint16 feeBps,bool valid)']);
  const lens=contract(cfg.lens,['function pendingLive(bytes32) view returns(uint256)','function refsEligible(address,uint256) view returns(bool)']);
  const [rate,tv,tu,paused,decimals]=await Promise.all([
    mining.currentRate(tag),mining.totalVerifWeight(tag),mining.totalUnverWeight(tag),mining.paused(tag),
    contract(cfg.bem,['function decimals() view returns(uint8)']).decimals(tag),pin('mining'),pin('lens')
  ]);
  check(active()&&decimals===8n);
  const stats={rate:String(rate),tv:String(tv),tu:String(tu),paused};
  async function verify(row){
    check(active()&&row.queued&&[cfg.tapeOut,cfg.behemoth].some(address=>same(address,row.collection)));
    const mismatch={...row,queued:false,eligible:null,priceWei:null,dailyBem:null,pendingBemAtomic:null,writeEnabled:false,reason:'链上矿机与挂牌资料不符，暂不可选'};
    const l=await market.listingView(row.id,tag);
    if(!same(row.collection,l.circuits)||String(l.tokenId)!==row.tokenId)return mismatch;
    const base={...row,queued:false,priceWei:String(l.price),collection:l.circuits,seller:l.seller,feeBps:Number(l.feeBps),block:n,blockHash:block.hash,blockTimestamp:block.timestamp};
    if(!l.valid)return {...base,eligible:false,reason:'原挂单已下架或不再有效'};
    check(active());
    // Check miner identity before spending five more calls on an unusable row.
    const key=ethers.solidityPackedKeccak256(['address','uint256'],[l.circuits,l.tokenId]);
    const [actual,miner]=await Promise.all([mining.minerKey(l.circuits,l.tokenId,tag),mining.getMiner(key,tag)]);
    check(active()&&actual===key);
    if(!same(miner.circuits,l.circuits)||miner.circuitId!==l.tokenId)return mismatch;
    const nft=contract(l.circuits,['function ownerOf(uint256) view returns(address)','function getApproved(uint256) view returns(address)','function isApprovedForAll(address,address) view returns(bool)']);
    const [owner,approved,all,refs,pending]=await Promise.all([
      nft.ownerOf(l.tokenId,tag),nft.getApproved(l.tokenId,tag),nft.isApprovedForAll(l.seller,cfg.market,tag),
      lens.refsEligible(l.circuits,l.tokenId,tag),lens.pendingLive(key,tag)
    ]);
    const eligible=!paused&&same(owner,l.seller)&&(same(approved,cfg.market)||all)&&miner.status===1n&&miner.taskId>0n&&miner.verifWeight>0n&&!miner.optimal&&refs;
    let dailyBem=null;
    try{dailyBem=Whole.daily({status:Number(miner.status),verifWeight:String(miner.verifWeight),unverWeight:String(miner.unverWeight)},stats);}catch{}
    return {...base,owner,eligible,dailyBem,pendingBemAtomic:String(pending),verifiedWeight:String(miner.verifWeight),taskId:String(miner.taskId),status:Number(miner.status),reason:eligible?'已完成本次只读核验':'不符合本期准入条件'};
  }
  const items=source.rows.slice(source.scanned,source.scanned+9);
  const results=await Promise.allSettled(items.map(verify));
  check(active()&&results.some(result=>result.status==='fulfilled')&&(await p.getBlock(n))?.hash===block.hash);
  const rows=source.rows.slice();
  results.forEach((result,i)=>{
    rows[source.scanned+i]=result.status==='fulfilled'?result.value:{...items[i],eligible:null,queued:false,writeEnabled:false,reason:'核验暂未完成'};
  });
  const scanned=source.scanned+items.length;
  return {...source,rows,block:n,blockHash:block.hash,scanned,complete:scanned===source.total,failed:rows.filter(row=>!row.queued&&row.eligible===null).length};
}
