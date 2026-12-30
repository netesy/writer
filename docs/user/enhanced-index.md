# Enhanced Index Operation Guide (Hybrid Search)

The enhanced index changes "Search for finalized content" from keyword matching to hybrid search. it includes**Vector semantic retrieval, scene boundaries and optional reordering**.

The following setting locations apply to Writer 0.0.1: Plug-in → Writer Search enhancements.

Concepting, outlining, writing, reviewing, finalizing, and exporting can be completed without configuration. Once enabled, you can find relevant finalized fragments based on their meaning without having to remember the exact wording of the original text. It helps refer back to the original text without turning the model's speculations into facts in the book.

## When is it recommended to use

| writing situation | Suggestions |
| --- | --- |
| I have just written a book and haven’t yet finalized it, so I usually know which words to look for. | Just search with the default keywords first |
| The series is long, often looking back at character experiences, old foreshadowing or similar scenes. | It is recommended to enable vector semantic retrieval |
| I only remember the gist of the incident, the original text does not have the same wording | Use natural language to search and then check the original text of the hit |

Prioritize embedding providers with stable services and long-term availability of models. First confirm the quota, current limit and dimensions, and then create an index of the entire book. Don’t switch services or models frequently just for a short trial.

The three types of configurations are filled in separately. Only vector retrieval can be enabled. Scene recognition runs in the background indexing process. Reordering of the current query is only used for candidates of hybrid retrieval. When a keyword is demoted, reranking will not be called.

| Ability | Depend on | inappropriate behavior |
| --- | --- | --- |
| Semantic retrieval (vector) | A compatible embedding service, model and dimension | Search the final version using keywords only |
| scene recognition | Available background embedded index configurations, and DSH Configured chat model | Chunk by paragraph length |
| Query reordering | Hybrid indexes ready, along with rearrangement interfaces and models | Keep the original order |

## 0. Premise

1. Install full version `@netesy/writer-full@0.0.1`, or install separately `@netesy/writer-retrieval@0.0.1`. see [Minimum available configuration](configuration.md).
2. Prepare a real and usable embedded service. The agreement can be OpenAI compatible, or Gemini Native. First confirm its model identification and vector dimensions.
3. Read first [Privacy and fees](privacy.md), confirm that the sending range can be accepted.
   Embed services incur fees.

## 1. Configure embedding API

> [!WARNING]
> Before replacing the embedded model, confirm the cost of rebuilding the vector library.
> After the model changes, the old vector cannot be directly reused, even if the dimensions of the old and new models are the same. Regenerating full book vectors increases embeddings API Calls and Fees. Changing service addresses or dimensions may also trigger a regeneration.

open **plug-in → Writer Full version or search enhancement → Included components**, in `webnovel-embeddings` line point **Configuration**. model page **Go to the plugin page settings** The plug-in page will also be opened and the original settings pop-up window will be closed.

![Embed in plugin page API Configuration](images/ui-settings/embedding-light.png)

| Field | How to fill in | Note |
| --- | --- | --- |
| **Enable semantic retrieval** | It will take effect after checking and saving | The background update sends the final slice of the current book; the retrieval after the index is ready sends the query text. |
| **interface protocol** | OpenAI Compatible or Gemini Native | Select according to the service provider document. If you select incorrectly, the request will fail directly. |
| **API base address** | The root address of the service, for example `https://your service address/v1` | Do not bring specific paths or query parameters |
| **vector model** | The precise model identification given by the service provider | You can use "Get Model List" to pull the filled in interface; built-in 18 Commonly used models are for reference only |
| **vector dimensions** | Consistent with the real output of the service (**Required before activation**) | "Detect Default Dimensions" will send a fixed test text, which may incur a small fee, and only get the default dimensions. |
| **API Key** | The service's key | by DSH Credentials are saved by the service and no normal configuration is written; leaving them blank will not clear existing keys. |

1. After filling out, click at the bottom of this card **save**.
   On success, the "Not Saved" prompt disappears and there are no errors.
2. Scene recognition cards and rearrangement cards each have their own save button. Also keep them separately.

After the model or dimension is changed, the old vector no longer adapts to the new configuration: books with automatic update turned on are regenerated in the background; if it is not turned on, go to the index panel. **Update now**.**The query does not reconstruct the full book vector on the spot**, when the new index is not ready, the reason will be explained and the keyword search will be returned. Regeneration will consume the embedded quota, please confirm the cost before changing the configuration.

