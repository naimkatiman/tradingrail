// Negative figures on the page carry a true minus sign (U+2212), as wide as the
// plus beside it. Only what is painted changes: reports, exports, the saved
// image and the copied summary keep the plain hyphen their readers parse.
const skip='code,pre,textarea,.id-btn,[contenteditable]'
export const signed=text=>text.replace(/(^|[\s(>~≈])-(?=[\d.]*\d)/g,'$1−')

function fix(node){
  if(node.nodeType===3){
    if(!node.data.includes('-')||node.parentElement?.closest(skip))return
    const next=signed(node.data)
    if(next!==node.data)node.data=next
    return
  }
  if(node.nodeType!==1||!node.textContent.includes('-'))return
  const walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
  while(walk.nextNode())fix(walk.currentNode)
}

// Runs before the next paint, so a hyphen is never seen.
export function watchMinus(root=document.body){
  fix(root)
  new MutationObserver(list=>{
    for(const m of list){if(m.type==='characterData')fix(m.target);else m.addedNodes.forEach(fix)}
  }).observe(root,{subtree:true,childList:true,characterData:true})
}
