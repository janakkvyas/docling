#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 8 (2026-12-03). Output: figs08/."""

import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.family"] = "DejaVu Sans"
MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"
OUT = Path(__file__).resolve().parent / "figs08"
OUT.mkdir(exist_ok=True)


def canvas(h=4.6):
    fig, ax = plt.subplots(figsize=(6.2, h))
    fig.patch.set_facecolor(PALE)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    return fig, ax


def title(ax, text, sub=None):
    ax.text(50, 97, text, ha="center", va="top", fontsize=12, color=INK, weight="bold")
    if sub:
        ax.text(50, 90.5, sub, ha="center", va="top", fontsize=7.6, color=GREY, style="italic")


def box(ax, x, y, w, h, head, body="", edge=TEAL, fill=SAND, hc=None, lw=1.2, fs=6.8, hs=8.4):
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw)
    )
    longest = max(len(t) for t in head.split("\n"))
    hs = min(hs, (w - 3) * 0.62 * 8.4 / max(longest, 1))
    ax.text(x + w / 2, y + h - 2.2, head, ha="center", va="top", fontsize=hs, weight="bold", color=hc or edge)
    if body:
        nl = head.count("\n") + 1
        ax.text(x + 2, y + h - 2.6 - 4.6 * nl, wrap(body, w - 4, fs), ha="left", va="top", fontsize=fs, color=INK, linespacing=1.35)


def wrap(text, width_units, fs):
    """Reflow: single newlines are soft, blank lines separate paragraphs, '¶' forces a line break."""
    n = max(8, int(width_units * 1.0 * 6.6 / fs))
    paras = []
    for para in text.split("\n\n"):
        lines = [" ".join(seg.split("\n")) for seg in para.split("¶")]
        paras.append("\n".join(textwrap.fill(l.strip(), n) for l in lines))
    return "\n\n".join(paras)


def arrow(ax, x1, y1, x2, y2, color=OCHRE, lw=1.4):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=11, color=color, lw=lw))


def footer(ax, text, y=2, h=9):
    ax.add_patch(FancyBboxPatch((2, y), 96, h, boxstyle="round,pad=0.012", fc=MAROON, ec=MAROON))
    ax.text(50, y + h / 2, wrap(text.replace("\n", " "), 92, 7.0), ha="center", va="center", fontsize=7.0, color="white", linespacing=1.3)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12, facecolor=PALE)
    plt.close(fig)


# 1 · States, not classes
fig, ax = canvas(4.9)
title(ax, "The adhikārīs are states within the Puṣṭimārga, not classes",
      "Atulya-jī's chart, as the speaker reads it")
box(ax, 2, 45, 30, 41, "Class (varga)\ndivision",
    "Puṣṭipravāhamaryādā 1: jīva, deha, kriyā differ by pravāha and phala.\n\nDaivī: puṣṭi, maryādā¶Āsurī: ajña, carṣaṇī\n\nTold about others, addressed to Puṣṭimārgīs.",
    edge=TEAL, fs=6.1)
box(ax, 35, 45, 63, 41, "State (avasthā) division", edge=MAROON, lw=1.8)
for i, (h, b) in enumerate([("Uttama", "uttama sneha\nand jñāna"), ("Madhyama", "madhyama sneha\nand jñāna"),
                            ("Avidyā-\nsambandha", "subclasses:\nkaniṣṭha, hīna,\npatita …")]):
    box(ax, 37 + i * 20.3, 47.5, 18.6, 30, h, b, edge=MAROON, fill=PALE, fs=6.2, hs=7.4)
ax.text(67, 51.2, "", fontsize=6)
box(ax, 2, 13, 47, 30, "Avidyā-connection is a stage",
    "Any adhikārī can have it \"initially\":\neven the Vraja-bhaktas (avidyā pūtanā …),\nBrahmā called \"jagadguru\" by avidyā,\nevery scholar in childhood.\nOnly Śukadeva was a jñānī in the womb.",
    edge=TEAL, fs=6.6)
box(ax, 51, 13, 47, 30, "So the remedies apply to all",
    "Siddhāntamuktāvalī 17–19:\nwithout jñāna, the Puṣṭimārgī stays\nin pūjā and utsava; the maryādī at\nthe Gaṅgā, devoted to the Bhāgavata —\nfor uttama, madhyama or the rest.",
    edge=MAROON, fs=6.6)
footer(ax, "Speaking about someone is not speaking with someone: the Ṣoḍaśagranthas describe every category but address only the Puṣṭimārgī.")
save(fig, "fig1_states_not_classes.png")

