'use strict';
// Attach the picker before pagination. The original wallet and quote handlers
// continue to own validation, forms, transaction proposals and confirmation.
const assert = require('node:assert/strict');
module.exports = function discover(name, text) {
  const replace = (from, to) => {
    assert.equal(text.split(from).length, 2, name + ' discovery anchor ' + from);
    text = text.replace(from, () => to);
  };
  if (name === 'mainnet-app.js') {
    replace("marketMine=false,campaignFilter='all'", "marketMine=false,campaignFilter='joinable'");
    replace("['all','mine','created','ended'].includes(id)", "['joinable','near','least','all','mine','created','ended'].includes(id)");
    replace("aria-label=\"筛选本页拼单\">'+[['all','进行中']", "aria-label=\"筛选本页拼单\">'+[['joinable','可加入'],['near','快满团'],['least','每份最低'],['all','进行中']");
    replace("btn('发起拼单','live','','')+'</div></section><details class=\"journey-guide\"><summary>三步了解矿机拼单",
      "btn('选矿机开团','live','','')+btn('Firsto 市场','firstoMarket')+'</div></section>'+(globalThis.MineWeaveDiscover?.sharedMiner()||'')+'<details class=\"journey-guide\"><summary>三步了解矿机拼单");
    replace('available=rows.filter(o=>!panel.verifiedOnly',
      "finder=globalThis.MineWeaveDiscover?.bsc(grid,rows,'official',ctx.protocol,()=>{panel.order=[];panel.limit=18;paintOfficial(panel);},source.complete&&!source.failed),available=(finder?.rows||rows).filter(o=>!panel.verifiedOnly");
    replace('sort:r=>V.sortOfficial(r,officialSort)', 'sort:r=>finder?.sort(V.sortOfficial(r,officialSort))||V.sortOfficial(r,officialSort)');
    replace('entry.node.hidden=false;if(grid.children[i]', "entry.node.hidden=false;finder?.card(entry.node.querySelector('article'),o);if(grid.children[i]");
    replace("const controls=$('#official-window-controls');", "finder?.finish(windowed.total);const controls=$('#official-window-controls');");
  }
  if (name === 'firsto-ui.js') {
    replace('const rows=[...s.entries.values()].filter(q=>!s.verifiedOnly',
      "const items=[...s.entries.values()],finder=root.MineWeaveDiscover?.bsc(grid,items,'firsto',F.config,()=>{s.order=[];s.limit=18;sortMarket(s);},s.complete&&!s.lookup&&!s.error);const rows=(finder?.rows||items).filter(q=>!s.verifiedOnly");
    replace('sort:r=>V.sortOfficial(r,s.sort)', 'sort:r=>finder?.sort(V.sortOfficial(r,s.sort))||V.sortOfficial(r,s.sort)');
    replace('node.dataset.quoteSignature=signature;node.hidden=false;', 'node.dataset.quoteSignature=signature;node.hidden=false;finder?.card(node,q);');
    replace("const controls=document.querySelector('#firsto-window-controls');", "finder?.finish(w.total);const controls=document.querySelector('#firsto-window-controls');");
  }
  if (name === 'campaign-start.js') {
    replace("filter==='all'||filter==='mine'", "filter==='all'||['joinable','near','least'].includes(filter)&&p.sold<p.parts&&V.phase(p,p.timestamp??context.timestamp).canJoin&&!p.paused&&!p.reasonCode&&!p.reason&&p.checkKnown!==false||filter==='mine'");
    replace('if(!rows.length)return filter', `root.MineWeaveDiscover?.orderGroups(rows,filter);
  if(!rows.length&&['joinable','near','least'].includes(filter))return V.emptyState('本页暂无可加入的拼单','可切换到进行中查看已满或待处理的拼单。','<div class="actions"><button type="button" class="btn" data-action="live">选矿机开团</button><button type="button" class="btn secondary" data-action="firstoMarket">Firsto 市场</button></div>');
  if(!rows.length)return filter`);
    replace('data-action="live">选择矿机', 'data-action="live">选矿机开团');
  }
  if (name === 'xlayer/desks-view.js') {
    replace("campaignScope='all'", "campaignScope='joinable'");
    replace("tabs([['all','进行中']", "tabs([['joinable','可加入'],['near','快满团'],['least','每份最低'],['all','进行中']");
    replace("if(campaignScope==='all'&&!open", "if(['joinable','near','least'].includes(campaignScope)&&(!open||row.sold>=row.parts)||campaignScope==='all'&&!open");
    replace("const cards=b.rows.map(row=>custom(row,b))","const displayRows=b.page==='campaigns'?window.MineWeaveDiscover?.orderGroups([...b.rows],campaignScope):null;const cards=(displayRows||b.rows).map(row=>custom(row,b))");
    replace("steps('三步了解矿机拼单'", "(window.MineWeaveDiscover?.sharedMiner(ctx.family)||'')+'<div data-mw-invite></div>'+steps('三步了解矿机拼单'");
    replace("batch=b;","batch=b;\n    if(b.page==='campaigns')void window.MineWeaveDiscover?.invite(b,ctx,checkedAddress,read,action);");
    replace("if(open&&row.sold===row.parts&&owner)", "if(open&&row.sold<row.parts)controls.push(window.MineWeaveDiscover?.inviteButton(ctx,b.mode,id,row.tokenId)||'');\n    if(open&&row.sold===row.parts&&owner)");
    replace("action('发起拼单','campaign.create')+'</div></section>'", "action('选矿机开团','campaign.create')+'</div></section>'");
    replace("b.page==='campaigns'?'本批暂无符合条件的拼单'", "b.page==='campaigns'?(campaignScope==='joinable'?'本页暂无可加入的拼单':'本批暂无符合条件的拼单')");
    replace("'可切换筛选条件或查看其他批次。':''),'',b.page", "'可切换筛选条件或查看其他批次。':''),b.page==='campaigns'?action('选矿机开团','campaign.create'):'',b.page");
    replace("money(row.price+row.fee,18)+' <small>OKB</small></strong></div><div class=\"progress\">",
      "money(row.price+row.fee,18)+' <small>OKB</small></strong></div>'+(row.parts>0n?dataRow('每份参考（含费用）',money((row.price+row.fee)/row.parts,18)+' OKB'):'')+'<div class=\"progress\">");
  }
  if (name === 'xlayer/workspace.js') {
    replace("let page, family='fab', selected", "let page, family=address.searchParams.get('mwFamily')==='rig'?'rig':'fab', selected");
    replace("native:()=>openAction('campaign.create',{localSource:true},'campaigns')", "native:input=>openAction('campaign.create',{...input,localSource:true},'campaigns')");
  }
  return text;
};
module.exports.labels = {
  '快满团':'Closest to full','每份最低':'Lowest per share','加载更多':'Load more', '复制邀请':'Copy invite','查看分享矿机':'View shared miner',
  '可加入':'Open to join', '选矿机开团':'Choose a miner to start', '本页暂无可加入的拼单':'No open spots on this page',
  '可切换到进行中查看已满或待处理的拼单。':'See In progress for full groups or pending steps.',
  '输入本站订单编号':'Enter a local listing ID', '本站整机暂未开放':'Local listings unavailable',
  '重新读取整机挂单':'Retry listings', '查看更早的整机':'Load older listings',
  '本批暂无有效整机挂单':'No valid listings in this batch', '部分挂单未能核验，请刷新重试。':'Some listings could not be verified. Refresh to retry.',
  '整机挂单读取中…':'Reading miner listings…', '请选择整机挂单':'Choose a listing',
  '报价已过期，请刷新':'Quote expired. Refresh to check again', '本批已含拼单服务费':'Includes group service fee'
};
