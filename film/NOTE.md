# TrustLend product film

[Play the one-minute video](../docs/media/trustlend.mp4) · [Read the on-screen story](../docs/media/trustlend.md) · [Storyboard](STORYBOARD.md)

The film follows a fictional 500 XLM request through the borrower and lender views. Its core idea is that the balance can go away while the borrower’s repayment history remains useful.

## Rebuild

Use Node.js 22 or 24 with Google Chrome installed. Start in the repository root. Use a local test build, with port 3498 free. The film has its own dependency lockfile.

```sh
npm ci
npm ci --prefix film
npm run build
node film/capture.mjs
cd film
node score.mjs
node render.mjs proof
node render.mjs
```

The capture step starts a local Next.js server, creates temporary demo sessions and supplies example database records. It refreshes six images in `docs/screenshots` and writes high-resolution captures into the ignored `film/assets` directory. Dates can vary across runs. The script does not submit loan requests or sign Stellar transactions. Run `node film/capture.mjs request` from the root to retake a single scene.

The eight-second proof is in `film/work/proof.mp4`. The final render writes `docs/media/trustlend.mp4`. In the film folder, `node render.mjs stills` produces review frames. Adjust the time and crop coordinates in `render.mjs`, or edit the instrument envelopes and notes in `score.mjs`. Set `FILM_OUT` to a file path relative to the film folder to render an alternate cut.

## Credits and review

- TrustLend’s interface, landing artwork and layered mark come from this repository. The overview, loan form, borrower and lender views are real screen captures with staged account data. Amounts, rates, scores, projections and activity illustrate the UI. They are not customer results.
- The glass layers, check mark, cursor, typography and camera movements were drawn for this film. The mark uses the geometry in `public/mark.svg` with brighter colors on dark backgrounds. Plus Jakarta Sans is supplied by Fontsource under the SIL Open Font License.
- The original stereo score combines synthesized keys, bass, percussion and bell accents. It uses no third-party audio recordings or voice-over. The film is designed to work muted.
- Cinetic Studio and Motionmaxxing informed the edit and review. The renderer uses Node Canvas and FFmpeg. The HTML-specific G5 linter does not inspect this renderer. I reviewed the composited frames for extra interface chrome, readability (G1) and a single visual focus (G4). The wide views give context, and the close-ups carry the details. Fine table text is easiest to read in the linked screenshots.
- Motionmaxxing’s exported-file check passed G0, G2 and G3. The film runs 60.00 seconds at 30 fps with 1,800 frames and a stereo audio stream. The check found no run of more than three flat frames. The final shot lasts 6 seconds and the closing hold lasts 1.13 seconds after revision. Integrated loudness measured −14.6 LUFS with a −2.0 dBFS peak. The master is 1920 × 1080 H.264, Rec. 709, with 48 kHz AAC audio.
