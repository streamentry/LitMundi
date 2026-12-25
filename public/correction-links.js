// Each passage's "Suggest a correction" link is printed as a short in-page link, because a
// novel has thousands of passages and every reader page exists once per interface language.
// Without this script that link leads to the page's own correction link for the whole edition.
// With it, the link opens the correction form with the work, edition and passage filled in.
//
// This file is served as written (it is not bundled), so it repeats the address built by
// scripts/lib/correction-context.mjs. tests/correction-context.test.mjs keeps the two equal.
const FORM='https://github.com/streamentry/LitMundi/issues/new?template=translation-correction.yml';

export function passageCorrectionHref(work,edition,segment){
  return FORM+'&'+new URLSearchParams({work,edition,segment});
}

/** The address and accessible name for one passage's link, or null if the page does not identify it. */
export function correctionFor(link){
  const segment=link.closest('.segment'),shell=link.closest('[data-edition][data-work]');
  if(!segment||!shell)return null;
  // In the parallel view the original text sits in a source cell and belongs to the source edition.
  const source=link.closest('[data-source-cell]');
  const id=source?segment.id.replace(/^source-/,''):segment.id;
  const edition=source?source.dataset.sourceCell:shell.dataset.edition;
  return {href:passageCorrectionHref(shell.dataset.work,edition,id),label:shell.dataset.correctionLabel+' '+id};
}

if(typeof document!=='undefined'){
  // Fill a link in when the reader reaches it, not all of them at once: a long book has
  // tens of thousands. The click listener covers activation that neither focuses nor hovers.
  const fill=event=>{
    const link=event.target instanceof Element?event.target.closest('a[data-correction]'):null;
    if(!link||link.dataset.correction==='ready')return;
    const correction=correctionFor(link);
    if(!correction)return;
    link.href=correction.href;
    link.setAttribute('aria-label',correction.label);
    link.dataset.correction='ready';
  };
  for(const type of ['focusin','pointerover','touchstart','click'])document.addEventListener(type,fill,{capture:true,passive:true});
}
