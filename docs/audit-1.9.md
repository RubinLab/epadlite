# Dependency audit 1.9

`npm audit` went from 49 findings (5 critical, 27 high) to 3 (2 moderate, 1 low). Every change is its own commit on
`fix/audit1.9`; no `npm audit fix` was used. Test baseline before and after: 674 passing and the two
known failures (see below); the 6 tests of `extractZip` were added on top.

## Needs Node >= 20.19, Docker image is Node 24

`mocha` 12 and `jsdom` 28 need Node 20.19. `content-disposition` 3 (`@fastify/static`) and `cookie` 2
(`fastify`) need Node 22, and `npm install` warns (`EBADENGINE`) on Node 20. The Docker image is
`node:24-bookworm-slim` (the LTS line, tests were run on Node 24).

## Not tested by the automated tests

The test config uses `dicomweb_none`, no SMTP and no plugin containers, so these paths ran only
against local smoke scripts. Please check them on a real server (Stella dev):

- **DICOMweb through axios 0.21 -> 1.x**: opening a study in the viewer (QIDO/WADO-RS streams),
  creating a segmentation (STOW with dcmjs multipart), cache purge calls.
- **Plain DICOM upload to a PACS**: not tested on a real server. The automated tests only check
  the request shape with nock.
- **Plugin runs (dockerode 3 -> 5)**: start a plugin container, check its logs and the
  `annotations.zip` extraction of the plugin input.
- **Aim upload**: a single aim json (rewritten `saveAimFile`) and an aims zip (`saveFile` +
  `extractZip`).
- **Notification email** (`nodemailer` 6 -> 10 via an override), only when `notificationEmail` is
  configured.
- **Stats page / statistics sending**: the `host` value now includes the port again (`request.host`).
- CouchDB indexes are suspected to go stale intermittently. If a count or a list looks empty,
  reload before blaming a change.
- **Everything that talks to CouchDB** (`nano` 7 -> 11, see below): lists, saves and deletes of
  aims, templates and files, and the aim search. The automated tests cover them against a local CouchDB.

## Behavior changes

- **fastify 4 -> 5** (with `@fastify/cors` 11, `multipart` 10, `static` 10, `swagger` 9,
  `fastify-plugin` 5):
  - `request.hostname` has no port any more. Download links and the statistics host use
    `request.host`.
  - Shorthand route schemas are wrapped by an `onRoute` hook in `server.js`.
  - Async plugins can't also take a `done` callback (`Ontology`, `EpadDB`).
  - `saveAimFile` uses `request.files()`, the callback `request.multipart` API is gone. An aim
    file with invalid JSON is now reported as a failed file instead of throwing in a stream callback.
- **`extract-zip` -> `utils/extractZip.js`** (yauzl): a zip containing a symlink entry now fails the
  upload. File permissions of the archive are no longer restored.
- `csv-parse` 7, `mariadb` 3, `axios` 1: same calls as before, no code changes needed.

## nano 11 instead of fastify-couchdb

`fastify-couchdb` only did `fastify.decorate('couch', nano(options))` and pinned nano 7, which depends on
the deprecated `request` library. It is removed; `plugins/CouchDB.js` creates the nano 11 connection and
decorates `fastify.couch` the same way, so the callers are unchanged. nano 11 has no dependencies and
needs Node 22 (nano 10 is deprecated), which is why the image is on Node 24.

- nano 11 ignores node-style callbacks (nano 10 still accepted them), so the call sites that used one
  (`get`, `view`, `search`) go through a small `nodeback` helper in `plugins/CouchDB.js`, and the two
  design document inserts in `checkAndCreateDb` use promises. A callback that is silently ignored makes
  the promise never settle, so check any new nano call for it.
- nano 9+ rejects `fetch` with an empty `keys` list (nano 7 returned no rows), which made e.g. the
  templates of a project without templates hang. The `fetchDocs` helper in `plugins/CouchDB.js`
  returns an empty result for it and is used at the call sites that can get an empty list.

## Overrides in package.json (JSON has no comments, so they are explained here)

| override | why |
| --- | --- |
| `dcmjs` -> `adm-zip` 0.6.1 | dcmjs 0.29 bundles a vulnerable adm-zip; the latest dcmjs needs Node 22 and still bundles a vulnerable one. epadlite does not use adm-zip itself. |
| `nodemailer` ^10.4.0 | `fastify-nodemailer` 5 depends on nodemailer 6. Only `createTransport`/`sendMail` are used. |
| `cmake-js` -> `tar` ^7.5.22, `axios` ^1.21.1 | build-time dependency of the optional `dicom-dimse-native`. |
| `glob@7`, `eslint`, `eslint-plugin-import`, `readdir-glob` -> `minimatch` ^3.1.5 | the 3.x line of minimatch has a ReDoS fix (3.1.4+) but these parents pin an older 3.x. Used by `archiver` (runtime, only for a hardcoded glob) and eslint. |
| `mocha` -> `glob` ^14.0.4, `minimatch` ^11.0.5 | mocha 12 pins glob 13 / minimatch 10, which are flagged; these are the patched versions `@fastify/static` already uses. Dev only. |

Remove an override once its parent package ships a fixed version.

## Still reported by `npm audit`

- `sequelize` -> `uuid`, no fixed release. The advisory is about uuid v3/v5/v6 called with a buffer;
  sequelize only uses v1 and v4.
- `dcmjs`, low.

## Tests

- `npm test` runs the lint step now (prettier errors fixed). 84 lint warnings are older and untouched.
- Two tests fail, as before this work:
  - `csv upload should succeed`: `config/FacultySIDMapping.csv` is missing locally.
  - `Export Links ... should return 500 for an invalid aimuid`: the route returns 200 since
    42a5c3a ("guard AIM reads against errors"), the test was never updated.

## Local note: dicom-dimse-native

It is an optional dependency that can't be built without CMake. Its install script runs
`prebuild-install -r napi`, which on new Node versions (checked on Node 24) asks for a binary with the
wrong N-API version (`napi-v137`, not published, only `napi-v4` is). The install then falls back to
compiling, fails, and npm drops the optional package silently, so `require('dicom-dimse-native')`
fails with "Cannot find module" and DIMSE is disabled. The Dockerfile installs the package without
scripts and fetches the N-API 4 binary explicitly. Prebuilt binaries exist only for linux-x64,
linuxmusl-x64, darwin-x64 and win32-x64, so an arm64 image (e.g. built on Apple Silicon without
`--platform linux/amd64`) still has none.

On macOS with a new Node, install the prebuilt one with
`cd node_modules/dicom-dimse-native && npx prebuild-install -r napi -t 4`.
