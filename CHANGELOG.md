# Elsewise changelog

## Unreleased

- **Build with Pi** shows you the brief in your language and translates it into English when you create the project. Pi still talks to you in your language, and your text stays in the folder as IDEA.original.md. Untick the box to hand it over as it is.
- Folders for chats: **+ Add new folder** in the sidebar, then drag chats in and out. Click a folder to open or close it, double-click it to rename it. Removing a folder keeps its chats.
- Delete a single question with its reply: point at the question and click the bin. This frees its context for the rest of the chat.
- The **Parameters** panel shows the values behind "auto" once the model is loaded: from the model file, or else the default of Basalt. Point at a row to see where its value comes from.
- A click into the conversation closes the overview. Buttons and selecting text leave it open.
- The reasoning menu lists the default level only once.
- Changed values in the **Parameters** panel use the same calm yellow as the context display below the chat.
- The chat keeps up with fast models. While a reply is written, only its last part is drawn again, so long code no longer slows the view down, and the view follows the end without shaking or stopping.
- Elsewise opens with a start page in front of the sea of dots. It shows new engines and models, with **Check now** if automatic update checks are off. A click on the logo leads back to it. The first setup is a plain form.
- The Config editor lists the parameters of the active engine version, read from Basalt itself. After an engine update, new parameters appear on their own, at first in the group **Unsorted (new)**.
- **Parameters** panel beside the chat: temperature, Top P, Top K, penalties, seed, stop texts and reply length, saved for each model. Open it with the slider icon below the message box. Changes apply from the next message.
- The same panel sets context, KV cache format and drafter for each model. It offers only the formats the model accepts and the drafters its file contains, and **Reload model** applies them. If the model does not load with them, Elsewise goes back to the previous values and names the reason.
- Basalt 0.12.0 is now the recommended engine. An engine you already installed stays selected. The Qwen3.6-35B-A3B pack left the download list, because Basalt 0.12.0 no longer runs it. Its successor is Qwen4-35B-A3B.
- The window opens in the size and place where you left it.
- The sea of dots fills the whole setup page, with the form floating in front of it.
- Write your own instructions for summaries: **Edit prompt** opens them as a text file, and **Write again** tries them out.
- Start a chat with one of several system prompts. Each .md file in the prompts folder is a choice. A chat keeps the prompt it started with.
- Tidier Agent page: end the agent right at its project in the sidebar.
- Stop API has a power icon, so it no longer looks like a window button.
- On the Config editor and Agent pages, the menu entry leads back to the chat. Its icon is orange then.
- Rename a chat: double-click it in the sidebar, or press F2. Enter saves, Esc cancels, and an empty name brings back the automatic one.
- Straighter look: small corners everywhere instead of round shapes.
- The chat shows your question as a heading above its answer, and clear lines separate the conversation from the controls.
- Each reply shows its measurements: speed, tokens, time to the first token, total time and how full the context is.
- Code in the chat is colored, and code blocks stand out from the text in the dark design too. Long chats stay smooth while the model writes.
- Code blocks name their language. Point at a block to copy only its code.
- Overview for long chats: drag up the purple line above the message box, or click it, to see all your questions. Click one to jump there. Beside each question you see about how many tokens it takes together with its reply. The question you are reading is marked, and the search finds words in questions and replies: Enter jumps to the next match.
- Free up context: tick questions in the overview and let the model summarize them. You can edit the summary first. The originals stay in the chat, folded, and you can undo it.
- New page **Agent**: Pi, a coding agent, runs in a terminal inside Elsewise. Choose a folder and work with Pi as usual. Your project folders are listed in the sidebar: click one to continue there. It keeps running while you are on another page. [Pi](https://pi.dev) must be installed. It uses the model loaded in Elsewise and asks before it runs a command or changes a file outside the folder. A command you allow can still reach the rest of your PC.
- **Build with Pi** in a chat turns the conversation into a project: the loaded model writes a brief, you check it, and Pi starts in a new folder with a plan.
- The Windows title bar is gone. Drag the window by the header, and the window buttons match the light or dark design.
- The setup page shows a sea of dots with a purple wave running through it. It stands still if Windows is set to show fewer animations.
- **What's new**: with update checks turned on, Elsewise looks for new Basalt engines and new models by jesdga at startup and shows them once. Open it any time under **Settings → Updates**.
- Elsewise trusts the certificates that Windows trusts. Checks and downloads now work with antivirus software that inspects encrypted connections, such as Kaspersky.
- While a model loads, a bar below the header shows the progress on every page.
- The logo in the sidebar has a heartbeat, and it spins while a model loads. It stays still if Windows is set to show fewer animations.
- The sidebar can be resized by dragging its right edge. Double-click the edge to reset it.
- On the config editor page the sidebar shows your model profiles instead of the chats, with room for long names. Drag them or press Alt+Up/Down to reorder.
- The config editor no longer brings its own header. Its buttons and messages are part of the header of Elsewise. An imported config counts as modified until you save it.
- Letters such as g and p are no longer cut off in the sidebar.
- New logo in the app, the tray and the Windows icon.
- Elsewise is purple now. Orange stays the color of Basalt and is one click away under Settings.
- Remaining mentions of Studio in the app, its dialogs and export files now say Elsewise. Settings files exported from Basalt Studio can still be imported.
- Installing another engine version reuses the cuBLAS files of an engine you already have. This saves the 400 MB download and the disk space. **Repair installation** still downloads everything again.

## 0.2.0

- Basalt Studio becomes Elsewise, with its own name, data folder and installer. Both apps can be installed side by side.
- The first start copies chats, settings and your own config from Basalt Studio.
- The interface uses the orange of Basalt instead of the green of Strata. Green is still one click away under Settings.
- Update checks look at this repository instead of the original project.
- Building the app no longer risks deleting models stored beside a development build.

## 0.1.0

- Config editor built into the app.

# Basalt Studio changelog

## 1.0.9

- The portable ZIP now keeps downloaded models in a `Basalt Models` folder beside **Basalt Studio.exe**. A folder you chose, or a default folder that already holds models, stays in use. The installed app is unchanged.
- Install Basalt 0.11.0, now the recommended engine. After updating Studio, your current engine stays selected until you switch in Settings.
- Choose **Settings → Check for engine updates** to find and install later Basalt releases without waiting for a new Studio version.
- New experimental setting, off by default: **Settings → Leave more free RAM for Mistral 5 Nano**. It may help with a Basalt engine problem where chats stop with a low RAM error after a few replies on PCs where the model does not fit in memory.
- Replies can use up to 16384 tokens by default, up from 2048, which reasoning models could spend before answering. If you still had 2048, it is raised once. Other values are kept.
- **Auto** context gives Mistral 5 Nano up to 64K. With Basalt 0.10.0 it was limited to 8K.
- Replies start faster in long chats with models that think before answering. Studio sends earlier reasoning back, so the model usually does not have to read its last reply again.
- Clearer messages when a chat is full or Windows runs low on memory.
- Automatic Studio update checks are now off by default. If you never changed this setting, they turn off after updating. Turn them on under **Settings → Studio updates**.

## 1.0.8

- Reuse verified matching model packs from the Hugging Face Hub cache without another download.
- Recognize stable updates after running a test release.

## 1.0.7

- Check RAM and per-GPU VRAM estimates, inspect compatibility and save settings for each local model.
- Queue and reorder downloads, unload idle models automatically and switch between two pinned engine versions.
- Measure local generation speed in Monitor and open the Claude Code guide from Settings.
- Export chats as Markdown, transfer shared preferences as JSON and customize accent colors.
- Enable the Windows tray icon, minimize to tray and startup at sign-in. Studio can notify you of newer published releases.

## 1.0.6

- Windows packages include the Basalt Studio MIT license alongside the original third-party notices.
- The bundled guide links to the current repository, setup instructions and troubleshooting resources.
- The project now includes a screenshot gallery, a Claude Code guide, security guidance and automated Windows packaging.

The inference engine remains Basalt 0.10.0. No changes to model formats, settings or API behavior.

## 1.0.5

### Adjustable RAM guard

Hover over **RAM guard** or focus the field to see how the threshold works. Open **Models → Library → RAM guard** and enter the system RAM to keep free in MiB. The default is **2048**. Choose **Refresh API** after active requests finish, or start the API as usual. The value is saved and applies to all served models.

For example, with 1506 MiB free, a 1024 MiB guard would be below the available memory. Lowering the threshold leaves less headroom for Windows and may cause slowdowns. **0 disables protection** and can cause the computer to freeze under memory pressure. Use **Reset to 2048 MiB** to restore the default.

This controls Basalt’s `ram-reserve-mib` setting for system memory. GPU memory (VRAM) is separate. Refresh briefly restarts the server on the same port with the same key.

## 1.0.4

On the **Models** page, change **Context**, **KV cache** or **Vision** while the API is running, then click **Refresh API** next to Vision. **Undo changes** returns the controls to their running values. When the API is off, use Load or Start API as usual.

Basalt reads these options at startup. Studio restarts the server for you on the same port, with the same API key, model IDs and chat selection. If a model was loaded, Studio starts loading it again. An idle server remains on demand. Context and KV apply across the served models. Vision stays assigned to the original primary pack, even if an external client has switched models.

Finish active requests before refreshing. Clients may need to retry during the restart, and in-memory engine caches are cleared. Saved chats and model files remain in place. If Basalt exits during startup with the new options, Studio tries the previous settings. Check Monitor for any model-specific errors.

## 1.0.3

- **Start the API without loading a model.** In Models, check API beside one or more local packs and choose **Start API**. Monitor shows the URL, key and IDs as soon as the server is available. You can also start the API from Monitor after choosing packs. Basalt checks the files at startup and loads weights on the first inference request. Auto context still runs the GPU memory planner. When Vision is enabled, it applies to the first checked model in library order.
- **See what is loaded.** Monitor, the sidebar and the library follow the live Basalt server, including switches triggered by external clients. On demand means the pack is registered and currently unloaded. The first request or a switch can take time.
- **Keep chat independent.** For example, when Studio chat uses A and an Anthropic client requests B, Studio shows B loaded and A on demand. The next Studio message still goes to A unless you select B in the chat dropdown. Selecting a model for chat does not load it.
- **Free GPU memory.** In Monitor choose Unload beside the loaded model to keep serving requests. Stop API shuts down the whole server. Wait for active requests to finish before unloading.
- Very fast streamed replies now keep their complete text even when the last tokens reach the interface late.

## 1.0.2

Close Studio and run the installer to upgrade. Existing chat and model files stay in place. Stop the local server to change the set of models, port, authentication or API defaults.

- **Models → Context → Auto** runs Basalt's GPU memory planner for each selected pack and KV format. It rounds down to a power of two that fits on GPU, up to 1M tokens. If experts must be offloaded it caps the planned size at 32K. If the planner is unavailable Studio uses 8K and records this in Monitor. A plan estimates what can fit at launch. Other GPU activity can change the result. New profiles start on Auto. Existing profiles keep their context selection.
- **Models → API** lets you check additional packs, or choose Select all. Click Load on the model you want in Studio chat. Monitor lists the IDs and current load states. The server lists multiple models and switches weights on demand on the same GPU. Allow time for loading when switching. The models share your GPU and KV settings. When using Load, Vision applies to that model. For multiple GPU IDs Studio uses Basalt's peer mode.
- **Settings → Local server → API key** offers a fresh session key (default), a generated reusable key with copy and replace actions, or no key. The saved key is protected by Windows for your user account. Studio passes keys through a temporary file during startup. No-key mode still listens only on 127.0.0.1. Anyone running software on the PC could use the server and model controls in this mode.
- **Settings → API defaults** controls thinking level, thinking token budget, answer reserve, temperature, Top P, Top K, Min P, repetition penalty and seed. Basalt applies these when a request omits them. Each model determines its supported reasoning levels. Studio chat can override temperature and effort separately.
- Copy buttons in chat and Monitor now use the native desktop clipboard. Message copying preserves the original Markdown.

## 1.0.1

- Close Studio and run the new installer to update. The engine, chat history and preferences use the same locations as 1.0.0.
- Chat shows live engine speed in tokens per second. Completed replies show Basalt’s reported decode speed. When only token counts are available, “overall” includes the time spent processing the prompt.
- Choose **Models → Change folder**. Studio rescans the folder and subfolders at startup and when you switch folders. Use the refresh button after adding files outside Studio. External imports stay listed as Imported. When upgrading, old entries outside the last selected folder count as imports. Removing an entry hides it until you import it again.
- Choose **Download models** to browse the catalog or paste a public Hugging Face model link and select **Find packs**. You can also enter an owner/repository name. Link downloads support single-file .basalt packs at the repository root with a published SHA-256 checksum. Confirm the size and destination to start. Downloaded packs appear in the library automatically.
