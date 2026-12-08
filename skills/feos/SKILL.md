---
name: feos
description: Operate FeOS sandboxes (sandbox.feos.neonephos.org) through Thatch - what sandboxes, templates, nodes and agents are, their phases and idle times, how to pause, hibernate or restore one, how to diagnose one that does not run, and how to set up a namespace (a tenant) for sandboxes. Use it whenever a cluster serves sandbox.feos.neonephos.org or sandbox.gardener.cloud.
---

# FeOS sandboxes

FeOS runs **sandboxes**: microVMs with one container each, on nodes of
the cluster, that an agent calls through FeOS's **door** (commands,
files, ports, MCP). They idle cheaply: a sandbox without calls pauses,
then hibernates into an object store, then expires. All of it is
Kubernetes objects of the API group `sandbox.feos.neonephos.org` (older
clusters: `sandbox.gardener.cloud`, the same kinds).

## The objects

| Kind | Namespaced | What it is |
|------|-----------|------------|
| `Sandbox` | yes | one microVM: `spec.template` (optional), `spec.image`, `spec.command`, `spec.env`, `spec.resources` (cpu, memory, disk), `spec.idle` (pauseAfter, hibernateAfter, expireAfter), `spec.imagePullSecrets`, `spec.credentials` (HTTP credentials it may use) |
| `SandboxTemplate` | yes | what sandboxes of one purpose share; a sandbox's own fields win over its template's |
| `SandboxNode` | no | a node that runs sandboxes: `status.ready`, `status.cpuCores`, `status.feosVersion`, `status.lastReport` |
| `HTTPCredential` | yes | a credential the door injects into a sandbox's outgoing HTTP calls to one host, from a Secret; the sandbox never sees the Secret |

- **The tenant is the namespace.** FeOS has no tenant object. A tenant's
  sandboxes, templates, credentials and agents are in its namespace,
  labelled `sandbox.feos.neonephos.org/tenant`.
- **An agent** is a service account of the namespace with RoleBindings of
  FeOS's ClusterRoles: `sandbox-editor` (make and delete sandboxes and
  templates), `sandbox-user` (work in sandboxes through the door),
  `sandbox-reader` (read sandboxes and their files),
  `sandbox-credential-user` (name HTTP credentials in a sandbox). The
  bindings are named `<role>-sa-<agent>`.
- **FeOS's Secret reader:** FeOS's control plane reads a namespace's
  Secrets (pull secrets, HTTP credentials' Secrets) only with a
  RoleBinding (the plugin names it `feos-sandboxes-secrets`) of the ClusterRole
  `feos-sandboxes-secret-reader` to
  `feos-system:feos-controller-manager` in that namespace. Without it, a
  sandbox that needs one waits with `PullSecretUnavailable`.

What FeOS resolved is in `status.resolved` (image, resources, idle,
imagePullSecrets, credentials, workdir); read that, not `spec`, to know
what a sandbox runs with. `status.node` is its node, `status.endpoints.cluster`
the door's address for it.

## Phases

`status.phase`, set by FeOS's **leader** (the control plane replica that
runs the idle policy and places sandboxes):

| Phase | Means |
|-------|-------|
| (none) | the leader has not seen it yet |
| `Pending` | being placed on a node, its image pulled, its pod started |
| `Running` | answers calls at once |
| `Paused` | suspended on its node, its memory given back; the next call resumes it in well under a second |
| `Hibernated` | written to the object store as a checkpoint, off its node; the next call restores it on a node with room |
| `Expired` | idle longer than `expireAfter`: its pod and checkpoint are gone; it cannot come back |
| `Lost` | its node lost its pod; it can only come back from a checkpoint, if one is left |
| `Failed` | does not run again by itself; see its `Ready` condition and events |

## Idle times

`spec.idle.pauseAfter`, `hibernateAfter`, `expireAfter` (Go durations:
`30s`, `10m`, `1h30m`) count from the end of the last call
(`status.lastActiveTime`). A running sandbox pauses after `pauseAfter`,
hibernates after `hibernateAfter`, and a hibernated one expires at
`status.expiresAt`. A call that runs holds all of them. They change in
place: the leader uses new values at once. Unset fields come from the
template, else FeOS's defaults (see `status.resolved.idle`).

**There is no request to pause, hibernate or wake.** FeOS only follows
the idle times. So pausing "now" means shortening `pauseAfter` to `1s`,
waiting for `Paused`, and putting it back. The FeOS plugin's actions do
exactly that, safely: before shortening, they note `spec.idle` as JSON
in the annotation `thatch-plugin-feos.maltej.github.io/idle-before`, in
the same patch, and they restore the idle times from it and remove the
note however the action ends. A sandbox that still has that annotation
had its idle times left short: restore them (`action_maltej_feos_restore-idle`).

**Waking:** only a call through the door wakes a paused or hibernated
sandbox. There is no Kubernetes call that wakes one.

## Working through Thatch

Thatch gives you read tools for the cluster of its window, the plugin's
actions and flows as tools, and `propose_change` for any other change.
The person sees every change as a dry run with its diff and applies it
in Thatch's window; nothing changes before that.

Prefer the plugin's actions to hand-written patches. They carry the
checks and the restore logic. Each action is a tool
`action_maltej_feos_<id>`, each flow a tool `flow_maltej_feos_<id>`:

