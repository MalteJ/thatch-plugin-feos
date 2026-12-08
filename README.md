<!--
SPDX-FileCopyrightText: Malte Janduda
SPDX-License-Identifier: Apache-2.0
-->

# The FeOS plugin for Thatch

What [Thatch](https://github.com/MalteJ/thatch) knows about FeOS, kept
out of Thatch's core. A plugin brings an application's meaning (Thatch's
ADR 0008); Thatch's core knows only Kubernetes' own kinds.

For now it is a manifest only, `thatch-plugin.json`, with no code. It is
active in a window whose cluster serves `sandbox.feos.neonephos.org` or
`sandbox.gardener.cloud`, and it contributes the timeline profile of a
Sandbox (ADR 0005):

- its phases, the ones that are quiet (Hibernated, Expired);
- the operations that lead to them (Pausing, Hibernating, …);
- its `ToolCall` events as calls;
- its tones, its icons, and its children (its pod).

The manifest is data: its regular expressions are strings, and nothing in
it runs.

## Trying it

Install it in Thatch with *Plugins → Install from file…* and this
directory's `thatch-plugin.json`. Or, with Thatch's dev server, name
this directory:

```sh
cd thatch
THATCH_DEV_PLUGINS=../thatch-plugin-feos npm run dev
```

The plugin comes to the marketplace later (Thatch's ADR 0010).

It grows into ADR 0008's FeOS plugin: the perspective (Tenants,
Sandboxes, Templates, Credentials, Nodes), the pages of sandboxes,
templates and tenants, and their guided actions.
