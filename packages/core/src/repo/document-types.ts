import { validateSegment } from './paths'

export type DocumentUnitId =
  | 'I01' | 'I02' | 'I03' | 'I04' | 'I05' | 'I06' | 'I07' | 'I08' | 'I09'
  | 'I10' | 'I11' | 'I12' | 'I13' | 'I14' | 'I15' | 'I16' | 'I17' | 'I18' | 'I19'
  | 'I20' | 'I21' | 'I22' | 'I23' | 'I24' | 'I25' | 'I26' | 'I27' | 'I28'
  | 'I29' | 'I30' | 'I31' | 'I32' | 'I33' | 'I34'

export interface DocumentCodeReference {
  readonly file: string
  readonly symbols: readonly string[]
}

/** References describe existing contracts; they are not dynamically called validators. */
export interface DocumentContractDescriptor {
  readonly id: DocumentUnitId
  readonly title: string
  /** Persistence policy: source includes tracked indexes, not only narrative facts;
   * derived is disposable runtime cache, while runtime-control must be preserved. */
  readonly storage: 'source' | 'draft' | 'derived' | 'runtime-control' | 'protocol'
  readonly encoding: 'markdown' | 'json' | 'sqlite' | 'mixed'
  readonly implementation: 'implemented' | 'declared-only'
  readonly validation: 'domain-context' | 'syntax-only' | 'not-implemented'
  readonly producers: readonly DocumentCodeReference[]
  readonly consumers: readonly DocumentCodeReference[]
  readonly fieldDefinitionSources: readonly DocumentCodeReference[]
}

const ref = (file: string, ...symbols: string[]): DocumentCodeReference => ({
  file: file.startsWith('packages/') || file.startsWith('docs/') ? file : `packages/core/src/${file}`,
  symbols,
})
const contract = (
  id: DocumentUnitId,
  definition: Omit<DocumentContractDescriptor, 'id' | 'implementation' | 'validation'>
    & Partial<Pick<DocumentContractDescriptor, 'implementation' | 'validation'>>,
): DocumentContractDescriptor => ({ id, implementation: 'implemented', validation: 'domain-context', ...definition })

