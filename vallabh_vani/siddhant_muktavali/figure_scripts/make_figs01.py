#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 1 (2026-10-01). Writes build/figs01/*.png."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.family"] = "DejaVu Sans"
OUT = Path(__file__).resolve().parent / "figs01"
OUT.mkdir(exist_ok=True)

MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"


def canvas(h=4.6):
    fig = plt.figure(figsize=(6.2, h))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    fig.patch.set_facecolor(PALE)
    return fig, ax


def title(ax, text, y=97):
    ax.text(50, y, text, ha="center", va="top", fontsize=12, color=INK, weight="bold")


def box(ax, x, y, w, h, head, body="", edge=TEAL, fill=SAND, hfs=8.6, bfs=6.8, lw=1.2, hcol=None):
    """x, y = lower-left corner; header centred near the top, body top-anchored below it."""
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw,
                       mutation_aspect=0.6)
    )
    ax.text(x + w / 2, y + h - 1.6, head, ha="center", va="top", fontsize=hfs, weight="bold",
            color=hcol or edge)
    if body:
        nlines = head.count("\n") + 1
        ax.text(x + w / 2, y + h - 2.4 - 3.9 * nlines * hfs / 8.6, body, ha="center", va="top",
                fontsize=bfs, color=INK, linespacing=1.35)


def arrow(ax, a, b, col=OCHRE):
    ax.add_patch(FancyArrowPatch(a, b, arrowstyle="-|>", mutation_scale=10, color=col, lw=1.2))


def banner(ax, text, y=2, h=9, col=OCHRE):
    ax.add_patch(FancyBboxPatch((2, y), 96, h, boxstyle="round,pad=0.012", fc=col, ec=col,
                                mutation_aspect=0.6))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=6.9, color="white",
            weight="bold", linespacing=1.3)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12, facecolor=PALE)
    plt.close(fig)


# 1 ── five quotients and the two readings of the Ṣoḍaśa-grantha
fig, ax = canvas(5.0)
title(ax, "Five quotients, and sevā as the tātparya")
ax.text(50, 90, "kvacit pāṇḍityaṁ … (cf. Vallabhāṣṭaka): five qualities rarely found together",
        ha="center", va="top", fontsize=7.2, color=GREY, style="italic")
box(ax, 2, 56, 30, 28, "Intellectual (IQ)", "pāṇḍitya — learning\n(Brahman is vipaścit)\n\nnigamagati — grasp of\nthe Veda (Brahman gives\nthe Vedas)")
box(ax, 35, 56, 30, 28, "Behavioural (BQ)", "kriyā that follows the Veda\n(creation by uttering\nnames: nāma-pūrvikā)\n\nharimārge paricayaḥ —\nHari gives mokṣa")
box(ax, 68, 56, 30, 28, "Emotional (EQ)", "vrajapati-rati\n\nrati = ramaṇa\n= \"playfulness\"\n\nsevā = playful\nreciprocation", edge=MAROON, lw=2)
box(ax, 2, 14, 45, 36, "By abhidhā (word meaning)", "sixteen granthas, four by four:\n\nśaraṇāgati · samarpaṇa\nsevā · bhakti\n\n\"It has become evening\"\n= the sun is setting")
box(ax, 53, 14, 45, 36, "By tātparya (ārthika meaning)", "all sixteen set out\none thing:\n\nSEVĀ\n\n\"It has become evening\"\n= let us go for the walk", edge=MAROON, lw=2)
arrow(ax, (47.5, 32), (52.5, 32))
banner(ax, "The central idea of the Siddhāntamuktāvalī: how to reciprocate to Bhagavān — sevā", y=2, h=8)
save(fig, "fig1_quotients_vrtti.png")

