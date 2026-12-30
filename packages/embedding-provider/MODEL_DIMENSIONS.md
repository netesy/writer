# Common vector model dimension tables

by `src/model-dimensions.ts` generate;updateafterrun `pnpm --filter @webnovel/embedding-provider docs:dimensions`.

rowOKlistReference:[MTEB](https://huggingface.co/spaces/mteb/leaderboard).chaseitemUseOfficial model card,pick upmouthDescriptionorFixedversionof MTEB metadataReview;Don't pressrownameautomaticreplaceentry.

These are standard output widths and commonly used values for models, and there is no guarantee that every hosting service will accept the dimension parameters. Information returned by the service takes priority; manual filling and actual measurement can still be used. Responses are always verified for width and are not truncated locally.

| model | Default dimensions | Commonly used dimensions | Model scope | Dimension parameters | Check date | Source |
| --- | ---: | --- | --- | --- | --- | --- |
| text-embedding-3-small | 1536 | 1536 / 1024 / 768 / 512 / 256 | Supports shortening, see source | Interface support | 2026-09-12 | [Official interface document](https://developers.openai.com/api/docs/guides/embeddings) |
| text-embedding-3-large | 3072 | 3072 / 1536 / 1024 / 768 / 512 / 256 | Supports shortening, see source | Interface support | 2026-09-12 | [Official interface document](https://developers.openai.com/api/docs/guides/embeddings) |
| text-embedding-ada-002 | 1536 | 1536 | Standard fixed output | Not transmitted by default | 2026-09-12 | [MTEB Model metadata](https://github.com/embeddings-benchmark/mteb/blob/4e24e0cf4fce71839bf3d792f40c2eac47ea92d6/mteb/models/model_implementations/openai_models.py) |
| gemini-embedding-001 | 3072 | 3072 / 1536 / 768 | Supports shortening, see source | Interface support | 2026-09-12 | [Official interface document](https://ai.google.dev/gemini-api/docs/embeddings) |
| gemini-embedding-2 | 3072 | 3072 / 1536 / 768 | 128–3072 | Interface support | 2026-09-12 | [Official interface document](https://ai.google.dev/gemini-api/docs/models/gemini-embedding-2) |
| Qwen/Qwen3-Embedding-0.6B | 1024 | 1024 / 768 / 512 / 256 / 128 / 64 / 32 | 32–1024 | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) |
| Qwen/Qwen3-Embedding-4B | 2560 | 2560 / 2048 / 1536 / 1024 / 768 / 512 / 256 / 128 / 64 / 32 | 32–2560 | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/Qwen/Qwen3-Embedding-4B) |
| Qwen/Qwen3-Embedding-8B | 4096 | 4096 / 3072 / 2048 / 1536 / 1024 / 768 / 512 / 256 / 128 / 64 / 32 | 32–4096 | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/Qwen/Qwen3-Embedding-8B) |
| BAAI/bge-m3 | 1024 | 1024 | Standard fixed output | Not transmitted by default | 2026-09-12 | [Official model card](https://huggingface.co/BAAI/bge-m3) |
| BAAI/bge-large-zh-v1.5 | 1024 | 1024 | Standard fixed output | Not transmitted by default | 2026-09-12 | [Official model card](https://huggingface.co/BAAI/bge-large-zh-v1.5) |
| BAAI/bge-base-zh-v1.5 | 768 | 768 | Standard fixed output | Not transmitted by default | 2026-09-12 | [Official model card](https://huggingface.co/BAAI/bge-base-zh-v1.5) |
| intfloat/multilingual-e5-large | 1024 | 1024 | Standard fixed output | Not transmitted by default | 2026-09-12 | [MTEB Model metadata](https://github.com/embeddings-benchmark/mteb/blob/4e24e0cf4fce71839bf3d792f40c2eac47ea92d6/mteb/models/model_implementations/e5_models.py) |
| intfloat/multilingual-e5-large-instruct | 1024 | 1024 | Standard fixed output | Not transmitted by default | 2026-09-12 | [MTEB Model metadata](https://github.com/embeddings-benchmark/mteb/blob/4e24e0cf4fce71839bf3d792f40c2eac47ea92d6/mteb/models/model_implementations/e5_instruct.py) |
| Alibaba-NLP/gte-multilingual-base | 768 | 768 / 512 / 256 / 128 | 128–768 | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/Alibaba-NLP/gte-multilingual-base) |
| Alibaba-NLP/gte-Qwen2-1.5B-instruct | 1536 | 1536 | Standard fixed output | Not transmitted by default | 2026-09-12 | [Official model card](https://huggingface.co/Alibaba-NLP/gte-Qwen2-1.5B-instruct) |
| Alibaba-NLP/gte-Qwen2-7B-instruct | 3584 | 3584 | Standard fixed output | Not transmitted by default | 2026-09-12 | [Official model card](https://huggingface.co/Alibaba-NLP/gte-Qwen2-7B-instruct) |
| jinaai/jina-embeddings-v3 | 1024 | 1024 / 768 / 512 / 256 / 128 / 64 / 32 | Supports shortening, see source | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/jinaai/jina-embeddings-v3) |
| nomic-ai/nomic-embed-text-v1.5 | 768 | 768 / 512 / 256 / 128 / 64 | Supports shortening, see source | Depends on hosting service | 2026-09-12 | [Official model card](https://huggingface.co/nomic-ai/nomic-embed-text-v1.5) |

Maintenance Agreement:

- everyitemrecordStandardName,clearAlias,Default dimensions,Commonly used dimensions,AlreadyVerifyrange,parametersStrategy,SourceandCheck date.
- Namematchignoresizewrite;NoGuessunknownafterembellished,quantityizationversion,MicrotunemodelorNo.threeSquareRename.
- No need hidden_size,output token numberorrownameinferencevector dimensions.MTEB of embed_dim Yesspecifically defined;shrinkshortrangebymodelcardsupplement.
- opensourcemodelStandardDimensionsNot transmitted by defaultparameters,ChooseOthersDimensionsTalentsend,YesinAdvanced settingsCover.
- this tableNorepresentdedicatedagreementandRole parametersAll acceptedsupport;plug-inHeadbeforesupport OpenAI Compatible with Gemini NativetextEmbed.
- updateentryafterrunpackagetestandbuild;buildCheckDocumentationconsistentsex.fill insettingstimeNocatchtakerowOKlist.
