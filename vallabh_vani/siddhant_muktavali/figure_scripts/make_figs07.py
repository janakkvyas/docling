#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 7 (2026-11-26). Writes build/figs07/fig*.png."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.family"] = "DejaVu Sans"

MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"
OUT = Path(__file__).resolve().parent / "figs07"
OUT.mkdir(exist_ok=True)


H_IN = [4.0]


def new(h_in):
    H_IN[0] = h_in
    fig = plt.figure(figsize=(6.2, h_in))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    fig.patch.set_facecolor(PALE)
    return fig, ax


def title(ax, text, y=96.5):
    ax.text(50, y, text, ha="center", va="top", fontsize=11.8, weight="bold", color=INK)


def box(ax, x, y, w, h, head, body="", edge=TEAL, fill=SAND, hs=8.6, bs=6.8, lw=1.3, dy=None):
    """x, y = lower-left corner; header centred at top, body top-anchored below it."""
    if dy is None:
        dy = 0.2 * 100 / H_IN[0]
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw,
                       mutation_aspect=0.6)
    )
    ax.text(x + w / 2, y + h - 1.6, head, ha="center", va="top", fontsize=hs, weight="bold",
            color=edge)
    if body:
        ax.text(x + w / 2, y + h - 1.6 - dy, body, ha="center", va="top", fontsize=bs,
                color=INK, linespacing=1.35)


def arrow(ax, x1, y1, x2, y2, color=OCHRE, style="-|>", lw=1.4):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=11,
                                 color=color, lw=lw))


def banner(ax, text, y=2.5, h=9, color=OCHRE, fs=7.0):
    ax.add_patch(FancyBboxPatch((3, y), 94, h, boxstyle="round,pad=0.012", fc=color, ec=color,
                                mutation_aspect=0.6))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=fs, color="white",
            weight="bold", linespacing=1.35)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12,
                facecolor=fig.get_facecolor())
    plt.close(fig)


# 1. Three readings of aṁśa and aṁśī
fig, ax = new(3.0)
title(ax, "Aṁśa and aṁśī: three ways of reading the relation")
box(ax, 3, 30, 29, 56, "Śaṅkara",
    "ten or fifteen pots of water,\neach with the sun's reflection\n\nthe aṁśa is a reflection:\nmithyā\n\nthen Bhagavān does not\nhold the world; he is\nleft nirlipta")
box(ax, 35.5, 30, 29, 56, "Madhva",
    "a maund of wheat and two sers;\nthe paise in a rupee\n\ntwo different things, one more\nand one less 'in proportion'\n\nthe aṁśa is different (bhinna)")
box(ax, 68, 30, 29, 56, "Vallabha: tādātmya",
    "the left and right sides of one\nbody; Ardhanārīśvara;\nŚrīnāthjī's right (maryādā)\nand left (puṣṭi) limbs\n\na bheda of aṁśa and aṁśī,\nexplained by tādātmya:\nviṣṭabhyāham idaṁ kṛtsnam\nekāṁśena sthito jagat",
    edge=MAROON, lw=2.0)
ax.text(50, 24.5, "Who lifted Govardhana, the aṁśa or the aṁśī? \"Even if the aṁśa lifted it, the aṁśī has certainly lifted it.\"",
        ha="center", va="top", fontsize=6.9, color=GREY, style="italic")
banner(ax, "Neither exclusive advaita nor exclusive dvaita: a vibhūti is Bhagavān's own aṁśa,\n"
           "so a quarrel between the vibhūti and the vibhūtimān is only Nārada-vidyā", y=3, h=13)
save(fig, "fig1_amsa_amsi.png")

# 2. The eye and the chiasm
fig, ax = new(3.2)
title(ax, "One integrated vision: the aṁśī is whole, the aṁśa can fail")
box(ax, 4, 58, 26, 28, "Left eye (aṁśa)",
    "a black spot on the cornea;\nunused since childhood:\n'use it or lose it'", edge=GREY)
box(ax, 4, 24, 26, 28, "Right eye (aṁśa)",
    "sees; cataract removed\nby Dr Vatsal Parikh")
box(ax, 38, 38, 22, 32, "Optic chiasm",
    "the information from\nthe two eyes crosses;\none vision, not two")
box(ax, 68, 38, 29, 32, "The seer (aṁśī)",
    "for him both eyes are equal;\nhe sees one integrated scene", edge=MAROON, lw=2.0)
arrow(ax, 30.5, 72, 38, 60)
arrow(ax, 30.5, 38, 38, 48)
arrow(ax, 60.5, 54, 67.5, 54)
ax.text(50, 20, "Only one who deals 'specifically' with one eye finds out what the trouble is.",
        ha="center", va="top", fontsize=6.9, color=GREY, style="italic")
