'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../overrides/discover.js'),transform=require('./discover.cjs');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const config={tapeOut:'0x'+'1'.repeat(40),fab:'0x'+'2'.repeat(40)};
const fixture=(price='1000000000000000000')=>({collection:config.tapeOut,tokenId:'123',priceWei:price,eligible:true,dailyBem:'200000000'});
test('discovery integration anchors and classic scripts compile',()=>{
  for(const name of ['mainnet-app.js','campaign-start.js','firsto-ui.js','xlayer/workspace.js','xlayer/desks-view.js']){
    const raw=read(name.startsWith('xlayer/')?name:'source-v134/miners/'+name);
    const out=transform(name,raw);assert.notEqual(raw,out);new vm.Script(out);
  }
  for(const name of ['overrides/discover.js','xlayer/firsto.js'])new vm.Script(read(name));
  assert(!/eth_requestAccounts|eth_send|personal_sign|window\.ethereum/.test(read('overrides/discover.js')));
});
test('quoted split and output use integer token scales and full fees',()=>{
  const item=D.normalize(fixture(),'official',config);
  const calc=D.preview(item,10,3);
  assert.equal(D.format(item.price),'1.01');assert.equal(D.format(calc.sum),'0.303');
  assert.equal(D.format(calc.daily,8),'0.6');assert.equal(D.format(calc.relative),'0.505');
  assert.equal(D.preview(item,10,11),null);
  const f={max:'0.302999999999999999',query:'#123',units:3,parts:10,valid:true};
  assert(!D.matches(item,f,false));f.max='0.303';assert(D.matches(item,f,false));
  assert(!D.matches(item,{...f,min:'2.01'},true));assert(!D.matches(item,{...f,max:'1e9'},true));
  for(const q of [{...fixture(),queued:true},{...fixture(),eligible:false},{...fixture(),priceWei:null}]){
    assert.equal(D.normalize(q,'official',config).price,null);
  }
});
test('Firsto fee identities, expired listings, independent base power, no guessed daily production',()=>{
  const q={ask:{collection:config.fab,tokenId:'17',expiry:'9999999999'},principal:1000n,firstoFee:15n,platformFee:10n,target:1025n,power:7n};
  const item=D.normalize(q,'firsto',config,'fab');
  assert.equal(item.price,1025n);assert.equal(D.format(item.metric),'7');assert.equal(item.daily,null);
  assert.equal(D.normalize({...q,power:null,weight:'100'},'firsto',config,'fab').metric,null);
  assert.equal(D.normalize({...q,target:1010n},'firsto',config,'fab').price,null);
  assert.equal(D.normalize({...q,ask:{...q.ask,expiry:1}},'firsto',config,'fab').price,null);
});
test('budget comparison conservatively caps shares and ranks attainable output',()=>{
  const plan={parts:10,valid:true,max:'0.302999999999999999'};
  const item=D.normalize(fixture(),'official',config);
  assert.deepEqual(D.affordable(item,plan),{count:2,portion:40000000n,amount:202000000000000000n});
  assert.equal(D.affordable(item,{...plan,max:'0.303'}).count,3);
  assert.equal(D.affordable(item,{...plan,max:'1000'}).count,10);
  assert.equal(D.affordable(item,{...plan,max:'0'}).count,0);
  for(const f of [{max:'0.00.1'},{max:'1e-2'},{parts:0},{parts:21},{valid:false}]){
    assert.equal(D.affordable(item,{...plan,...f}),null);
  }
  for(const bad of [{stale:true},{expired:true},{absent:true},{price:null}])assert.equal(D.affordable({...item,...bad},plan),null);
  const other={price:700000000000000000n,metric:130000000n};
  assert(D.compare(item,other,'ratio')<0); // higher output per BNB
  assert(D.compare(item,other,'unit',plan)>0); // 4 affordable shares vs 2
});
test('target alerts are per-source, exact, one crossing at a time, and ignore stale observations',()=>{
  const prior={key:'56:official:token',price:115n,limit:100n,block:12n};
  const fresh={key:prior.key,price:100n,block:13n};
  assert.equal(D.change(prior,fresh),'target');
  assert.equal(D.change({...prior,price:100n},fresh),'');
  assert.equal(D.change({...prior,price:99n},fresh),'up');
  assert.equal(D.change({...prior,price:99n,absent:true},fresh),'target');
  for(const x of [{price:null},{key:'196:local:token'},{block:11n},{stale:true}])assert.equal(D.change(prior,{...fresh,...x}),'');
});
test('open group ranking and comparisons use exact fractions',()=>{
  const rows=[{price:5n,fee:0n,parts:2n,sold:1n},{price:26n,fee:1n,parts:10n,sold:9n}];
  assert.equal(D.orderGroups([...rows],'near')[0],rows[1]);assert.equal(D.orderGroups([...rows],'least')[0],rows[0]);
  assert(D.compare({price:13n,metric:7n},{price:9n,metric:4n},'unit')<0);
  assert(D.compare({price:1n,metric:null},{price:8n,metric:1n},'unit')>0);
  const prev={key:'a',price:3n,block:4n};
  assert.equal(D.change(prev,{...prev,price:null}),'');
  assert.equal(D.change(prev,{...prev,block:3n,price:1n}),'');
  assert.equal(D.change(prev,{...prev,price:1n}),'down');
  assert.equal(D.change({...prev,absent:true},prev),'available');
});
test('joinable feed excludes full, paused, unlisted, expired and failed groups',()=>{
  const context={module:{exports:{}},MinerView:require('../source-v134/miners/mainnet-view.js'),MineWeaveDiscover:D};
  vm.runInNewContext(transform('campaign-start.js',read('source-v134/miners/campaign-start.js')),context);
  const item={state:0,id:1,listed:true,tokenId:'123',collection:config.tapeOut,price:'100',fee:'1',sold:1,parts:10,deadline:600};
  const rows=[{}, {sold:10},{paused:true},{listed:false},{deadline:200},{state:3},{reasonCode:'X'}].map((f,i)=>({...item,id:i+1,...f}));
  const ctx={timestamp:300,protocol:{...config,nativeSymbol:'BNB'},campaignFilter:'joinable'};
  const html=context.module.exports.feed(rows,[],ctx);
  assert.equal(html.match(/data-campaign-key/g).length,1);assert.match(html,/original:1/);
  assert.match(context.module.exports.feed([],[],ctx),/firstoMarket/);
});
test('X invitation includes market identity, group, family and token',()=>{
  const ctx={family:'fab',manifest:{families:{fab:{contracts:{firstoCampaigns:{address:config.fab}}}}}};
  const link=D.inviteButton(ctx,'firstoGroups',32n,901n);
  for(const s of ['mwFamily=fab','mwGroup=32','mwToken=901','mwVenue=firstoCampaigns','mwContract='+config.fab])assert(link.includes(s));
  assert.equal(D.inviteButton(ctx,'groups',1,2),'');
});
if(process.env.MW_DISCOVER_BROWSER)test('isolated Chromium picker checks at 360, 375 and 1080 CSS pixels',async()=>{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.MW_DISCOVER_BROWSER,headless:true});
  try{
    for(const width of [360,375,1080]){
      const page=await browser.newPage({viewport:{width,height:800}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<html lang="zh-CN"><meta charset=utf-8><div id="official-grid"></div><div data-firsto-list></div></html>'}));
      await page.goto('https://example.test/');
      await page.addStyleTag({content:read('overrides/discover.css')});
      await page.addScriptTag({content:read('overrides/discover.js')});
      await page.evaluate(({data,config})=>{
        const grid=document.querySelector('#official-grid'),rows=[data,{...data,tokenId:'124',priceWei:'3000000000000000000'}];
        const refresh=()=>{
          const finder=MineWeaveDiscover.bsc(grid,rows,'official',config,refresh,true);
          grid.replaceChildren();
          for(const row of finder.rows){const node=document.createElement('article');grid.append(node);finder.card(node,row);}
          finder.finish(finder.rows.length);
        };
        window.notices=[];addEventListener('mw:notice',e=>notices.push(e.detail));
        window.priceUpdate=priceWei=>{rows[0]={...rows[0],priceWei};refresh();};
        refresh();
        const list=document.querySelector('[data-firsto-list]'),x=MineWeaveDiscover.xlayer(list,'fab'),card=document.createElement('article');
        list.append(card);x.add(card,{principal:1000n,platformFee:10n,target:1010n,tokenId:9n,collection:config.fab,power:123n},'local',config);
      },{data:fixture(),config});
      assert.equal(await page.locator('#official-grid article').count(),2);
      if(width<=375){
        assert.equal(await page.locator('.mw-d-advanced').first().evaluate(node=>node.open),false);
        const height=await page.locator('.mw-discover').first().evaluate(node=>node.offsetHeight);
        assert(height<220,'compact height '+height);
      }
      await page.locator('.mw-d-field input').nth(1).fill('0.2');
      assert.equal(await page.locator('#official-grid article').count(),1);
      await page.locator('#official-grid .mw-d-btn').first().click();
      assert.equal(await page.locator('.mw-d-saved').count(),1);
      await page.locator('.mw-d-watch summary').first().click();
      assert.match(await page.locator('.mw-d-saved').textContent(),/预算最多可认购1 \/ 10/);
      const target=page.locator('[data-mw-price-target]').first();
      await target.fill('0.9');await page.locator('.mw-d-target button').first().click();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mineweave.miner-watch.v1'))[0].limit),'900000000000000000');
      await page.evaluate(()=>priceUpdate('800000000000000000'));
      assert.match(await page.evaluate(()=>notices.at(-1).title),/已达目标价/);
      assert.match(await page.locator('.mw-d-saved').textContent(),/预算最多可认购2 \/ 10/);
      await page.evaluate(()=>priceUpdate('800000000000000000'));
      assert.equal(await page.evaluate(()=>notices.length),1);
      assert.equal(await target.inputValue(),'0.9');
      await target.fill('');await page.locator('.mw-d-target button').first().click();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mineweave.miner-watch.v1'))[0].limit),null);
      await page.evaluate(()=>{document.documentElement.lang='en';dispatchEvent(new Event('mineweave-language-change'));});
      assert.match(await page.locator('[data-firsto-list]').textContent(),/123 FAB-H/);
      assert.match(await page.locator('#official-grid').textContent(),/Saved/);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.setContent('<html lang="zh-CN"><head><meta charset="utf-8"></head><body></body></html>');
      for(const f of ['source-v134/miners/ethers.js','xlayer/business/abi.js','xlayer/market-views.js','xlayer/firsto-core.js','xlayer/firsto.js','overrides/discover.js']){
        await page.addScriptTag({content:read(f)});
      }
      await page.addStyleTag({content:read('overrides/discover.css')});
      await page.evaluate(()=>{
        const E=window.ethers,F=window.MineWeaveFirstoCore;
        const market={address:'0x'+'9'.repeat(40),runtimeHash:E.keccak256('0x6000')};
        const abi=new E.Interface([...MineWeaveMarketViews.whole,...MineWeaveBusinessAbi.FabHashrateSource,'function feeBps() view returns(uint256)']);
        window.fetch=async()=>({ok:true,json:async()=>({rows:[],page:1,pageSize:50,total:0,totalPages:1,viewId:'mock'})});
        window.MineWeaveXReader=async()=>({block:123,timestamp:1700000000,call:async(method,args)=>{
          if(method==='eth_getCode')return '0x6000';
          if(method!=='eth_call')throw Error('Unexpected provider method');
          const tx=abi.parseTransaction(args[0]);
          return abi.encodeFunctionResult(tx.name,({feeBps:[100],nextListing:[2],listingView:[market.address,F.config.fab,883,1000000000000000000n,0,true],inspect:[147n,true,false]})[tx.name]);
        }});
        MineWeaveFirsto.open({family:'fab',manifest:{chainId:196,families:{fab:{contracts:{whole:market,campaigns:market,adapter:market,hashpool:market}}}},native:params=>window.seed=params});
      });
      await page.locator('.firsto-source-tabs button').nth(1).click();
      await page.locator('[data-firsto-list] article').waitFor({timeout:2000});
      const local=await page.locator('[data-firsto-list]').textContent();
      assert.match(local,/147 FAB-H/);assert.match(local,/1\.01 OKB/);assert.match(local,/#883/);
      await page.locator('[data-firsto-list] button.primary').click();
      assert.deepEqual(await page.evaluate(()=>window.seed),{id:'1',parts:10,days:7});
      assert.deepEqual(errors,[]);await page.close();
    }
  }finally{await browser.close();}
});
