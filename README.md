# Bauhaus Stream 48 kHz Spectrogram Mix

A static browser app that plays the live stream at `https://libretime.bauhaus.fm/_a`, mixes it with a user-selected WAV file, and displays a scrolling spectrogram of the mixed signal.

## How to use

1. Open the page.
2. Select a WAV file for the high-frequency component.
3. Press **Start Mix**.
4. Adjust the stream and WAV volume sliders as needed.

The WAV file never uploads anywhere. It is decoded locally in the browser.

## Run locally

Serve the folder with any static file server. Browser audio APIs require a secure context, but `localhost` is allowed for local development.

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Host on GitHub Pages

1. Create a GitHub repository.
2. Copy these files into the repository root.
3. Push to GitHub.
4. In the repository settings, enable GitHub Pages from the main branch.

## Important limits

To show and play real content up to 48 kHz, the listener's browser, audio context, DAC, and output path must run at 96 kHz or higher. If the browser/device runs at 48 kHz, the app can only show and output up to 24 kHz.

The live stream must allow cross-origin browser audio access for the stream to appear in the Web Audio spectrogram. If the stream server blocks CORS, a static GitHub Pages app cannot force access. In that case, the reliable solution is to provide the stream through a small same-origin proxy or configure the streaming server to send an `Access-Control-Allow-Origin` header.
