#!/usr/bin/env node

import { resolveWednesdayMarketProjection, usesWednesdayMarketProjection, wednesdayProjectionCommands, inspectWednesdayMarketSpeech } from './lib/wednesday-market-projection.mjs'
import { inspectIndustryMapRecording } from './lib/industry-map-recording.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { inspectScriptFocus } from './lib/script-focus.mjs'
import { inspectDeliveryEvidence } from './lib/delivery-evidence-read.mjs'
import { createRecordingCheckerBoundary } from './lib/recording-checker-boundaries.mjs'
import {
  inspectWednesdayFixedUnits as inspectWednesdaySpokenUnits,
} from './lib/wednesday-sector-board.mjs'
import { inspectFridayFixedUnits } from './lib/friday-fixed-units.mjs'
import { createRecordingFileReads } from './lib/recording-file-reads.mjs'
import { visibleLines as visibleDraftLines, parseDraftHeadings as parseVisibleDraftHeadings } from './lib/recording-draft-parser.mjs'
import { matchSegmentsAtLevel as matchRecordingSegmentsAtLevel, selectSegmentHeadings as selectRecordingSegmentHeadings, sortedSegments as sortedRecordingSegments } from './lib/recording-segment-selector.mjs'
import { numericDateSpeechForms as numericMarketDateSpeechForms, compactSpeechLines as compactMarketSpeechLines } from './lib/recording-market-speech.mjs'
import { lineHasPositiveDateForm as matchRecordingPositiveDate } from './lib/recording-positive-date.mjs'
import { airDateBreadthMentionLines as matchRecordingAirDateBreadthMentions, airDateBreadthClaimLines as matchRecordingAirDateBreadthClaims } from './lib/recording-air-date-breadth.mjs'
import { speechHasMarketAsOf as matchRecordingMarketAsOf, speechExcludesMarketDate as matchRecordingMarketDateExclusion } from './lib/recording-market-asof.mjs'
import { inspectAirDateBreadthScope as matchRecordingAirDateBreadthScope } from './lib/recording-breadth-scope.mjs'
import { safeArtifactPath as matchRecordingArtifactPath } from './lib/recording-artifact-path.mjs'
import { commandForProducer as matchRecordingProducerCommand } from './lib/recording-producer-command.mjs'
import { authoringFilesFor as matchRecordingAuthoringFiles } from './lib/recording-authoring-files.mjs'
import { parseArgs as parseRecordingCliArgs } from './lib/recording-cli-args.mjs'
import { printResult as printRecordingResult } from './lib/recording-result-print.mjs'
import { segmentVisibleText as matchRecordingSegmentVisibleText } from './lib/recording-segment-text.mjs'
import { inspectDraftSegments as matchRecordingDraftSegments } from './lib/recording-draft-segments.mjs'
import { inspectEditorialIntakePresence as matchRecordingIntakePresence } from './lib/recording-intake-presence.mjs'
import { inspectForwardValuationClaims as matchRecordingValuationClaims } from './lib/recording-valuation-claims.mjs'
import { inspectFridaySpokenUnits as matchRecordingFridayUnits } from './lib/recording-friday-units.mjs'
import { inspectWednesdayFixedUnits as matchRecordingWednesdayUnits } from './lib/recording-wednesday-units.mjs'
import { inspectAirDateRecordingPack as matchRecordingAirDatePack } from './lib/recording-air-date-pack.mjs'
import { inspectProducerJson as matchRecordingProducerJson } from './lib/recording-producer-json.mjs'
import { inspectProducer as matchRecordingProducer } from './lib/recording-producer.mjs'
import { commandsForAuthoring as matchRecordingAuthoringCommands } from './lib/recording-authoring-commands.mjs'
import { inspectLateStartVisibleAsOf as matchRecordingLateStartAsOf } from './lib/recording-late-start-asof.mjs'
import { inspectEditorialOrder as matchRecordingEditorialOrder } from './lib/recording-editorial-order.mjs'
import { checkRecordingReady as matchRecordingReady } from './lib/recording-ready-check.mjs'
import { main as matchRecordingMain } from './lib/recording-main.mjs'
import { firstSegmentUsesAirDateBreadth as matchRecordingBreadthUse } from './lib/recording-breadth-use.mjs'

const THIS_FILE = fileURLToPath(import.meta.url)
const DEFAULT_PODCAST_DIR = path.resolve(path.dirname(THIS_FILE), '..')

