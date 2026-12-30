'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {raw,value,ledger,income}=require('../overrides/daily.js');

test('daily amounts preserve 18-place precision, trailing whole zeros and signed deltas',()=>{
  assert.equal(raw('0.000000000000000001'),1n);
  assert.equal(value(raw('100.000000000000000000')),'100');
  assert.equal(value(raw('000001.0045000')),'1.0045');
  assert.equal(value(-raw('1200000000000000000.009')),'-1200000000000000000.009');
  assert.equal(value(raw('0')),'0');
  for(const v of ['','.', '-5','+1','1e6','1,000','0.0000000000000000001','0x12','9'.repeat(61),'NaN',null]) {
    assert.throws(()=>raw(v),/NUMBER/);
  }
});

const entry=(kind,quantity,total,fee='0',asset='BNB',position='Shares #23 · Series #7')=>
  ({kind,quantity,total,fee,asset,position});

test('moving average includes extra costs, charges each fee once and separates income from gains',()=>{
  const [position]=ledger([
    entry('buy','2','2','0.1'),
    entry('buy','3','6','0.4'),
    entry('sell','2','5','0.25'),
    entry('income','1','1.15','0.05'),
    entry('mark','1','2.5')
  ]);
  assert.equal(value(position.qty),'3');
  assert.equal(value(position.basis),'5.1');
  assert.equal(value(position.realized),'1.35');
  assert.equal(value(position.income),'1.1');
  assert.equal(value(position.mark),'2.5');
});

test('fractional sales conserve basis on close, including one smallest unit of remainder',()=>{
  const [p]=ledger([
    entry('buy','0.3','1.000000000000000001'),
    entry('sell','0.1','0.1'),
    entry('sell','0.2','0.5'),
  ]);
  assert.equal(p.qty,0n);
  assert.equal(p.basis,0n);
  assert.equal(value(p.realized),'-0.400000000000000001');
});

test('ledger does not cross positions or settlement currencies or allow a short sale',()=>{
  const rows=[entry('buy','2','0.4'),entry('buy','5','10','0','BEM'),entry('buy','2','0.4','0','BNB','H')];
  assert.equal(ledger(rows).length,3);
  assert.throws(()=>ledger([...rows,entry('sell','3','4')]),/EXCESS/);
  assert.throws(()=>ledger([entry('buy','0','5')]),/NUMBER/);
  assert.throws(()=>ledger([entry('other','2','5')]),/NUMBER/);
});

test('income calendar uses local midnight and inclusive 7 and 30 calendar days, by currency',()=>{
  const now=new Date(2026,2,11,14,30,0);
  const day=(ago,sec=0)=>new Date(2026,2,11-ago,0,0,sec).getTime()/1000;
  const row=(ts,amount,asset='BEM',kind='income')=>({ts,amount,asset,kind});
  const byAsset=income([
    row(day(0),'1.00000001'),row(day(0,-1),'2'),row(day(1),'4'),row(day(6),'8'),
    row(day(6,-1),'16'),row(day(29),'32'),row(day(29,-1),'64'),
    row(now.getTime()/1000,'0.000000000000000001','FAB'),
    row(now.getTime()/1000+1,'9'),row(day(0),'9','BEM','claim'),row(day(0),'9','BEM','transfer'),
    row(day(0),'9','BEM','sell'),row(day(0),null),row(0,'9'),row('invalid','9')
  ],now);
  assert.deepEqual(byAsset.get('BEM').map(value),['1.00000001','6','15.00000001','63.00000001','127.00000001']);
  assert.deepEqual(byAsset.get('FAB'),[1n,0n,1n,1n,1n]);
  assert.equal(byAsset.size,2);
});
