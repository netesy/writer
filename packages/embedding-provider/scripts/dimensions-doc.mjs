import { readFileSync, writeFileSync } from 'node:fs'
import { MODEL_DIMENSIONS } from '../src/model-dimensions.ts'

const target = new URL('../MODEL_DIMENSIONS.md', import.meta.url)
const expected = [
  '# Common vector model dimension tables', '',
  'by `src/model-dimensions.ts` generate;updateafterrun `pnpm --filter @webnovel/embedding-provider docs:dimensions`.', '',
  'rowOKlistReference:[MTEB](https://huggingface.co/spaces/mteb/leaderboard).chaseitemUseOfficial model card,pick upmouthDescriptionorFixedversionof MTEB metadataReview;Don\'t pressrownameautomaticreplaceentry.', '',
  'These are standard output widths and commonly used values for models, and there is no guarantee that every hosting service will accept the dimension parameters. Information returned by the service takes priority; manual filling and actual measurement can still be used. Responses are always verified for width and are not truncated locally.', '',
  '| model | Default dimensions | Commonly used dimensions | Model scope | Dimension parameters | Check date | Source |',
  '| --- | ---: | --- | --- | --- | --- | --- |',
  ...MODEL_DIMENSIONS.map(m => `| ${m.id} | ${m.defaultDimension} | ${m.options.join(' / ')} | ${m.kind === 'fixed' ? 'Standard fixed output' : m.range ? `${m.range[0]}–${m.range[1]}` : 'Supports shortening, see source'} | ${{ supported: 'Interface support', 'service-dependent': 'Depends on hosting service', omit: 'Not transmitted by default' }[m.requestDimensions]} | ${m.source.checkedOn} | [${m.source.label}](${m.source.url}) |`), '',
  'Maintenance Agreement:', '',
  '- everyitemrecordStandardName,clearAlias,Default dimensions,Commonly used dimensions,AlreadyVerifyrange,parametersStrategy,SourceandCheck date.',
  '- Namematchignoresizewrite;NoGuessunknownafterembellished,quantityizationversion,MicrotunemodelorNo.threeSquareRename.',
  '- No need hidden_size,output token numberorrownameinferencevector dimensions.MTEB of embed_dim Yesspecifically defined;shrinkshortrangebymodelcardsupplement.',
  '- opensourcemodelStandardDimensionsNot transmitted by defaultparameters,ChooseOthersDimensionsTalentsend,YesinAdvanced settingsCover.',
  '- this tableNorepresentdedicatedagreementandRole parametersAll acceptedsupport;plug-inHeadbeforesupport OpenAI Compatible with Gemini NativetextEmbed.',
  '- updateentryafterrunpackagetestandbuild;buildCheckDocumentationconsistentsex.fill insettingstimeNocatchtakerowOKlist.', '',
].join('\n')
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== expected) throw new Error('MODEL_DIMENSIONS.md is stale; run docs:dimensions')
} else writeFileSync(target, expected)
