import {test} from 'node:test';
import assert from 'node:assert/strict';
import {geminiFailure} from '../src/app/geminiFailure.ts';
test('provider failures have actionable status without provider body',()=>{
 assert.match(geminiFailure(400).error,/request format/);
 assert.match(geminiFailure(403).error,/denied API access/);
 assert.equal(geminiFailure(429).status,429);
 assert.equal(geminiFailure(503).status,503);
 assert.match(geminiFailure(503).error,/temporarily unavailable/);
});
