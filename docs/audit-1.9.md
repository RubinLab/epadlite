# Dependency audit 1.9

`npm audit` went from 49 findings (5 critical, 27 high) to 0. Every change is its own commit on
`fix/audit1.9`; no `npm audit fix` was used. Test baseline before and after: 674 passing and the two
known failures (see below); the 6 tests of `extractZip` were added on top.

## Needs Node >= 20.19, Docker image is Node 24

`mocha` 12 and `jsdom` 28 need Node 20.19. `content-disposition` 3 (`@fastify/static`) and `cookie` 2
(`fastify`) need Node 22, and `npm install` warns (`EBADENGINE`) on Node 20. The Docker image is
`node:24-trixie-slim` (the LTS line, tests were run on Node 24). Debian 13 (trixie) instead of 12 (bookworm)
is needed by the `dicom-dimse-native` 2.6 binary, see below.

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

## allowScripts (npm 12)

Newer npm versions warn about dependency install scripts that are not listed in `allowScripts`, and
npm 12 is documented to stop running them unless they are allowed. `package.json` allows
`dicom-dimse-native` (its install script downloads the prebuilt binary, without it DIMSE is disabled
again) and sets the other four to `false`: `core-js-pure` (prints a banner), `protobufjs` and `yarn`
(nothing needed), `ssh2` (only builds an optional native crypto binding, it falls back to JavaScript;
it can't build in the slim image anyway). Older npm versions ignore the field. Not tested on an npm
that enforces it: check that `dicom-dimse-native` still loads after a build with npm 12.

## Overrides in package.json (JSON has no comments, so they are explained here)

| override | why |
| --- | --- |
| `nodemailer` ^10.4.0 | `fastify-nodemailer` 5 depends on nodemailer 6. Only `createTransport`/`sendMail` are used. |
| `sequelize` -> `uuid` ^11.1.1 | sequelize 6 (latest 6.x) pins uuid 8, which has an advisory with no fixed 8.x. sequelize only calls `require('uuid').v1` / `.v4`, uuid 11 still ships CommonJS. |
| `glob@7`, `eslint`, `eslint-plugin-import`, `readdir-glob` -> `minimatch` ^3.1.5 | the 3.x line of minimatch has a ReDoS fix (3.1.4+) but these parents pin an older 3.x. Used by `archiver` (runtime, only for a hardcoded glob) and eslint. |
| `mocha` -> `glob` ^14.0.4, `minimatch` ^11.0.5 | mocha 12 pins glob 13 / minimatch 10, which are flagged; these are the patched versions `@fastify/static` already uses. Dev only. |

Remove an override once its parent package ships a fixed version.

## dcmjs 0.29 -> 0.54.3

The advisory (DS/IS value representation validation bypass) is fixed from 0.52, which needs Node 22.13.
0.54.3 is the last 0.x release, it has no `adm-zip` dependency, so that override is gone. 1.1.0 was not
used: it is a wrapper around new `@dcmjs-org/*` packages and changes the shape of the naturalized
datasets (e.g. `ContentCreatorName` becomes an object, `OtherPatientIDs` an array, empty values
become `null`), which the code reads directly.

Compared on `test/data` with the calls epadlite makes (`readFile`, `naturalizeDataset`,
`namifyDataset`, `denaturalizeDataset`, `multipartEncode/Decode`), 0.29.13 vs 0.54.3:
- the segmentation file and the multipart segmentation response give the same result, `_meta` only
  has extra `_rawValue` entries;
- `sample2.dcm`: the old version wrote an invalid VR (`xs`) for one tag, the new one writes `SS`;
- `sample.dcm` (an image): `FieldOfViewDimensions` is read as `[null, null, null]` (old: `[30, 30, 1]`)
  and `denaturalizeDataset` then throws. The code only denaturalizes segmentation files and only reads
  other tags (modality, UIDs) of uploaded images, so this was not hit, but nothing in the tests covers it.

Check a segmentation upload, an aim/segmentation download and a plain image upload on the dev server.

## Still reported by `npm audit`

Nothing, `npm audit` reports 0 vulnerabilities.

## Tests

- `npm test` runs the lint step now (prettier errors fixed). 84 lint warnings are older and untouched.
- Two tests fail, as before this work:
  - `csv upload should succeed`: `config/FacultySIDMapping.csv` is missing locally.
  - `Export Links ... should return 500 for an invalid aimuid`: the route returns 200 since
    42a5c3a ("guard AIM reads against errors"), the test was never updated.

## dicom-dimse-native 1.3.2 -> 2.6.1

It is an optional dependency, used only for the series-level C-FIND (`findScu`) against the PACS and
the VNA when `DIMSE_AET` / `config.dimse` is set. Without it the code falls back to DICOMweb.

1.3.2 does not install on Node 24: its install script (`prebuild-install` 6, `-r napi`) asks for a
`napi-v137` binary that is not published (only `napi-v4` is), then falls back to compiling with CMake,
which the slim image does not have, and npm drops the optional package silently, so
`require('dicom-dimse-native')` fails with "Cannot find module". 2.6.1 uses `prebuild-install` 7 and
N-API 6, installs the prebuilt binary without a workaround and also publishes `linux-arm64` and
`darwin-arm64` binaries. Its `findScu` stringifies the options itself, so `promisifyDIMSE` passes the
object, not a JSON string. The result format (`code`, `container`, `status`) is the same.

- **Needs Debian 13 (trixie)**: the 2.6.0/2.6.1 prebuilt linux binary needs glibc 2.38 and libstdc++
  3.4.32 (GCC 13). On bookworm (glibc 2.36, GCC 12) loading it fails with
  `GLIBCXX_3.4.32 not found` and DIMSE is disabled. 2.4.6 and older need only glibc 2.34 / 3.4.29 and
  would work on bookworm. 1.3.2 needs glibc 2.14.
- **Not tested against a real PACS/VNA**: only that the module loads on Node 24 and that `findScu`
  returns a failure result for a closed port. Check one series query on the dev server.
- The `cmake-js` override is removed, cmake-js 8 no longer depends on axios and brings a patched `tar`.
