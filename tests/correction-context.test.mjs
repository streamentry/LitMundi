import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {correctionTarget,correctionUrl,segmentsWithCorrectionLink,CORRECTION_ANCHOR,CORRECTION_FORM} from '../scripts/lib/correction-context.mjs';
import {correctionFor,passageCorrectionHref} from '../public/correction-links.js';

test('a built correction link is recognised, and its identifiers survive encoding',()=>{
  const url=new URL(correctionUrl('eliot-middlemarch','ed & é','eliot-middlemarch:6.514'));
  assert.equal(url.origin+url.pathname,'https://github.com/streamentry/LitMundi/issues/new');
  assert.equal(url.searchParams.get('work'),'eliot-middlemarch');
  assert.equal(url.searchParams.get('edition'),'ed & é');
  assert.equal(url.searchParams.get('segment'),'eliot-middlemarch:6.514');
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

// Each passage carries only a short in-page link. The browser script turns it into the
// prefilled form address, so the two must name the same edition and passage.
const passage=(domId,link=`<a href="#${CORRECTION_ANCHOR}" data-correction>Suggest a correction</a>`)=>
  `<div class="segment" id="${domId}"> <p class="prose" lang="en">Text</p> <div class="passage-tools"> <a href="#${domId}">§ 1</a> ${link} </div> </div>`;

test('a passage counts as correctable only when its own tools hold the correction link',()=>{
  const html=passage('w:1')+passage('source-w:2')+passage('w:3','')+passage('w:4','<a href="#elsewhere">Suggest a correction</a>');
  assert.deepEqual([...segmentsWithCorrectionLink(html)],['w:1','source-w:2']);
  assert.equal(segmentsWithCorrectionLink('<p>no passages</p>').size,0);
});

test('a link after a passage without one is not credited to that passage',()=>{
  const html=passage('w:1','')+`<a href="#${CORRECTION_ANCHOR}" data-correction>stray</a>`+passage('w:2');
  assert.deepEqual([...segmentsWithCorrectionLink(html)],['w:2']);
});

test('a source passage in the parallel view is corrected against the source edition',()=>{
  assert.deepEqual(correctionTarget('w:6.5','ed-vi',undefined),{edition:'ed-vi',segment:'w:6.5'});
  assert.deepEqual(correctionTarget('source-w:6.5','ed-vi','ed-en'),{edition:'ed-en',segment:'w:6.5'});
  // A passage id that merely starts with "source-" on its own edition page is left alone.
  assert.deepEqual(correctionTarget('source-notes:1','ed-en',undefined),{edition:'ed-en',segment:'source-notes:1'});
});

const fakeLink=({domId,sourceEdition,shell={work:'w',edition:'ed-vi',correctionLabel:'Suggest a correction to passage'}})=>({
  closest:selector=>({
    '.segment':domId?{id:domId}:null,
    '[data-source-cell]':sourceEdition?{dataset:{sourceCell:sourceEdition}}:null,
    '[data-edition][data-work]':shell?{dataset:shell}:null
  })[selector]
});

test('the browser script builds exactly the address the site would have printed',()=>{
  assert.equal(passageCorrectionHref('eliot-middlemarch','ed & é','eliot-middlemarch:6.514'),correctionUrl('eliot-middlemarch','ed & é','eliot-middlemarch:6.514'));
  for(const [domId,sourceEdition] of [['w:6.5',undefined],['source-w:6.5','ed-en']]){
    const {edition,segment}=correctionTarget(domId,'ed-vi',sourceEdition);
    assert.deepEqual(correctionFor(fakeLink({domId,sourceEdition})),{href:correctionUrl('w',edition,segment),label:'Suggest a correction to passage '+segment});
  }
});

test('the browser script leaves a link alone when the page does not identify the passage',()=>{
  assert.equal(correctionFor(fakeLink({domId:null})),null);
  assert.equal(correctionFor(fakeLink({domId:'w:1',shell:null})),null);
});

test('in a browser the script fills in a passage link when the reader reaches it, once',async()=>{
  const listeners=new Map();
  class Element{
    constructor(passageLink){this.passageLink=passageLink;this.dataset=passageLink?{correction:''}:{};this.attributes={};}
    closest(selector){
      if(selector==='a[data-correction]')return this.passageLink?this:null;
      return fakeLink({domId:'source-w:6.5',sourceEdition:'ed-en'}).closest(selector);
    }
    setAttribute(name,value){this.attributes[name]=value;}
  }
  globalThis.Element=Element;
  globalThis.document={addEventListener:(type,listener,options)=>listeners.set(type,{listener,options})};
  try{
    await import('../public/correction-links.js?browser');
    // Keyboard, mouse and touch reach a link differently; click covers activation with none of them.
    assert.deepEqual([...listeners.keys()].sort(),['click','focusin','pointerover','touchstart']);
    const expected=correctionUrl('w','ed-en','w:6.5');
    for(const [type,{listener,options}] of listeners){
      assert.equal(options.capture,true,type+' must be seen before the link is followed');
      const link=new Element(true);
      listener({target:link});
      assert.equal(link.href,expected,type);
      assert.equal(link.attributes['aria-label'],'Suggest a correction to passage w:6.5');
      link.href='kept';listener({target:link});
      assert.equal(link.href,'kept','a filled link is not rebuilt');
      const other=new Element(false);listener({target:other});
      assert.equal(other.href,undefined,'other elements are left alone');
      listener({target:{}});
    }
  }finally{delete globalThis.document;delete globalThis.Element;}
});
