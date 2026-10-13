"""Un moteur léger pour le modèle de Stanford (architecture GPT-2), fait pour le temps réel.

Transformers est pensé pour tout faire, et chaque pas d'écriture y coûte environ 27 ms sur la carte
graphique de Vincent, surtout en préparatifs. Ici, les poids sont rangés une fois, la mémoire du passé
(le cache) est réservée d'avance, et chaque pas ne fait que les calculs nécessaires.
Les calculs sont ceux de GPT-2 avec les réglages du modèle : attention divisée en plus par le numéro
de la couche (scale_attn_by_inverse_layer_idx), GELU « tanh ».

    uv run python moteur.py   # vérifie qu'il calcule comme transformers, et chronomètre un pas
"""

import math

import torch
import torch.nn.functional as F

CONTEXTE = 1024


class Moteur:
    def __init__(self, modele_hf, type_=torch.float16):
        cfg = modele_hf.config
        sd = {k: v.detach().to("cuda", type_) for k, v in modele_hf.state_dict().items()}
        self.type, self.couches, self.tetes, self.dim = type_, cfg.n_layer, cfg.n_head, cfg.n_embd
        self.dh = self.dim // self.tetes
        self.inverse = cfg.scale_attn_by_inverse_layer_idx
        self.wte, self.wpe = sd["transformer.wte.weight"], sd["transformer.wpe.weight"]
        p = lambda i, n: sd[f"transformer.h.{i}.{n}"]
        self.c = [{k: p(i, n) for k, n in (("ln1w", "ln_1.weight"), ("ln1b", "ln_1.bias"), ("aw", "attn.c_attn.weight"),
                                          ("ab", "attn.c_attn.bias"), ("pw", "attn.c_proj.weight"), ("pb", "attn.c_proj.bias"),
                                          ("ln2w", "ln_2.weight"), ("ln2b", "ln_2.bias"), ("fw", "mlp.c_fc.weight"),
                                          ("fb", "mlp.c_fc.bias"), ("mw", "mlp.c_proj.weight"), ("mb", "mlp.c_proj.bias"))}
                  for i in range(self.couches)]
        self.lnfw, self.lnfb = sd["transformer.ln_f.weight"], sd["transformer.ln_f.bias"]
        self.k = torch.zeros(self.couches, 1, self.tetes, CONTEXTE, self.dh, device="cuda", dtype=type_)
        self.v = torch.zeros_like(self.k)
        self.n = 0  # positions déjà lues
        # Pas d'un seul jeton rejoué d'un bloc (CUDA graph) : sur cette carte, lancer les ~180 petits calculs
        # un par un coûte 20 ms ; rejoués ensemble, quelques millisecondes.
        self.jeton = torch.zeros(1, dtype=torch.long, device="cuda")
        self.position = torch.zeros(1, dtype=torch.long, device="cuda")
        self.visible = torch.zeros(1, 1, 1, CONTEXTE, dtype=torch.bool, device="cuda")  # positions lues
        self.sortie = torch.zeros(self.wte.shape[0], device="cuda")
        flux = torch.cuda.Stream()
        flux.wait_stream(torch.cuda.current_stream())
        with torch.cuda.stream(flux):
            for _ in range(3):  # échauffement avant capture
                self._un_pas()
        torch.cuda.current_stream().wait_stream(flux)
        self.graphe = torch.cuda.CUDAGraph()
        with torch.cuda.graph(self.graphe):
            self._un_pas()
        self.oublier()

    def oublier(self):
        self.n = 0
        self.visible.zero_()

    @torch.no_grad()
    def _un_pas(self):
        x = self.wte[self.jeton] + self.wpe[self.position]
        for l, c in enumerate(self.c):
            h = F.layer_norm(x, (self.dim,), c["ln1w"], c["ln1b"], 1e-5)
            q, kk, vv = (h @ c["aw"] + c["ab"]).split(self.dim, -1)
            self.k[l].index_copy_(2, self.position, kk.view(1, self.tetes, 1, self.dh))
            self.v[l].index_copy_(2, self.position, vv.view(1, self.tetes, 1, self.dh))
            echelle = 1 / (math.sqrt(self.dh) * ((l + 1) if self.inverse else 1))
            a = F.scaled_dot_product_attention(q.view(1, self.tetes, 1, self.dh), self.k[l], self.v[l],
                                               attn_mask=self.visible, scale=echelle)
            x = x + a.reshape(1, self.dim) @ c["pw"] + c["pb"]
            h = F.layer_norm(x, (self.dim,), c["ln2w"], c["ln2b"], 1e-5)
            x = x + F.gelu(h @ c["fw"] + c["fb"], approximate="tanh") @ c["mw"] + c["mb"]
        x = F.layer_norm(x[0], (self.dim,), self.lnfw, self.lnfb, 1e-5)
        self.sortie.copy_((x @ self.wte.T).float())

    def pas(self, jeton: int) -> torch.Tensor:
        """Lit un seul jeton à la suite (rapide) ; rend les logits (float32)."""
        if self.n >= CONTEXTE:
            raise ValueError("contexte plein")
        self.jeton.fill_(jeton)
        self.position.fill_(self.n)
        self.visible[..., self.n] = True
        self.graphe.replay()
        self.n += 1
        return self.sortie

    @torch.no_grad()
    def lire(self, jetons: list[int]) -> torch.Tensor:
        """Lit de nouveaux jetons à la suite de ceux déjà lus ; rend les logits du dernier (float32)."""
        k, debut = len(jetons), self.n
        if debut + k > CONTEXTE:
            raise ValueError("contexte plein")
        ids = torch.tensor(jetons, device="cuda")
        x = self.wte[ids] + self.wpe[debut:debut + k]
        masque = None
        if k > 1:  # chaque nouveau jeton voit le passé et les nouveaux jetons avant lui
            masque = torch.ones(k, debut + k, device="cuda", dtype=torch.bool).tril(debut)
        for l, c in enumerate(self.c):
            h = F.layer_norm(x, (self.dim,), c["ln1w"], c["ln1b"], 1e-5)
            q, kk, vv = (h @ c["aw"] + c["ab"]).split(self.dim, -1)
            forme = lambda t: t.view(k, self.tetes, self.dh).transpose(0, 1).unsqueeze(0)
            self.k[l, :, :, debut:debut + k] = forme(kk)
            self.v[l, :, :, debut:debut + k] = forme(vv)
            echelle = 1 / (math.sqrt(self.dh) * ((l + 1) if self.inverse else 1))
            a = F.scaled_dot_product_attention(forme(q), self.k[l, :, :, :debut + k], self.v[l, :, :, :debut + k],
                                               attn_mask=masque, scale=echelle)
            x = x + a[0].transpose(0, 1).reshape(k, self.dim) @ c["pw"] + c["pb"]
            h = F.layer_norm(x, (self.dim,), c["ln2w"], c["ln2b"], 1e-5)
            x = x + F.gelu(h @ c["fw"] + c["fb"], approximate="tanh") @ c["mw"] + c["mb"]
        self.visible[..., debut:debut + k] = True
        self.n += k
        x = F.layer_norm(x[-1], (self.dim,), self.lnfw, self.lnfb, 1e-5)
        return (x @ self.wte.T).float()


if __name__ == "__main__":
    import time
    from transformers import AutoModelForCausalLM

    hf = AutoModelForCausalLM.from_pretrained("stanford-crfm/music-small-800k").cuda().eval()
    m = Moteur(hf, torch.float32)
    x = torch.randint(0, 27000, (1, 700), device="cuda")
    with torch.no_grad():
        attendu = hf(x).logits[0]
    obtenu = m.lire(x[0, :690].tolist())
    ecarts = [float((obtenu - attendu[689]).abs().max())]
    for i in range(690, 695):
        ecarts.append(float((m.lire([int(x[0, i])]) - attendu[i]).abs().max()))
    for i in range(695, 700):
        ecarts.append(float((m.pas(int(x[0, i])) - attendu[i]).abs().max()))
    print("écart maximal avec transformers (float32) :", max(ecarts))
    for t in (torch.float32, torch.float16):
        m = Moteur(hf, t)
        m.lire(x[0, :690].tolist())
        torch.cuda.synchronize()
        t0 = time.time()
        for i in range(100):
            lg = m.pas(123)
            int(torch.multinomial(torch.softmax(lg, -1), 1))
        torch.cuda.synchronize()
        print(t, "pas :", round((time.time() - t0) * 10, 2), "ms")
