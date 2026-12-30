# Webnovel Embed API Provider

Writer 0.0.1 adapt DSH 0.4.0-alpha.2(No longer backwards compatible 0.3.x;For earlier versions, see the installation tutorial version correspondence table). The installation range is `>=0.4.0-alpha.1 <0.5.0-0`, plug-in package requirements Node.js `^24.22.3 || >=26.13.1`(The desktop version comes with its own runtime); actual verification is recorded according to the specific version.

This package retains an independent entrance to the graph chat model `webnovel-graph`. Configure the model on the plug-in page, and then go to the“relationship”Page preview and enabled. It only sends archived deposits and entity names/Alias, the full text of the final draft is not extracted by default; vector, scene and map switches are not linked to each other. Extract the relationship with the original text basis and“Sediment extraction”Mark, do not write back the world book. The plug-in has no request or input quota, and the output length follows the host model settings.APIErrors or timeouts retain completed results and failed items can be retried explicitly. Main package singletons can still read deterministic relationships and valid caches.

[Product homepage](https://netesy.github.io/writer/) · [Retrieve configuration tutorial](https://netesy.github.io/writer/docs/enhanced-index.html)

> Writer 0.0.1 supports **DSH 0.4.0-alpha.2**. Back up the book warehouse before changing versions.

Current version0.0.1,GPL-3.0-only. This version adapts DSH 0.4.0-alpha.2 of native profile configuration form,Cordis `:` Associated service key name (`remote:credentials` / `remote:models`) and React 19, retaining independent switches for embedding, scene recognition and reordering, credential isolation and request cancellation.

0.0.1Upgrade to the same version as the main package DSH 0.4.0-alpha.2, there is no new search function. Embeddings, scenes, rearrangements and graphs remain independent. It is recommended to use the same version verified this time as the main package; there is no need to install this provider when using only basic writing.

The default wait time for rescheduling is 30 seconds, available in“plug-in → Writer Search enhancement → Reorder API”In the main settings, fill in seconds, range 0.1–120 Second. The retrieval execution waits according to the same budget, and existing explicit values ​​will continue to take effect; the original sorting will fall back to the original sorting after timeout, and can be canceled at any time.

0.0.6 The introduced scene recognition and reordering remain independently optional and are turned off by default.

Scene recognition selection DSH Configured chat model, default concurrency 2. The background recognizes and saves the boundaries of each chapter; ordinary vector reconstruction, renaming and switching models reuse old results, and clearly fall back to paragraph blocking in case of failure. The index page can re-identify the specified chapter or the entire book, and the work and chapter number will be displayed on the page confirmation.

Rearrange and complete API Address, private model and credential references, default to 40 candidate ratings. The interface adopts POST {model,query,documents,top_n} with results[{index,relevance_score}], only called during semantic query, will return to the original sorting if it fails; the index will not be rebuilt when changing the rearrangement model.

used for DSH `0.4.0-alpha.2` independent plug-in, providing optional `embeddings` Services and native settings cards. First time installation remains disabled and will not automatically request external API.

in **plug-in → Writer Search enhancement → Embed API** Expand the card and fill in:

- Interface protocol:OpenAI Compatible or Gemini Native.
- API Base address: For example, the service `/v1` root;Gemini native to `/v1beta` roots.
- Vector models and**vector dimensions**: The dimension is required before activation and must be a positive integer.
- API Key:Pass DSH Credentials are saved by the service, and only the reference name is saved in the configuration file.
- Check Enable Semantic Search and save.

OpenAI Compatibility requests are sent by default `dimensions`,Gemini Send natively `embedContentConfig.outputDimensionality`. fixed dimensions API Can be turned off in advanced settings“Send dimension parameters to API”, but the return vector must still strictly conform to the configuration dimensions. After the model, dimensionality, or embedding instructions are changed, the old vectors must not be reused for the next retrieval.

Gemini Natively construct a separate request for each piece of text, use `batchEmbedContents` Keep batch aligned, used by default `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`, the document can have a title and silent truncation is turned off. Models that require the use of directive prefixes are optional“Only use directive prefix”, fill in the corresponding documents by yourself/Query instructions. No protocol or role rules will be guessed by model name.

When enabled, the background indexing of the writing workbench will call the provider to send the finalized slice of the enabled book warehouse; only the query text will be sent when retrieving. Single use in the background `embedBatch` Request and uniformly manage backoff retries, and can continue to be reused after the batch is successfully saved. Bounded retries for timeouts and temporary errors; batch number, index, dimension or numerical exceptions will explicitly fail, and unfiltered input will cause mismatches. do not follow HTTP The redirect transfers the credentials and does not echo the remote response body. Cancellations, settings changes, and uninstalls terminate in-flight requests.

Build:`pnpm --filter @netesy/writer-retrieval build`. The local distribution package only contains `lib/index.js`,`lib/client.js`, package description, this description, model dimension table,LICENSE and third-party statements. install to profile After,Cordis Entry usage `name: '@netesy/writer-retrieval'`, there is no need to write the key into the entry configuration.

Basis of agreement:

- [OpenAI embeddings](https://developers.openai.com/api/reference/resources/embeddings/methods/create)
- [Gemini embeddings](https://ai.google.dev/api/embeddings)

This round uses real local HTTP with reality DSH settings/Credential service test interface and life cycle; specific remote services and real semantic quality are configured by the author and then accepted.
## Quickly fill in models and dimensions

Built-in [18 Dimension tables of commonly used models](MODEL_DIMENSIONS.md), the sources are official model cards, interface documents and MTEB metadata. After selecting a standard name or a clear alias, the reference default value is automatically filled in and common dimensions are listed. The source and verification date can be viewed; the metadata returned by the service is given priority. Unknown models or versions remain filled in manually.

Open source model supports shortened output does not mean hosting API Supports corresponding parameters: standard dimensions are not transmitted by default, and are sent only when other dimensions are selected. They can be overridden in advanced settings. This form is only for filling in and does not change the protocol, instructions or saved configurations.

Fill in the basic address and API Key Back point“Get model list”, you can select or manually enter the model; queries can temporarily use unsaved keys, and the configuration will not be automatically saved. The dimension information returned by the interface takes precedence over known model suggestions, and dimensions can still be filled in manually.

“Detect default dimensions”Sending a fixed test text may incur a small fee; only the default vector width is read, which does not represent all supported dimensions. After the detection is successful, the dimension parameters in the request are turned off, and the actual response is still verified strictly according to the configured width.models.dev There is currently no private dimension contract and it cannot be limit.output Treat it directly as a dimension.

Third-party licensing and copyright text see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), see instructions for use [public documents](https://github.com/netesy/writer/tree/v8/docs/user).