export const DOCUMENT_CONTRACTS: Readonly<Record<DocumentUnitId, DocumentContractDescriptor>> = {
  I01: contract('I01', {
    title: 'work contract', storage: 'source', encoding: 'markdown',
    producers: [ref('book/scaffold.ts', 'scaffoldBookFiles'), ref('design/contract.ts', 'prepareContract')],
    consumers: [ref('book/identity.ts', 'scanWorkspaceBooks'), ref('design/contract.ts', 'checkContractComplete')],
    fieldDefinitionSources: [ref('derive/design.ts', 'ContractPartSix'), ref('repo/book-format.ts', 'BOOK_FORMAT_VERSION_FIELD'), ref('design/chapter-length.ts', 'parseChapterLength')],
  }),
  I02: contract('I02', {
    title: 'IdeaSnapshot', storage: 'source', encoding: 'markdown',
    producers: [ref('inspire/concept.ts', 'serializeConcept'), ref('book/scaffold.ts', 'scaffoldBookFiles')],
    consumers: [ref('inspire/concept.ts', 'parseConcept', 'checkConceptCompleteness')],
    fieldDefinitionSources: [ref('inspire/concept.ts', 'Concept', 'SevenElementsOfConcept', 'RequiredElementsForIdeation')],
  }),
  I03: contract('I03', {
    title: 'StorySkeleton', storage: 'source', encoding: 'markdown',
    producers: [ref('design/skeleton.ts', 'prepareSkeleton', 'prepareDesignDoc')],
    consumers: [ref('derive/design.ts', 'scanDesign')],
    fieldDefinitionSources: [ref('derive/design.ts', 'StorySkeletonNineParts', 'SkeletonSCurrentNecessaryDivision'), ref('provenance/index.ts', 'VersionProtocol')],
  }),
  I04: contract('I04', {
    title: 'VolumeLayout', storage: 'source', encoding: 'markdown',
    producers: [ref('design/skeleton.ts', 'prepareVolumeLayout', 'prepareDesignDoc')],
    consumers: [ref('derive/design.ts', 'parseVolumeAllocations')],
    fieldDefinitionSources: [ref('derive/design.ts', 'LayoutInEightVolumes', 'parseVolumeAllocations'), ref('provenance/index.ts', 'VersionProtocol')],
  }),
  I05: contract('I05', {
    title: 'Outline', storage: 'source', encoding: 'markdown',
    producers: [ref('design/volume.ts', 'prepareVolumeOutline')],
    consumers: [ref('design/volume.ts', 'volumeOutlineGaps', 'checkVolumeReady')],
    fieldDefinitionSources: [ref('design/volume.ts', 'volumeOutlineGaps'), ref('design/skeleton.ts', 'prepareDesignDoc')],
  }),
  I06: contract('I06', {
    title: 'PlanningTimeline', storage: 'source', encoding: 'markdown',
    producers: [ref('design/volume.ts', 'preparePlanTimeline')],
    consumers: [ref('ledger/index.ts', 'reconcileLedger')],
    fieldDefinitionSources: [ref('ledger/index.ts', 'parsePlanItems'), ref('design/skeleton.ts', 'prepareDesignDoc')],
  }),
  I07: contract('I07', {
    title: 'RecentWindow', storage: 'source', encoding: 'markdown',
    producers: [ref('design/volume.ts', 'prepareRecentWindow')],
    consumers: [ref('derive/scan.ts', 'parseWindow')],
    fieldDefinitionSources: [ref('design/volume.ts', 'WindowItem'), ref('derive/scan.ts', 'parseWindow')],
  }),
  I08: contract('I08', {
    title: 'CandidateOutline', storage: 'draft', encoding: 'markdown',
    producers: [ref('outline/write.ts', 'writeCandidate')],
    consumers: [ref('outline/parse.ts', 'parseOutline'), ref('outline/write.ts', 'checkConfirmable')],
    fieldDefinitionSources: [ref('outline/template.ts', 'LocateSectionSection', 'UnitField'), ref('outline/write.ts', 'WriteCandidateInput')],
  }),
  I09: contract('I09', {
    title: 'ConfirmDetails', storage: 'source', encoding: 'markdown',
    producers: [ref('outline/write.ts', 'confirmOutline')],
    consumers: [ref('outline/parse.ts', 'parseOutline'), ref('derive/scan.ts', 'scanChapter')],
    fieldDefinitionSources: [ref('outline/template.ts', 'LocateSectionSection', 'UnitField'), ref('outline/write.ts', 'confirmOutline')],
  }),
  I10: contract('I10', {
    title: 'World Book Module Statement', storage: 'source', encoding: 'markdown',
    producers: [ref('design/worldbook.ts', 'ensureModulesDeclared')],
    consumers: [ref('derive/design.ts', 'scanDesign')],
    fieldDefinitionSources: [ref('design/worldbook.ts', 'ensureModulesDeclared')],
  }),
  I11: contract('I11', {
    title: 'world book entry', storage: 'source', encoding: 'markdown',
    producers: [ref('design/worldbook.ts', 'prepareEntry'), ref('settlement/index.ts', 'factOps')],
    consumers: [ref('design/worldbook-history.ts', 'parseWorldbookHistory')],
    fieldDefinitionSources: [ref('repo/document-fields.ts', 'WORLDBOOK_INPUT_FIELDS'), ref('design/worldbook.ts', 'WorldbookEntryInput')],
  }),
  I12: contract('I12', {
    title: 'Optional world book relationship entries', storage: 'source', encoding: 'markdown',
    producers: [ref('design/worldbook.ts', 'prepareEntry'), ref('settlement/index.ts', 'factOps')],
    consumers: [ref('packages/bundle/src/study/graph.ts', 'readStoryGraph')],
    fieldDefinitionSources: [ref('repo/document-fields.ts', 'WORLDBOOK_INPUT_FIELDS'), ref('packages/bundle/src/study/graph.ts', 'BothPartiesToTheRelationship', 'subject', 'object')],
  }),
  I13: contract('I13', {
    title: 'Storylines, character arcs and commitment ledgers', storage: 'source', encoding: 'markdown',
    producers: [ref('settlement/index.ts', 'checkLedgerSectionFields', 'ledgerBlock')],
    consumers: [ref('ledger/index.ts', 'queryLedger')],
    fieldDefinitionSources: [ref('repo/ledger-field-contract.ts', 'LEDGER_FIELD_RULES', 'LEDGER_STATES'), ref('repo/paths.ts', 'LEDGER_KINDS')],
  }),
  I14: contract('I14', {
    title: 'clue ledger', storage: 'source', encoding: 'markdown',
    producers: [ref('settlement/index.ts', 'checkLedgerSectionFields', 'ledgerBlock')],
    consumers: [ref('ledger/index.ts', 'queryLedger')],
    fieldDefinitionSources: [ref('repo/ledger-field-contract.ts', 'CLUE_FIELD_RULES', 'CLUE_STATES')],
  }),
  I15: contract('I15', {
    title: 'factual timeline', storage: 'source', encoding: 'markdown',
    producers: [ref('settlement/index.ts', 'parseTimelineSections', 'timelineBlock')],
    consumers: [ref('ledger/index.ts', 'queryLedger', 'renderTimelineContent')],
    fieldDefinitionSources: [ref('repo/document-fields.ts', 'DOCUMENT_FIELDS', 'TIMELINE_FIELD_KEYS')],
  }),
  I16: contract('I16', {
    title: 'FinalChapter', storage: 'source', encoding: 'markdown',
    producers: [ref('prepare/pack.ts', 'computePack'), ref('commit/archive.ts', 'archiveChapter')],
    consumers: [ref('retrieval/source.ts', 'scanFinalized'), ref('export/index.ts', 'computeExport')],
    fieldDefinitionSources: [ref('prepare/pack.ts', 'computePack'), ref('retrieval/source.ts', 'scanFinalized')],
  }),
  I17: contract('I17', {
    title: 'Chapter summary', storage: 'source', encoding: 'markdown',
    producers: [ref('prepare/pack.ts', 'computePack'), ref('commit/archive.ts', 'archiveChapter')],
    consumers: [ref('summary/index.ts', 'computeVolumeSummaryCandidate'), ref('assembly/assemble.ts', 'computeMaterials')],
    fieldDefinitionSources: [ref('prepare/pack.ts', 'PrecipitationCandidate', 'computePack')],
  }),
  I18: contract('I18', {
    title: 'VolumeSummary', storage: 'source', encoding: 'markdown',
    producers: [ref('design/volume.ts', 'prepareVolumeSummary')],
    consumers: [ref('summary/index.ts', 'computeVolumeSummaryCandidate'), ref('assembly/assemble.ts', 'computeMaterials')],
    fieldDefinitionSources: [ref('summary/index.ts', 'computeVolumeSummaryCandidate'), ref('design/volume.ts', 'prepareVolumeSummary')],
  }),
  I19: contract('I19', {
    title: 'Memory single entry in this book', storage: 'source', encoding: 'markdown',
    producers: [ref('memory/book.ts', 'bookMemoryOps', 'writeBookMemory')],
    consumers: [ref('ledger/index.ts', 'queryMemory'), ref('memory/book.ts', 'listBookMemoryEntries')],
    fieldDefinitionSources: [ref('memory/book.ts', 'BookMemoryInput'), ref('repo/book-memory-contract.ts', 'classifyBookMemoryDocument')],
  }),
  I20: contract('I20', {
    title: 'BookMemoryIndex', storage: 'source', encoding: 'markdown',
    producers: [ref('memory/write.ts', 'memoryIndex'), ref('memory/book.ts', 'rebuildBookMemoryIndex')],
    consumers: [ref('memory/catalog.ts', 'readBookMemoryCatalog')],
    fieldDefinitionSources: [ref('repo/memory-index-links.ts', 'memoryIndexLink', 'parseMemoryIndexLinks'), ref('memory/catalog.ts', 'MemoryCatalog')],
  }),
  I21: contract('I21', {
    title: 'Draft vs. Candidate Facts', storage: 'draft', encoding: 'markdown',
    producers: [ref('repo/drafts.ts', 'composeBody'), ref('revise/apply.ts', 'applyRevision')],
    consumers: [ref('repo/drafts.ts', 'listChapterDrafts', 'splitCandidateFacts')],
    fieldDefinitionSources: [ref('repo/drafts.ts', 'DraftFieldOrder', 'DraftFile', 'CANDIDATE_HEADING')],
  }),
  I22: contract('I22', {
    title: 'Ten sections of basic materials', storage: 'draft', encoding: 'markdown',
    producers: [ref('assembly/assemble.ts', 'computeMaterials')],
    consumers: [ref('assembly/read.ts', 'loadMaterialPackage')],
    fieldDefinitionSources: [ref('assembly/sections.ts', 'TenSectionsOfMaterialPackage', 'SectionRecord')],
  }),
  I23: contract('I23', {
    title: 'Materials list and supplements', storage: 'draft', encoding: 'mixed',
    producers: [ref('assembly/supplements.ts', 'appendSupplements')],
    consumers: [ref('assembly/read.ts', 'parseMaterialManifest', 'loadMaterialPackage')],
    fieldDefinitionSources: [ref('assembly/sections.ts', 'SupplementRecord', 'SupplementSource'), ref('assembly/read.ts', 'ParsedMaterialManifest')],
  }),
  I24: contract('I24', {
    title: 'AuditRecords', storage: 'draft', encoding: 'json',
    producers: [ref('packages/review/src/run.ts', 'runReview', 'ingestFindings')],
    consumers: [ref('derive/scan.ts', 'scanChapter', 'parseReview')],
    fieldDefinitionSources: [ref('packages/review/src/run.ts', 'runReview'), ref('derive/scan.ts', 'parseReview')],
  }),
  I25: contract('I25', {
    title: 'Pending package and checklist', storage: 'draft', encoding: 'mixed',
    producers: [ref('prepare/pack.ts', 'computePack'), ref('commit/archive.ts', 'archiveRetconRequest')],
    consumers: [ref('settlement/index.ts', 'planSettlement'), ref('commit/archive.ts', 'archiveChapter')],
    fieldDefinitionSources: [ref('prepare/pack.ts', 'PackageOfSevenPiecesToBeFinalized', 'PrecipitationCandidate'), ref('commit/archive.ts', 'ArchiveOptions')],
  }),
  I26: contract('I26', {
    title: 'Continuously write batch declaration', storage: 'protocol', encoding: 'json', implementation: 'declared-only', validation: 'not-implemented',
    producers: [], consumers: [], fieldDefinitionSources: [ref('docs/book-format.md', 'batch.json')],
  }),
  I27: contract('I27', {
    title: 'proposals and rulings', storage: 'draft', encoding: 'markdown',
    producers: [ref('revise/proposal.ts', 'registerProposal', 'resolveProposal')],
    consumers: [ref('revise/proposal.ts', 'loadProposal')],
    fieldDefinitionSources: [ref('revise/proposal.ts', 'ProposalInput', 'ProposalDomain', 'ProposalType', 'ProposalStatus')],
  }),
  I28: contract('I28', {
    title: 'formal compensation event', storage: 'source', encoding: 'markdown',
    producers: [ref('revise/proposal.ts', 'retconEventOps')],
    consumers: [ref('revise/proposal.ts', 'retconEventOps')],
    fieldDefinitionSources: [ref('revise/proposal.ts', 'RetconEventInput', 'RetconEventOp')],
  }),
  I29: contract('I29', {
    title: 'Filing, eating and maintaining receipts', storage: 'runtime-control', encoding: 'json',
    producers: [ref('commit/receipt.ts', 'makeArchiveReceipt', 'archiveReceiptOp')],
    consumers: [ref('commit/receipt.ts', 'readArchiveReceipt', 'verifyArchiveOutputs')],
    fieldDefinitionSources: [ref('commit/receipt.ts', 'ArchiveReceipt')],
  }),
  I30: contract('I30', {
    title: 'Sharing syntax and machine version envelopes', storage: 'protocol', encoding: 'mixed', validation: 'syntax-only',
    producers: [ref('repo/frontmatter.ts', 'serializeDocument'), ref('repo/schema.ts', 'serializeMachineJson')],
    consumers: [ref('repo/frontmatter.ts', 'parseDocument'), ref('repo/schema.ts', 'parseMachineJson')],
    fieldDefinitionSources: [ref('repo/frontmatter.ts', 'COMMON_FIELD_KEYS'), ref('repo/schema.ts', 'MACHINE_SCHEMA_VERSION')],
  }),
  I31: contract('I31', {
    title: 'Finalizing search cache', storage: 'derived', encoding: 'sqlite',
    producers: [ref('retrieval/sync.ts', 'syncFinalizedIndex')],
    consumers: [ref('retrieval/search.ts', 'searchFinalized')],
    fieldDefinitionSources: [ref('retrieval/cache.ts', 'SearchCache')],
  }),
  I32: contract('I32', {
    title: 'Scene cache', storage: 'derived', encoding: 'json',
    producers: [ref('retrieval/scenes.ts', 'writeSceneRecords')],
    consumers: [ref('retrieval/scenes.ts', 'readSceneRecords', 'currentSceneRecord')],
    fieldDefinitionSources: [ref('retrieval/scenes.ts', 'SceneRecord', 'validateSceneEnds')],
  }),
  I33: contract('I33', {
    title: 'Index task status', storage: 'runtime-control', encoding: 'json',
    producers: [ref('retrieval/state.ts', 'writeIndexState', 'changeIndexState')],
    consumers: [ref('retrieval/state.ts', 'readIndexState')],
    fieldDefinitionSources: [ref('retrieval/state.ts', 'IndexSyncState')],
  }),
  I34: contract('I34', {
    title: 'Author edit receipt', storage: 'runtime-control', encoding: 'json',
    producers: [ref('revise/document.ts', 'saveAuthorDocument')],
    consumers: [ref('revise/document.ts', 'readAuthorSave')],
    fieldDefinitionSources: [ref('revise/document.ts', 'AuthorSaveReceipt')],
  }),
}

