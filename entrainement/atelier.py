"""L'atelier : spécialise le cerveau (le modèle de Stanford) sur les exemples de l'usine, sur ta carte graphique.

Ce qu'il fait, dans l'ordre :
1. il fait passer l'examen au modèle de départ (v0), sur les morceaux mis de côté, jamais appris ;
2. il lui fait relire les exemples, lot après lot : à chaque note, le modèle devine ce que joue le vrai
   musicien, on mesure son erreur, et on corrige un peu ses 128 millions de réglages dans le bon sens ;
3. régulièrement, il repasse l'examen : on garde la meilleure version, et on s'arrête quand il ne progresse plus ;
4. à la fin : une nouvelle version (v1, v2…) dans %USERPROFILE%\\jam-ia\\modeles\\cerveau, son bulletin,
   une ligne dans le carnet de bord (CARNET.md) et un extrait à écouter. L'appli la prend au prochain lancement.
Il sauvegarde son travail régulièrement : coupé en route, il reprend où il en était.

    uv run python atelier.py           # entraîne (ou reprend)
    uv run python atelier.py --essai   # quelques pas, pour vérifier que tout marche (rien n'est gardé)
"""

import ctypes
import json
import math
import os
import shutil
import socket
import sys
import time
from datetime import datetime, timedelta

import numpy as np
import torch
import torch.nn.functional as F
from anticipation.vocab import CONTROL_OFFSET, DUR_OFFSET, NOTE_OFFSET, REST
from tqdm import tqdm
from transformers import AutoModelForCausalLM

import usine
from direct import MODELES, version_actuelle
from reseau import APPLI

LOT = 32  # exemples lus avant chaque correction
EPOQUES = 2  # relectures complètes des exemples, au plus (on repart de la dernière version)
APPRENTISSAGE = 5e-5  # taille des corrections (après un échauffement, elle décroît en douceur)
ECHAUFFEMENT = 100
EXAMEN = 250  # pas entre deux examens
PATIENCE = 3  # examens sans progrès avant de s'arrêter
BASSE_EN_PLUS = 3  # les exemples de contrebasse, bien moins nombreux, sont relus trois fois par époque
EN_COURS, MEILLEUR = MODELES / "en-cours", MODELES / "meilleur"
JOURNAL = MODELES / "journal.txt"  # ce qui s'est passé, même si la fenêtre a été fermée
ROLES = ("piano", "contrebasse", "soliste")


def rester_eveille(oui: bool):
    """Empêche Windows de mettre l'ordinateur en veille tant que l'atelier travaille (rien n'est réglé dans Windows)."""
    if os.name == "nt":
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | (0x00000001 if oui else 0))


def appli_ouverte():
    """Le serveur du cerveau (lancé avec l'appli) occupe la carte graphique."""
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", 8765)) == 0


def pertes(modele, x):
    """L'erreur du modèle sur ce que joue le musicien : pas sur la grille ni le soliste, qu'il lit sans les écrire.
    Rend aussi ses prédictions (seulement parmi les jetons d'événements) et les bonnes réponses."""
    entree, cible = x[:, :-1], x[:, 1:]
    garde = cible < CONTROL_OFFSET
    with torch.autocast("cuda", dtype=torch.bfloat16):
        h = modele.transformer(input_ids=entree).last_hidden_state[garde]
        logits = F.linear(h, modele.lm_head.weight[:CONTROL_OFFSET]).float()
    cible = cible[garde]
    return F.cross_entropy(logits, cible), logits, cible


@torch.no_grad()
def examiner(modele, x, roles, taille=8):
    """Par musicien : l'erreur moyenne, la part des notes devinées exactement, et des heures devinées à 30 ms près."""
    modele.eval()
    resultats = {}
    for numero, role in enumerate(ROLES):
        lots = x[roles == numero]
        erreur = n = justes = notes = bien_places = heures = 0
        for i in range(0, len(lots), taille):
            perte, logits, cible = pertes(modele, torch.from_numpy(lots[i:i + taille].astype(np.int64)).cuda())
            erreur += perte.item() * len(cible)
            n += len(cible)
            est_note = (cible >= NOTE_OFFSET) & (cible < REST)
            devine = logits[est_note][:, NOTE_OFFSET:REST + 1].argmax(-1) + NOTE_OFFSET
            justes += int((devine == cible[est_note]).sum())
            notes += int(est_note.sum())
            est_heure = cible < DUR_OFFSET
            devine = logits[est_heure][:, :DUR_OFFSET].argmax(-1)
            bien_places += int(((devine - cible[est_heure]).abs() <= 3).sum())
            heures += int(est_heure.sum())
        resultats[role] = {"erreur": erreur / max(1, n), "notes": justes / max(1, notes), "placement": bien_places / max(1, heures)}
    modele.train()
    return resultats