| Tool | On | Use it to |
|------|----|-----------|
| `action_maltej_feos_pause` | a Running sandbox | pause it now (shortens `pauseAfter`, follows it to Paused, restores) |
| `action_maltej_feos_hibernate` | a Running or Paused sandbox | hibernate it now (the same with `hibernateAfter`) |
| `action_maltej_feos_restore-idle` | a sandbox with the `idle-before` annotation | put its noted idle times back |
| `action_maltej_feos_idle-times` | a sandbox | change pauseAfter, hibernateAfter, expireAfter for good |
| `action_maltej_feos_create-sandbox` | a namespace or a template | make a sandbox, from a template or not |
| `action_maltej_feos_delete` | a sandbox | delete it and follow it until it is gone |
| `action_maltej_feos_setup-namespace` | an existing namespace | an agent with `sandbox-editor` and `sandbox-user`, and FeOS's Secret reader |
| `action_maltej_feos_agent-access` | a namespace | bind chosen `sandbox-*` roles to one of its service accounts |
| `action_maltej_feos_create-namespace`, `action_maltej_feos_grant-agent` | | the steps of the flow below; use the flow |
| `flow_maltej_feos_setup-namespace` | | a namespace (or a new one), an agent, its roles, then a kubeconfig for the agent |
| `flow_maltej_feos_run-sandbox` | | a template, its parameters, follow it until it runs |

`setup-namespace` is both an action and a flow: the action sets up a
namespace that is there; the flow also makes the namespace and the agent,
and ends with the agent's kubeconfig.

### Playbooks

- **Pause or hibernate a sandbox:** check its phase (Running; for
  hibernate also Paused) and that it has no `idle-before` annotation,
  then use `action_maltej_feos_pause` or `action_maltej_feos_hibernate`. Do not patch `spec.idle` to `1s`
  yourself: nothing would put it back.
- **"Why does my sandbox not run?"** Read the sandbox; look at
  `status.phase` and the `Ready` condition's reason and message:
  - `NoCapacity`: no node has room for its resources; compare
    `spec.resources` with the nodes (`SandboxNode` `status.cpuCores`,
    the sandboxes on each `status.node`).
  - `NodeUnavailable`: its node is not ready (`SandboxNode.status.ready`,
    `status.lastReport`).
  - `PullSecretUnavailable`: a pull secret is missing, or FeOS's Secret
    reader binding is missing in the namespace (see above).
  - `RegistryUnavailable`: the image cannot be pulled; check `spec.image`.
  - `TemplateNotFound`: `spec.template` names no template in the
    namespace.
  - `NetworkFailed`: its network could not be set up; see its events and
    its node.
  Then read its events (reasons such as `CreateFailed`, `PauseFailed`,
  `ResumeFailed`, `HibernateFailed`, `RestoreFailed`) and its timeline
  (phases with their times, `ToolCall` events for calls through the
  door). A `Failed` sandbox does not recover: propose deleting it and
  making a new one.
- **"It paused too early / never pauses":** compare `status.resolved.idle`
  with what is expected, and `status.lastActiveTime`. Change it with
  `action_maltej_feos_idle-times`.
- **Idle times left short** (the `idle-before` annotation is there): use
  `action_maltej_feos_restore-idle`.
- **Set up a namespace for an agent:** the flow `flow_maltej_feos_setup-namespace`,
  or `action_maltej_feos_setup-namespace` / `action_maltej_feos_agent-access`
  on an existing namespace.
- **Make a sandbox:** `action_maltej_feos_create-sandbox` (or the flow
  `flow_maltej_feos_run-sandbox`); a
  template's parameters are the defaults.

## Rules

- **Never read Secret values.** List Secrets by name and type only.
  HTTP credentials and pull secrets are named, never shown.
- **No change without a proposal.** Every change goes through an action
  or `propose_change`, which the person applies. Do not suggest
  `kubectl apply/patch/delete` while Thatch is there.
- **Idle times are restored.** Never leave a shortened `pauseAfter` or
  `hibernateAfter`; if you find the `idle-before` annotation, offer
  `action_maltej_feos_restore-idle`.
- Do not delete a sandbox to "restart" it unless the person agrees: its
  disk and memory are lost. A paused or hibernated one comes back on
  its next call.

## Without Thatch (kubectl)

The same, for a person at a shell (`-n <namespace>` throughout):

```sh
kubectl get sandboxes.sandbox.feos.neonephos.org -n team -w      # phases, live
kubectl describe sandbox app -n team                             # conditions, events
kubectl get events -n team --field-selector involvedObject.name=app
kubectl get sandboxnodes                                         # nodes, ready, cores
# change idle times for good
kubectl patch sandbox app -n team --type merge -p '{"spec":{"idle":{"pauseAfter":"10m"}}}'
# FeOS's Secret reader in a namespace
kubectl create rolebinding feos-sandboxes-secrets -n team \
  --clusterrole feos-sandboxes-secret-reader --serviceaccount feos-system:feos-controller-manager
# an agent with its roles
kubectl create serviceaccount agent -n team
kubectl create rolebinding sandbox-editor-sa-agent -n team --clusterrole sandbox-editor --serviceaccount team:agent
kubectl create rolebinding sandbox-user-sa-agent -n team --clusterrole sandbox-user --serviceaccount team:agent
```

To pause now with kubectl, note `spec.idle` first and put it back after:
there is no other way, and a shortened idle time left behind pauses the
sandbox again after every call. See `reference/sandbox.md` for the
fields.
