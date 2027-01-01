"""The speech models: which ones, and loading or fetching them.

`python models.py` fetches them. Only then does anything use the network.
"""

# Pinned, so a new upload cannot change what runs here. Without the network the
# whole id is needed, not a short one.
HEAR = ("mlx-community/parakeet-tdt-0.6b-v3", "ed2b7e8c15f9aaa0b5772e2efb986255eaef7e15")
SPEAK = ("mlx-community/pocket-tts", "cbf71d5f6657bbc3f4bc02f85ee408261225bec7")
DETECT = ("mlx-community/silero-vad-v6", "2ebf4a5e10726a2e78ddd4d70eedfb6f1c33eb06")
FINISHED = ("mlx-community/smart-turn-v3", "74af1538ebace37b0fcc667a6a8a3d902d73eee0")

VOICES = ["alba", "marius", "javert", "jean", "fantine", "cosette", "eponine", "azelma"]


def load():
    from mlx_audio.stt.utils import load as hear
    from mlx_audio.tts.utils import load as speak
    from mlx_audio.vad.utils import load as detect

    return (
        hear(HEAR[0], revision=HEAR[1]),
        speak(SPEAK[0], revision=SPEAK[1]),
        detect(DETECT[0], revision=DETECT[1]),
        detect(FINISHED[0], revision=FINISHED[1]),
    )


if __name__ == "__main__":
    print("Fetching the speech models, about 3 GB. This happens once.")
    load()
