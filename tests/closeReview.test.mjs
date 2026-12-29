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