## 2. Optional: scene recognition

on the same plugin page `webnovel-scenes` line point **Configuration**. Scene recognition reuses your configured chat model, recognizes each chapter once and caches the scene boundaries:

![Scene recognition configuration in the plug-in page](images/ui-settings/scenes-light.png)

| Field | Description |
| --- | --- |
| **Enable background scene recognition** | After turning it on, the final text of the bookstore-enabled version will be sent to the selected model;**Save only boundaries**, do not save a copy of the text |
| **scene recognition model** | from DSH Select from the configured chat model. Use "Refresh host model list" to synchronize newly added models |
| **Number of concurrent scenarios** | The number of chapters recognized at the same time; increasing it is faster, but it is easier to trigger the server's current limit |

Ordinary vector reconstruction, renaming the book, and changing the model will reuse the existing recognition results; after closing, new chapters will no longer be recognized.

## 3. Optional: Reorder

on the same plugin page `webnovel-reranking` line point **Configuration**. Reordering reorders a small number of candidate texts at query time:

![Reordering configuration in plugin page](images/ui-settings/reranking-light.png)

| Field | Description |
| --- | --- |
| **Enable query reordering** | When querying, send questions and candidate texts to this interface;**Does not participate in index rebuilding** |
| **Full rearrangement of interface addresses** | The full address of the reroute service (can be different from the embedded address) |
| **reordering model** | The precise identification given by the service provider |
| **Number of rearrangement candidates** | The number of candidates participating in reordering; the larger the number, the slower it will be. |
| **Rescheduling wait time (seconds)** | Default 30 seconds, longest 120 seconds; use original sorting after timeout |
| **rearrange API Key** | Saved by the credential service, ordinary configuration only retains references |

When the service fails, the original ordering is used and the reason for downgrade is returned.——**Downgrading does not mean obtaining model enhancement effects**.

## 4. Run index in book

Open method:**study room → View search index**(The "Search Index" tab appears on the right panel).

![Search index panel and set jump](images/ui-settings/index-light.png)

### Panel elements

| element | Description |
| --- | --- |
| **works** | Select a book to view the index; only works available within the current scope of work are listed |
| **status line** | See status table below |
| **Automatically update status after submission** | Only the current value is displayed; click "Open Search Settings" at the top to modify the search group in the plug-in preference. |
| **To configure the embedded model** | Displayed when the embedded service is not configured, directly open the corresponding component configuration |
| "Contains terminals and other editors Git Submit | Final drafts submitted in the terminal or other editors will also be included; background updates will not affect text submission and will continue after closing this page. |
| **The clip has been saved x / y** | Number of slices written to the index / Total number of slices |
| **x / y Chapter completed** | Number of chapters completed |
| **This generation / Reuse / Pending** | The number of embedded services actually called this time, the number of cache reuse hits, and the number that have not yet been processed. |
| **scene recognition x / y Chapter** | Scene boundary recognition progress, including new recognition · Reuse · Rewind paragraph and scene model used |
| **embedded model / vector dimensions** | The currently effective model and dimensions are used to check whether they are consistent with the configuration. |
| **target submission / Synced** | The target submission is the submission being tracked by the background, and the synchronized submission is the processed submission; different representations need to be calibrated, and non-text submissions such as design may also trigger checks, and slicing may not necessarily be added. |
| **Exception source (n)** | Files skipped during scanning and reasons (such as illegal formats, non-ordinary files) |
| **Recent diagnosis (n)** | Several recent failed attempts and error messages |

### status table

| Status | meaning | what should you do |
| --- | --- | --- |
| Automatic updates are turned off | Uncheck "Automatically update after submission" | If you want to save credit, keep it closed, and click "Update Now" when needed. |
| Waiting for configuration of embedded model | Embed service is not configured or not enabled | Click "Go to configure embedded model" to complete |
| Waiting for background processing | Already queued | Just wait or "pause" |
| Calibration finalizing | Scanning final catalog | wait |
| Recognizing scene | Adjusting scene model | Wait; reduce the number of scene concurrencies during current limiting |
| Generating vector | Adjusting embedded service | Wait; this section is the most expensive |
| Wait for automatic retry | Enter backoff and retry after failure (displays the number of times and remaining seconds) | Wait, or fix the configuration first |
| Suspended | You clicked "Pause" | After processing, click "Continue" |
| Index synchronized | Target submission is consistent with synchronization | No action required |
| Index needs processing | Failure reaches the upper limit or configuration error | Look at "Latest Diagnosis" and "try again now" after repairing it. |

