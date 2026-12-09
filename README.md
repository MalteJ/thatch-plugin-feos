<!--
SPDX-FileCopyrightText: Malte Janduda
SPDX-License-Identifier: Apache-2.0
-->

# The FeOS plugin for Thatch

What [Thatch](https://github.com/thatch2000/thatch) knows about FeOS, kept
out of Thatch's core (Thatch's ADR 0008): FeOS's sandboxes as FeOS
means them. It is active in a window whose cluster serves
`sandbox.feos.neonephos.org` (or the old `sandbox.gardener.cloud`).

## What it brings

- **The FeOS perspective** (Thatch's ADR 0011): a view of its own,
  chosen with the switcher top left, where Thatch's name is (or
  Ctrl/Cmd-2). Its sidebar: Overview, Sandboxes, Templates, Agents,
  Credentials, HTTP credentials, Nodes; and the two flows below.
- **The tenant is the namespace.** FeOS has no tenant object: in the
  FeOS perspective the namespace picker is labelled *Tenant* and offers
  the namespaces with sandboxes or with `sandbox-*` role bindings first,
  the others behind *Show all*.
- **Overview**, in a namespace: that tenant's sandboxes by phase (as
  numbers and a bar), what needs attention (Failed, Lost, waiting with
  NoCapacity, PullSecretUnavailable, … , Pending), its agents and their
  roles, its sandboxes by last call, and the sandboxes' recent events.
  Across all namespaces: sandboxes by phase, per namespace (choose one
  to see it) and per node, each node's awake sandboxes against its CPU
  cores, what needs attention and recent activity.
- **Agents**: the namespace's service accounts with `sandbox-*` roles,
  and which.
- **Sandboxes**: a list with their phase, what they do next when idle
  ("pauses in 12s", counted down), template, node, image and age; status
  in words; and a page with the phase, the idle timers (the plugin's
  view: when it pauses, hibernates, expires, with the share of the idle
  time gone by), its life on a timeline, its parameters, its template,
  node, namespace and HTTP credentials as links, its events and conditions.
- **Templates**: their parameters, the sandboxes made from them, and
  *Create a sandbox* first.