# 2 ── the six liṅgas of tātparya
fig, ax = canvas(3.9)
title(ax, "Six liṅgas of tātparya, applied to the Ṣoḍaśa-grantha")
cells = [
    ("Upakrama – upasaṁhāra", "Yamunāṣṭaka 8: a body made new\nfor rati, ramaṇa\nSevāphala: a body useful for sevā\nSM 1: kṛṣṇasevā sadā kāryā"),
    ("Abhyāsa (repetition)", "Puṣṭipravāhamaryādā · Siddhānta-\nrahasya 7 · Navaratna · Antaḥkaraṇa-\nprabodha · Viveka, Kṛṣṇāśraya (an\n\"internship\") · Catuḥślokī · Jalabheda\n· Saṁnyāsanirṇaya · Nirodhalakṣaṇa"),
    ("Apūrvatā (novelty)", "not sākāra Brahmavāda, not bhakti,\nnot śaraṇāgati or samarpaṇa —\nall taught before;\nnew: sevā at home, with the family,\ntanuvittajā, with samarpaṇa"),
    ("Phala", "alaukika sāmarthya;\na body useful for sevā\n(Sevāphala)"),
    ("Arthavāda (nindā, stuti)", "sevā without bhakti-bhāva\ndestroys instead of furthering\n(SM 20: the one on the bank\nwho perishes from that place)"),
    ("Upapatti (justification)", "the aṁśa by its svabhāva\ndoes bhajana of the aṁśī;\nif it does not,\nsomething is wrong"),
]
for i, (h, b) in enumerate(cells):
    col, row = i % 3, i // 3
    x, y = 2 + col * 32.7, 52 - row * 38
    box(ax, x, y, 30.6, 35, h, b, edge=MAROON if i == 2 else TEAL, lw=2 if i == 2 else 1.2,
        hfs=7.8, bfs=6.5)
banner(ax, "Every liṅga points one way: sevā is the tātparya of all sixteen granthas", y=2, h=8)
save(fig, "fig2_six_lingas.png")

# 3 ── kinds of sevā (after the speaker's chart)
fig, ax = canvas(4.5)
title(ax, "The kinds of sevā (after the speaker's chart)")
box(ax, 38, 80, 24, 9, "sevā", fill=PALE)
cols = [
    ("balāt (bhīti)", "by force, out of fear\n\naihika daṇḍabhīti\n(punishment here)\n\npāralaukika\ndaṇḍabhīti\n(punishment\nhereafter)\n\nhorse, elephant,\ndog, caged parrot", TEAL),
    ("svecchayā", "of one's own wish\n\nvaitānika — for a wage\nvyāpārika — for trade\nupakārika — as a favour\nānukaraṇika — by\nimitation (the monkey)\nsvābhāvika — from an\nāhaṅkārika svabhāva\n(\"I am a Puṣṭimārgī\")", TEAL),
    ("anāhaṅkārika", "svabhāva, no ahaṅkāra\n\nacetana — the fan,\nthe robot sweeper\n\nsacetana — the man\nwho loved the\nkapāla-kriyā; the\nhorse under the whip", TEAL),
    ("dharmabuddhyā", "saṁskārāśritā\n\nahantā → prapatti →\nmāhātmya-jñāna-mūlā\n\nmamatā → samarpaṇa\n→ sudṛḍha sarvatodhika\nrati-mūlaka", MAROON),
]
for i, (h, b, e) in enumerate(cols):
    x = 2 + i * 24.5
    box(ax, x, 15, 22.5, 55, h, b, edge=e, lw=2 if e == MAROON else 1.2, hfs=8, bfs=6.3)
    arrow(ax, (50, 80), (x + 11.25, 70.6), col=GREY)
banner(ax, "Only sevā from dharmabuddhi, resting on śaraṇāgati and samarpaṇa, is the sevā of the Siddhāntamuktāvalī;\nthe rest is sevā too — ādhibhautika, ādhyātmika, ādhidaivika — but not nirguṇā bhakti", y=2, h=10)
save(fig, "fig3_kinds_of_seva.png")

# 4 ── saṁskāra as refinement
fig, ax = canvas(4.6)
title(ax, "Saṁskāra is refinement")
box(ax, 2, 62, 20, 20, "ahantā", "the raw \"I\"", fill=PALE)
box(ax, 30, 62, 26, 20, "śaraṇāgati", "(prapatti)\ntaking his śaraṇa")
box(ax, 64, 62, 34, 20, "māhātmya-jñāna", "knowledge of his greatness")
box(ax, 2, 32, 20, 20, "mamatā", "the raw \"mine\"", fill=PALE)
box(ax, 30, 32, 26, 20, "samarpaṇa", "(brahmasambandha)\noffering what is mine")
box(ax, 64, 32, 34, 20, "sudṛḍha sarvatodhika sneha", "firm, all-surpassing love", hfs=7.8)
for y in (72, 42):
    arrow(ax, (22.5, y), (29.5, y))
    arrow(ax, (56.5, y), (63.5, y))
