# Removing a Specific Person's Voice from a Video with ML

## Summary

- The task is **target speaker extraction (TSE)** followed by subtraction: isolate one known voice, then remove it from the mixture.
- It is closely related to the cocktail party problem, but narrower, because you already know which voice you want to remove.
- If the speakers never overlap, you don't need separation at all. Speaker diarization plus muting is enough.
- Start with pretrained models. Train your own only if they fall short on your audio.

## Is it the same as the cocktail party problem?

| | Cocktail party (blind separation) | Removing one speaker |
|---|---|---|
| Input | The mixture only | The mixture plus a cue about who to remove |
| Output | Every speaker, in arbitrary order | The target voice, and everything else |
| Typical methods | ICA, Conv-TasNet, SepFormer | SpeakerBeam, VoiceFilter, audio-visual extraction |

The cue avoids the *permutation problem*, where a model separates the voices but can't tell which is whose.

ICA, the textbook answer, usually won't help. It generally needs at least as many microphones as sources, and most videos have only one or two audio channels.

## Choosing an approach

| Situation | Approach |
|---|---|
| People take turns, and nothing behind the target needs keeping | Diarize, mute the target, fill gaps with room tone |
| The target overlaps other voices | TSE on the overlaps, then subtract |
| Music or ambience behind the target must be kept | TSE on the target's segments, then subtract |
| No clean voice sample, but the face is visible | Audio-visual TSE |
| No voice sample and no visible face | Blind separation, then pick out the target by ear |

## Pipeline

### 1. Extract the audio

```bash
ffmpeg -i video.mp4 -vn audio.wav
```

### 2. Diarize

Find out who spoke when, and where speakers overlap. pyannote is a good starting point.

### 3. Get a cue for the target

Use one of these:

- 5-15 seconds of the target speaking alone
- Video of the target's face, for audio-visual models

### 4. Process each region

| Region | Action |
|---|---|
| Target silent | Leave the original untouched |
| Target alone | Mute, or extract and subtract if there is background to keep |
| Target overlapping others | Extract and subtract |

Leaving the other regions untouched avoids needless artifacts.

The subtraction is:

```text
clean = mixture - estimated_target
```

This only works if the estimate matches the original in timing and volume. Generative models may re-synthesize the voice, so use their "everything else" output if they provide one.

### 5. Put the audio back

```bash
ffmpeg -i video.mp4 -i clean.wav -map 0:v -map 1:a -c:v copy out.mp4
```

## The no-overlap case

This is what [minusvoice](../README.md) does today. It mutes the regions where only the target speaks, and reports how many seconds of overlap it left alone.

**Edges.** A hard cut clicks, so the volume changes over 10 ms. Everywhere else the samples are multiplied by exactly 0 or 1 before the audio is encoded again.

**Room tone.** Pure silence sounds like a fault, because every recording has some background noise. minusvoice makes a replacement in four steps:

1. Find the pauses where nobody speaks, staying 150 ms away from any speech.
2. Cut them into 80 ms frames, and keep the quieter half.
3. Pick frames at random and scramble their phases. This keeps the tone and level of the room but removes any recognisable sound.
4. Overlap the frames to make a continuous noise, and use it only in the gaps.

This suits steady noise, such as a quiet room or an air conditioner. It can't imitate music, a crowd or traffic.

## Tools

| Tool | Use it for |
|---|---|
| [pyannote](https://github.com/pyannote) | Diarization and overlap detection |
| [WeSep](https://github.com/wenet-e2e/WeSep) | TSE from a voice sample |
| ClearerVoice-Studio | Audio-visual TSE and general speech separation |
| [SAM Audio](https://arxiv.org/pdf/2512.18099) | Prompting a general-purpose model to select a sound |

Check each model's license before using it commercially.

## Training your own model

- **Data:** mix clean speech from different speakers (such as LibriSpeech) and add noise and reverberation. Include clips where the target is absent, so the model learns to output silence.
- **Conditioning:** a speaker embedding such as ECAPA-TDNN, computed from a separate clip of the target.
- **Loss:** SI-SDR is standard. It ignores volume, so rescale the estimate before subtracting, or use a scale-sensitive loss such as SNR. Use a scale-sensitive loss for target-absent clips too, since SI-SDR is undefined for silence.
- **Metrics:** SI-SDR improvement on the remaining audio, plus listening tests for leftover traces of the target.

## Limitations

- Removal is harder than extraction, because even a faint leftover of the voice is noticeable.
- Similar voices, heavy echo and compressed audio all reduce quality.
- Many speech models run at 16 kHz, which can dull music and ambience. Process only the segments that need it.
- Diarization errors carry through, so check the speaker labels before muting.

## References

- [WeSep: A Scalable and Flexible Toolkit Towards Generalizable Target Speaker Extraction](https://arxiv.org/abs/2409.15799)
- [ClearerVoice-Studio paper](https://www.arxiv.org/pdf/2506.19398)
- [SAM Audio: Segment Anything in Audio](https://arxiv.org/pdf/2512.18099)
- [Advances in Speech Separation: Techniques, Challenges, and Future Trends](https://arxiv.org/pdf/2508.10830)
- [pyannote.audio: neural building blocks for speaker diarization](https://arxiv.org/pdf/1911.01255)
