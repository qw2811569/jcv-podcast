// R067: closed copy projection. CSS, attributes, factual rows and JSON are immutable.
import { createRequire } from 'node:module'
const require=createRequire(import.meta.url)
import { isDeepStrictEqual } from 'node:util'
const demand=(ok,message)=>{if(!ok)throw Error(`R067_COPY BLOCK: ${message}`)}
export function cleanupFridayCopy(source) {
 const {parse}=require('parse5')
 const doc=parse(source,{sourceCodeLocationInfo:true}),edits=[]
 const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value
 const cls=(n,c)=>attr(n,'class')?.split(/\s+/u).includes(c)
 const content=n=>source.slice(n.sourceCodeLocation.startTag.endOffset,n.sourceCodeLocation.endTag.startOffset)
 const replace=(n,value)=>{const l=n.sourceCodeLocation;if(content(n)!==value)edits.push([l.startTag.endOffset,l.endTag.startOffset,value])}
 const remove=n=>{const l=n.sourceCodeLocation;edits.push([l.startOffset,l.endOffset,''])}
 const walk=(n,role=null)=>{
  role=attr(n,'data-role')??role
  if(n.tagName && n.sourceCodeLocation?.endTag) {
   if(role==='cover' && cls(n,'cover-sub')) {
    let copy=content(n).replace(/<span class="research-conclusion">[^<]*<\/span>/gu,'')
    copy=copy.replace(/下週 (\d+) 檔，<span class="o">埋伏格本週未發行<\/span>。/u,'<span class="o">下週 $1 檔</span>。')
    copy=copy.replace(/下週 (\d+) 檔看發動與風險；<br><span class="o">埋伏格本週未發行<\/span>。/u,'<span class="o">下週 $1 檔</span>。')
    replace(n,copy);return
   }
   if(role==='cover' && n.tagName==='span' && content(n)==='四象限看位置，不是買進排序') {remove(n);return}
   if(role==='opening' && n.tagName==='span' && /^EP\d+：本人確認已發布；公開 URL 待補$/u.test(content(n))) {remove(n);return}
   if(role==='opening' && n.tagName==='span')replace(n,content(n).replace(/^報酬計價：/u,'報酬：').replace('還原總報酬 · 基準：加權報酬指數','還原總報酬 · 加權報酬指數'))
   if(role==='matrix' && cls(n,'inner-note')) {replace(n,content(n).replace(/^[^<]*以下為已發生資料<br>/u,''));return}
   if(role==='quadrants' && cls(n,'inner-title')) {
    const total=source.match(/data-role="matrix"[\s\S]*?<h2 class="inner-title">下週 <span class="o">(\d+) 檔<\/span>/u)?.[1]
    demand(total,'missing matrix total');replace(n,`下週 <span class="o">${total} 檔</span>`);return
   }
   if(role==='quadrants' && n.tagName==='h3' && content(n)==='本週研究結論：不選股（未正式發行）') {replace(n,'本週研究結論：不選股');return}
   if(role==='quadrants' && n.tagName==='h3' && content(n)==='研究主線有候選但雙方未簽核，未正式發行') {replace(n,'本週研究結論：有候選');return}
   if(role==='quadrants' && cls(n,'register-note')) {
    replace(n,content(n).replace('｜下集逐檔回看。','').replace(/<span class="nowrap">格內百分比為本週已發生報酬。<\/span>/u,'').replace(/<br>圖卡名單更新：\d{4}-\d{2}-\d{2}\([A-Za-z]{3}\)。/u,'').replace(/(?:<br>|｜)+$/u,''));return
   }
   if(role==='quadrants' && cls(n,'q-tag') && ['流出要避','看戲別當佈局'].includes(content(n))) {remove(n);return}
   if(role==='quadrants' && n.tagName==='span' && content(n)==='觀念分享 · 非投資建議') {remove(n);return}
   if(role==='quadrants' && n.tagName==='span' && /^下週 \d+ 檔 · 四象限觀察$/u.test(content(n))) {remove(n);return}
  }
  for(const c of n.childNodes??[])walk(c,role)
 }
 walk(doc)
 let result=source
 for(const [start,end,value] of edits.sort((a,b)=>b[0]-a[0]))result=result.slice(0,start)+value+result.slice(end)
 return result
}
// Independently record data-bearing rows, order/roles, and every retained numeric/date token.
export function copyDataTokens(html) {
 const {parse}=require('parse5')
 const doc=parse(html),rows=[],structure=[],tokens=[]
 const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value
 const visibleData=n=>{
  if(attr(n,'class')?.split(/\s+/u).includes('q-tag'))return ''
  return n.nodeName==='#text'?n.value:(n.childNodes??[]).map(visibleData).join('')
 }
 const walk=(n,role=null,stock=null)=>{
  role=attr(n,'data-role')??role
  stock=attr(n,'data-stock-code')??stock
  if(attr(n,'data-stock-code'))rows.push({role,code:attr(n,'data-stock-code'),attrs:n.attrs,visible_data:visibleData(n)})
  if(n.tagName==='section' || n.tagName==='article')structure.push({tag:n.tagName,attrs:n.attrs})
  if(n.nodeName==='#text' && role)tokens.push(...(n.value.match(/\d{4}-\d{2}-\d{2}\([A-Za-z]{3}\)|[+−-]?\d[\d,]*(?:\.\d+)?%?/gu)??[]))
  for(const c of n.childNodes??[])walk(c,role,stock)
 }
 walk(doc)
 return {rows,structure,tokens:[...new Set(tokens)].sort()}
}
export function verifyCopyDataTokens(before,after,beforeCard,afterCard) {
 demand(Buffer.from(beforeCard).equals(Buffer.from(afterCard)),'card-data bytes changed')
 demand(cleanupFridayCopy(before)===after,'HTML outside closed text projection (data/CSS/attributes/order) changed')
 const old=copyDataTokens(before),next=copyDataTokens(after)
 demand(isDeepStrictEqual(old.rows,next.rows) && isDeepStrictEqual(old.structure,next.structure),'stock/order/quadrant/role data changed')
 // Update stamp is removed from the face only; issued_at and the original bytes remain pinned in the receipt.
 const removedUpdate=before.match(/圖卡名單更新：(\d{4}-\d{2}-\d{2}\([A-Za-z]{3}\))/u)?.[1]
 demand(isDeepStrictEqual(old.tokens.filter(t=>t!==removedUpdate),next.tokens.filter(t=>t!==removedUpdate)),'retained numeric/date data tokens changed')
 return {status:'PASS',before:old,after:next,metadata_only_update_date:removedUpdate??null}
}