ax.text(50, 27, "crude oil → petrol, diesel · stone → diamond · grain washed before kaḍhī\n"
        "lawyer, doctor, teacher, soldier, policeman: each is given a saṁskāra, and then feels \"this is my dharma\"",
        ha="center", va="top", fontsize=6.4, color=GREY, linespacing=1.4)
banner(ax, "Then sevā is felt as one's own dharma — an attribute, as manhood or womanhood is — sahaja-dāsatva\n(not cymbals, āratī, pūjā; like the MBA who will not take a lower job)", y=2, h=11, col=MAROON)
save(fig, "fig4_samskara.png")

# 5 ── svārtha and parārtha sevā
fig, ax = canvas(3.9)
title(ax, "Sevā of the home, sevā of the temple")
box(ax, 2, 22, 46, 64, "Svārtha: the Ṭhākurjī of the home",
    "Navanītapriyājī — Gosāīṁjī's home Ṭhākurjī\n\nwhat is offered is samarpaṇa,\nso it is taken as prasāda\n\nthe Vaiṣṇava's own wealth, own income,\nfor himself, by himself\n\nno public trust, no trustees,\nno money from others\n\n\"that is the true Puṣṭimārga\"",
    edge=MAROON, lw=2, bfs=6.5)
box(ax, 52, 22, 46, 64, "Parārtha: the Ṭhākurjī of the temple",
    "Śrīnāthjī, seated in a temple from before\n(the Pauṣkara Saṁhitā)\n\nBengali sevakas, without brahmasambandha;\nwhat is given is dāna: nothing of his used\nat home up to the seven bālakas\n(Kalyāṇarāyajī's letter)\n\ncopying him — \"what is our Ṭhākurjī less?\" —\nāhaṅkārika sevā, āḍambara; the gosvāmīs'\nṬhākurjīs lost to public trusts",
    bfs=6.5)
banner(ax, "Mahāprabhuji was not against temples: he took prasāda at Tirupati, Jagadīśa, Dvārakādhīśa, Varadarāja;\nbut temple pūjā is for one who cannot keep up the Puṣṭimārga — its own way is sevā at home", y=2, h=14)
save(fig, "fig5_svartha_parartha.png")

# 6 ── synopsis and the four lakṣaṇas
fig, ax = canvas(4.0)
title(ax, "The synopsis of the Siddhāntamuktāvalī")
parts = [("Upakrama", "1–1½"), ("Sevā", "1–2"), ("Sevya", "3–11½"), ("Sevaka", "12–20"), ("Upasaṁhāra", "21")]
for i, (h, r) in enumerate(parts):
    x = 2 + i * 19.5
    box(ax, x, 72, 18, 14, h, ("verse " if r == "21" else "verses ") + r, edge=MAROON if h == "Sevā" else TEAL,
        lw=2 if h == "Sevā" else 1.2, hfs=8, bfs=6.6)
ax.text(50, 68, "the four lakṣaṇas of sevā in verse 2 (cetas tatpravaṇaṁ sevā …)", ha="center", va="top",
        fontsize=7.2, color=GREY, style="italic")
lak = [
    ("svarūpa", "what sevā is:\nthe mind flowing to\nKṛṣṇa (pravaṇatā)"),
    ("sādhana", "tanujā and vittajā\nsevā in one's own\nhome, with sva-\nsamarpaṇa\n(gṛhe sthitvā)"),
    ("avāntara-phala", "\"side effects\":\nthe end of the sorrow\nof saṁsāra;\nbrahma-bodhana"),
    ("phala", "the result:\nmānasī sevā — the\nmind itself engaged\nin Ṭhākurjī"),
]
for i, (h, b) in enumerate(lak):
    x = 2 + i * 24.5
    box(ax, x, 22, 22.5, 40, h, b, edge=MAROON if h == "phala" else TEAL, lw=2 if h == "phala" else 1.2,
        hfs=8, bfs=6.5)
    if i < 3:
        arrow(ax, (x + 22.7, 42), (x + 24.3, 42))
