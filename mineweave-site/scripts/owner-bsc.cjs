'use strict';

// Keep the existing read validators, editable forms, confirmation checks and
// transaction builder in mainnet-app. Only the standalone copy gets these hooks.
module.exports = function ownerBsc(source) {
  function once(before, after) {
    if (source.split(before).length !== 2) throw Error('BSC owner hook changed: ' + before);
    source = source.replace(before, () => after);
  }
  once('function queryWanted(kind){return', 'function queryWanted(kind){if(globalThis.MWOwner?.wants(kind))return true;return');
  once("initialTab:'inventory',api,post:postUI", "initialTab:globalThis.MWOwner?.initialTab(area)||'inventory',api,post:postUI");
  once('my.map(s=>V.shareCard(s,context))', 'my.map(s=>globalThis.MWOwner?.shareCard(s,V.shareCard(s,context))||V.shareCard(s,context))');
  once('</div><p class="muted">以下为当前页已读取的同机挂单和出价。',
    "${globalThis.MWOwner?.collect(s)||''}</div><p class=\"muted\">以下为当前页已读取的同机挂单和出价。");
  once("node.addEventListener('input',persist);node.addEventListener('change',persist);",
    "node.addEventListener('input',persist);node.addEventListener('change',persist);globalThis.MWOwner?.remind(node,origin,context,persist);");
  once('async function handle(action,id){','async function handle(action,id,ownerFollow){');
  once('class="actions market-entry-actions">\'+btn(', 'class="actions market-entry-actions">\'+(account&&globalThis.MWOwner?btn(globalThis.MWOwner.bidsLabel(),"ownerBids","","secondary",!data?.ready):"")+btn(');
  once("if(action==='marketMine'){", "if(action==='ownerBids')return globalThis.MWOwner?.bids();if(action==='ownerStock')return globalThis.MWOwner?.stockToggle();if(action==='marketMine'){");
  once("if(action==='cancelBid')return transaction('撤销未成交出价',[{build:()=>exchange.cancelBid.populateTransaction(numeric)}],",
    "if(action==='cancelBid'){const bidContext=flowContext(),offer=await exchange.bids(numeric);await walletContext(bidContext);" +
    "if(offer.closed||offer.buyer.toLowerCase()!==account.toLowerCase()||offer.escrow<=0n)throw Error('求购已关闭或并非当前钱包的锁款');" +
    "return transaction('撤销未成交出价',[{build:()=>exchange.cancelBid.populateTransaction(numeric)}]," +
    "row('求购编号','#'+numeric)+row('剩余求购',String(offer.remaining))+row('当前锁款',amount(offer.escrow,offer.asset)+' '+symbol(offer.asset))+");
  once("+'不退还已消耗 Gas。</div>');", "+'不退还已消耗 Gas。</div>');}");
  once("mode:action==='claim'?'claim':'retry',series:[String(numeric)]",
       "mode:action==='claim'?'claim':'retry',series:[String(numeric)],ownerFollow");
  once('for(const s of customerSeries().filter(s=>s.held&&!s.redeemed&&!s.quarantined)){const n=await shares.expected(s.id,account);',
    "const candidates=customerSeries().filter(s=>s.held&&!s.redeemed&&!s.quarantined&&(!ownerFollow?.remaining||ownerFollow.remaining.includes(String(s.id))));" +
    "let checked=0;for(const s of candidates){if(ids.length>=4)break;checked++;const n=await shares.expected(s.id,account);");
  once("mode:'batch',series:ids.map(String)", "mode:'batch',series:ids.map(String),ownerFollow:{action:'batch',remaining:candidates.slice(checked).map(s=>String(s.id))}");
  once("if(options.metadata?.kind==='redemption-cancel')", "if(harvested?.success)globalThis.MWOwner?.afterHarvest(options);\n  globalThis.MWOwner?.groupReceipt(options,hashes.at(-1));\n  if(options.metadata?.kind==='redemption-cancel')");
  once("job.updatedAt=Date.now();job.status=r.complete?'ready':'reading';",
    "job.updatedAt=Date.now();job.status=r.complete?'ready':'reading';if(kind==='orders'&&r.complete)globalThis.MWOwner?.saveMarket(job.result);");
  if(source.includes('function marketMarkup(loading=false)')){
    once("if(loading)return intro+V.loadingState('正在读取在售份额…');",
      "if(loading)return intro+(globalThis.MWOwner?.marketPreview()||V.loadingState('正在读取在售份额…'));");
  }
  once("if(q&&!q.result)return q.status==='error'?", "if(q&&!q.result&&['idle','reading'].includes(q.status)){const preview=globalThis.MWOwner?.marketPreview();if(preview)return preview;}if(q&&!q.result)return q.status==='error'?");
  once("btn('挑选整机 / 发起拼单','live','','')",
    "globalThis.MWOwner?.emptyMarket()||btn('挑选整机 / 发起拼单','live','','')");
  return source;
};
