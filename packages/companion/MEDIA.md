# Materials and production

Character and sitting animations are provided by the project author and come from its generated results (2026-09-29). Currently, the author confirms that the hand is normal. `whalegirl_video.mp4`:834×1112,24fps,721 frame, approx. 30 Second. All seven actions are cut from this continuous video; the old seven independent segments and the production script are retained for rewinding.

The code follows this warehouse GPL-3.0-only. The source and verification of generated materials are recorded in assets/manifest.json; These records indicate the source of the materials and do not otherwise claim ownership of third-party materials or model service licenses.

Developers can recreate from the original files retained by the author:

```sh
python scripts/prepare-continuous-media.py /path/to/whalegirl_video.mp4
```

Development environment dependencies av,opencv-python,numpy,Pillow,imageio-ffmpeg, see the actual version and script hash manifest. The script first checks the original film that has been reviewed SHA-256, and then apply the corresponding frame number; the newly generated video needs to find the cutting point again. The production tools are not installed with the runtime package.

The derived resource is 288×384,24fps,VP9 alpha WebM, no audio track; with transparency PNG Guaranteed. The original film contains an audio track, which is not included when encoding the derivative. Key the image and process the edge overflow according to the green hue, retaining the dull hair that is temporarily separated from the head. All actions are scaled down using the same source canvas, with no segment-by-segment stretching, character alignment, optical flow patching or lower body replacement.

new“Conceive”The complete character original film is directly used, and the lower body synthesis of the old material has been replaced. Known limitations: There is a small amount of out-of-paint on the right end of the tail fin of the original film, and the keying does not fill in the out-of-frame details; the action return is close to the same sitting position, but it is not the same pixel by pixel.

`python scripts/verify-media.py /path/to/evidence` Completely decode and check hashes of ten derived videos/Frames/transparent corner/Obvious green pixels, and generate a light and dark background contrast map for twelve frames per action. Automatic inspection cannot independently prove that watermarks and character outlines are qualified, and comparison pictures and actual broadcasts must still be checked.

The actual return frame is used as the cutting point. The following source frame intervals are all closed on the left and open on the right:

| action | source frame | Source time (seconds) |
| --- | --- | --- |
| standby | 0–47 | 0–1.958 |
| Conceive | 47–134 | 1.958–5.583 |
| writing | 134–387 | 5.583–16.125 |
| Complete | 387–439 | 16.125–18.292 |
| interactive | 439–519 | 18.292–21.625 |
| wait | 519–606 | 21.625–25.250 |
| rest | 606–720 | 25.250–30.000 |

Continuous writing adopts entry 134–235, loop 235–283, ending 283–387. The two-second loop is selected based on the close postures of the head, hands and book, and is played forward to the original frame without reverse playback or overlapping shadow mixing; there are still slight movement differences in the loop joints, and automatic indicators cannot prove absolute seamlessness. The player follows the strategy of switching after finishing the action and finishing writing first.

Wait for the first time when you open your eyes and return to your position. 46 frame dwell 3 seconds, the total cycle is approx. 4.958 seconds, retaining the original blink speed. Rest with your eyes closed 672 frame extra dwell 2.5 Seconds, total film length 7.25 seconds; closing and opening eyes does not decelerate itself, and the timeout of the rest preview is synchronized to 8.5 seconds.

The player decodes the two hidden videos and draws the rendered video frames into the same transparent canvas;Loop seek, retain the last frame when loading the next action. The media layer does not have a transparency gradient to avoid the two layers being translucent at the same time, causing the characters to flicker. caused by suspension AbortError It is not regarded as a playback failure, and the expired playback callback does not change the current state.

Remastered old indie material is still available `python scripts/prepare-media.py /path/to/originals`, will cover assets, the current derived resources should be preserved before execution.

Run material inline Client bundle, compatible with Web HTTP with Electron file/IPC, no additional HTTP Material server. Only decode current and transition required animations.manifest Record each file length, frame number and SHA-256;Package check verifies embedded content hashes.
