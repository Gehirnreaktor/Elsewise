# Elsewise

![Windows x64](https://img.shields.io/badge/Windows-x64-2266aa) ![NVIDIA Blackwell](https://img.shields.io/badge/NVIDIA-Blackwell-527700) ![Basalt 0.12.0](https://img.shields.io/badge/Basalt-0.12.0-006857) [![MIT](https://img.shields.io/badge/license-MIT-7C42CB)](LICENSE)

**Elsewise** is a Windows desktop app for running large language models on your own PC. It downloads models, runs them with the [Basalt](https://github.com/jesdga95/basalt) engine, and gives you a chat, an editor for the engine config and a coding agent in one window.

Elsewise is a personal fork of **[Basalt Studio](https://github.com/ProteusFR/Basalt-Studio)** by ProteusFR, which laid the foundation. If you want a ready-made installer, get the original.

[What is different](#what-is-different) · [Build it](#build-and-verification) · [Manual](docs/guide.md) · [Changelog](CHANGELOG.md)

![The setup page of Elsewise with the detected graphics card in front of a wireframe sea and a purple wave](docs/screenshots/setup.jpg)

## Why Elsewise exists

I wanted to understand AI by working with it, not just by using it. For that I was looking for a tinker machine: something I can open up, change and learn from. I didn't find one, so I am building it, with AI doing much of the building. The idea is a bootstrap: step by step, Elsewise should help build itself.

## What is different

Everything in this section was added in Elsewise.

### Config editor

Edit your own Basalt config without touching JSON by hand.

- Keep several model profiles and reorder them in the sidebar.
- See an estimate of VRAM and RAM while you move the sliders for context and KV cache.
- Search the engine parameters, each with a short explanation.
- **Check** asks the engine itself whether the config is valid. **Save/start** runs exactly this config.

![Config editor with model profiles, the VRAM estimate and the parameter list](docs/screenshots/config-editor.jpg)

### A coding agent inside the app

- **Agent** runs [Pi](https://pi.dev) in a terminal inside Elsewise and connects it to the model you have loaded. Pi must be installed separately.
- **Build with Pi** turns a chat into a project: the model writes a brief, you check it, and Pi starts with a plan in a new folder.
- Pi asks before it runs a command or changes a file outside the project folder. A command you allow can still reach the rest of your PC.

![Pi shows a plan for a project in the Agent page](docs/screenshots/agent.jpg)

### A chat for long conversations

- Code is colored, and each block can be copied on its own.
- Pull up an overview of all your questions and jump to any of them.
- Each reply shows its measurements: speed, tokens, time to the first token, total time and how full the context is.

![A chat with colored Python code. Below it, the overview lists all five questions with their token counts](docs/screenshots/chat.jpg)

### Look and details

- Form follows function: straight lines, clear areas, and color only where it means something.
- The **start page** shows new Basalt engines and models. It checks when you ask, or at every start if you turn on update checks.
- Installing another engine version reuses the cuBLAS files you already have, which saves a 400 MB download.
- Downloads work with antivirus software that inspects encrypted connections, such as Kaspersky.

## Built on Basalt Studio

These parts come from the original and work the same way: the model library and downloads, the memory plan before loading, engine setup and switching, the monitor and benchmark, and the local server with OpenAI- and Anthropic-compatible APIs.

| Models | Engine and server |
| --- | --- |
| [![Library with context and RAM controls](docs/screenshots/library.jpg)](docs/screenshots/library.jpg) | [![Monitor with a benchmark, the local API and system readings](docs/screenshots/monitor.jpg)](docs/screenshots/monitor.jpg) |
| [![Catalog of models to download](docs/screenshots/download.jpg)](docs/screenshots/download.jpg) | [![Settings with the engine version and diagnostics](docs/screenshots/settings.jpg)](docs/screenshots/settings.jpg) |

Click a picture to enlarge it.

## What you need

| Requirement | What you need |
| --- | --- |
| Windows | Windows 10 version 1903 or later, or Windows 11, x64 |
| GPU | NVIDIA Blackwell with compute capability 12.0, such as a desktop RTX 50 series |
| Driver | NVIDIA branch 580 or newer |
| Disk space | 2 GiB for engine setup, plus at least 13.4 GiB for the smallest catalog model |

RTX 30 and 40 series, AMD, Intel and CPU-only systems cannot run this engine. Check the model card for RAM and VRAM requirements.

Elsewise is developed on an RTX 5060 Ti with 16 GB. Basalt Studio was tested on an RTX 5090.

## Build and verification

There are no ready-made downloads yet, so you build the app yourself. On Windows you need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24.12 or newer.

```sh
git clone https://github.com/Gehirnreaktor/Elsewise
cd Elsewise
npm ci
npm run dev
```

`npm run dev` builds the app and starts it. In Elsewise, choose **Install engine**, download a model and load it. The [manual](docs/guide.md) explains each step.

| Command | What it does |
| --- | --- |
| `npm run dev` | Build the app and start it |
| `npm run app` | Build the app without starting it |
| `npm start` | Start the last build |
| `npm test` | Run the tests |
| `npm run test:all` | Run all tests, including the slow ones for the sea of dots |
| `npm run package` | Build the installer into `release/` |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the interface tests and optional checks with a real engine.

## Your data

Models, chats and settings stay on your PC, and the local server only listens on 127.0.0.1. Elsewise needs the internet to install the engine, download models and check for updates. The agent can go online if you let it. [More about local data](docs/guide.md#local-data-and-the-server)

## Contributors

- **[Gehirnreaktor](https://github.com/Gehirnreaktor)** directs Elsewise and tests it on Windows. The code is written with Claude (Anthropic).
- **[ProteusFR](https://github.com/ProteusFR)** directed the original [Basalt Studio](https://github.com/ProteusFR/Basalt-Studio) and tested it on Windows. OpenAI Codex helped implement it.

## Credits and licenses

Elsewise is licensed under the [MIT License](LICENSE), like Basalt Studio. Third-party components retain their own licenses.

- [Basalt Studio](https://github.com/ProteusFR/Basalt-Studio) by ProteusFR and contributors is the basis of this fork. [MIT license](LICENSE)
- [Strata](https://github.com/Niko1221/Strata) by Niko1221 and contributors provides the original interface components. [MIT license](licenses/Strata.txt)
- [Basalt](https://github.com/jesdga95/basalt) by Jesús Gulfo provides the inference engine. [MIT license](licenses/Basalt.txt)
- [Pi](https://pi.dev) is a separate program and not part of Elsewise.

This independent project is not affiliated with the teams behind Basalt, Strata, Basalt Studio or Pi.

See the [version and attribution notices](licenses/NOTICE.txt) and [dependency licenses](licenses/Dependencies.txt). Each model has its own terms.
