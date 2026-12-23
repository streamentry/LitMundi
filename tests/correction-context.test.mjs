import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {correctionContexts,correctionUrl,CORRECTION_FORM} from '../scripts/lib/correction-context.mjs';

const link=fields=>'https://github.com/streamentry/LitMundi/issues/new?'+new URLSearchParams({template:CORRECTION_FORM,...fields});

test('a passage is covered only when one link names both its edition and its segment',()=>{
  const covers=correctionContexts([link({work:'w',edition:'ed-a',segment:'p1'}),link({work:'w',edition:'ed-b',segment:'p2'})]);
  assert.ok(covers('ed-a','p1'));
  assert.ok(covers('ed-b','p2'));
  assert.ok(!covers('ed-a','p2'),'edition and segment from different links must not combine');
  assert.ok(!covers('ed-b','p1'));
});

test('identifiers must match exactly',()=>{
  const covers=correctionContexts([link({work:'w',edition:'ed-a',segment:'p10'})]);
  assert.ok(!covers('ed-a','p1'));
  assert.ok(!covers('ed','p10'));
});

test('a link that does not open the correction form with full context covers nothing',()=>{
  for(const fields of [{edition:'ed-a',segment:'p1'},{work:'w',segment:'p1'},{work:'w',edition:'ed-a'},{work:'w',edition:'ed-a',segment:'p1',template:'other.yml'}])
    assert.ok(!correctionContexts([link(fields)])('ed-a','p1'),JSON.stringify(fields));
  assert.ok(!correctionContexts([])('ed-a','p1'));
});

test('a built correction link is recognised, and its identifiers survive encoding',()=>{
  const url=new URL(correctionUrl('eliot-middlemarch','ed & é','eliot-middlemarch:6.514'));
  assert.equal(url.origin+url.pathname,'https://github.com/streamentry/LitMundi/issues/new');
  assert.equal(url.searchParams.get('work'),'eliot-middlemarch');
  assert.ok(correctionContexts([url.href])('ed & é','eliot-middlemarch:6.514'));
});

test('a link for the whole edition says so in the passage field',()=>{
  assert.equal(new URL(correctionUrl('w','ed-a')).searchParams.get('segment'),'(whole edition)');
});

test('every prefilled field exists in the issue form, or GitHub would silently drop it',()=>{
  const form=readFileSync('.github/ISSUE_TEMPLATE/'+CORRECTION_FORM,'utf8');
  const ids=[...form.matchAll(/^    id: (\S+)$/gm)].map(match=>match[1]);
  const prefilled=[...new URL(correctionUrl('w','e','s')).searchParams.keys()].filter(key=>key!=='template');
  assert.deepEqual(prefilled,['work','edition','segment']);
  for(const field of prefilled)assert.ok(ids.includes(field),'Missing form field: '+field);
});
