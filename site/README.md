# Product site

A static GitHub Pages site for `excalidraw-cli.promptside.studio`. No frontend framework or new dependencies. The Node build uses the CLI's existing generator and image exporter to render the four DSL examples in `skills/excalidraw-cli/examples/` and the recorded terminal architecture example in `site/content/architecture.dsl`.

```sh
npm ci
npm run build
node site/build.mjs
node site/check.mjs
python3 -m http.server 4173 --directory site/dist
```

Open `http://localhost:4173`. All paths assume the custom domain's root. Generated HTML, example files, light and dark diagram previews, and the Open Graph PNG live in ignored `site/dist/`. The build copies the README PNGs from `assets/` and the terminal GIF from `docs/demo.gif`. The Recursive variable font is self-hosted from `site/fonts/` under the SIL Open Font License. Edit the three page bodies in `site/content/`, shared layout and SEO in `site/build.mjs`, and styles in `site/styles.css`.

## Enable Pages after merge

1. In GitHub repository **Settings > Pages > Build and deployment**, select **GitHub Actions** as the source.
2. Save **Custom domain** as `excalidraw-cli.promptside.studio` before publishing DNS. The build also writes a `CNAME` file with this hostname.
3. In the `promptside.studio` DNS zone, add a CNAME record named `excalidraw-cli` pointing to `swiftlysingh.github.io`. Do not put a URL or repository path in the target. Wait for GitHub's DNS check and certificate provisioning, then enable **Enforce HTTPS**.
4. Run the **Product site** workflow on `main` if the merge build ran before Pages was enabled. PR builds validate and upload an artifact; only `main` can deploy.

No DNS or Pages settings are changed by this PR. The deploy job requires the Pages settings above. The workflow runs on Ubuntu and uses the `github-pages` environment.

## Analytics

`site/analytics.js` has an empty `POSTHOG_PROJECT_KEY` and a marked TODO. It makes no analytics request until a key is supplied. Set the project's matching ingestion host too. Once enabled, it captures page views and page leaves, with autocapture and session recording disabled and memory-only persistence. Outbound GitHub/npm links use `utm_source=excalidraw-cli-site`, `utm_medium=referral`, and `utm_campaign=launch-dec-2026`. Incoming query strings are left intact. [PostHog captures UTM properties from the page URL](https://posthog.com/docs/data/utm-segmentation) when the key is configured. Internal links remain root-relative and untagged.

Directories, Show HN, the X launch post, and GitHub/npm homepage links point to `/`. Reddit and X walkthrough posts point to `/guides/claude-code-cursor-architecture-diagrams/`. Incoming campaign links keep `utm_campaign=launch-dec-2026` and the source/medium assigned by the listing or post.

## 1.6.0 release follow-up

The README site links and `package.json` homepage are in a separate release-preparation commit. The version remains unchanged. npm's homepage changes only when a new version is published; merging this branch does not update the published npm metadata. Enable and verify the domain before publishing 1.6.0. The repository's GitHub homepage field can then be set to the same URL in repository settings.
