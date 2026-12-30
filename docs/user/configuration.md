# Main model and optional retrieval configuration

DSH Responsible for model connections and credentials. This plug-in is responsible for the novel workflow. First configure a main chat model successfully, and then start creating the book. Embedding, scene recognition, and rearrangement are not prerequisites for first-time installation.

This page corresponds to Writer 0.0.1.The plug-in preference and retrieval entrance is located on the plug-in page, and the configuration and credentials have been retained; the main chat model is on“settings → model”configuration.

## Writer Preference

open **plug-in → Writer → Writer Preference**. The top of the study **Open plugin settings** You will also arrive here directly.

| Group | Adjustable content |
| --- | --- |
| Access and visibility | Show or hide visual labels, layout swap buttons, and search index guide cards |
| View defaults | Default subview, character relationship perspective, untimed and planned default display |
| Search | Automatically updated after submission, affecting the current profile All works of |

Turning off the layout swap button will restore the default columns. After closing the index guide card, you can still open the index panel from the study room. Temporary switching in the view will not overwrite the default value; only changes here will be saved to DSH configuration.

![Writer Three sets of preferences](images/ui-settings/preferences-light.png)

## Minimum available configuration

1. in DSH The settings model page adds your actual available services.
2. fill it in API Address, model ID, and credentials.
   When successful, this service card appears in the settings.
3. Set this as the main model used by the current task.
4. Send a short test message.
   On success, you receive a normal response. Then run the writing process again.

Use the exact model identification given by the service provider. Don't guess what the service supports based on the example name. Quotas, context, tool calling capabilities, and rate limits can all affect writing.

The main model must be selected and saved in the settings interface. Do not change the configuration file manually.

## The main model is filled in step by step

1. open **settings → model**.
2. If you use the official DeepSeek, fill it in its card **API key**, then click **save**.
3. If using other built-in manufacturers, click **Add provider**, and then select the corresponding manufacturer.
   The address and model directory of the existing card are in **Custom settings** in.

> [!CAUTION]
> Use self-built or proxy services **Add custom provider**.
> Don’t just fill in the third-party key into the official DeepSeek cards.

![Add custom providers: identity, address, protocol and key](images/beginner/16-custom-model.png)

The input boxes in the picture are all empty. Gray text is a placeholder reminder. Scroll down the settings panel to continue adding models and find **Create provider** button.

| Field | Filling method | Examples and Notes |
| --- | --- | --- |
| **Provider ID** | current profile Unique service identifier within | `my-gateway`;Start with a lowercase letter, followed by lowercase letters, numbers, and dashes |
| **display name** | Easily recognized names in the model selector | `My model service`;Does not affect the model of interface request ID |
| **API agreement** | Consistent with service documentation | Chat Completions Compatible interface selection `openai-completions`;Responses Interface selection `openai-responses`;Anthropic Messages Interface selection `anthropic-messages`. Based on the current drop-down box and service support items, do not guess the protocol based on the model name. |
| **API address** | The base address given by the service document | `https://gateway.example/v1` This is a placeholder example only and must be replaced; usually left blank `/chat/completions`,`/responses` Wait for the specific request path to be retained. `/v1` Subject to service documentation |
| **API key** | The real key corresponding to this address | Fill in the key value directly without filling in the environment variable name; leave it blank to keep the existing key, which does not mean clearing it. |
| **model ID** | point **Add model**, fill in the precise identification of service acceptance | The model given by the service ID Fill it in as it is, you cannot replace it with your own display name. |
| **display name (model)** | Optional alias for easy identification | Use model when left blank ID |
| **Capacity** | Context window and maximum output token number | Leave the default value when in doubt; modify it only when the service explicitly provides limits. You cannot increase the model capability by increasing the number. |

if there is **Get available models**, fill in first API address and key, then get and add the selected model. If the service does not support enumeration, add it manually. If the list is obtained successfully, it only means that the directory interface is available. Still have to try chatting again.

1. Fill in at least one model and click **Create provider**. When modifying an existing card, click **save**.
   On success, the card appears and there are no save errors.
2. Close settings and select your workspace.
3. In the model selector at the bottom of the input box, select the just created**service + model**. The inference level uses the options supported by this model.
4. Send "Reply only: Connection successful."
   On success, you receive a normal response. There is a small model fee for this test. Then build the book.

> [!NOTE]
> if return 401 or 403, check the key, address and service permissions.
> if return 404, check the basic address, protocol and model ID. if return 429, check balance and current limit. Once fixed, just retry text messages.

After saving, you can reopen the card to confirm that the address and model are still there. Keys usually only show the configured state and do not echo the original value. Just because a model can reply to short messages does not mean that it has verified long chapters, tool calls, or creation quality.

> [!WARNING]
> don't put API key Written into the work, submittable YAML, screenshot or public log.
> DSH Use a credential mechanism to secure this key. Selecting the main model does not automatically install additional retrieved models.

## Optional embedding-provider

Retrieve the Enhanced Help Desk from**Chapters finalized**Retrieve the relevant original text. Keyword search requires word matching; embedding (embedding) model can also be searched semantically. For example, just remember“Mother and daughter argue over store closure”, you can also try to retrieve relevant fragments.

It is recommended to enable it when writing a long novel, having many final drafts, or frequently reviewing character experiences and old foreshadowings. When you have just created a book and only have a few chapters, you can first use the default keyword search. Search results must still be verified against the original text.

It is recommended to choose a stable embedded model provider, confirm that the model will be continuously supplied, and then establish an index for the entire book. After selection, try to keep the services, models, and dimensions consistent to avoid frequent switching.

> [!WARNING]
> Before replacing the embedding model, confirm the cost of regenerating vectors throughout the book.
> The new model cannot directly use the vectors of the old model, even if the dimensions are the same. Rebuilding the vector library will re-call the embedding API, incur additional costs. Changing service addresses or vector dimensions may also trigger a regeneration.

When using the main package installation method, you can add embedding providers separately. The full version already contains this package.

```powershell
dsh plugin --profile writer add @netesy/writer-retrieval@0.0.1
```

Disabled by default on first installation.

1. open **plug-in → Writer Full version or search enhancement → Included components**.
2. in `webnovel-embeddings` line point **Configuration**. Also available from the model page **Go to the plugin page settings** Jump.
3. Configuration protocol,API Root address, model, dimensions and credentials.
4. Explicitly enabled.
   On success, the dimensions are consistent with the real output of the service.

support OpenAI Compatible protocols and Gemini Native protocol. For itemized description, status and failure handling see [Enhanced Index Operation Guide](enhanced-index.md).

After changing the configuration, if the current profile When automatic update is turned on, the work will regenerate vectors in the background; paused works will remain paused. When it is not turned on, click on the index panel **Update now**. Before the new index is ready, the query will fall back to keyword search, and the entire book will not be temporarily reconstructed during the query.

Scene recognition uses DSH The chat model that has been configured in . Reflow fills in its own interface and model. Both are turned off by default. When rearrangement fails, fall back to the original sorting. When scene recognition fails, fall back to paragraph segmentation. The interface will indicate the status. Don't think of downgrading as having gained model enhancements.

> [!NOTE]
> “Detect default dimensions”A test text will be sent, charges may apply.
> When vector indexing is enabled, final slices are sent. Reordering sends the query and candidate fragments. Full border see [Privacy and fees](privacy.md).

The dimensions of commonly used models can be checked [Model dimension table](../../packages/embedding-provider/MODEL_DIMENSIONS.md).
