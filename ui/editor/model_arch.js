// model_arch.js: KV-cache architecture of the models Basalt supports.
// HAND-MAINTAINED (basalt_check.py does not generate or touch this file; the numbers are not in any --help).
// Used by the VRAM estimate in basalt_config_editor.html (dropdown next to the hardware fields).
// Optional: if this file is missing, the editor still works with the "Custom" values only.
//
//   id       unique key, remembered in the browser (localStorage); do not rename later
//   name     text in the dropdown
//   match    lowercase snippets: if one appears in the profile's model path or alias, the entry is preselected
//   layers   layers whose KV cache grows with the FULL context (full / global attention only);
//            linear-attention layers (Gated DeltaNet etc.) have a constant state and are not counted
//   heads    KV heads
//   dim      head dimension
//   fixed    optional: extra bytes per token that do NOT depend on --kv (e.g. the QSA indexer keys of Qwen4)
//   perTok   optional: bytes per token for each --kv value, taken straight from the Basalt docs. Replaces
//            layers / heads / dim for models whose cache the simple formula cannot describe (HCA, MLA ...)
//   kv       optional: the --kv values the model accepts (slider order: big cache -> small cache);
//            without it the slider offers the default list
//   kvDef    optional: --kv default of the model when the config sets none (default "fp16")
//   w        optional: memory tiers of one pack in GiB, from a Basalt start log (adds the experts / RAM display):
//              dense    always in VRAM: attention, dense layers, shared experts, vision, drafter
//              experts  all routed experts together
//              ngram    n-gram / PLE table: stays on the SSD, or in RAM with ple-io ram
//              ramBase  other pinned RAM (checkpoint pool etc.)
//              headroom VRAM Basalt leaves free; calibrated so the editor matches the log (16 GB card, 131,072 ctx)
//   approx   true = the numbers are only a rough guide for this model
//   note     shown below the hardware fields
//
// Per token: layers x heads x dim x 2 (K+V) x bytes per value (+ fixed), or perTok[kv] when given.
// Sources: Basalt docs (docs/models/*.md, docs/precision/*.md) as of Dec 2026, model cards, your own table.
window.BASALT_ARCH=[
  {id:"qwen4-35b-a3b",name:"Qwen4-35B-A3B",match:["qwen4-35b"],layers:10,heads:2,dim:256,fixed:1280,
   w:{dense:2.3,experts:16.9,ngram:10.7,ramBase:1.1,headroom:1.2}, // Qwen4-35B-A3B-NVFP4.basalt, log of 14.12.2026
   kv:["fp16","int8","k8v5","k8v4","nvfp4"],
   note:"Hybrid: only the 10 sparse-attention (QSA) layers of 40 cache the full context, the 30 Gated DeltaNet layers keep a constant state. On top comes the QSA indexer: 1,280 B per token (10 layers x 128 x 1 byte) for every --kv, worked out from the 11.8 KB (int8) and 7.0 KB (nvfp4) per token in the Basalt docs. k8v4 / k8v5 are accepted but not measured on this model. Pools measured in Basalt issues are about 5-10 % larger (drafter cache, padding)."},
  {id:"qwen38-flash-next",name:"Qwen3.8-Flash-Next",match:["flash-next","qwen3.8-fn"],layers:12,heads:2,dim:256,
   kv:["fp16","int8","k8v5","k8v4","q4_0","nvfp4"],
   note:"Hybrid: 12 QSA layers of 48 (36 Gated DeltaNet). Layer count from the Basalt docs, heads and dim from your table. A QSA indexer cache is probably kept on top (as on Qwen4), it is not counted here."},
  {id:"qwen38-27b",name:"Qwen3.8-27B",match:["qwen3.8-27b","qwen38-27b"],layers:16,heads:4,dim:256,
   kv:["fp16","int8","k8v5","nvfp4"],
   note:"Hybrid, dense: 16 gated-attention layers of 64 (48 Gated DeltaNet). Layer count from the Basalt docs, heads and dim from your table."},
  {id:"qwen36-35b-a3b",name:"Qwen3.6-35B-A3B",match:["qwen3.6-35b","qwen36"],layers:10,heads:2,dim:256,
   kv:["fp16","int8","k8v5","nvfp4"],
   note:"Hybrid attention, 10 attention layers (the Basalt docs give int8 as 10.3 KiB per position over these 10 layers, which matches 2 heads x 256). k8v5 is experimental."},
  {id:"ernie-5.5-flash",name:"ERNIE-5.5-Flash",match:["ernie"],perTok:{fp16:8744,fp8:4630},kv:["fp16","fp8"],kvDef:"fp8",
   note:"Hybrid: 37 HCA layers (one compressed entry per 128 tokens) plus 6 MLA-DSA layers. Bytes per token from the Basalt docs: fp8 (default) about 4.5 KB, i.e. 1.13 GiB at 262,144 tokens; fp16 8,744 B (296 B HCA + 8,448 B MLA-DSA). Layers / heads / dim do not apply here, choose Custom to type your own."},
  {id:"inkling-2-mini",name:"Inkling-2-Mini",match:["inkling"],layers:3,heads:8,dim:128,kv:["fp16","int8","fp8","nvfp4"],approx:true,
   note:"Only the 3 global layers are counted. The 21 local (sliding-window) layers also cache a window of tokens, so the real value is somewhat higher."},
  {id:"glm-5.3-flash",name:"GLM-5.3-Flash",match:["glm-5.3","glm-5-3"],layers:11,heads:64,dim:256,approx:true,
   note:"Only the 11 full-attention layers are counted (34 linear layers are not). Please double-check the KV-heads value."},
  {id:"hy4-flash",name:"Hy4-flash",match:["hy4"],layers:12,heads:1,dim:256,approx:true,
   note:"MLA: the cache holds a compressed latent vector per token, not heads x dim x 2. Heads = 1 and dim = 256 are placeholders until the real value is known (the Basalt docs have a section on its attention caches); the 30 SWA layers are not counted."},
  {id:"deepseek-v4.1-flash",name:"DeepSeek-V4.1-Flash",match:["deepseek"],layers:40,heads:1,dim:512,kv:["fp16","fp8"],kvDef:"fp8",approx:true,
   note:"Basalt stores an FP8 window plus FP4 compressed rows here, so the simple formula gives a clearly too high value. Better once the bytes per token are taken from the Basalt docs (perTok)."},
  // Gemma 4 depends on the variant: add one entry per variant once layers / heads / dim are known, e.g.
  // {id:"gemma4-xx",name:"Gemma 4 (xx)",match:["gemma-4","gemma4"],layers:0,heads:4,dim:256,approx:true,note:"..."},
];