### button

| button | function | When to use |
| --- | --- | --- |
| **Update now / Try again now** | Run an incremental update immediately; in case of failure or unconfigured status, the text changes to "Retry Now" | Manually replenish the index after turning off automatic updates; try again after completing the configuration. |
| **pause / continue** | Pause background indexing and retain completed progress | When you want to finish writing this chapter first, or when you want to save credit |
| **Reconstruction vector** | Regenerate all finalized vectors of the work | When changing the embedding model or dimension, or suspecting vector corruption |
| **Re-identify the scene** | Recall the scene model; you can fill in "Re-identify chapter number" to redo only a single chapter, leave it blank to redo the entire book | When the chapter segmentation has been changed, or the scene recognition result of a certain chapter is obviously wrong. |

**The difference between reconstructing vectors and re-identifying scenes**: The former only recalculates the vector,**Scene boundaries are preserved**;The latter will recall the scene model and update the affected vectors. Both operations will pop up a confirmation box, please read the book title and scope clearly before confirming.

"Rebuilding vector" will re-consume the embedding quota; replace the model/Dimensions may also need to be generated in full. "Re-identifying the scene" will consume the chat model quota, and the affected slices may incur embedding fees again after the boundary changes. Pause retains the completed progress, but cannot cancel requests that have been received and billed by the server.

## 5. Data flow and cost boundaries

| action | Content sent out | consume |
| --- | --- | --- |
| Hybrid retrieval after index is ready | Your query text; locally existing final vectors are not regenerated during query | Embed services |
| Background index update | Final text section | Embed services |
| scene recognition | Final text with bookstore enabled (only boundaries saved) | chat model |
| Query reordering | Your question and candidate text fragments | reordering service |
| "Detect default dimensions" | A fixed test text | A small amount |

New screenshots of this page from quarantine profile and Synthetic Book Warehouse; local testing services do not represent real service effects or model quality. The operating status and button descriptions are based on 0.0.1 The contract shall prevail.

Content in the draft area does not participate in indexing; unfinalized content will not be published due to indexing. See the full border and closure methods [Privacy and fees](privacy.md).

## 6. Failure and downgrade

- **Rearrangement failed**: Use the original sorting and give the reason for downgrade on the interface.
- **Scene recognition failed**: The chapter is rolled back into blocks by paragraphs, and the progress is included in the "rollback paragraphs".
- **Embedding failed**: Enter automatic retry (displays the number of times and the remaining seconds); after exceeding the upper limit, it becomes "Index needs processing".
- **Diagnosis destination**: The panel will display "Diagnosis has been handed over to the main session"; if the main session is not available, "Diagnosis has been retained and is waiting for the main session to receive" and will not be discarded silently.

## 7. FAQ

| phenomenon | Cause and treatment |
| --- | --- |
| Always stuck at "Waiting to configure embedded model" | The embedded service is not filled in, "Enable semantic retrieval" is not checked, or the vector dimension is empty. |
| "Index has been synchronized" but the search is still not ideal | Check whether scene recognition and rearrangement are enabled; "Rebuild vectors" or "Re-recognize scenes" if necessary |
| The target commit is inconsistent with the synchronized one for a long time | Automatic updates are turned off; click "Update now" or check automatic updates |
| After changing the model, the reported dimensions are inconsistent. | Synchronously update the "vector dimension" and then "rebuild the vector" |
| Frequently enter and wait for automatic retry | The service provider has current limit or insufficient key quota; reduce the number of concurrent scenarios, stagger updates, or pause first. |

The retrieval configuration is located on the plugin page, and the main chat model is still there **settings → model**. When troubleshooting dimension problems, you can check [Model dimension table](../../packages/embedding-provider/MODEL_DIMENSIONS.md).

“Automatically update after submission”now by current profile Save uniformly. If the save fails, the old value will be retained and reported, instead of just pretending that the migration is completed in memory.
