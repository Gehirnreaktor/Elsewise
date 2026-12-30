# Using Elsewise

The manual for everyday use. Most of it comes from [Basalt Studio](https://github.com/ProteusFR/Basalt-Studio) and applies to both apps. For an overview and the build steps see the [README](../README.md).

## First steps

1. Open Elsewise and choose **Install engine**. Allow about 600 MB of downloads and 2 GiB free for setup. Elsewise installs Basalt, CUDA 13 cuBLAS and uv locally, then uv sets up Python 3.13 and Basalt’s locked packages. No separate developer tools, CUDA toolkit or Python installation is needed. The NVIDIA graphics driver must already be installed. The app shows Basalt’s diagnostics after setup.
2. Choose **Models → Import .basalt** or use **Models → Discover**. Check the model card and hardware requirements before choosing Download. The smallest listed pack uses about 13.4 GiB on disk. A pack’s file size does not tell you how much memory it needs. With a split pack, put every part in the same folder and import part 01. Strata packs and raw GGUF files require separate conversion to a Basalt pack.
3. In **Library**, start with Auto context, automatic KV cache and Vision off. For chat, click **Load** and wait for Model loaded. For API use, check the packs and choose **Start API**. Press Enter to send a message or Shift+Enter for a line break. Use **+ Add new chat** or Ctrl+N for another conversation. Search with Ctrl+F.

## Check a model before loading

In **Models → Library**, select **Check fit** beside a local pack. After installing Basalt, choose **Estimate RAM and VRAM**. Elsewise checks the pack headers, driver and selected GPUs, then asks Basalt to plan the load. With Auto context it plans again at the selected context size. Allow up to a minute.

![Memory plan for a model that needs system RAM, with the estimated and the free memory](screenshots/plan.jpg)

**Needs system RAM** means the model fits, but part of it stays in normal memory. Choose **Stop API** before you check. A loaded model takes up video memory, and the plan would say that it does not fit.

The estimates show planned host allocations and memory per GPU. Close other GPU workloads before checking. Memory conditions can change, and an estimate does not guarantee a successful load. Vision assumes the pack will be the primary model.

To keep different settings for each pack, adjust Context, KV cache, RAM guard and API defaults, then choose **Check fit → Save current settings**. The button changes to **Profile**. A profile follows the local file path and overrides the shared values on load, API startup and refresh. Stop the API to replace or remove a profile. Vision, GPU selection and the idle timer are shared.

If Mistral 5 Nano stops with a low RAM error after a few replies, try **Settings → Experimental → Leave more free RAM for Mistral 5 Nano**, then load the model again. It is off by default and only affects Mistral 5 Nano on a single GPU when the model does not fit in memory. Replies can be slower.

## Manage resources

- **Downloads** — Confirm another download while one runs to queue it. Move a waiting item first or remove it. A pause or failure keeps the unfinished item at the front for retry. Closing Elsewise clears the waiting list. Partial files remain on disk.
- **Idle unloading** — In Settings, set **Unload idle models** before starting the API. The default is Never. When the timer expires, Basalt releases the model and keeps the API available. The next request can take longer.
- **Engine versions** — In Settings, stop the API and choose an engine. Basalt 0.12.0 is recommended. After updating Elsewise, your installed engine stays selected until you switch. The optional 0.11.0, 0.10.0 and 0.9.0 legacy builds install separately and may lack newer model support. Qwen3.6-35B-A3B packs need 0.11.0 or older, because later Basalt builds leave that model out. Choose **Check for engine updates** to look for later Basalt releases on GitHub. They are marked New because they came out after your Elsewise release and have not been tested with it. Switch back by selecting the installed version.
- **Benchmark** — Load the Elsewise chat model and open Monitor. Run the fixed prompt with no other requests active. Compare results with the same model, engine and context. Each run requests up to 128 tokens at temperature zero. Overall speed includes prompt processing when decode timings are unavailable. The test does not save a chat.

## Personalize and export

- Choose a light or dark theme and a custom accent in Settings. On Windows, enable the tray icon before turning on minimize to tray. Closing the window quits Elsewise. Startup at sign-in is optional.
- Export shared settings to JSON and import them while the server is stopped. This excludes credentials, authentication mode, system prompts, chats, model paths, per-file profiles and Windows startup options.
- Open a conversation and select **Export** for a Markdown transcript. Images and separate reasoning fields are omitted. Review the text before sharing.
- Automatic update checks are off by default. Turn them on under **Settings → Updates** to check GitHub for a newer published release when the Windows app starts and every 24 hours while running, or use **Check now**. No update is installed automatically. Private repositories may return a 404 for anonymous checks. At startup the same switch also looks for new Basalt engines on GitHub and new models by jesdga on Hugging Face. The start page lists what it finds. With the switch off, use **Check now** there. A click on the logo brings you back to the start page.

## Change how summaries are written

Tick questions in the chat overview and choose **Summarize**. **Edit prompt** opens the instructions for the model as `prompts\summary.md` in `%LOCALAPPDATA%\Elsewise`. Save the file and choose **Write again** to try your version. There is no need to restart Elsewise. Delete the file to get the original instructions back.

## Choose a system prompt for a chat

A system prompt tells the model how to behave in the whole chat. **Settings > System prompt** is the standard for new chats. To choose between several, open the **prompts folder** from there and add one `.md` file per prompt. The file name is the name in the list, which appears beside the message box of a new chat.

Only one system prompt applies: the one you choose replaces the one from Settings. With your first question, Elsewise copies it into the chat. Later changes to the file or to Settings apply to new chats. Chats from older versions keep using the prompt from Settings. Text in `<!-- -->` stays out of the prompt.

## Using the local API

[Connect Claude Code on Windows](claude-code.md) · [API security and privacy](../SECURITY.md)

Copy the base URL and key in Monitor. Send the key as a bearer token in the Authorization header unless you disabled authentication. GET /v1/models returns IDs, context lengths and supported reasoning efforts. Use the exact ID as the model field for POST /v1/chat/completions. With one model the ID remains basalt. With several, Elsewise derives IDs from filenames. For example, with a model named Example.basalt among several packs, a request body could be

    {"model":"Example","messages":[{"role":"user","content":"Hello"}],"reasoning_effort":"low","reasoning_budget_tokens":1024,"temperature":0.5}

## Local data and the server

- Elsewise listens only on 127.0.0.1. While the API runs, **Monitor** shows the OpenAI API URL and lets you copy the active key and model IDs. The default base URL is `http://127.0.0.1:8080/v1`. Basalt also provides its native Anthropic endpoint. Keep the key private. Stop the server to end the session.
- With the installer, the model folder defaults to `%USERPROFILE%\Basalt Models`. The portable ZIP uses a `Basalt Models` folder beside **Elsewise.exe**, unless you already chose a folder or have models in the default one. If you move to a new portable folder, move `Basalt Models` along with it before deleting the old one. Change the folder under Models or Download models. Existing files stay where they are. Paused downloads resume by choosing the same pack and folder again. A server that does not honor ranges may restart a transfer. The app verifies the full SHA-256 digest before making a download available. Local imports check the pack header, length and split parts. Import only files you trust.
- Elsewise checks the Hugging Face Hub cache when you choose a pack to download. If a cached `.basalt` file matches the pack's size and SHA-256 digest, Elsewise adds it to the library at its existing path. It checks `HF_HUB_CACHE` or the cache under `HF_HOME` when configured. The default on Windows is `%USERPROFILE%\.cache\huggingface\hub`. Clearing an imported pack from the Hugging Face cache makes it unavailable in Elsewise.
- Settings, runtime files, the current server configuration and chats live in `%LOCALAPPDATA%\Elsewise`, including with the portable ZIP. Chats and attached images are saved as plain JSON on this PC. Select the trash icon by a chat to delete it. Removing a library entry leaves the model on disk.
- At installation and model download time Elsewise contacts package hosts including GitHub, NVIDIA, PyPI and Hugging Face. Internet is required for these steps. No hosted inference service or account is required.
- To remove the desktop program, use Windows Installed apps or delete the extracted ZIP folder. Models in the ZIP folder are deleted with it, so move them first if you want to keep them. Other model files, runtime and chats stay on disk. To reclaim that space, back up anything you want to keep, close Elsewise and remove the relevant data folders separately.

## Troubleshooting

- If the compatibility check is inconclusive, update the NVIDIA driver and run **Settings → Run diagnostics**. An unavailable port can be changed under Settings while the server is stopped. Use **Repair installation** to re-fetch missing engine files.
- If a load fails, check **Monitor → Engine log**. Stop the model, reduce context, disable vision or select a smaller compatible pack. Optional KV formats, vision and multiple GPUs depend on the exact model. For multiple GPUs enter comma-separated NVIDIA device numbers, primary first.
- See the [Basalt model guides](https://github.com/jesdga95/basalt/blob/v0.12.0/docs/models/index.md) and [platform documentation](https://github.com/jesdga95/basalt/blob/v0.12.0/docs/platforms.md).
