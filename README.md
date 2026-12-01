# NULLTONE DEV

A showcase for the audio software in the [nulltoneaudio](https://github.com/nulltoneaudio)
organisation: Graft, Breathing Room, Sunder, Pocket, Cuewire, Nexus 4 and Parity.

No build step, no dependencies, no analytics. Four files and one logo pair:

| Path | What it is |
|---|---|
| `index.html` | Hero, the seven tools, signal paths, the rules |
| `styles.css` | Brand tokens from the NULLTONE site (`#08090A` ink, `#D8FF3E` lime, `#FF6A3D` coral, Anton / Inter Tight / JetBrains Mono) |
| `app.js` | Header state, scroll progress, reveal, and the monitor |
| `404.html` | "No signal" page |
| `assets/mark.svg`, `assets/favicon.svg` | The NULLTONE crest, copied from the main site |
| `.github/workflows/pages.yml` | Stages the folder and deploys it to Pages |

## The monitor

The panel on the hero is a real WebAudio graph, not an animation: three sawtooth
voices through a slow-swept lowpass plus band-limited noise through a swept
bandpass, summed into an `AnalyserNode`. Nothing is loaded and nothing is sent —
it only starts when you press **Arm monitor**, and it mutes to silence rather
than stopping the page.

Because it is synthesised, the readout is honest: it is the peak of the patch
you are hearing, not a fake figure.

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
