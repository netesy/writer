# Data flows, fees and privacy

Works, drafts, ledgers, memories, and indexes are stored in local files.DSH Also save your own settings, credentials, and sessions.

> [!IMPORTANT]
> Saving locally does not mean running completely offline.

| Function | What may be sent | Control method |
| --- | --- | --- |
| Master model writing/review | Dialogue, selected work materials, tool results and necessary text | in DSH Select the service and model. Only send material to services whose data policies you accept |
| Reference novel analysis | Text for selected batches, bounded preorder observations, and analysis instructions | Preflight and import only happen locally. Check actual model services and scope and give explicit permission before sending. Recheck when scope or services change |
| Optional embedded index | Finalize slices. Send query text when querying | Provider is disabled by default. Only enabled after explicit configuration. Changes will trigger corresponding index updates |
| Optional scene recognition | Chapter text that needs to be identified | Enable individually and select DSH model inside. Can be canceled or redone |
| Optional rearrangement | Query and candidate text fragments | Use independent interfaces and models, turned off by default. Fall back to original order on failure |
| Installation/update | Package download and general request information from the server | From the official repository,npm and specified Release Download |

Model calls are billed according to the service you select. Retries, long contexts, multiple rounds of reading, indexing, and dimension probing can all increase costs. Workbench does not offer flat rates and does not guarantee billing. Set a limit or budget with the provider. First verify with a short synthetic example.

> [!NOTE]
> This plug-in does not add a new independent telemetry upload channel.
> DSH Telemetry, logs, and data retention for model services are checked against their actual configuration and policies. It cannot be considered that the entire operating environment“Zero telemetry”.

> [!WARNING]
> start token and API key It's a secret.
> Do not put the complete boot URL, set the export, post the original book or conversation log to the public Issue. Clear this information before taking screenshots.

Uninstalling the plugin will not automatically erase it DSH Credentials, sessions or works. Before deleting these assets, confirm the backup and target scope.

Clearing the reference library will not affect the original files and saved ideas, nor will it recall the data already received by the model server. For processing steps and coverage limitations see [Reference novel analysis](reference-analysis.md). The story map and process state read local data and current session records without additional calls to the model.

By default, the service only binds the local loopback address. Remote access requires additional design of authentication, network, and key management. This version does not promise public network deployment. bug button [security policy](../../SECURITY.md) Report.
