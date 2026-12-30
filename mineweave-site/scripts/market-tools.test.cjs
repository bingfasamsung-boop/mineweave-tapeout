'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const fixture={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../overrides/market-tools.js'),'utf8'),fixture);
const {estimate}=fixture.MWSpot;
const unit=10n**18n;
test('mobile spot entry stays above the bottom menu and responds to keyboard resize without moving desktop',()=>{
  const moves=[],callbacks={},frames=[];
  let top=707;
  const field={matches:()=>true,closest:()=>null,isConnected:true,getBoundingClientRect:()=>({top,bottom:top+43,height:43})};
  const viewport={height:812,addEventListener:(k,fn)=>callbacks[k]=fn};
  const ctx={document:{addEventListener:viewport.addEventListener,activeElement:field,querySelector:()=>({getBoundingClientRect:()=>({height:76,top:736})})},
    visualViewport:viewport,innerWidth:360,innerHeight:812,requestAnimationFrame:fn=>frames.push(fn),scrollBy:o=>moves.push(o.top)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../overrides/market-tools.js'),'utf8'),ctx);
  callbacks.focusin();ctx.document.activeElement={...field};callbacks.focusin();callbacks.input();
  a.equal(frames.length,1);frames.shift()();a.ok(moves[0]>100);
  top=360;callbacks.focusin();frames.shift()();a.equal(moves.length,1);
  viewport.height=390;callbacks.resize();frames.shift()();a.equal(moves.length,2);
  ctx.innerWidth=1440;callbacks.focusin();a.equal(frames.length,0);
});
const order=(p,q=unit,filled=0n,other={})=>({price:p,quantity:q,filled,expiry:101n,status:1n,maker:'A',...other});
test('buy depth applies maker prices and fees only to the matched amount',()=>{
  const s=estimate([order(1000n),order(1200n,unit,unit/2n),order(2200n)],'B',true,1500n,2n*unit,100);
  a.equal(s.matched,unit*3n/2n);a.equal(s.gross,1600n);a.equal(s.net,1608n);a.equal(s.fee,8n);a.equal(s.remaining,unit/2n);
});
test('sell depth excludes hidden, closed, expired and self-crossing levels',()=>{
  const rows=[order(1200n,unit,0n,{expiry:50n}),order(1190n,unit,0n,{visible:false}),order(1100n,unit,0n,{status:3n}),order(1000n),order(950n,unit,0n,{maker:'b'}),order(900n)];
  const s=estimate(rows,'B',false,900n,2n*unit,100);a.equal(s.best,1000n);a.equal(s.net,995n);a.equal(s.matched,unit);a.ok(s.blocked);
  const none=estimate([],'B',false,3500n,unit,100);a.equal(none.net,0n);a.equal(none.remaining,unit);
});
test('no invented liquidity beyond the first 8 levels or below the order limit',()=>{
  const rows=Array(10).fill(order(100000000n));
  a.equal(estimate(rows,'C',true,99000000n,unit,100).available,0n);
  const s=estimate(rows,'C',true,100000000n,10n*unit,100);
  a.equal(s.net,804000000n);a.equal(s.remaining,2n*unit);a.ok(s.limited);
});
test('trading tools cannot initiate or sign a transaction',()=>{
  for(const name of ['daily.js','market-tools.js','discover.js'])a.doesNotMatch(fs.readFileSync(path.join(__dirname,'../overrides',name),'utf8'),/eth_send|eth_sign|personal_sign|wallet_switch|sendTransaction|\.request\s*\(/);
});
