
import {readFileSync} from 'node:fs';
import {findNewMoneyCalque, findMoneyCostCalque, publicStyleText} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/public-style-rules.mjs';
import {analyzeCoworkStyle} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/cowork-style.mjs';
const cases=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.log(JSON.stringify(cases.map(c=>{
  const source='前言。\n'+c.text;
  const shown=publicStyleText(source).text;
  return {id:c.id,rawHelper:findNewMoneyCalque(source)?.[0]??null,
    helper:findNewMoneyCalque(shown)?.[0]??null,oldHelper:findMoneyCostCalque(shown)?.[0]??null,
    audits:['script','metadata'].map(profile=>analyzeCoworkStyle(source,{profile,label:c.id+'.md'}))};
}),null,2));