banner(ax, "Jagannāthjī, Tirupati or one svarūpa served two ways: whoever approaches only the vibhūti\n"
           "gets the vibhūti; whoever deals with the vibhūtimān gets the whole, the aṁśī", y=2, h=13)
save(fig, "fig2_eye_chiasm.png")

# 3. Chart of adhikārīs
fig, ax = new(3.6)
title(ax, "The adhikārīs of sevā, after the speaker's synopsis")
box(ax, 3, 66, 45, 22, "Uttama",
    "full jñāna and full sneha;\nmānasī sevā is accomplished", edge=MAROON, lw=2.0)
box(ax, 52, 66, 45, 22, "Madhyama",
    "māhātmya-jñāna with less sneha,\nor sneha with less māhātmya-jñāna")
ax.text(50, 61.5, "connected with avidyā", ha="center", va="center", fontsize=7.6, color=GREY,
        style="italic")
box(ax, 3, 24, 22.5, 34, "Kaniṣṭha",
    "seeks the cessation\nof saṁsāra; grieves\nwhen materials for\nsevā are lacking;\nkriyā-pradhāna", bs=6.5)
box(ax, 27.5, 24, 22.5, 34, "Hīna: Puṣṭimārgī",
    "lokārthī; to grow:\nintent on the\nBhāgavata, stays in\npūjā and utsava,\nin any place", bs=6.5)
box(ax, 52, 24, 22.5, 34, "Hīna: Maryādāmārgī",
    "lokārthī; to grow:\nintent on the\nBhāgavata, stays at\nthe Gaṅgā or\nanother tīrtha", bs=6.5, hs=8.0)
box(ax, 76.5, 24, 20.5, 34, "Ārūḍha-patita",
    "came onto the\nPuṣṭimārga and fell\naway; serves for his\nown gain and honour:\na devalaka", bs=6.5, edge=GREY)
banner(ax, "Both 'Puṣṭimārgī' and 'Maryādāmārgī' here are puṣṭi jīvas, a division within the Puṣṭimārga:\n"
           "pūjā and utsava increase māhātmya, the Bhāgavata increases sneha, and hīna rises to madhyama", y=3, h=14)
save(fig, "fig3_adhikaris.png")

# 4. Śuddha and miśra; supplements
fig, ax = new(3.4)
title(ax, "Śuddha and miśra, and what supplements a lack")
box(ax, 3, 56, 45, 30, "Śuddha puṣṭi",
    "Bhagavat-prāpti  →  bhakti-prāpti\nby the strength of prameya;\nthe bhakti is not his own doing", edge=MAROON, lw=2.0)
box(ax, 52, 56, 45, 30, "Miśra puṣṭi",
    "bhakti-prāpti  →  Bhagavat-prāpti\nby the strength of pramāṇa\nand sādhana")
box(ax, 3, 20, 29, 30, "Neither jñāna nor prema",
    "the ninefold bhakti only\ndestroys sin, or is dharma:\n'duty bound', pravāheṇa\nkriyāratāḥ", edge=GREY, hs=8.0)
box(ax, 35.5, 20, 29, 30, "+ tapas and vairāgya",
    "end the laukikatā;\nthen jñāna may come")
box(ax, 68, 20, 29, 30, "+ yoga (aṣṭāṅga)",
    "one-pointed meditation;\ndhyāyato viṣayān puṁsaḥ:\nthen prema comes")
arrow(ax, 32.5, 35, 35, 35)
arrow(ax, 65, 35, 67.5, 35)
banner(ax, "Mahāprabhujī's 'scheme', gathered from all the granthas: the uttama serves with jñāna and prema,\n"
           "the madhyama lacks one, and each lack has its supplement", y=3, h=12)
save(fig, "fig4_suddha_misra.png")

# 5. Vyavasāyātmikā buddhi
fig, ax = new(2.9)
title(ax, "Vyavasāya and its absence: attention against dispersal")
box(ax, 3, 30, 45, 56, "Vyavasāyātmikā buddhi: one",
    "a dear guest at home,\nattended with an unrestless vṛtti\n\nbuddhi interacting with one object\nat a time, 'properly'\n\nyoga: attention", edge=MAROON, lw=2.0)
box(ax, 52, 30, 45, 56, "Bahuśākhā hy anantāś ca",
    "hundreds of guests at a wedding\nreception: after two minutes we\nlook to the next one\n\nthe Gujarati telephone call:\n\"hello, hello\" … \"hā̃ cālo, hā̃ cālo\"\n\ncāñcalya: dispersal")
banner(ax, "For bhakti, yoga is one remedy for citta-cāñcalya; for sevā, Siddhāntamuktāvalī 17cd–18 gives another:\n"
           "pūjā and utsava, or the Gaṅgā, with the Bhāgavata, and no time wasted in 'unnecessary' yoga", y=4, h=16, fs=6.8)
save(fig, "fig5_vyavasaya.png")