# 2 · Theories of word meaning
fig, ax = canvas(4.9)
title(ax, "What does a word mean?", "The range of the schools, and two answers that go to the root")
rows = [("Jāti", "the universal alone"), ("Jātyākṣipta vyakti", "universal first, the individual implied"),
        ("Jāti-viśiṣṭa vyakti", "the individual qualified by the universal"),
        ("Ākṛti", "the shape: peacock, man, pot"), ("Vyaktyākṣipta jāti", "individual first, universal implied")]
for i, (h, b) in enumerate(rows):
    y = 77 - i * 9.5
    ax.add_patch(FancyBboxPatch((2, y), 44, 8.2, boxstyle="round,pad=0.012", fc=SAND, ec=TEAL, lw=1))
    ax.text(4, y + 6.0, h, va="center", fontsize=7.0, weight="bold", color=TEAL)
    ax.text(4, y + 2.2, b, va="center", fontsize=6.0, color=INK)
box(ax, 2, 13, 44, 22, "Apoha (the Buddha)",
    "A word has no power; it only excludes: \"man\" = not elephant, not horse, not pot. Śaṅkara accepts it for Brahman.",
    edge=GREY, hc=GREY, fs=6.5)
box(ax, 52, 55, 46, 30, "Madhva",
    "Every word, even the roar of the sea,\nmeans Nārāyaṇa. In reality fivefold\ndvaita; in the word, an advaita of nāma.",
    edge=TEAL, fs=6.6)
box(ax, 52, 14, 46, 37, "Mahāprabhuji",
    "The primary meaning of every word is sat,\n\"being\". Ākṛti and vyakti are accepted,\njāti rejected (with Śaṅkara and the Buddha),\nbut none of them is the meaning.\n\nrūpa = the spread of sat¶nāma = the spread of cit¶in Īśvara, the spread of ānanda",
    edge=MAROON, lw=1.8, fs=6.6)
arrow(ax, 47, 50, 51, 40)
footer(ax, "Sat is satya in every word: \"rūpanāmavibhedena jagat krīḍati yo yataḥ\".", y=2, h=8)
save(fig, "fig2_word_meaning.png")

# 3 · Two vṛttis
fig, ax = canvas(4.7)
title(ax, "The two vṛttis of a word and Mahāprabhuji's viveka",
      "If every word means sat, \"the pot is made of clay\" says \"sat is made of sat\"")
box(ax, 2, 46, 46, 36, "Asaṅkucita vṛtti (unrestricted)",
    "Like the citizen's right to live\nanywhere in India.\n\nUse it when the meaning to be made\nis Bhagavān: every word can be\nread as Brahman. In tattva.",
    edge=MAROON, lw=1.8, fs=6.7)
box(ax, 52, 46, 46, 36, "Saṅkucita vṛtti (restricted)",
    "But not in the cantonment, in Parliament\nor in another man's house.\n\nUse it for anything other than Bhagavān:\nthe dictionary sense binds (the vow of\nthe Patrāvalambana). In līlā.",
    edge=TEAL, fs=6.7)
box(ax, 2, 15, 96, 26, "Without the viveka",
    "\"Kṛṣṇasevā sadā kāryā\" read with the unrestricted vṛtti becomes \"serve sat\": Kṛṣṇa disappears and the chair\n"
    "and the table ask for sevā. And \"Hello, who is it?\" \"A Vaiṣṇava\" names a class, where the vivakṣā was the\n"
    "individual. Rāmānuja has no such problem: by the unrestricted view \"Śiva\" means Nārāyaṇa.",
    edge=GREY, hc=GREY, fs=6.6)
footer(ax, "Parameter: a Bhagavat-para meaning may take the asaṅkucita vṛtti; every other meaning keeps the saṅkucita.")
save(fig, "fig3_two_vrttis.png")

# 4 · Catvāri śṛṅgā
fig, ax = canvas(4.7)
title(ax, "One mantra, many sources: catvāri śṛṅgā (Ṛgveda 4.58.3)",
      "four horns, three feet, two heads, seven hands, bound three ways; the bull roars")
