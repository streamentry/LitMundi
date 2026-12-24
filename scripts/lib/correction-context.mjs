// Correction links open the repository's issue form with the text identity filled in.
// The form holds the headings and instructions, so they are not repeated in every link:
// a novel has thousands of passages, and each reader page is built once per interface language.
const NEW_ISSUE='https://github.com/streamentry/LitMundi/issues/new';
export const CORRECTION_FORM='translation-correction.yml';

export function correctionUrl(workId,editionId,segment='(whole edition)'){
  // Parameter names are the field IDs in .github/ISSUE_TEMPLATE/translation-correction.yml.
  return NEW_ISSUE+'?'+new URLSearchParams({template:CORRECTION_FORM,work:workId,edition:editionId,segment});
}

// A passage does not carry that address itself. It carries a short link to the page's own
// correction link (this anchor), and public/correction-links.js fills in the passage when
// the reader reaches it. Printing the full address and its label on every passage made the site about 200 MB larger.
export const CORRECTION_ANCHOR='suggest-correction';

// Which edition and passage a passage's link reports. In the parallel view the original
// text has the DOM id "source-<passage id>" inside a cell that names the source edition.
export function correctionTarget(segmentDomId,pageEdition,sourceEdition){
  return sourceEdition
    ?{edition:sourceEdition,segment:segmentDomId.replace(/^source-/,'')}
    :{edition:pageEdition,segment:segmentDomId};
}

// The DOM ids of the passages whose own tools hold the correction link. One pass over the
// page: checking each passage separately made build verification quadratic in book length.
export function segmentsWithCorrectionLink(html){
  const found=new Set();
  const link='href="#'+CORRECTION_ANCHOR+'" data-correction';
  for(const part of html.split('<div class="segment" id="').slice(1)){
    const tools=part.indexOf('<div class="passage-tools">');
    if(tools<0)continue;
    const end=part.indexOf('</div>',tools);
    if(part.slice(tools,end<0?undefined:end).includes(link))found.add(part.slice(0,part.indexOf('"')));
  }
  return found;
}
