# NULLTONE DEV

A showcase for the audio software in the [nulltoneaudio](https://github.com/nulltoneaudio)
organisation: Graft, Breathing Room, Sunder, Pocket, Cuewire, Nexus 4 and Parity.

No build step, no dependencies, no analytics. Four files and one logo pair:

| Path | What it is |
|---|---|
| `index.html` | Hero, the seven tools, signal paths, the rules |
| `styles.eb32508c.css` | Brand tokens from the NULLTONE site (`#08090A` ink, `#D8FF3E` lime, `#FF6A3D` coral, Anton / Inter Tight / JetBrains Mono) |
| `app.ef99219a.js` | Header state, scroll progress, reveal, the field veil, and the monitor |
| `field.21125d88.js` | The WebGL contour field behind the whole page, taken from the main site |
| `assets/vendor/three.module.min.js` | three.js r169, vendored — no addons, no build step |
| `404.html` | "No signal" page |
| `assets/mark.svg`, `assets/favicon.svg` | The NULLTONE crest, copied from the main site |
| `.github/workflows/pages.yml` | Stages the folder and deploys it to Pages |

## Why the filenames carry a hash

Cloudflare proxies this host and answers `cache-control: max-age=14400` for
`.css` and `.js`, overriding the 600 seconds Pages sends. A deploy that keeps a
filename therefore keeps the *old* file at the edge for four hours — which is
exactly how the old humming monitor stayed live after it had been replaced.

Every entry asset carries the first eight characters of its own SHA-1:

```sh
shasum -a 1 app.js | cut -c1-8          # ef99219a
mv app.js app.ef99219a.js
sed -i '' 's/app\.[0-9a-f]*\.js/app.ef99219a.js/' index.html 404.html
```

HTML is not cached by Cloudflare, so a new filename in the markup is always
fetched fresh. The vendored three.js keeps its name deliberately: its contents
are pinned to r169 and never change.

## The field

`field.js` is the same scene as the main site: one perspective contour terrain
driven by fbm noise, a drift of particles, a pointer well, a click pulse, a
scroll-driven camera dive, and a hand-rolled post pass (eight-tap bloom,
chromatic fringe, dither, scanlines, vignette). It is unchanged except that it
renders behind a text-heavy page instead of a poster.

Two layers keep the type in charge:

- `.field-scrim` is a fixed radial lens between the canvas (`z-index: -1`) and
the content (`z-index: 2`). It is fixed to the viewport, so it fades out long
before any edge and never reads as a panel, and it fades away itself as the
scroll veil takes over.
- `body::before` is the veil: `app.js` sets `--veil` from 0 to 1 between roughly
one fifth of a screen and three quarters of one, and the veil paints ink at
`0.94 × --veil`. The hero is bright; everything below it is quiet enough to
read a spec list on.

Tuning lives at the top of `boot()` in `field.js`: `segments` (110 mobile,
200 desktop), `count` (700 / 1700 particles), `dprCap` (1.25 / 1.6). If frames
slip, it already drops itself to pixel ratio 1 once, and `prefers-reduced-motion`
renders a single still frame instead of the loop.

## The monitor

The panel on the hero is a real WebAudio graph, not an animation: a one-bar
sequence at 124 BPM, scheduled a tenth of a second ahead against
`AudioContext.currentTime`. Four-on-the-floor kick (sine with a pitch drop),
offbeat hats from one re-used noise buffer through a highpass, and a sub bass
that walks A-A-C-A-G-A as a sawtooth through a closing lowpass. The mix goes
through an `AnalyserNode`, which is what both the bars and the dB readout are
reading.

Nothing is loaded and nothing is sent — it only starts when you press **Arm
monitor**, and muting fades the master gain to zero and stops the scheduler
rather than leaving oscillators running.

Because it is synthesised, the readout is honest: it is the peak of the loop you
are hearing, not a fake figure. An earlier version held three sustained sawtooths
at 55/82/110 Hz, which sounded like a hum and showed nothing — hence the bar.

## Live

<https://nulltoneaudio.github.io/dev/>

## Custom domain — `dev.nulltone.win`

Pages serves the site at the `github.io` path until the custom domain is set.
When DNS is in place:

1. Cloudflare DNS, **proxied** (orange cloud):

   | Type | Name | Target |
   |---|---|---|
   | CNAME | `dev` | `nulltoneaudio.github.io` |

2. Set the domain on the repo. Pages needs DNS to already resolve before it will
   issue the certificate, so this is the second step, not the first:

   ```sh
   gh api -X PUT repos/nulltoneaudio/dev/pages -f cname=dev.nulltone.win
   ```

3. Once the certificate is issued, enforce HTTPS:

   ```sh
   gh api -X PUT repos/nulltoneaudio/dev/pages -f https_enforced=true
   ```

Keep the Cloudflare proxy on; Cloudflare terminates TLS at the edge and GitHub
only needs the certificate for the origin leg.

## Editing

The seven tools are `<details>` rows in `index.html`, so they open without
JavaScript. Adding a tool means copying one `<details class="tool">` block and
bumping the index in the `.tool-n` span and in the `01 — Tools` count.

Private repositories are listed with a status chip and no link, because a link
to a private repo is a 404 for anyone outside the organisation.