# 6. Two ways of cleaning a fish tub
fig, ax = new(3.0)
title(ax, "Two ways of cleaning the uncle's fish tubs")
box(ax, 3, 28, 45, 58, "Net: nigraha and trāsa",
    "catch the fish in a net, keep them in\nother water, clean the tub, put them\nback: the fish panic and leap\n\nthe jñāna-mārga: harsh suppression\nby tapas, jñāna, vairāgya\n\nfast, but uncertain, like allopathy")
box(ax, 52, 28, 45, 58, "Inlet and outlet: anigraha-trāsa",
    "let water in, let it out, keep stirring\nslowly; the fish go on swimming and\nthe water is recycled by itself\n\nthe bhakti-mārga: it reforms by prema;\nno one knows when it became clean\n\nslow, but certain", edge=MAROON, lw=2.0)
banner(ax, "Jñānādhiko bhaktimārgaḥ: the rules of the jñāna-mārga are not rules here;\n"
           "anigraha-trāsa-vinīta-sattvam, creatures tamed without restraint or terror", y=4, h=14)
save(fig, "fig6_fish_tubs.png")

# 7. Layers of svarūpa, and two biodatas
fig, ax = new(3.6)
title(ax, "Knowing oneself is not simple; bhakti needs two biodatas")
box(ax, 3, 18, 50, 70, "One's svarūpas", edge=TEAL)
layers = [
    ("antaryāmin: the 'divine', primordial svarūpa", MAROON),
    ("the 'spiritual' svarūpa", TEAL),
    ("the 'physical': biological", TEAL),
    ("social · psychological · political", GREY),
]
for i, (t, c) in enumerate(layers):
    yy = 72 - i * 13
    ax.add_patch(FancyBboxPatch((6 + i * 1.5, yy - 4), 44 - i * 3, 9, boxstyle="round,pad=0.012",
                                fc=PALE, ec=c, lw=1.2, mutation_aspect=0.6))
    ax.text(28, yy + 0.5, t, ha="center", va="center", fontsize=6.7, color=c, weight="bold")
ax.text(28, 22.5, "like the first cell: absorb, digest, grow,\nreproduce, reject; the rest is a posteriori",
        ha="center", va="center", fontsize=6.3, color=GREY, style="italic")
box(ax, 57, 56, 40, 32, "Svasvarūpa-jñāna",
    "my own 'biodata':\ndecides duty, dharma,\nthe jñāna- and karma-mārga")
box(ax, 57, 18, 40, 32, "Bhagavat-svarūpa-jñāna",
    "the 'biodata' I want to\naccept: whom I wish\nto worship", edge=MAROON, lw=2.0)
banner(ax, "Jñāna culminates in brahmātmaikya with the sarvarūpa akṣara; Puruṣottama, in the sarvātīta,\n"
           "is 'farther still': \"Dillī is still far\"", y=2, h=12)
save(fig, "fig7_svarupa_biodata.png")

# 8. Kṣara, akṣara, Puruṣottama as one
fig, ax = new(3.9)
title(ax, "Three in one: kṣara, akṣara and Puruṣottama")
box(ax, 3, 60, 29, 28, "Kṣara",
    "kṣaraḥ sarvāṇi bhūtāni:\nall that will perish\n\nthe Gaṅgā's water,\nthe pravāha", edge=GREY, bs=6.6)
box(ax, 35.5, 60, 29, 28, "Akṣara",
    "kūṭastha, imperishable;\nthe Lord's feet\n\nthe Gaṅgā as tīrtha:\nknowing it, a jñānī", bs=6.6)
box(ax, 68, 60, 29, 28, "Puruṣottama",
    "akṣarād api cottamaḥ\n\nthe devī beyond the\ntīrtha: seeing her by\nbhakti, a bhakta", edge=MAROON, lw=2.0, bs=6.6)
box(ax, 3, 22, 45, 32, "Joined, not cut",
    "the Narmadā becomes the sea; the sea\ndoes not become the Narmadā\n\nadhamāṅga and uttamāṅga: cut the neck\nand both become Rāhu and Ketu; the\nsādhu's severed foot healed no one", bs=6.5)
box(ax, 52, 22, 45, 32, "Mūḍha, sammūḍha, asammūḍha",
    "moha: fixed on one without knowing\nits reality; sammoha: dissecting the\nthree (akṣara-sammoha in the tulasī\ndispute); the asammūḍha is sarvavid\nand worships with every bhāva", bs=6.5, edge=MAROON)
banner(ax, "Yo mām evam asammūḍho jānāti puruṣottamam: three while one, one while three.\n"
           "Grace in śuddha puṣṭi is a 'favour', like the conductor's free ride: charity does not create right", y=3, h=14)
save(fig, "fig8_ksara_aksara_purusottama.png")

print(sorted(p.name for p in OUT.glob("*.png")))
