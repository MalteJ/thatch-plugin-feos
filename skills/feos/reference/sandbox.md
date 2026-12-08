# A Sandbox's fields

`apiVersion: sandbox.feos.neonephos.org/v1alpha1`, `kind: Sandbox`.

## spec

| Field | What |
|-------|------|
| `template` | a SandboxTemplate in the namespace; its fields are the defaults |
| `image` | the container image |
| `command` | its command (a list) |
| `env` | its environment, `[{ name, value }]` |
| `workdir` | its working directory |
| `resources` | `cpu`, `memory`, `disk` (quantities: `1`, `512Mi`, `10Gi`) |
| `idle` | `pauseAfter`, `hibernateAfter`, `expireAfter` (Go durations) |
| `imagePullSecrets` | Secrets FeOS reads to pull the image (needs FeOS's Secret reader) |
| `credentials` | HTTP credentials the door uses for the sandbox's calls |

## status

| Field | What |
|-------|------|
| `phase` | Pending, Running, Paused, Hibernated, Expired, Lost, Failed |
| `conditions` | `Ready` with a reason when it waits: NoCapacity, NodeUnavailable, NetworkFailed, TemplateNotFound, PullSecretUnavailable, RegistryUnavailable |
| `node` | the SandboxNode it is on |
| `resolved` | what it runs with: image, resources, idle, imagePullSecrets, credentials, workdir |
| `lastActiveTime` | the end of its last call: idle times count from here |
| `expiresAt` | when a hibernated sandbox expires |
| `checkpoint.time` | its last checkpoint |
| `endpoints.cluster` | the door's address for it |

## Annotations

| Annotation | What |
|------------|------|
| `thatch-plugin-feos.maltej.github.io/idle-before` | `spec.idle` as JSON, noted by Thatch's Pause now or Hibernate now before they shortened an idle time; present only until it is restored |