def un_pas(modele, optimiseur, x, lot, etat):
    """Une correction : le lot est lu par petits paquets (autant que la mémoire de la carte en tient)."""
    while True:
        try:
            optimiseur.zero_grad(set_to_none=True)
            total = 0.0
            for i in range(0, len(lot), etat["par_paquet"]):
                paquet = torch.from_numpy(x[lot[i:i + etat["par_paquet"]]].astype(np.int64)).cuda()
                perte = pertes(modele, paquet)[0] * len(paquet) / len(lot)
                perte.backward()
                total += perte.item()
            torch.nn.utils.clip_grad_norm_(modele.parameters(), 1.0)
            optimiseur.step()
            return total
        except torch.cuda.OutOfMemoryError:
            optimiseur.zero_grad(set_to_none=True)
            torch.cuda.empty_cache()
            if etat["par_paquet"] > 1:
                etat["par_paquet"] //= 2
            elif not modele.is_gradient_checkpointing:
                modele.gradient_checkpointing_enable()  # plus lent, mais bien moins gourmand
            else:
                sys.exit("La carte graphique manque de mémoire, même exemple par exemple : ferme les autres programmes.")
            tqdm.write(f"Mémoire de la carte pleine : {etat['par_paquet']} exemple(s) à la fois"
                       f"{', en économie de mémoire' if modele.is_gradient_checkpointing else ''}.")


def sauvegarder(modele, optimiseur, planning, etat):
    """Tout ce qu'il faut pour reprendre ; écrit à côté puis mis en place, pour ne jamais laisser de sauvegarde à moitié."""
    provisoire = MODELES / "en-cours.tmp"
    shutil.rmtree(provisoire, ignore_errors=True)
    modele.save_pretrained(provisoire)
    torch.save({"optimiseur": optimiseur.state_dict(), "planning": planning.state_dict(), "etat": etat}, provisoire / "etat.pt")
    shutil.rmtree(EN_COURS, ignore_errors=True)
    provisoire.rename(EN_COURS)


def duree(secondes: float):
    h, m = divmod(round(secondes / 60), 60)
    return f"{h} h {m:02d}" if h else f"{m} min"


def pc(v: float):
    return f"{100 * v:.0f} %"


def noter(texte: str):
    """Écrit à l'écran et dans le journal, avec l'heure."""
    tqdm.write(texte)
    with JOURNAL.open("a", encoding="utf-8") as f:
        f.write(f"{datetime.now():%d/%m %H:%M} {texte}\n")


def afficher(titre, resultats):
    noter(titre + " · ".join(f"{role} : notes {pc(r['notes'])}, placement {pc(r['placement'])}, erreur {r['erreur']:.3f}"
                                   for role, r in resultats.items()))


