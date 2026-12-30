import test from 'node:test';
import assert from 'node:assert/strict';
import { samePosition, positionSize, closeSize, requestedReductionObserved } from '../src/app/closeReview.ts';

const p = {marketAddress:'0xAb',collateralTokenAddress:'0xCd',isLong:true};
test('positions match exact market, collateral and direction', () => {
  const unrelated = {...p,collateralTokenAddress:'0xEF',sizeInUsd:100n};
  assert.equal(samePosition(p, {...p,marketAddress:'0xab'}),true);
  assert.equal(positionSize([unrelated,{...p,sizeInUsd:80n}],p),80n);
  assert.equal(positionSize([unrelated],p),0n);
  assert.throws(()=>positionSize(null,p));
  assert.throws(()=>positionSize([{...p,sizeInUsd:50n},{...p,sizeInUsd:50n}],p));
});
test('close observation needs requested reduction, not any size change', () => {
  assert.equal(closeSize(100n,0.25),25n);
  assert.equal(requestedReductionObserved(100n,25n,90n),false);
  assert.equal(requestedReductionObserved(100n,25n,75n),true);
  assert.equal(requestedReductionObserved(100n,100n,1n),false);
  assert.equal(requestedReductionObserved(100n,100n,0n),true);
  assert.throws(()=>closeSize(100n,0.33));
  assert.throws(()=>closeSize(1n,0.25));
});

import { reviewCloseBatch } from '../src/app/closeReview.ts';
test('hard close stops after uncertain reduction and reports pending orders separately', async()=>{
  const attempted=[];
  const result=await reviewCloseBatch([{indexName:'BTC'},{indexName:'ETH'},{indexName:'LINK'}],async p=>{
    attempted.push(p.indexName);
    return {reductionObserved:p.indexName==='BTC',hash:p.indexName};
  },async()=>[{},{}],async()=>[{}]);
  assert.deepEqual(attempted,['BTC','ETH']);
  assert.equal(result.total,3);
  assert.equal(result.outcomes.length,2);
  assert.equal(result.remaining,2);
  assert.equal(result.pending,1);
});
test('hard close stops after a rejected close and missing snapshots are unknown, not zero',async()=>{
  const result=await reviewCloseBatch([{indexName:'BTC'},{indexName:'ETH'}],async()=>{throw new Error('Rejected');},async()=>{throw new Error('Offline');},async()=>null);
  assert.equal(result.outcomes.length,1);
  assert.equal(result.outcomes[0].error,'Rejected');
  assert.equal(result.remaining,null);
  assert.equal(result.pending,null);
});
test('empty close batch still checks pending orders independently',async()=>{
  const result=await reviewCloseBatch([],async()=>{throw new Error('Must not close');},async()=>[],async()=>[{}]);
  assert.equal(result.total,0);
  assert.equal(result.remaining,0);
  assert.equal(result.pending,1);
});
