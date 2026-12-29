import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exactCents,isFreshQuote,priceBound} from '../src/app/aiReview.ts';
const unit=10n**30n;
test('AI price bounds are conservative on each side and depend on configured cap',()=>{
 const lo=99n*unit,hi=101n*unit;
 assert.equal(priceBound(lo,hi,18,2,true).bound,102n*10n**12n);
 assert.equal(priceBound(lo,hi,18,2,false).bound,98n*10n**12n);
 assert.throws(()=>priceBound(lo,hi,18,0.5,true));
 assert.throws(()=>priceBound(lo,hi,18,0.5,false));
 assert.throws(()=>priceBound(lo,hi,18,NaN,true));
 assert.throws(()=>priceBound(lo,hi,18,6,true));
});
test('reject stale/future oracle and silent rounding of order amounts',()=>{
 const now=1000000;
 assert.ok(isFreshQuote(now-59999,now));
 assert.equal(isFreshQuote(now-60001,now),false);
 assert.equal(isFreshQuote(now+5001,now),false);
 assert.ok(exactCents(5.25));
 assert.equal(exactCents(5.251),false);
 assert.equal(exactCents(0),false);
});