// 這張表是 recording gate 真正有 checker 的 producer mapping。錄音 lane 的
// producer 名單仍以 episode type 為 authority；兩邊必須 exact equality，否則
// 新 producer 會在補上 checker 前 fail closed，不能被既有迴圈靜默忽略。
const RECORDING_PRODUCER_CHECKERS = Object.freeze({
  wed: Object.freeze({}),
  fri: Object.freeze({
    revealScan: Object.freeze(['reveal-scan-contract.json']),
    revealDaily: Object.freeze(['reveal-daily.json']),
    verdicts: Object.freeze(['verdicts.computed.json']),
  }),
})

function parseArgs(argv) {
  return parseRecordingCliArgs(argv, DEFAULT_PODCAST_DIR)
}

function inspectRequiredFile(file, { rel, kind, minChars = 0, maxChars = 0 }) {
  return createRecordingFileReads({ fs }).inspectRequiredFile(file, { rel, kind, minChars, maxChars })
}

// draft 的段落切點只能由 Markdown heading line 決定。舊版用 draft.indexOf(token)
// 搜裸 token，正文一提到「開獎」「持倉」就被當成下一段起點；EP48 更極端——第一個
// heading 自己就叫「## 第一段 · 大盤週報＋上週四件事開獎＋下週雷達」，第二段的切點
// 落在第一段自己的標題裡，會把市場段正文誤判為空，漏驗盤勢內容。
// fenced code、HTML 註解與 heading 之外的行都不是段落邊界。
function visibleLines(source) {
  return visibleDraftLines(source)
}

function parseDraftHeadings(source) {
  return parseVisibleDraftHeadings(source)
}

function matchSegmentsAtLevel(headings, segments, level) {
  return matchRecordingSegmentsAtLevel(headings, segments, level)
}

// 三段 heading 必須落在同一個 heading 層級：子標題不能結束它自己的母段。
// EP48 第一段底下就有「### 上禮拜我盯的四件事，開獎」，只 anchor `^#{1,6}` 仍會在那裡切。
function selectSegmentHeadings(headings, segments) {
  return selectRecordingSegmentHeadings(headings, segments)
}

function sortedSegments(contract) {
  return sortedRecordingSegments(contract)
}

function readDraft(episodeDir) {
  return createRecordingFileReads({ fs }).readDraft(episodeDir)
}

function inspectDraftSegments(contract, episodeDir) {
  return matchRecordingDraftSegments(contract, episodeDir, readDraft)
}


export function firstSegmentVisibleText(contract, episodeDir) {
  return segmentVisibleText(contract, episodeDir, 1)
}

function segmentVisibleText(contract, episodeDir, segmentNumber) {
  return matchRecordingSegmentVisibleText(contract, episodeDir, segmentNumber, readDraft)
}

// 使用者指定的週三固定單元不能因新增產業主題而消失。這一關只驗口播責任有
// 出現在正確段落，不把錄後族群榜／對帳單圖卡倒灌成 recording blocker。
// EP60 起改用寫稿驗收同一支正文檢查：段落標題不算內容（EP59 只有標題也能 PASS 的漏洞）。
// EP51–59 已錄，保留原判準不追溯改判。
// 週五同型檢查（EP61+）：寫稿驗收與錄前 gate 共用 lib/friday-fixed-units.mjs。
function inspectFridaySpokenUnits(contract, episodeDir) {
  return matchRecordingFridayUnits(contract, episodeDir, readDraft, inspectFridayFixedUnits)
}

function inspectWednesdayFixedUnits(contract, episodeDir) {
  return matchRecordingWednesdayUnits(contract, episodeDir, readDraft, inspectWednesdaySpokenUnits, segmentVisibleText)
}

function numericDateSpeechForms(iso) {
  return numericMarketDateSpeechForms(iso)
}

function compactSpeechLines(speech) {
  return compactMarketSpeechLines(speech)
}

function speechHasMarketAsOf(speech, iso) {
  return matchRecordingMarketAsOf(speech, iso)
}

function speechExcludesMarketDate(speech, iso, options) {
  return matchRecordingMarketDateExclusion(speech, iso, options)
}

function lineHasPositiveDateForm(line, form) {
  return matchRecordingPositiveDate(line, form)
}

function airDateBreadthMentionLines(speech, airDate) {
  return matchRecordingAirDateBreadthMentions(speech, airDate)
}

function airDateBreadthClaimLines(speech, airDate) {
  return matchRecordingAirDateBreadthClaims(speech, airDate)
}

function firstSegmentUsesAirDateBreadth(contract, episodeDir) {
  return matchRecordingBreadthUse(contract, episodeDir, firstSegmentVisibleText, airDateBreadthMentionLines)
}

function inspectAirDateRecordingPack(contract, episodeDir, claimLines) {
  return matchRecordingAirDatePack(contract, episodeDir, claimLines, (...args) => fs.existsSync(...args), (...args) => fs.readFileSync(...args))
}