export interface DocumentPathMatch {
  readonly units: readonly DocumentUnitId[]
  /** Needed to resolve/refine the candidate type; false never means domain-valid. */
  readonly requiresContent: boolean
  readonly pathForm: 'current' | 'historical'
}

const matched = (units: readonly DocumentUnitId[], requiresContent = false, pathForm: DocumentPathMatch['pathForm'] = 'current'): DocumentPathMatch => ({ units, requiresContent, pathForm })
const positive = (text: string): boolean => Number.isSafeInteger(Number(text)) && Number(text) > 0
const name = (text: string): boolean => validateSegment(text).length === 0
const volume = (text: string): boolean => /^volume\d{2,}$/.test(text) && positive(text.slice(6))
const chapterDirectory = (text: string): boolean => {
  const match = /^volume(\d{2,})-(.+)$/.exec(text)
  return match !== null && positive(match[1]!) && name(match[2]!)
}
const chapterFile = (text: string): boolean => {
  const match = /^(\d{4,})-(.+)\.md$/.exec(text)
  return match !== null && positive(match[1]!) && name(match[2]!)
}
const numberedMarkdown = (text: string, prefix: string): boolean => {
  const digits = text.startsWith(prefix) && text.endsWith('.md') ? text.slice(prefix.length, -3) : ''
  return /^\d{4,}$/.test(digits) && positive(digits)
}