def entrainer(essai=False):
    if not torch.cuda.is_available():
        sys.exit("Aucune carte graphique NVIDIA utilisable : l'entraînement en a besoin.")
    if appli_ouverte():
        sys.exit("L'appli tourne encore (la fenêtre « Cerveau du groupe ») : ferme-la d'abord, "
                 "la carte graphique ne peut pas jouer et apprendre en même temps.")
    rapport = usine.a_jour()
    if not rapport:
        sys.exit("Les exemples ne sont pas prêts : lance d'abord usine.py (entrainer.bat le fait).")
    x = np.load(usine.SORTIE / "exemples.npy", mmap_mode="r")
    roles = np.load(usine.SORTIE / "exemples-roles.npy")
    xv, rv = np.load(usine.SORTIE / "validation.npy"), np.load(usine.SORTIE / "validation-roles.npy")
    if essai:  # un petit examen : 24 exemples par musicien
        garde = np.concatenate([np.flatnonzero(rv == r)[:24] for r in range(len(ROLES))])
        xv, rv = xv[garde], rv[garde]
    MODELES.mkdir(parents=True, exist_ok=True)
    rester_eveille(True)
    if not essai:
        noter("Début de l'entraînement.")
    torch.manual_seed(0)
    torch.backends.cuda.matmul.allow_tf32 = True
    reprise = not essai and (EN_COURS / "etat.pt").exists()
    # On repart de la dernière version (ou du modèle de Stanford) : ce qu'elle sait déjà n'est pas réappris.
    depart, chemin = version_actuelle()
    modele = AutoModelForCausalLM.from_pretrained(EN_COURS if reprise else chemin, attn_implementation="sdpa").cuda().train()
    modele.config.use_cache = False
    optimiseur = torch.optim.AdamW(modele.parameters(), lr=APPRENTISSAGE, betas=(0.9, 0.95), weight_decay=0.01, fused=True)
    indices = np.concatenate([np.flatnonzero(roles == 0), np.flatnonzero(roles == 2)] + [np.flatnonzero(roles == 1)] * BASSE_EN_PLUS)
    lot = 8 if essai else LOT
    par_epoque = len(indices) // lot
    total = 12 if essai else EPOQUES * par_epoque
    rythme = lambda p: min(1, (p + 1) / ECHAUFFEMENT) * (0.1 + 0.45 * (1 + math.cos(math.pi * min(1, p / total))))
    planning = torch.optim.lr_scheduler.LambdaLR(optimiseur, rythme)
    # Exemples lus d'un coup par la carte : au-delà de ce que tient sa mémoire, Windows déborde sur la mémoire
    # de l'ordinateur sans prévenir, et tout ralentit (mesuré sur la RTX 4050 6 Go : 2 à la fois, 3,5 s par pas).
    par_paquet = 2 if torch.cuda.get_device_properties(0).total_memory < 8 * 2**30 else 4
    etat = {"pas": 0, "depart": None, "nom_depart": depart, "meilleur": None, "sans_progres": 0, "secondes": 0.0, "par_paquet": par_paquet}
    if reprise:
        sauve = torch.load(EN_COURS / "etat.pt", weights_only=False)
        optimiseur.load_state_dict(sauve["optimiseur"])
        planning.load_state_dict(sauve["planning"])
        etat = sauve["etat"]
        if etat.get("fini"):  # coupé pendant la publication : on la refait
            del modele, optimiseur
            torch.cuda.empty_cache()
            return publier(etat, rapport)
        print(f"Reprise au pas {etat['pas']} sur {total} ({duree(etat['secondes'])} de travail déjà fait).")
    if etat["depart"] is None:
        print(f"Examen de la version de départ ({depart}) sur les morceaux mis de côté…")
        etat["depart"] = examiner(modele, xv, rv)
        afficher(f"  {depart} · ", etat["depart"])
    print(f"{len(x)} exemples ({len(indices)} lectures par époque, contrebasse relue {BASSE_EN_PLUS} fois), "
          f"{par_epoque} pas par époque, {EPOQUES} époques au plus, sur {torch.cuda.get_device_name(0)}.")
    debut, moyenne = time.time(), None
    secondes_avant = etat["secondes"]
    barre = tqdm(total=total, initial=etat["pas"], unit=" pas", dynamic_ncols=True)
    try:
        while etat["pas"] < total:
            epoque, p = divmod(etat["pas"], par_epoque)
            ordre = np.random.default_rng(epoque).permutation(indices)
            perte = un_pas(modele, optimiseur, x, np.sort(ordre[p * lot:(p + 1) * lot]), etat)
            planning.step()
            etat["pas"] += 1
            etat["secondes"] = secondes_avant + time.time() - debut
            moyenne = perte if moyenne is None else 0.98 * moyenne + 0.02 * perte
            barre.update(1)
            barre.set_postfix(erreur=f"{moyenne:.3f}", epoque=epoque + 1)
            if etat["pas"] == 20 and not essai:
                reste = (total - etat["pas"]) * (time.time() - debut) / 20
                noter(f"Fin au plus tard vers {(datetime.now() + timedelta(seconds=reste)):%H:%M} "
                           f"(dans {duree(reste)}) ; il s'arrête plus tôt s'il ne progresse plus.")
            if essai or (etat["pas"] % EXAMEN and etat["pas"] < total):
                continue
            resultats = examiner(modele, xv, rv)
            score = sum(r["erreur"] for r in resultats.values()) / len(ROLES)  # chaque musicien compte autant
            if etat["meilleur"] is None or score < etat["meilleur"]["score"] - 1e-4:
                etat["meilleur"] = {"score": score, "pas": etat["pas"], "examen": resultats}
                etat["sans_progres"] = 0
                modele.save_pretrained(MEILLEUR)
                afficher(f"Pas {etat['pas']} · meilleur jusqu'ici · ", resultats)
            else:
                etat["sans_progres"] += 1
                afficher(f"Pas {etat['pas']} · pas mieux ({etat['sans_progres']}/{PATIENCE}) · ", resultats)
            etat["fini"] = etat["sans_progres"] >= PATIENCE or etat["pas"] >= total
            sauvegarder(modele, optimiseur, planning, etat)  # à chaque examen : une coupure ne perd jamais plus de 250 pas
            if etat["fini"]:
                break
    except BaseException as e:
        if not essai:
            noter(f"Arrêt au pas {etat['pas']} : {type(e).__name__} {e}")
        raise
    finally:
        barre.close()
        rester_eveille(False)
    if essai:
        afficher("Essai · ", examiner(modele, xv, rv))
        par_pas = etat["secondes"] / total * LOT / lot
        complet = EPOQUES * (len(indices) // LOT) * par_pas
        print(f"Essai réussi : {etat['par_paquet']} exemple(s) à la fois, mémoire de la carte utilisée au plus "
              f"{torch.cuda.max_memory_allocated() / 2**30:.1f} Go. Un entraînement complet durerait au plus {duree(complet)}.")
        return
    del modele, optimiseur
    torch.cuda.empty_cache()
    publier(etat, rapport)


def publier(etat, rapport):
    """La meilleure version devient vN : son bulletin, une ligne au carnet, un extrait à écouter."""
    import serveur
    numero = max((int(p.name[1:]) for p in MODELES.glob("v*") if p.name[1:].isdigit()), default=0)
    if MEILLEUR.exists():
        numero += 1
        MEILLEUR.rename(MODELES / f"v{numero}")
    elif not numero:
        sys.exit("Aucune version à publier : relance l'entraînement.")
    nom = f"v{numero}"
    dossier = MODELES / nom
    sources = rapport["sources"]
    piano, basse = sources["Jazz Trio Database (piano)"], sources["Weimar Jazz Database (contrebasse)"]
    donnees = (f"{piano['heures']:.0f} h de trios (le piano de la Jazz Trio Database, accompagnement et main droite) "
               f"et {basse['heures']} h de solos de la Weimar Jazz Database (soliste et contrebasse)"
               + (f", et {jamendo['heures']} h de jazz enregistré (Jamendo, contrebasse séparée par Demucs)"
                  if (jamendo := sources.get("Jamendo (contrebasse séparée par Demucs)", {})).get("heures") else "")
               + ", dans plusieurs tonalités")
    avant, apres = etat["depart"], etat["meilleur"]["examen"]
    print("Un extrait pour l'oreille : Autumn Leaves, 16 mesures…")
    try:
        mp3, _ = serveur.essai(dossier, nom)
    except Exception as e:  # l'extrait est un plus : la version reste bonne sans lui
        mp3 = f"pas d'extrait ({e})"
    bulletin = {"version": nom, "date": f"{datetime.now():%d/%m/%Y}", "duree": duree(etat["secondes"]),
                "carte": torch.cuda.get_device_name(0), "donnees": donnees, "pas": etat["meilleur"]["pas"],
                "avant": avant, "apres": apres, "ecoute": str(mp3)}
    (dossier / "bulletin.json").write_text(json.dumps(bulletin, ensure_ascii=False, indent=2), encoding="utf-8")
    lignes = [f"# Cerveau {nom} : bulletin", "",
              f"Entraîné le {bulletin['date']}, en {bulletin['duree']}, sur la carte graphique de l'ordinateur ({bulletin['carte']}).",
              f"Appris sur {donnees}.", "",
              "Examen sur des morceaux qu'il n'a jamais entendus : à chaque note, on cache au cerveau ce que le vrai "
              "musicien a joué, et on lui demande de le deviner.", "",
              f"| | Avant ({etat.get('nom_depart', 'v0')}) | Après ({nom}) |", "| --- | --- | --- |"]
    for role in ROLES:
        lignes += [f"| {role.capitalize()} : la note exacte | {pc(avant[role]['notes'])} | {pc(apres[role]['notes'])} |",
                   f"| {role.capitalize()} : le moment exact, à 30 ms près | {pc(avant[role]['placement'])} | {pc(apres[role]['placement'])} |"]
    lignes += ["", "Deviner juste n'est pas jouer pareil : un bon musicien a mille façons de bien jouer. "
               "Le vrai juge, c'est ton oreille.", "", f"À écouter : {mp3}"]
    (dossier / "bulletin.md").write_text("\n".join(lignes) + "\n", encoding="utf-8")
    (MODELES / "actuel.txt").write_text(nom, encoding="utf-8")
    resume = "; ".join(f"{role} : notes exactes {pc(avant[role]['notes'])} → {pc(apres[role]['notes'])}" for role in ROLES)
    noter_au_carnet(f"| {bulletin['date']} | Cerveau (contrebasse et piano) | {nom} | {donnees} | {resume}. "
                    f"Entraîné en {bulletin['duree']}. |")
    shutil.rmtree(EN_COURS, ignore_errors=True)
    print("\n".join(lignes))
    noter(f"La version {nom} est prête : l'appli la prendra au prochain lancement (lancer.bat).")


def noter_au_carnet(ligne: str):
    """Ajoute la version au tableau « Les versions de nos IA » du carnet de bord."""
    carnet = APPLI / "CARNET.md"
    try:
        lignes = carnet.read_text(encoding="utf-8").split("\n")
        debut = next(i for i, l in enumerate(lignes) if l.startswith("| Date | IA | Version"))
        fin = next(i for i in range(debut, len(lignes)) if not lignes[i].startswith("|"))
        lignes.insert(fin, ligne)
        carnet.write_text("\n".join(lignes), encoding="utf-8")
    except (OSError, StopIteration):
        print("(Carnet de bord introuvable : la version n'y est pas notée.)")


if __name__ == "__main__":
    entrainer(essai="--essai" in sys.argv)