banner(ax, "The procedure is tanuvittajā → mānasī; Acyutadāsa's mānasī boon was an exception outside it,\n"
       "as with Gītā 18.66 and 9.29 — so the Puṣṭimārga is a bhakti-mārga, not a dhyāna-mārga", y=2, h=13)
save(fig, "fig6_synopsis.png")

# 7 ── sevya and sevaka
fig, ax = canvas(4.4)
title(ax, "The sevya (verses 3–11½) and the sevaka (12–20)")
sev = [
    ("Parabrahman Kṛṣṇa", "sākāra, saccidānanda, ādhidaivika\nexample: the Gaṅgā as devī", MAROON),
    ("Akṣara Brahman as dhāma", "vilakṣaṇa, all-pervading, ādhyātmika\nexample: the Gaṅgā as tīrtha", TEAL),
    ("Akṣara as cause of the world", "saccidānanda withdrawn, ādhibhautika\nexample: the Gaṅgā as water\n→ saṁsāra of ahantā and mamatā", TEAL),
]
for i, (h, b, e) in enumerate(sev):
    box(ax, 2, 64 - i * 25, 44, 22, h, b, edge=e, lw=2 if e == MAROON else 1.2, hfs=8, bfs=6.4)
grades = [
    ("uttama", "full jñāna and full sneha;\nmānasī sevā accomplished", MAROON),
    ("madhyama", "māhātmya-jñāna or sneha\npredominant (IQ or EQ)", TEAL),
    ("adhama", "bound by avidyā; kriyā (BQ):\nkaniṣṭha (wants saṁsāra to end) ·\nlokārthī · puṣṭi jīva following\nmaryādā: pūjā and utsava / the\nGaṅgā bank · ārūḍha-patita", TEAL),
]
hs = [16, 16, 32]
y = 86
for (h, b, e), hh in zip(grades, hs):
    y -= hh + 2.5
    box(ax, 54, y, 44, hh, h, b, edge=e, lw=2 if e == MAROON else 1.2, hfs=8, bfs=6.4)
ax.text(24, 90, "SEVYA", ha="center", va="top", fontsize=9, weight="bold", color=OCHRE)
ax.text(76, 90, "SEVAKA", ha="center", va="top", fontsize=9, weight="bold", color=OCHRE)
banner(ax, "The same Gaṅgā is a devī, a tīrtha and water: so Kṛṣṇa, his dhāma, and the world", y=2, h=8)
save(fig, "fig7_sevya_sevaka.png")

# 8 ── ārūḍha-patita
fig, ax = canvas(4.0)
title(ax, "The rider the horse throws: when pūjā is to be given up")
grounds = [
    ("vikṣepa", "constant obstruction:\nsenses yoked by force\nthrow you, as a forced\nhorse throws its rider"),
    ("aśakti", "too weak in body:\nṬhākurjī is not so\nhelpless that he needs\nyour favour"),
    ("pratibandha", "the family's elders\nforbid it: they will\nabuse not you but\nṬhākurjī"),
    ("atyāgraha-praveśa", "insistence on the items:\na borrowed diamond,\na borrowed laḍḍū —\nno bhāva of sevā"),
]
for i, (h, b) in enumerate(grounds):
    box(ax, 2 + i * 24.5, 52, 22.5, 34, h, b, hfs=7.8, bfs=6.4)
box(ax, 2, 16, 96, 32, "Ṭhākurjī is a kinsman of love, not of neg, bhoga and rāga",
    "Vidura's greens over Duryodhana's dry fruits · the Vārtā's dry roṭī and loṭī of water · maṭhaḍī no hammer breaks\n"
    "real roses or cheap ones, depending on whether the manorathī comes to darśana\n"
    "the best saffron for his own Ṭhākurjī, the cheapest once he is a temple trustee — and the pavitrā-seller's knife\n"
    "sevā by imitation: \"someone is doing it, so we must too\" — \"are you a monkey?\"",
    edge=MAROON, lw=2, hfs=8.2, bfs=6.5)
banner(ax, "Without bhakti-bhāva, the one on the bank perishes from that very place (Siddhāntamuktāvalī 20)", y=2, h=8)
save(fig, "fig8_arudha_patita.png")
print("ok")
