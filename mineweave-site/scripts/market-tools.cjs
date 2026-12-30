'use strict';
// Only observe verified outcomes. Keep the original transaction builders and wallet guards.
module.exports=(name,text,once)=>{
  const insert=(anchor,addition)=>{text=once(text,anchor,anchor+'\n   '+addition);};
  if(name==='hashpool-spot-ui.js'){
    insert("submit.classList.toggle('hs-sell',side==='sell');",
      "global.MWSpot?.paint({host,side,pair,unit:pair,decimals:pair==='BEM'?8:18,symbol:'H',price,quantity,account:c.account,rows:side==='buy'?book?.asks:book?.bids,stale:!!book?.stale,trades:book?.trades,mode:kind,stamp:book?.timestamp});");
    insert("credit.hidden=!credit.innerHTML;",
      "global.MWSpot?.orders({host,where:$('[data-hs-orders]'),account:ctx().account,scope,partial:ownNext!=='0',symbol:'H',rows:owned.map(o=>({...o,pair:C.symbol(o.asset),decimals:C.symbol(o.asset)==='BEM'?8:18}))});");
    insert("say(labels[proof.outcome]||'原交易和业务结果已核验。');",
      "global.MWDaily?.record(c.account,p.hash,'spot.'+(p.input?.side||p.input?.action||'order'),p.input,proof.outcome);");
    text=text.replace(/new Date\(Number\((\w+)\.timestamp\)\*1000\)\.toLocaleTimeString\(\)/g,
      "(global.MWSpot?.date($1.timestamp)||new Date(Number($1.timestamp)*1000).toLocaleString())");
  }else{
    const marker="if(proof.stage==='approval'&&proof.businessSuccess){lastInput=";
    text=once(text,marker,"if(proof.status===1&&proof.businessSuccess&&!proof.noProgress&&proof.stage!=='approval')global.MWDaily?.record(before.account,entry.hash||hash,entry.prepared?.input?.action,entry.prepared?.input);\n   "+marker);
  }
  return text;
};
module.exports.business=text=>{
  const start="return {status:!matches?'replaced'";
  if(text.split(start).length!==2)throw Error('X_RECEIPT_HOOK');
  return text.replace(start,"if(matches&&BigInt(receipt.status)===1n&&r.kind!=='approval')root.MWDaily?.record(account,candidate,r.action,r.input);\n      "+start);
};
