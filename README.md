# Naada

A violin tuner for players of Carnatic and Western music, built with Expo and React Native.

## Features

- **Tune**: precise pitch detection with a cents readout, needle gauge and strobe; Carnatic, Western and chromatic modes; a reference tone.
- **3D violin** (modelled in Blender): shows which peg or fine tuner to turn and which way, and where each note you play is stopped on the fingerboard.
- **Carnatic**: shruti by kattai, Sa–Pa–Sa–Pa, Pa–Sa–Pa–Sa or any four string notes, swaras in six scripts, equal or just intonation, raga mode and a gamaka graph.
- **Practice**: tambura and tala.
- **Lessons**: exercises with scoring.
- **Takes**: optional recordings, kept on the device.

## Development

```bash
npm install
npx expo start
```

Before committing, run:

```bash
npx tsc --noEmit
npx expo lint
npm test
```

## Builds

Android builds use EAS: `npx eas-cli@latest build -p android --profile preview` makes an installable APK. JavaScript-only changes ship as over-the-air updates on the `preview` channel.

The 3D violin is modelled in Blender by `tools/blender/build_violin.py`, and `tools/blender/export_violin.py` bakes its textures and exports it to `assets/models/`. The app icons are drawn by `tools/logo/make-icons.cjs`.
