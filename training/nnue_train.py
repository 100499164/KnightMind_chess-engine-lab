"""Entrenamiento de la red NNUE del motor.

Lee las posiciones generadas por `chess_cli datagen` (registros binarios de 68 bytes), entrena una red
de perspectiva 768 -> 2x256 -> 1 con activación SCReLU y la exporta cuantizada (int16) al formato
que carga nn/nnue.cpp.

Uso:
    python training/nnue_train.py --data training/data/positions.bin [más.bin ...] --out nets/default.nnue
"""

from __future__ import annotations

import argparse
import math
import struct
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

INPUTS = 768
HIDDEN = 256
QA = 255
QB = 64
SCALE = 400  # centipeones por unidad de salida
PAD = INPUTS  # índice de relleno para huecos (fila de ceros)

RECORD = np.dtype(
    [("squares", "u1", 32), ("pieces", "u1", 32), ("score", "<i2"), ("result", "i1"), ("stm", "u1")]
)
assert RECORD.itemsize == 68


def load_positions(paths: list[Path]) -> np.ndarray:
    parts = []
    for path in paths:
        parts.append(np.fromfile(path, dtype=RECORD))
        print(f"{len(parts[-1]):,} posiciones cargadas de {path}")
    return np.concatenate(parts)


def features(data: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Índices de entrada (bando al turno, rival), mismo esquema que nnue::featureIndex."""
    sq = data["squares"].astype(np.int32)
    pc = data["pieces"].astype(np.int32)
    empty = pc == 12
    white = pc * 64 + sq
    black = ((pc + 6) % 12) * 64 + (sq ^ 56)
    white[empty] = PAD
    black[empty] = PAD
    stm_black = (data["stm"] == 1)[:, None]
    us = np.where(stm_black, black, white)
    them = np.where(stm_black, white, black)
    return us, them


def targets(data: np.ndarray, wdl_lambda: float) -> np.ndarray:
    sign = np.where(data["stm"] == 0, 1.0, -1.0)
    score = data["score"].astype(np.float32) * sign
    result = data["result"].astype(np.float32) * sign
    eval_target = 1.0 / (1.0 + np.exp(-score / SCALE))
    wdl_target = (result + 1.0) / 2.0
    return (wdl_lambda * wdl_target + (1.0 - wdl_lambda) * eval_target).astype(np.float32)


class Nnue(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.ft = nn.EmbeddingBag(INPUTS + 1, HIDDEN, mode="sum", padding_idx=PAD)
        self.ft_bias = nn.Parameter(torch.zeros(HIDDEN))
        self.out = nn.Linear(2 * HIDDEN, 1)
        nn.init.normal_(self.ft.weight, std=0.05)
        with torch.no_grad():
            self.ft.weight[PAD].zero_()

    def forward(self, us: torch.Tensor, them: torch.Tensor) -> torch.Tensor:
        a = self.ft(us) + self.ft_bias
        b = self.ft(them) + self.ft_bias
        x = torch.cat([a, b], dim=1).clamp(0.0, 1.0).square()  # SCReLU
        return self.out(x).squeeze(1)  # en unidades de SCALE centipeones

    def clip(self) -> None:
        # Los pesos deben caber en int16 tras cuantizar (y la salida en el rango seguro de QB)
        with torch.no_grad():
            self.ft.weight.clamp_(-127 / 64, 127 / 64)
            self.out.weight.clamp_(-127 / QB, 127 / QB)


def export(model: Nnue, path: Path) -> None:
    ft_w = model.ft.weight.detach().cpu().numpy()[:INPUTS]
    ft_b = model.ft_bias.detach().cpu().numpy()
    out_w = model.out.weight.detach().cpu().numpy().reshape(-1)
    out_b = float(model.out.bias.detach().cpu().numpy()[0])

    q = lambda a, s: np.clip(np.round(a * s), -32768, 32767).astype("<i2")
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"NNUE")
        f.write(struct.pack("<II", 1, HIDDEN))
        f.write(q(ft_w, QA).tobytes())
        f.write(q(ft_b, QA).tobytes())
        f.write(q(out_w, QB).tobytes())
        f.write(struct.pack("<i", int(round(out_b * QA * QB))))
    print(f"Red exportada a {path} ({path.stat().st_size:,} bytes)")


def fen_features(fen: str) -> tuple[list[int], list[int]]:
    """Para comprobar la paridad con la implementación C++ sobre FEN concretas."""
    placement, side = fen.split()[:2]
    us, them = [], []
    for i, row in enumerate(placement.split("/")):
        rank, file = 7 - i, 0
        for ch in row:
            if ch.isdigit():
                file += int(ch)
                continue
            pc = "PNBRQKpnbrqk".index(ch)
            sq = rank * 8 + file
            w, b = pc * 64 + sq, ((pc + 6) % 12) * 64 + (sq ^ 56)
            us.append(w if side == "w" else b)
            them.append(b if side == "w" else w)
            file += 1
    return us, them


def quantized_eval(path: Path, fen: str) -> int:
    """Evaluación entera idéntica a nnue::evaluate, leyendo la red exportada."""
    raw = path.read_bytes()
    off = 12
    ft_w = np.frombuffer(raw, "<i2", INPUTS * HIDDEN, off).reshape(INPUTS, HIDDEN).astype(np.int64)
    off += INPUTS * HIDDEN * 2
    ft_b = np.frombuffer(raw, "<i2", HIDDEN, off).astype(np.int64)
    off += HIDDEN * 2
    out_w = np.frombuffer(raw, "<i2", 2 * HIDDEN, off).astype(np.int64)
    off += 4 * HIDDEN
    out_b = struct.unpack_from("<i", raw, off)[0]
    us, them = fen_features(fen)
    acc_us = (ft_b + ft_w[us].sum(0)).astype(np.int16).astype(np.int64)
    acc_them = (ft_b + ft_w[them].sum(0)).astype(np.int16).astype(np.int64)
    s = lambda v, w: int((np.clip(v, 0, QA) ** 2 * w).sum())
    # Divisiones enteras truncadas hacia cero, igual que en C++
    tdiv = lambda a, b: -(-a // b) if (a < 0) != (b < 0) else a // b
    out = tdiv(s(acc_us, out_w[:HIDDEN]) + s(acc_them, out_w[HIDDEN:]), QA) + out_b
    return tdiv(out * SCALE, QA * QB)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, nargs="+", default=[Path("training/data/positions.bin")])
    ap.add_argument("--out", type=Path, default=Path("nets/default.nnue"))
    ap.add_argument("--epochs", type=int, default=40)
    ap.add_argument("--batch", type=int, default=16384)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--wdl", type=float, default=0.3, help="peso del resultado frente a la evaluación")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--check-fen", action="append", default=[], help="imprime la evaluación cuantizada de estas FEN")
    args = ap.parse_args()

    if args.check_fen:
        for fen in args.check_fen:
            print(f"{quantized_eval(args.out, fen):6d}  {fen}")
        return

    torch.manual_seed(args.seed)
    rng = np.random.default_rng(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Dispositivo: {device}")

    data = load_positions(args.data)
    rng.shuffle(data)
    us, them = features(data)
    y = targets(data, args.wdl)

    n_val = max(len(data) // 50, 1)
    to_dev = lambda a, dt: torch.from_numpy(a).to(device=device, dtype=dt)
    us_t, them_t, y_t = to_dev(us, torch.int32), to_dev(them, torch.int32), to_dev(y, torch.float32)
    tr = slice(n_val, None)
    va = slice(0, n_val)

    model = Nnue().to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.0)
    n_train = len(data) - n_val
    steps_per_epoch = math.ceil(n_train / args.batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=args.lr, total_steps=args.epochs * steps_per_epoch, pct_start=0.05
    )

    def loss_fn(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        return (torch.sigmoid(pred) - target).abs().pow(2.5).mean()

    best = float("inf")
    for epoch in range(1, args.epochs + 1):
        t0 = time.time()
        model.train()
        perm = torch.randperm(n_train, device=device) + n_val
        total = 0.0
        for i in range(steps_per_epoch):
            idx = perm[i * args.batch : (i + 1) * args.batch]
            loss = loss_fn(model(us_t[idx], them_t[idx]), y_t[idx])
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            model.clip()
            total += loss.item()

        model.eval()
        with torch.no_grad():
            val = 0.0
            for j in range(0, n_val, 65536):
                s = slice(j, min(j + 65536, n_val))
                val += loss_fn(model(us_t[va][s], them_t[va][s]), y_t[va][s]).item() * (s.stop - s.start)
            val /= n_val
        print(f"época {epoch:3d}  train {total / steps_per_epoch:.6f}  val {val:.6f}  ({time.time() - t0:.1f}s)")
        if val < best:
            best = val
            export(model, args.out)

    print(f"Mejor pérdida de validación: {best:.6f}")


if __name__ == "__main__":
    main()
