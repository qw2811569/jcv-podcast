import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {buildPostcloseDelta} from './.tmp/friday-replay-20261025-core4-normal/docs/self-media/podcast/tools/lib/editorial-intake.mjs';
import {assertIsolatedReplayRoot,REPLAY_RECEIPT_SCHEMA_VERSION} from './.tmp/friday-replay-20261025-core4-normal/docs/self-media/podcast/tools/check-replay-isolation.mjs';
const own=path.dirname(fileURLToPath(import.meta.url));
const root=path.join(own,'.tmp/friday-replay-20261025-core4-normal/docs/self-media/podcast');
const refs=JSON.parse(fs.readFileSync(path.join(own,'pure-builder-input-refs.json')));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const read=ref=>{const raw=fs.readFileSync(path.join(root,ref.path));if(sha(raw)!==ref.sha256)throw Error(`INPUT_SHA_DRIFT:${ref.path}`);return JSON.parse(raw);};
const started=new Date().toISOString();
const preclose=read(refs.preclose);
const args={preclose,precloseReceipt:refs.preclose,builtAt:started,currentMarketPack:read(refs.current_market_pack),currentMarketPackReceipt:refs.current_market_pack,currentSectorBoard:read(refs.current_sector_board),currentSectorBoardReceipt:refs.current_sector_board,currentConferenceEvents:preclose.investor_conferences,currentConferenceReceipts:refs.current_conference_receipts};
for(const ref of refs.current_conference_receipts)read(ref);
try{
 const postclose=buildPostcloseDelta(args);
 const bytes=Buffer.from(JSON.stringify(postclose,null,2)+'\n');
 const postPath='ep66/editorial-intake.postclose-delta.json';
 fs.writeFileSync(path.join(root,postPath),bytes,{flag:'wx'});
 const receipt={schema_version:REPLAY_RECEIPT_SCHEMA_VERSION,mode:'isolated-replay',source_episode:'ep66',air_date:'2026-10-23',historical_as_of:'2026-10-23',replay_built_at:new Date().toISOString(),operator:'Codex calendar_test_resume under explicit Root delegation',reason:'EP66 retrospective review only. Original preclose/company/SB/MOPS observations remain10/22; 16 price/flow official wire responses were truly fetched10/25. postclose built_at is actual now. Retained market-pack validation is not promoted. MOPS were not refetched: generated mops_ir_as_of denotes this rebuilt snapshot, never proof all10/25 IR was read. EP64 publication is accepted per latest direct owner confirmation; no backdated publication time, preregistration or formal/native acceptance claimed.',source_preclose:refs.preclose,refetched_postclose:{path:postPath,bytes:bytes.length,sha256:sha(bytes)}};
 fs.writeFileSync(path.join(root,'replay-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
 const checked=assertIsolatedReplayRoot({podcastDir:root,episodeArg:'ep66'});
 const result={status:'PURE_BUILDER_OUTPUT_AND_EXISTING_ISOLATION_CHECK_PASS',started_utc:started,finished_utc:new Date().toISOString(),PID:process.pid,node:process.version,public_API:'R2 Git84 buildPostcloseDelta + assertIsolatedReplayRoot',physical_root:root,postclose:{path:postPath,bytes:bytes.length,sha256:sha(bytes),built_at:postclose.built_at,market_before_as_of:postclose.market_delta.before_as_of,market_after_as_of:postclose.market_delta.after_as_of},preclose_unchanged:sha(fs.readFileSync(path.join(root,refs.preclose.path)))===refs.preclose.sha256,replay_receipt_sha256:sha(fs.readFileSync(path.join(root,'replay-receipt.json'))),isolation_check:{sourceEpisode:checked.sourceEpisode,airDate:checked.airDate,replayBuiltAt:checked.replayBuiltAt},published:false,canonical_writes:0,product_source_edits:0,scanner_executed:false,source_admission_full_normal_NOT_claimed:true};
 fs.writeFileSync(path.join(own,'pure-builder-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(result));
}catch(error){const negative={status:'REAL_TYPED_PURE_BUILDER_OR_ISOLATION_BLOCK',started_utc:started,finished_utc:new Date().toISOString(),name:error.name,message:error.message,stack:error.stack,actual_input_refs:refs,product_source_edits:0,canonical_writes:0,no_schema_fallback:true};fs.writeFileSync(path.join(own,'pure-builder-negative.json'),JSON.stringify(negative,null,2)+'\n',{flag:'wx'});throw error;}
