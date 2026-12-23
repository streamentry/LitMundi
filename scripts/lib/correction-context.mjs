// Correction links open the repository's issue form with the text identity filled in.
// The form holds the headings and instructions, so they are not repeated in every link:
// a novel has thousands of passages, and each reader page is built once per interface language.
const NEW_ISSUE='https://github.com/streamentry/LitMundi/issues/new';
export const CORRECTION_FORM='translation-correction.yml';

export function correctionUrl(workId,editionId,segment='(whole edition)'){
  // Parameter names are the field IDs in .github/ISSUE_TEMPLATE/translation-correction.yml.
  return NEW_ISSUE+'?'+new URLSearchParams({template:CORRECTION_FORM,work:workId,edition:editionId,segment});
}

// Index the prefilled correction links once per page. Parsing every link for every
// passage made build verification quadratic in the length of a book.
export function correctionContexts(hrefs){
  const covered=new Map();
  for(const href of hrefs){
    const query=new URL(href).searchParams;
    const edition=query.get('edition'),segment=query.get('segment');
    if(query.get('template')!==CORRECTION_FORM||!query.get('work')||!edition||!segment)continue;
    if(!covered.has(edition))covered.set(edition,new Set());
    covered.get(edition).add(segment);
  }
  return (editionId,segmentId)=>covered.get(editionId)?.has(segmentId)??false;
}