cols = [("Grammarians", "Four horns: nāma, ākhyāta,\nupasarga, nipāta.\nSeven hands: the seven\nvibhaktis.\nThe bull of speech has\nentered into us.\n(The speaker later reads the\ntwo heads as vowel and\nconsonant.)", TEAL),
        ("Yājñikas", "Not the word: it is fire.\nThree kinds of fire,\nfour sub-kinds,\nseven hands (tongues).\nA description of Agni\nand of the yajña.", TEAL),
        ("Music (the speaker's\nplayful example)", "Three grāmas,¶seven svaras,¶four kinds of svara:\nśuddha, komala …\n\"Only the numbers have\nto be made to sit.\"", GREY)]
for i, (h, b, c) in enumerate(cols):
    box(ax, 2 + i * 32.7, 32, 30.6, 52, h, b, edge=c, hc=c, fs=6.6, hs=8.0)
box(ax, 2, 12.5, 96, 16, "Mahāprabhuji would insist",
    "If a Brahman meaning is to be taken, fit anything; for any meaning other than Bhagavān this liberty cannot be taken.",
    edge=MAROON, lw=1.8, fs=6.7)
footer(ax, "Every vidyā was held to have its source in the Veda, so each school found its mantra.", y=2, h=8)
save(fig, "fig4_catvari_srnga.png")

# 5 · Deva as quality
fig, ax = canvas(4.7)
title(ax, "Deva names a quality, not a shape", "divu: krīḍā, vijigīṣā, moda, mada, svapna, kānti, gati")
qual = [("krīḍā", "play, līlā"), ("vijigīṣā", "victory"), ("moda", "ānanda"), ("mada", "self-respect"),
        ("svapna", "vision"), ("kānti", "lustre"), ("gati", "mobility")]
for i, (q, g) in enumerate(qual):
    x = 2 + i * 13.8
    ax.add_patch(FancyBboxPatch((x, 66), 12.4, 16, boxstyle="round,pad=0.012", fc=SAND, ec=MAROON, lw=1.2))
    ax.text(x + 6.2, 79.5, q, ha="center", va="top", fontsize=7.6, weight="bold", color=MAROON)
    ax.text(x + 6.2, 72.5, g, ha="center", va="top", fontsize=6.0, color=INK)
box(ax, 2, 31, 46, 30, "Wherever these are found",
    "in the earth, in the air, even in an animal,\nthere is a deva. What is not deva is a\ndaitya or dānava. Pictures made us take\ndeva as a shape and \"blocked\" the mind.",
    edge=MAROON, lw=1.6, fs=6.6)
box(ax, 52, 31, 46, 30, "The Veda's three devas",
    "Agni on the earth¶Vāyu in the antarikṣa¶Āditya in the dyuloka¶All others are their expansions.",
    edge=TEAL, fs=6.6)
box(ax, 2, 12, 96, 16, "Three forms of each",
    "ādhibhautika · ādhyātmika · ādhidaivika: the Purāṇas' Brahmā, Viṣṇu and Rudra are the ādhidaivika forms; all are forms of Brahman.",
    edge=TEAL, fs=6.5)
footer(ax, "So every sampradāya could search out these qualities in its own iṣṭadeva.", y=2, h=8)
save(fig, "fig5_deva_quality.png")

# 6 · Unity and multiplicity
fig, ax = canvas(4.9)
title(ax, "Three pictures of the one and the many")
box(ax, 2, 38, 30.6, 50, "Realists, dualists",
    "Unity IMPOSED on a real\nmultiplicity.\n\nThat is jāti: one cow-ness\nlaid on Jersey, Gīr, hill,\nplains, Punjabi cows.\n\nSeparate people made one\nby \"we are all Indians\".", edge=TEAL, fs=6.6)
box(ax, 34.7, 38, 30.6, 50, "Śaṅkara",
    "Multiplicity IMPOSED on\nthe one unity.\n\nThe many is not the\nnature of the one.", edge=GREY, hc=GREY, fs=6.6)
box(ax, 67.4, 38, 30.6, 50, "Mahāprabhuji",
    "Multiplicity SPROUTS OUT\nof unity (vyuccaraṇa).\n\nBranches from one trunk,\nwaves from the sea,\nsparks from fire,\nearring, ring, necklace\nfrom gold.", edge=MAROON, lw=1.8, fs=6.6)
box(ax, 2, 13, 96, 21, "\"Sa sarvam abhavat\": he became everything",
    "Not \"he made everything\", as in Judaism, Christianity and Islam, where Ford made the car and the car is not Ford.\n"
    "Seed and sprout: the one became the many, so substantially all is one. Explaining creation, keep the\n"
    "dictionary sense; explaining the cause of creation, the asaṅkucita vṛtti may be used.", edge=MAROON, fs=6.5)
