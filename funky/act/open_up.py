"""Kokoro taken apart, so that we decide the length of every sound, the pitch and the energy ourselves:
  length.onnx  sounds -> how long each one is
  pitch.onnx   sounds + lengths (dur_in) -> its own pitch and energy, 80 values a second
  sound.onnx   sounds + lengths + pitch (f0_in) + energy (n_in) -> the voice"""
import pathlib
from onnxmini import Model, ValueInfo
HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "kokoro/node_modules/@huggingface/transformers/.cache/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx"
SWAP = {"/encoder/Clip_output_0": "dur_in", "/encoder/Reshape_output_0": "f0_in", "/encoder/Reshape_1_output_0": "n_in"}

def value(name):
    v = ValueInfo(name=name); t = v.type.tensor_type; t.elem_type = 1
    for d in ("one", "len_" + name.strip("/").replace("/", "_")): t.shape.dim.add(dim_param=d)
    return v

def part(file, wanted, given):
    m = Model.FromString(SRC.read_bytes()); g = m.graph
    for n in g.node:
        for k, i in enumerate(n.input):
            if SWAP.get(i) in given: n.input[k] = SWAP[i]
    need, keep = set(wanted), []
    for n in reversed(g.node):
        if any(o in need for o in n.output): keep.append(n); need.update(n.input)
    keep = [type(n).FromString(n.SerializeToString()) for n in reversed(keep)]
    del g.node[:]; g.node.extend(keep)
    for box in (g.initializer, g.input):
        own = [type(x).FromString(x.SerializeToString()) for x in box if x.name in need]
        del box[:]; box.extend(own)
    g.input.extend(value(n) for n in given)
    if "waveform" not in wanted:
        del g.output[:]; g.output.extend(value(n) for n in wanted)
    del g.value_info[:]
    (HERE / file).write_bytes(m.SerializeToString())
    print(file, len(g.node), "steps,", [i.name for i in g.input])

if __name__ == "__main__":
    D, F, N = SWAP
    part("length.onnx", [D], [])
    part("pitch.onnx", [F, N], ["dur_in"])
    part("sound.onnx", ["waveform"], ["dur_in", "f0_in", "n_in"])
