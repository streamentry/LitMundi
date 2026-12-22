// Index the prefilled correction links once per page. Parsing every link for every
// passage made build verification quadratic in the length of a book.
export function correctionContexts(hrefs){
  const covered=new Map();
  const lines=(body,label)=>[...body.matchAll(new RegExp(label+' ID: ([^\\n]*)\\n','g'))].map(match=>match[1]);
  for(const href of hrefs){
    const body=new URL(href).searchParams.get('body')??'';
    for(const edition of lines(body,'Edition')){
      if(!covered.has(edition))covered.set(edition,new Set());
      for(const segment of lines(body,'Segment'))covered.get(edition).add(segment);
    }
  }
  return (editionId,segmentId)=>covered.get(editionId)?.has(segmentId)??false;
}
