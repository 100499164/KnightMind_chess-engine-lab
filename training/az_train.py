"""Entrenamiento de la red de política y valor del motor AlphaZero-lite.

Aprendizaje supervisado sobre partidas del motor alfa-beta contra sí mismo (`chess_cli datagen
--format policy`): la cabeza de política aprende la jugada elegida por la búsqueda y la de valor,
una mezcla del resultado de la partida y de la evaluación. Exporta la red en float16 con la
normalización por lotes fusionada, en el formato que carga nn/resnet.cpp.

Uso:
    python training/az_train.py --data training/data/policy.bin --out nets/default.az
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
import torch.nn.functional as F

PLANES = 17
RECORD = np.dtype(
    [
        ("squares", "u1", 32),
        ("pieces", "u1", 32),
        ("score", "<i2"),
        ("result", "i1"),
        ("stm", "u1"),
        ("move", "<u2"),
        ("castling", "u1"),
        ("ep", "u1"),
    ]
)
assert RECORD.itemsize == 72


class Block(nn.Module):
    def __init__(self, f: int) -> None:
        super().__init__()
        self.c1 = nn.Conv2d(f, f, 3, padding=1, bias=False)
        self.b1 = nn.BatchNorm2d(f)
        self.c2 = nn.Conv2d(f, f, 3, padding=1, bias=False)
        self.b2 = nn.BatchNorm2d(f)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = F.relu(self.b1(self.c1(x)))
        return F.relu(x + self.b2(self.c2(y)))


class AzNet(nn.Module):
    def __init__(self, filters: int, blocks: int) -> None:
        super().__init__()
        self.filters, self.nblocks = filters, blocks
        self.inp = nn.Conv2d(PLANES, filters, 3, padding=1, bias=False)
        self.inp_bn = nn.BatchNorm2d(filters)
        self.blocks = nn.ModuleList(Block(filters) for _ in range(blocks))
        self.p1 = nn.Conv2d(filters, filters, 1, bias=False)
        self.p1_bn = nn.BatchNorm2d(filters)
        self.p2 = nn.Conv2d(filters, 64, 1)
        self.v1 = nn.Conv2d(filters, 8, 1, bias=False)
        self.v1_bn = nn.BatchNorm2d(8)
        self.v2 = nn.Linear(8 * 64, 128)
        self.v3 = nn.Linear(128, 1)

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        x = F.relu(self.inp_bn(self.inp(x)))
        for b in self.blocks:
            x = b(x)
        p = self.p2(F.relu(self.p1_bn(self.p1(x))))           # (B, 64=destino, 8, 8=origen)
        p = p.permute(0, 2, 3, 1).reshape(-1, 64 * 64)          # índice origen*64 + destino
        v = F.relu(self.v1_bn(self.v1(x))).flatten(1)
        v = torch.tanh(self.v3(F.relu(self.v2(v)))).squeeze(1)
        return p, v


def encode(batch: dict[str, torch.Tensor]) -> tuple[torch.Tensor, torch.Tensor]:
    """Planos de entrada (desde el bando al turno) e índice de política. Igual que resnet::Evaluator."""
    sq = batch["squares"].long()
    pc = batch["pieces"].long()
    black = batch["stm"].long() == 1
    flip = (black.long() * 56)[:, None]
    n = sq.shape[0]

    color = pc // 6
    ours = color == black.long()[:, None]
    plane = (pc % 6) + torch.where(ours, 0, 6)
    plane = torch.where(pc == 12, torch.full_like(plane, PLANES), plane)  # huecos -> plano basura
    idx = plane * 64 + (sq ^ flip)
    x = torch.zeros(n, (PLANES + 1) * 64, device=sq.device)
    x.scatter_(1, idx, 1.0)
    x = x[:, : PLANES * 64].view(n, PLANES, 64)

    cr = batch["castling"].long()
    bit = lambda b: ((cr >> b) & 1).float()
    our_oo = torch.where(black, bit(2), bit(0))
    our_ooo = torch.where(black, bit(3), bit(1))
    their_oo = torch.where(black, bit(0), bit(2))
    their_ooo = torch.where(black, bit(1), bit(3))
    for i, flag in enumerate((our_oo, our_ooo, their_oo, their_ooo)):
        x[:, 12 + i, :] = flag[:, None]
    ep = batch["ep"].long()
    has_ep = ep < 64
    if has_ep.any():
        rows = torch.nonzero(has_ep).squeeze(1)
        x[rows, 16, (ep[rows] ^ flip[rows, 0])] = 1.0

    mv = batch["move"].long()
    frm = (mv & 63) ^ flip[:, 0]
    to = ((mv >> 6) & 63) ^ flip[:, 0]
    return x.view(n, PLANES, 8, 8), frm * 64 + to


def value_target(batch: dict[str, torch.Tensor], lam: float) -> torch.Tensor:
    sign = torch.where(batch["stm"] == 0, 1.0, -1.0)
    score = batch["score"].float() * sign
    result = batch["result"].float() * sign
    return lam * result + (1 - lam) * (2 * torch.sigmoid(score / 400) - 1)


def fold(conv: nn.Conv2d, bn: nn.BatchNorm2d | None) -> tuple[np.ndarray, np.ndarray]:
    w = conv.weight.detach().float().cpu()
    b = conv.bias.detach().float().cpu() if conv.bias is not None else torch.zeros(w.shape[0])
    if bn is not None:
        scale = bn.weight.detach().float().cpu() / torch.sqrt(bn.running_var.float().cpu() + bn.eps)
        w = w * scale[:, None, None, None]
        b = (b - bn.running_mean.float().cpu()) * scale + bn.bias.detach().float().cpu()
    return w.numpy(), b.numpy()


def export(model: AzNet, path: Path) -> None:
    model.eval()
    tensors: list[np.ndarray] = []
    add = lambda wb: tensors.extend(wb)
    add(fold(model.inp, model.inp_bn))
    for blk in model.blocks:
        add(fold(blk.c1, blk.b1))
        add(fold(blk.c2, blk.b2))
    add(fold(model.p1, model.p1_bn))
    add(fold(model.p2, None))
    add(fold(model.v1, model.v1_bn))
    for lin in (model.v2, model.v3):
        tensors += [lin.weight.detach().float().cpu().numpy(), lin.bias.detach().float().cpu().numpy()]
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"AZNT")
        f.write(struct.pack("<III", 1, model.filters, model.nblocks))
        for t in tensors:
            f.write(t.astype("<f2").tobytes())
    print(f"Red exportada a {path} ({path.stat().st_size:,} bytes)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=Path("training/data/policy.bin"))
    ap.add_argument("--out", type=Path, default=Path("nets/default.az"))
    ap.add_argument("--checkpoint", type=Path, default=Path("training/data/az.pt"))
    ap.add_argument("--filters", type=int, default=64)
    ap.add_argument("--blocks", type=int, default=6)
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--batch", type=int, default=2048)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--wdl", type=float, default=0.5, help="peso del resultado en el objetivo de valor")
    ap.add_argument("--value-weight", type=float, default=1.5)
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    raw = np.fromfile(args.data, dtype=RECORD)
    np.random.default_rng(args.seed).shuffle(raw)
    print(f"{len(raw):,} posiciones · dispositivo {device}")
    # uint16 no se puede indexar en CUDA: la jugada se guarda como int32
    as_tensor = lambda a: torch.from_numpy(np.ascontiguousarray(a.astype(np.int32) if a.dtype == np.uint16 else a))
    data = {k: as_tensor(raw[k]).to(device) for k in RECORD.names}
    n_val = max(len(raw) // 50, 1)
    n_train = len(raw) - n_val

    model = AzNet(args.filters, args.blocks).to(device).to(memory_format=torch.channels_last)
    print(f"Parámetros: {sum(p.numel() for p in model.parameters()):,}")
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    steps = math.ceil(n_train / args.batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=args.epochs * steps, pct_start=0.1)

    def batch_at(idx: torch.Tensor) -> dict[str, torch.Tensor]:
        return {k: v[idx] for k, v in data.items()}

    def run(idx: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        b = batch_at(idx)
        x, target = encode(b)
        with torch.autocast(device_type=device.type, dtype=torch.bfloat16, enabled=device.type == "cuda"):
            logits, v = model(x.to(memory_format=torch.channels_last))
        p_loss = F.cross_entropy(logits.float(), target)
        v_loss = F.mse_loss(v.float(), value_target(b, args.wdl))
        acc = (logits.argmax(1) == target).float().mean()
        return p_loss, v_loss, acc

    best = float("inf")
    for epoch in range(1, args.epochs + 1):
        t0 = time.time()
        model.train()
        perm = torch.randperm(n_train, device=device) + n_val
        tp = tv = 0.0
        for i in range(steps):
            p_loss, v_loss, _ = run(perm[i * args.batch : (i + 1) * args.batch])
            loss = p_loss + args.value_weight * v_loss
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            tp += p_loss.item()
            tv += v_loss.item()

        model.eval()
        vp = vv = va = 0.0
        chunks = 0
        with torch.no_grad():
            for j in range(0, n_val, 8192):
                idx = torch.arange(j, min(j + 8192, n_val), device=device)
                p_loss, v_loss, acc = run(idx)
                vp, vv, va, chunks = vp + p_loss.item(), vv + v_loss.item(), va + acc.item(), chunks + 1
        vp, vv, va = vp / chunks, vv / chunks, va / chunks
        print(
            f"época {epoch:2d}  política {tp / steps:.3f}/{vp:.3f}  valor {tv / steps:.4f}/{vv:.4f}  "
            f"acierto {va * 100:.1f}%  ({time.time() - t0:.0f}s)"
        )
        score = vp + args.value_weight * vv
        if score < best:
            best = score
            export(model, args.out)
            torch.save(model.state_dict(), args.checkpoint)


if __name__ == "__main__":
    main()
