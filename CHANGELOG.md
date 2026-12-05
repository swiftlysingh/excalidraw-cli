# Changelog

## 1.7.0 - Unreleased

### Added

- `parseDOT` and `createFlowchartFromDOT` in the library API, matching the DSL and JSON entry points.
- `-f` as a short form of `convert --format`.

### Changed

- Arrows are now Excalidraw elbow arrows that follow the layout's right-angle routes. They used to be rounded curves that overshot every bend. Drag a shape in Excalidraw and its arrows re-route.
- `create --verbose` prints progress to standard error, so `create --verbose -o -` writes clean JSON.

### Fixed

- Node labels are bound to their shapes, so moving a shape in Excalidraw moves its label.
- Arrows bind where the layout routed them, including arrows to image nodes, so moving a node or image drags its arrows along.
- Edge labels sit in the space the layout reserved for them, instead of landing on nearby nodes.
- Label widths come from Excalidraw's bundled fonts, so shapes fit their labels without wrapping, including diamonds and ellipses.
- Node labels use the default text color instead of the shape's stroke color, which hid them on shapes filled with that same color.
- Element order stays valid in scenes with more than 26 elements, and scattered images sit behind the diagram.
- `convert` rejects malformed `--padding` and `--scale` values such as `10px` instead of truncating them.
- Update nanoid, source-map-js, and undici to clear three high-severity production audit findings.

## 1.6.0 - 2026-12-02

### Changed

- Point the npm homepage and README at the new docs site, excalidraw-cli.promptside.studio.

### Fixed

- Expand DOT `{A B}` node groups in edges instead of dropping those edges and nodes.
- Apply DOT `node [...]`, `edge [...]`, and `graph [...]` defaults, scoped to the subgraph that declares them.
- Decode `\n`, `\l`, `\r`, `\\`, and `\N` in DOT labels. A final line break adds no empty line.
- Keep DOT nodes visible when they have a white outline and no fill, since flattened clusters lose their background.
- Honor DOT `nodesep` and `ranksep`, which were documented but ignored.

## 1.5.1 - 2026-11-23

### Changed

- Add npm package author metadata and discovery keywords.
- Keep the Claude plugin and Gemini extension versions in sync with package.json, including SemVer prereleases, and stage those manifests during `npm version`.
- Add a Gemini CLI extension manifest and a Claude Code plugin marketplace file.

## 1.5.0 - 2026-10-18

### Changed

- Keep package.json, git tags, the changelog, and the release workflow on one version line so the next release cannot skip a published version.
- Wait for npm release artifacts to become available before hashing them.
- Configure Git identity before creating the Homebrew tap.

## 1.4.0 - 2026-09-21

### Changed

- Add inline node styling with `@node` defaults and per-node overrides.
- Add reverse, bidirectional, and dashed arrow syntax, plus escaped quoted edge labels.
- Make the release workflow safe to retry after npm has published the version.
- Generate the Homebrew formula from the published npm artifact and test diagram creation plus PNG/SVG export.

### Fixed

- Render embedded images in PNG exports instead of placeholder squares.
- Exclude deleted elements from SVG and PNG export bounds.
- Preserve input-defined spacing unless `--spacing` is explicitly provided.
- Render reverse DSL arrows and undirected DOT edges with the correct arrowheads.
- Reject malformed DSL and invalid CLI format, direction, and spacing values.
- Report the package version consistently from the CLI.

## 1.3.0 - Skipped

- Tagged in git as v1.3.0 but never published to npm. The work shipped as 1.4.0.

## 1.2.0 - 2026-03-16

### Breaking Changes

- Drop Node 18 support and raise the minimum supported Node.js version to `>=20.19.0`.

### Changed

- Scope the DOM polyfill to each export so browser globals and `console.error` are restored after export completes.
- Keep `@excalidraw/utils` because the exporter still depends on `exportToSvg()` and the packaged font assets used for server-side rendering.
- Make the exporter polyfill compatible with modern Node runtimes where globals such as `navigator` may be exposed as getter-only properties.
- Add PNG and SVG export from Excalidraw files.