function inspectAirDateBreadthScope(speech, airDate, frozenDate) {
  return matchRecordingAirDateBreadthScope(speech, airDate, frozenDate)
}

// late-start 候選底永遠保留 frozen provenance；公開第一段可走兩條互斥投影：
// 1) 沒補當日資料：exact frozen price as-of＋明說不含 air date。
// 2) 收盤後只後補市場快照：第一段 exact 說 air date，且 recording-market-pack
//    必須同日並另跑 full checker。這不會把 late-start 倒填成 preclose，也不會
//    恢復已失去的候選事前性。
function inspectLateStartVisibleAsOf(contract, episodeDir) {
  return matchRecordingLateStartAsOf(contract, episodeDir, (...args) => fs.existsSync(...args), (...args) => fs.readFileSync(...args), usesWednesdayMarketProjection, resolveWednesdayMarketProjection, firstSegmentVisibleText, inspectWednesdayMarketSpeech, firstSegmentUsesAirDateBreadth, speechExcludesMarketDate, inspectAirDateBreadthScope, inspectAirDateRecordingPack, numericDateSpeechForms, speechHasMarketAsOf)
}

function authoringFilesFor(contract) {
  return matchRecordingAuthoringFiles(contract)
}

function inspectEditorialOrder(contract, episodeDir) {
  return matchRecordingEditorialOrder(contract, episodeDir, (...args) => fs.existsSync(...args), (...args) => fs.statSync(...args), (...args) => fs.readFileSync(...args))
}

// EP61 起：口播稿談未來股價時，audience-brief 的估值底稿要能重算（方法見 editorial-method.md）。
// 稿子沒談就不擋；brief 讀不到由 inspectRequiredFile 報，這裡不重複。
function inspectForwardValuationClaims(contract, episodeDir) {
  return matchRecordingValuationClaims(contract, episodeDir, (...args) => fs.readFileSync(...args))
}

function inspectEditorialIntakePresence(contract, episodeDir) {
  return matchRecordingIntakePresence(contract, episodeDir, (...args) => fs.existsSync(...args))
}

function safeArtifactPath(episodeDir, rel) {
  return matchRecordingArtifactPath(episodeDir, rel)
}

function commandForProducer(id, { episodeArg, episodeDir, podcastDir }) {
  return matchRecordingProducerCommand(id, { episodeArg, episodeDir, podcastDir })
}

function commandsForAuthoring({ contract, episodeDir, podcastDir }) {
  return matchRecordingAuthoringCommands({ contract, episodeDir, podcastDir }, (...args) => fs.existsSync(...args), usesWednesdayMarketProjection, resolveWednesdayMarketProjection, wednesdayProjectionCommands, firstSegmentUsesAirDateBreadth)
}

function runNodeTool(command, { podcastDir, timeoutMs = 30_000 } = {}) {
  return createRecordingCheckerBoundary({ fs, spawnSync, process }).runNodeTool(command, { podcastDir, timeoutMs })
}

function inspectProducerJson(file, id, episodeArg, episodeNumber) {
  return matchRecordingProducerJson(file, id, episodeArg, episodeNumber, inspectRequiredFile, (...args) => fs.readFileSync(...args))
}

function inspectProducer({ definition, id, episodeArg, episodeDir, episodeNumber, podcastDir }) {
  return matchRecordingProducer({ definition, id, episodeArg, episodeDir, episodeNumber, podcastDir }, safeArtifactPath, inspectProducerJson, commandForProducer, runNodeTool)
}

export function checkRecordingReady({ episodeArg, podcastDir = DEFAULT_PODCAST_DIR, imapReader = null }) {
  return matchRecordingReady(episodeArg, podcastDir, imapReader, loadEpisodeContract, inspectIndustryMapRecording, resolveWednesdayMarketProjection, inspectDeliveryEvidence, authoringFilesFor, inspectRequiredFile, inspectDraftSegments, inspectWednesdayFixedUnits, inspectFridaySpokenUnits, inspectLateStartVisibleAsOf, inspectEditorialOrder, inspectEditorialIntakePresence, inspectScriptFocus, inspectForwardValuationClaims, commandsForAuthoring, runNodeTool, RECORDING_PRODUCER_CHECKERS, inspectProducer)
}

function printResult(result) {
  return printRecordingResult(result, (...args) => console.log(...args))
}

export function main(argv = process.argv.slice(2)) {
  return matchRecordingMain(argv, parseArgs, checkRecordingReady, printResult, (...args) => console.error(...args))
}

if (process.argv[1] && path.resolve(process.argv[1]) === THIS_FILE) {
  process.exitCode = main()
}