// Exact routing names are checked against the existing producers in tests.
const PACK_FILES = new Set(['Text.md', 'change of facts.md', 'Timeline changes.md', 'Ledger changes.md', 'Chapter summary.md', 'volume reconciliation.md', 'Book layer memory candidate.md', 'Checklist.json'])
const MATERIAL_FILES = new Set([
  '01-Tasks and confirmation details of this chapter.md', '02-Completion conditions for hard-constrained restricted areas.md', '03-Current facts and continuity.md',
  '04-characters,relationship,location,organization,rules,object.md', '05-Time location and information boundaries.md', '06-story line promise clues.md',
  '07-Recent text connection.md', '08-style of writing[Item slice〕.md', '09-Tentative and Warning.md', '10-Source and version list.md',
])

/** Route known file shapes only. This function performs no IO, parsing, migration or validation. */
export function classifyDocumentPath(relative: string): DocumentPathMatch | undefined {
  const normalized = relative.replace(/\\/g, '/')
  if (/[\x00-\x1f<>:"|?*]/.test(normalized)) return undefined
  const parts = normalized.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..' || part.trim() !== part)) return undefined
  const [first, second, third, fourth, fifth] = parts
  if (parts.length === 2) {
    const fixed: Readonly<Record<string, DocumentUnitId>> = {
      'work contract/contract.md': 'I01', 'Conception/Idea Snapshot.md': 'I02',
      'outline/Story skeleton.md': 'I03', 'outline/Volume layout.md': 'I04', 'world book/module declaration.md': 'I10',
      'book memory/Index.md': 'I20', '.webnovel/finalized-search.sqlite': 'I31',
      '.webnovel/finalized-scenes.json': 'I32', '.webnovel/finalized-search-state.json': 'I33',
    }
    const id = fixed[normalized]
    if (id !== undefined) return matched([id])
    if (first === 'ledger') {
      if (second === 'timeline.md') return matched(['I15'])
      if (second === 'clues.md') return matched(['I14'])
      if (['story line.md', 'character arc.md', 'commitment.md'].includes(second!)) return matched(['I13'])
    }
    if (first === 'book memory' && /^.+\.md$/.test(second!) && name(second!.slice(0, -3))) {
      return matched(['I19'])
    }
  }
  if (first === 'world book' && parts.length === 3 && second !== 'module declaration.md' && name(second!) && /^.+\.md$/.test(third!) && name(third!.slice(0, -3))) {
    return matched(second === 'Character relationship' ? ['I11', 'I12'] : ['I11'], true)
  }
  if (first === 'outline' && second === 'Volume planning' && volume(third!)) {
    if (parts.length === 4) {
      const names: Readonly<Record<string, DocumentUnitId>> = { 'outline.md': 'I05', 'planning timeline.md': 'I06', 'recent window.md': 'I07', 'Volume summary.md': 'I18' }
      const id = Object.hasOwn(names, fourth!) ? names[fourth!] : undefined
      if (id !== undefined) return matched([id])
    }
    if (parts.length === 5 && chapterFile(fifth!)) {
      if (fourth === 'Chapter details') return matched(['I09'])
      if (fourth === 'Chapter summary') return matched(['I17'])
    }
  }
  if (first === 'Finalize' && volume(second!)) {
    if (parts.length === 3 && chapterFile(third!)) return matched(['I16'])
    if (parts.length === 4 && third === 'Compensation' && numberedMarkdown(fourth!, 'compensation-')) return matched(['I28'])
  }
  if (first !== 'Draft area') return undefined
  if (parts.length === 3) {
    if (second === 'Chapter details' && third!.endsWith('.md') && chapterDirectory(third!.slice(0, -3))) return matched(['I08'])
    if (second === 'review' && third!.endsWith('.json') && chapterDirectory(third!.slice(0, -5))) return matched(['I24'])
    if ((second === '.archive-receipts' || second === '.maintenance-receipts') && /^[a-f0-9]{64}\.json$/.test(third!)) return matched(['I29'])
    if (second === '.author-edits' && /^[A-Za-z0-9-]{16,80}\.json$/.test(third!)) return matched(['I34'])
    if (second === 'proposal') {
      if (numberedMarkdown(third!, 'compensation-')) return matched(['I28'], false, 'historical')
      if (chapterFile(third!)) return matched(['I27'])
    }
  }
  if (second === 'batch' && parts.length >= 4 && parts.at(-1) === 'batch.json') return matched(['I26'])
  if (parts.length === 4 && PACK_FILES.has(fourth!)) {
    if (second === 'Final preparation' && chapterDirectory(third!)) return matched(['I25'])
    if (second === 'proposal' && /^retcon-[a-f0-9]{64}$/.test(third!)) return matched(['I25'])
  }
  if (!chapterDirectory(third!)) return undefined
  if (second === 'draft' && parts.length === 4) {
    const file = process.platform === 'win32' ? fourth!.toLowerCase() : fourth!
    if (/^manuscript\d+\.md$/.test(file)) return matched(['I21'])
  }
  if (second === 'Material package') {
    if (parts.length === 4 && MATERIAL_FILES.has(fourth!)) return matched(['I22'])
    if (parts.length === 4 && fourth === 'Material list.json') return matched(['I23'])
    if (parts.length === 5 && fourth === 'supplement' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.md$/.test(fifth!)) return matched(['I23'])
  }
  return undefined
}