footer(ax, "Clay becomes pot and cup; the earth becomes trees and creatures: Brahman is the unifying point of all.", y=2, h=8)
save(fig, "fig6_unity_multiplicity.png")

# 7 · Thermos and whiteboard
fig, ax = canvas(4.9)
title(ax, "What does \"thermos\" mean? What does \"pot\" mean?")
box(ax, 2, 50, 46, 36, "Saṅketa leaves it open",
    "\"This is called a thermos\" — this one,\nor every one like it?\nColour? A red one is not a thermos.\nShape? A round fat one is not.\nFunction? The old double-walled house\nkeeps its heat: \"the old AC\".", edge=TEAL, fs=6.6)
box(ax, 52, 50, 46, 36, "The Buddha: a negative approach",
    "Alarmed, he says: a thermos is what is\nnot a non-thermos. The word only cancels\nevery other meaning.", edge=GREY, hc=GREY, fs=6.6)
ax.add_patch(FancyBboxPatch((2, 13), 96, 33, boxstyle="round,pad=0.012", fc="white", ec=MAROON, lw=1.8))
ax.text(50, 43.5, "Mahāprabhuji's positive approach: ghaṭa means ghaṭatva", ha="center", va="top",
        fontsize=8.2, weight="bold", color=MAROON)
for i, c in enumerate(["#222222", "#B03A2E", "#2E7D32", "#1F4E99"]):
    cx = 14 + i * 12
    ax.add_patch(FancyBboxPatch((cx - 3.5, 18), 7, 13, boxstyle="round,pad=0.02", fc="none", ec=c, lw=1.6))
    ax.add_patch(FancyBboxPatch((cx - 1.8, 31), 3.6, 3, boxstyle="round,pad=0.01", fc="none", ec=c, lw=1.4))
ax.text(62, 37, wrap("Being-a-pot. Pots of any colour are forms (ākṛti) drawn on one whiteboard. The whiteboard, the substance, is sat: \"eko 'haṁ bahu syām\". In līlā it divides into blue, black, red.", 33, 6.6),
        ha="left", va="top", fontsize=6.6, color=INK, linespacing=1.35)
footer(ax, "Madhva, a dualist, can afford \"Nārāyaṇa\" as every meaning; for the advaitavādī the form is drawn on the substance.", y=2, h=8)
save(fig, "fig7_thermos_whiteboard.png")

# 8 · Gosāīṁjī's reading of Ṛgveda 1.156.3
fig, ax = canvas(5.0)
title(ax, "Gosāīṁjī's Vivṛti on verse 19 reads Ṛgveda 1.156.3",
      "\"jñānādhiko bhaktimārga evaṁ tasmān nirūpitaḥ\" — not Mahāprabhuji's word but the Veda's")
box(ax, 2, 44, 46, 40, "First half: sevā",
    "tam u stotāraḥ pūrvyaṁ yathā vida¶ṛtasya garbhaṁ januṣā pipartana\n\nThe one who knows him as he is offers\ndeha, indriyas, prāṇa, antaḥkaraṇa to\nbhajana with his whole birth, not for a\nmoment: bhaktimārge viniyoga.",
    edge=MAROON, lw=1.8, fs=6.5)
box(ax, 52, 44, 46, 40, "Second half: kathā, the name",
    "āsya jānanto nāma cid vivaktana¶mahas te viṣṇo sumatiṁ bhajāmahe\n\nFor one who cannot do sevā: proclaim the\nundivided name (cit), learned by upasatti\nto a guru, and resort to the bhakta whose\nheart is an utsava of Kṛṣṇa's prākaṭya.",
    edge=MAROON, lw=1.8, fs=6.5)
box(ax, 2, 13, 46, 27, "Ṛta is not satya",
    "ṛta: right / wrong (puṇya-pāpa, legal-\nillegal, valid-invalid); satya: true / false.\nAhaṅkāra is wrong, yet true.",
    edge=TEAL, fs=6.5)
box(ax, 52, 13, 46, 27, "Read by the asaṅkucita vṛtti",
    "Where else could sevā and bhajana come\nfrom in the Veda? So the jñānī should\nenter the bhaktimārga, not the bhakta\nthe jñānamārga.",
    edge=TEAL, fs=6.5)
footer(ax, "Verses 20–21: nearness to Bhagavān avails nothing without bhakti — bhakti is greater than Bhagavān.", y=2, h=8)
save(fig, "fig8_rgveda_reading.png")
print("ok")
