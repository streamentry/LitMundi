import test from 'node:test';
import assert from 'node:assert/strict';
import {correctionContexts} from '../scripts/lib/correction-context.mjs';

const link=body=>'https://github.com/streamentry/LitMundi/issues/new?title=x&body='+encodeURIComponent(body);

test('a passage is covered only when one link names both its edition and its segment',()=>{
  const covers=correctionContexts([link('Edition ID: ed-a\nSegment ID: p1\n'),link('Edition ID: ed-b\nSegment ID: p2\n')]);
  assert.ok(covers('ed-a','p1'));
  assert.ok(covers('ed-b','p2'));
  assert.ok(!covers('ed-a','p2'),'edition and segment from different links must not combine');
  assert.ok(!covers('ed-b','p1'));
});

test('identifiers must match the whole line',()=>{
  const covers=correctionContexts([link('Edition ID: ed-a\nSegment ID: p10\n')]);
  assert.ok(!covers('ed-a','p1'));
  assert.ok(!covers('ed','p10'));
});

test('an unterminated line or a missing body covers nothing',()=>{
  assert.ok(!correctionContexts([link('Edition ID: ed-a\nSegment ID: p1')])('ed-a','p1'));
  assert.ok(!correctionContexts(['https://github.com/streamentry/LitMundi/issues/new?title=x'])('ed-a','p1'));
  assert.ok(!correctionContexts([])('ed-a','p1'));
});