- **Namespaces** (in Thatch's Kubernetes view too): a namespace's page
  has its sandboxes, templates, agents (service accounts) and role
  bindings, and *Set up for sandboxes*.
- **Credentials**: the namespace's Secrets, their names, types and number
  of keys, never their values (the plugin may only list them as
  metadata); and the HTTP credentials.
- **Nodes**: FeOS's SandboxNodes, ready or not, with their CPU cores,
  FeOS version, last report and the sandboxes on each.
- **A glossary**: *pauses*, *hibernates*, *door*, *idle times*, …
  explained where they are used.

### Flows

A flow is a process across several objects, on a page of its own with
its steps on the left. It is kept in the window's storage for the
context, so that it goes on after a reload; every change in it is one
of the actions below, with its dry run, diff and Apply.

| Flow | Steps | At the end |
|------|-------|------------|
| Set up a namespace for sandboxes | a namespace (or a new one, then made and labelled `sandbox.feos.neonephos.org/tenant`) → an agent (a service account, or a new one) → its roles: `sandbox-editor`, `sandbox-user` (and, if you choose, `sandbox-reader`, `sandbox-credential-user`) as `<role>-sa-<agent>`, and FeOS's Secret reader (below) | links to both, and a kubeconfig for the agent, made from a TokenRequest (1 hour to 90 days), shown once and not kept |
| Run a sandbox from a template | a template → *Create a sandbox* with its parameters, followed until it runs → its idle times in words | a link to the sandbox, and `kubectl … -w` |

### Actions

Each goes the way Thatch has every change go (its ADR 0007): what it
does, in words; the checks (may you, and is the object as needed); a
dry run on the server and its diff; the change only when you apply it,
with the resourceVersion read, so that a change made meanwhile is a
conflict; and then following the object until it is where the action
takes it.

| Action | On | What it does |
|--------|----|--------------|
| Create a sandbox | Sandboxes, Templates, a template's page | a template (or none), then its parameters as a form: each field shows the template's value and takes it when left empty |
| Pause now | a running sandbox | notes its idle times, sets its `pauseAfter` to `1s`, follows it until it is Paused, and puts its own `pauseAfter` back |
| Hibernate now | a running or paused sandbox | the same with `hibernateAfter`, until it is Hibernated |
| Restore | a sandbox whose idle times were left short | puts back the noted idle times (the sandbox's page offers it) |
| Idle times… | a sandbox | changes its `pauseAfter`, `hibernateAfter`, `expireAfter` in place |
| Delete | a sandbox | deletes it, and follows it until its leader has let it go |
| Set up for sandboxes | a namespace | an agent (a service account) with `sandbox-editor` and `sandbox-user`, and the RoleBinding that lets FeOS's control plane read its Secrets (on by default, as in feos-admin: see below) |
| Give an agent access | a namespace | RoleBindings of the `sandbox-*` roles you choose for one of its service accounts |

### How FeOS pauses, hibernates and wakes

FeOS has no request to pause, hibernate or wake a sandbox. Its leader
pauses a running sandbox after `pauseAfter` without a call, hibernates
it after `hibernateAfter`, and expires it after `expireAfter`, counted
from its last call (`internal/sandbox/reconciler.go`); the idle times
change in place. *Pause now* and *Hibernate now* use that: they shorten
the idle time, wait, and put it back. A call that runs meanwhile holds
the sandbox, as it should.

So that nothing is left short:

- Before it shortens them, the action notes the sandbox's `spec.idle` as
  it is, as JSON, in the annotation
  `thatch-plugin-feos.maltej.github.io/idle-before`, in the same patch,
  made with the resourceVersion read.
- It puts the idle time back from that note, and removes the note, in
  its `finally` (Thatch's manifest): when it is done, and also when it is
  stopped, times out, fails or its dialog is closed. That change is
  tried again on a conflict, read anew.
- Should Thatch go away before (its window closed, the machine asleep),
  the sandbox's page says *Idle times were shortened by Thatch and not
  restored*, with **Restore**, which puts all three back as noted, with
  a dry run, its diff and your Apply. Neither action is offered while
  the note is there.

**Not yet:** FeOS itself should take requests to pause, hibernate and
wake (for example an annotation `sandbox.feos.neonephos.org/request`),
so that Thatch does not have to shorten idle times. That belongs in
gardener-feos.

### FeOS's Secret reader

FeOS's control plane reads a namespace's Secrets only where the
namespace lets it, with a RoleBinding of the ClusterRole
`feos-sandboxes-secret-reader` to `feos-system:feos-controller-manager`
(gardener-feos `deploy/feos-system/roles.yaml`, ADR 0007). It reads them
for a sandbox's image pull secrets and its HTTP credentials' Secrets
(`internal/sandbox/pull.go`, `credentials.go`): without the binding,
such a sandbox waits with *PullSecretUnavailable*, or its credential
fails. A sandbox that uses neither runs without it. feos-admin makes the
binding with a namespace by default (a checkbox, on); *Set up a
namespace for sandboxes* and *Set up for sandboxes* do the same, says so in plain words, and lets you leave it out.

A sandbox **wakes** only by a call through its door: a command, a file,
a port, MCP; the door has no call that only wakes. The plugin has no
*Wake* action, because waking needs the door (below), and the door is
not the Kubernetes API that Thatch's plugins reach.

## A skill for Claude

The package brings a skill for Claude (Thatch 0.4, its ADR 0008 and
0012), `skills/feos/SKILL.md` with `reference/sandbox.md`: what
sandboxes, templates, nodes and agents are, that the namespace is the
tenant, the phases and idle times, how pausing and hibernating work
(shortening an idle time, noted in the `idle-before` annotation and
restored), how to diagnose a sandbox from its conditions, events, node
and timeline, short playbooks that name the plugin's actions, the rules
(never read Secret values, no change without a proposal, idle times are
restored), and the same tasks with kubectl. FeOS is not general
knowledge, so Claude needs it; the actions and flows reach Claude as
tools anyway.

It is text only, and `npm run build` refuses it otherwise: `.md`,
`.json`, `.yaml`, nothing executable, a frontmatter with `name` and
`description`, at most 256 KB, as Thatch checks it at install. Thatch
0.3 ignores it.

## The door: not yet

The door (gardener-feos ADR 0013; `internal/door`) is FeOS's entrance
for calls into a sandbox. A console and a file browser in Thatch would
go through it. They need more than v1 of Thatch's plugin API gives:

- **Reaching the door.** It is a Service in `feos-system`, behind the
  API server: Thatch would port-forward to it, which a plugin declares
  as a `portForward` permission (namespace `feos-system`, selector of
  the controller's pods, port 8443, `door`) that Thatch's backend opens and relays.
- **Being admitted.** The door admits a caller by a service account
  token for the audience `sandbox.gardener.cloud`, which it reviews
  (TokenReview), and then asks the API server whether the caller may
  use the sandbox's `exec` or `files` subresource (`sandbox-user`): a
  `serviceAccountTokens` permission (that audience, at most 10 minutes)
  for which Thatch's backend makes a TokenRequest for a service account
  the person names, so that RBAC still decides.
- **The calls.** The door's REST API, at
  `/v1/namespaces/<ns>/sandboxes/<name>/…`: `exec` (a command and its
  output), `files/<path>` (read, write, edit), `dirs/<path>`, `search`,
  `processes` (start, list, logs, stop), `ports/<port>`. Any of them
  wakes the sandbox first. The plugin's view would draw a console and a
  file browser from those, in its frame; the frame's requests go to the
  window, which holds them to the two permissions and relays them
  through the forwarded port.

Thatch's manifest schema has both permission kinds already; the relay
and the backend's forwarding are what is missing. Until then the
sandbox's page shows the door's address (`status.endpoints.cluster`).

## Building and releasing

```sh
npm test         # the plugin's logic, its forms, the package
npm run build    # dist/maltej.feos-<version>.thatch
```

A `.thatch` package is a zip with `thatch-plugin.json` at its root and
the code its `main` names (`src/`). It is the same bytes wherever it is
built: its entries are stored (deflate's output depends on the zlib of
the Node that runs it), with a fixed time and mode, in code point order.
So the SHA-256 that `npm run build` prints here is the one the release
workflow prints, and the one the marketplace's entry pins. Install it in Thatch with
*Settings → Plugins → Install from file…*: Thatch shows what it asks to
do, in words, and runs its code only once you grant that.

Pushing a tag `v<version>` (the manifest's version) builds the package
and attaches it to the tag's GitHub release with its SHA-256
(`.github/workflows/release.yml`), for the marketplace's index (Thatch's
ADR 0010): `plugins/maltej.feos.json` in
[thatch2000/thatch-plugins](https://github.com/thatch2000/thatch-plugins) names
the release asset's URL and that SHA-256.

It needs Thatch 0.3.0 or later (`engines.thatch`), the first with
perspectives and flows. Thatch 0.2 keeps 0.2.0 of this plugin.

With Thatch's dev server, name this directory instead:

```sh
cd thatch
THATCH_DEV_PLUGINS=../thatch-plugin-feos npm run dev   # then open /?grant
                                                       # (and &version=0.3.0 while Thatch is 0.2)
```

## What it looks like

Screenshots are not kept in this repository; this is what they show.

- **The switcher open**, top left: *Kubernetes* (Ctrl/Cmd-1) and *FeOS*
  (Ctrl/Cmd-2), each with an icon and a line on what it is.
- **The FeOS overview for all tenants**: four numbers (sandboxes,
  running, asleep, nodes ready), a bar of the sandboxes by phase in
  their colours (running green, pending blue, paused and hibernated
  violet, failed and lost red) with a tile per phase, bars of the
  sandboxes per namespace and per node, each node's awake sandboxes
  against its cores, *Needs attention* and *Recent activity*.
- **The overview of one tenant**: the picker says *Tenant e2e6*; below,
  its sandboxes, agents and roles, and its events.
- **A flow**: its steps on the left, done ones ticked; on the right the
  step it is on: a list to choose a namespace or a new one, a form, or
  an action's dry run with its diff and Apply; at the end, the result
  and the kubeconfig.

## Its code

`src/main.js` runs in a sandboxed frame of Thatch's, with no network: it
reaches the cluster only through Thatch, as far as the permissions you
granted allow. It gives the Idle column's values (`src/idle.js`), the
idle timers' view, and the forms of *Create a sandbox* and *Idle times…*
(`src/forms.js`). Everything else is the manifest's data, drawn by
Thatch.
