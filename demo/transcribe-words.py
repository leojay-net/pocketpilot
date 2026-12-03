"""Write a word-timestamped transcript of an audio file for align-take.py.

Usage: python3 demo/transcribe-words.py INPUT.mp3 WORDS.json
"""

import json
import sys
from pathlib import Path

from faster_whisper import WhisperModel

MODEL_NAME = "small.en"


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: transcribe-words.py INPUT.mp3 WORDS.json")
    input_path, output_path = Path(sys.argv[1]), Path(sys.argv[2])
    model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(str(input_path), word_timestamps=True, language="en")
    words = [
        {"word": word.word.strip(), "start": word.start, "end": word.end}
        for segment in segments
        for word in (segment.words or [])
    ]
    output_path.write_text(json.dumps(words))
    print(f"wrote {len(words)} words to {output_path}")


if __name__ == "__main__":
    main()
