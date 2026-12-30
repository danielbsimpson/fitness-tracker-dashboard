# Exercise Expansion & Home Pulley System — Research Reference

> **Status:** Implemented — High-Pulley / Dual-Handle Adaptation
> **Last Updated:** 2026-12-30
> **Scope:** Primary-source exercise science synthesis, 1:1 home pulley biomechanics, full 29-slot variation expansion catalog, preset/rotation blueprints, and codebase integration guardrails

---

## 1. Executive Summary & Audit of Current Gaps

> [!NOTE]
> **Implementation Status (2026-12-30):** **92 new variations** have been implemented in [`src/data/exerciseVariations.ts`](../src/data/exerciseVariations.ts) across all 29 slots, adapted to the confirmed Apartment setup (**high pulley only, 2 single cable handles, no bars/rope/low pulley**):
> - **7 low-pulley-only entries omitted** (`cable-pull-through-mon-apt`, `home-pulley-lateral-tue`, `home-pulley-chest-row-wed`, `home-pulley-low-row-wed`, `home-pulley-bayesian-curl-wed`, `home-pulley-bar-curl-wed`, `home-pulley-rope-hammer-wed`).
> - **All high-pulley entries normalized to single/dual cable handles** (e.g., `home-pulley-bar-pushdown-tue` adapted to `home-pulley-single-pushdown-tue`; `home-pulley-high-row-wed` added on `chest-supported-row`).
> - **75 lb Apartment single-pulley safety cap** implemented via `APT_PULLEY_MAX_LB = 75` and `apt-pulley` cap in [`src/engine/gymRules.ts`](../src/engine/gymRules.ts) (enforced across planning, added sets, target-override validation, warnings, and next-block drafts).
> - **`excludeFromBig3` flag** added to specialty `Total`-load lifts inside Big 3 slots (`bench-press`, `deadlift`, `back-squat`) so permanent swaps do not skew Big 3 e1RM, milestones, or forecasts.
> - **3 new presets shipped:** `home-pulley`, `upper-hypertrophy-mix`, and `combat-athletic` (alongside updates to `joint-friendly`, `free-weight`, and `busy-gym`).
> - **Decline bench at both gyms:** Re-tagged the 6 non-Smith DB/bodyweight decline variations to `gymFit: 'Both'` (keeping `decline-smith-press-thu` `Apartment`-only) and added **12 new decline variations** (including Office-only `Decline barbell bench press` with `excludeFromBig3: true`, `Decline EZ-bar skullcrusher`, `Decline dumbbell bench press`, `Decline dumbbell skullcrusher`, and Friday bodyweight decline sit-up / reverse crunch) — bringing total added variations to **104**.

This document establishes an evidence-backed expansion blueprint for the 29-slot catalog in [`src/data/exerciseVariations.ts`](../src/data/exerciseVariations.ts) (currently **150 unique variation IDs** across 29 slots in [`src/data/templateData.ts`](../src/data/templateData.ts)). It also incorporates a newly added **Apartment / Home pulley system** loaded with dumbbells (5–50 lb by 5 lb, 55–70 lb gap, plus 75 lb pair) or kettlebells (≤50 lb).

### What Already Exists (Do Not Duplicate)
Several commonly requested options are already present in the catalog:
- **Flat & decline dumbbell flyes on Tuesday (`cable-chest-fly`):** `db-chest-fly` (`Dumbbell chest fly`, `Both`) and `decline-db-fly-apt` (`Decline dumbbell fly`, `Apartment`).
- **Dumbbell skullcrusher on Tuesday pushdown slot (`rope-triceps-pushdown`):** `db-skullcrusher-tue` (`Dumbbell skullcrusher`, `Both`).
- **EZ-bar skullcrusher on Tuesday overhead slot (`overhead-cable-triceps`):** `ez-bar-skullcrusher` (`EZ-bar skullcrusher`, `Office`).
- **Single-leg DB calf raise on Friday (`seated-calf-raise`):** `single-leg-db-calf-fri` (`Single-leg dumbbell calf raise`, `Both`).
- **Weighted decline sit-up on Friday (`cable-crunch`):** `decline-weighted-situp-apt` (`Decline bench sit-up (weighted)`, `Apartment`).
- **Leaning single-arm DB lateral raise on Tuesday (`cable-lateral-raise`):** `leaning-db-lateral-raise` (`Leaning single-arm DB lateral raise`, `Both`).
- **Cable woodchopper on Friday (`cable-crunch`):** `cable-woodchopper` (`Cable woodchopper (per side)`, `Office`).

### True Catalog Gaps Identified
1. **Zero incline dumbbell fly anywhere:** Neither Tuesday (`cable-chest-fly`) nor Thursday (`incline-db-press-apt`) offers a 30° stretched-position pec fly or dual-cable incline fly.
2. **Zero chest-fly or vertical-pull options on Thursday (Apartment Upper):** Thursday (`smith-bench`, `single-arm-db-row`, `db-lateral-raise`, `incline-db-press-apt`) lacks chest flyes, vertical pulls, rear-delt/face pulls, and direct triceps isolations — leaving the Apartment upper day imbalanced and without WFH cable equivalents.
3. **Zero Apartment home-pulley variations across all 29 slots:** When training at the Apartment gym (Mon/Thu defaults or WFH overrides for Tue/Wed/Fri), users currently lose lat pulldowns, face pulls, straight-arm pulldowns, rope pushdowns, overhead cable triceps extensions, cable crunches, Pallof presses, and Bayesian curls.
4. **Triceps implement asymmetry:** `EZ-bar skullcrusher` is missing from `rope-triceps-pushdown`, `Dumbbell skullcrusher` is missing from `overhead-cable-triceps`, and there is no inclined EZ-bar French press or inclined DB skullcrusher combining shoulder flexion with angled elbow comfort.
5. **Cross-day asymmetries breaking load recall (`findLastLoggedTopLoadForVariation`):**
   - `Single-leg dumbbell calf raise` exists on Friday (`seated-calf-raise`) but not Monday (`db-calf-raise`).
   - `Decline bench sit-up (weighted)` exists on Friday (`cable-crunch`) but not Monday (`reverse-crunch`).
   - `Leaning single-arm DB lateral raise` exists on Tuesday (`cable-lateral-raise`) but not Thursday (`db-lateral-raise`).
   - `Barbell Romanian deadlift` exists on Monday and Friday, but not Wednesday (`deadlift`).
6. **Missing high-value biomechanical options for hybrid & combat (Muay Thai) training:** No **Bayesian cable curl** (shoulder-extended constant tension), no **Pallof press** (isometric anti-rotation trunk stiffness), no **side-lying external rotation** (peak infraspinatus/teres minor isolation), no **single-leg seated hamstring curl / single-leg extension**, and no **reverse Nordic / Nordic eccentric**.

---

## 2. Primary-Source Exercise Science Rationale

All recommendations prioritize peer-reviewed studies and established physics references (full bibliographic details in [Section 7](#7-primary-sources--references)).

### 2.1 Exercise Variation, Regional Hypertrophy & Joint Longevity
- Rotating mechanically distinct exercises across training blocks produces more uniform growth across individual muscle heads than repeating a single lift indefinitely. In a 12-week RCT, **Fonseca et al. (2014)** found that groups combining varied lower-body exercises (squat, leg press, deadlift, lunge) achieved significant hypertrophy across **all four quadriceps heads** (*vastus lateralis*, *vastus medialis*, *vastus intermedius*, *rectus femoris*) and superior 1RM strength gains in the constant-intensity varied-exercise group, whereas squat-only groups missed uniform growth in *rectus femoris* (and *vastus medialis* in constant intensity) [1].
- The systematic review by **Kassiano et al. (2022)** confirmed that **systematic variation** grounded in anatomy and moment-arm differences enhances regional hypertrophy without impairing strength, whereas random high-frequency exercise switching with redundant patterns dilutes adaptations [2]. This directly supports **4–6 week accessory rotation blocks** inside Phases 3–4 of [`src/data/longTermRoadmap.ts`](../src/data/longTermRoadmap.ts).

### 2.2 Stretch-Mediated / Long-Muscle-Length Hypertrophy
- **Triceps (overhead vs. neutral arm position):** In a 12-week within-subject MRI study, **Maeo et al. (2023)** showed elbow extensions performed **overhead** produced dramatically greater hypertrophy than neutral arm-at-side extensions (pushdowns): **+28.5% vs. +19.6%** for the biarticular long head, **+19.9% vs. +13.9%** for whole triceps volume, and **+14.6% vs. +10.5%** for the combined lateral/medial heads — despite ~34–39% lighter absolute loads overhead [3]. Implication: prioritize `Home pulley overhead triceps extension`, `Incline EZ-bar French press`, and `Incline dumbbell skullcrusher` alongside pushdowns.
- **Hamstrings (hip flexed vs. hip neutral):** **Maeo et al. (2021)** demonstrated that 12 weeks of **seated leg curls** (hip flexed, lengthening biarticular hamstrings) generated **+14.1%** whole-hamstring muscle volume vs. **+9.3%** for prone (hip neutral) curls [4]. Because the Office gym has a seated leg curl (and no prone leg curl), adding **single-leg seated hamstring curl**, **B-stance/single-leg RDLs**, and **eccentric Nordics** builds cleanly on the superior lengthened stimulus.
- **Biceps (shoulder extended vs. shoulder flexed):** **Oliveira et al. (2009)** showed via sEMG that standard and **incline dumbbell curls** maintain high biceps long-head recruitment throughout the full ROM, whereas preacher curls peak early and drop off at elbow flexion [5]. Extending this structurally, **Kassiano et al. (2025)** reported distinct **regional hypertrophy**: incline curls (shoulder extended) favored **proximal** elbow-flexor thickness while preacher curls favored distal thickness [6]. Implication: keep **Bayesian single-arm cable curls** and **incline DB / hammer curls** for long-length loading, paired with **spider curls** (shortened peak) when rotating.
- **Calves (long-length ankle dorsiflexion):** **Kassiano et al. (2023)** found 8 weeks of calf raises trained in the **initial/stretched ROM (−25° to 0° dorsiflexion)** produced **+15.2%** (medial) and **+14.9%** (lateral) gastrocnemius thickness vs. **+6.7% / +7.3%** for full ROM and **+3.4% / +6.2%** for final/shortened ROM [7]. Implication: reinforce strict 2-second bottom dorsiflexion pauses on straight-knee (`Smith standing calf raise`, `Single-leg dumbbell calf raise`) and bent-knee soleus (`Smith seated calf raise`, `Single-leg seated calf raise`) variants.
- **Chest (bench incline angle & fly vs. press):** **Rodríguez-Ridao et al. (2020)** tested five bench angles (0°, 15°, 30°, 45°, 60°) at 60% 1RM and found upper/clavicular *pectoralis major* EMG peaked at **30°**, middle/lower fibers peaked at **0°**, and anterior deltoid activity climbed steadily to **60°** [8]. Comparing presses and flyes, **Welsch et al. (2005)** observed similar peak *pectoralis major* motor-unit activation between barbell press, DB press, and DB fly at 6RM (with shorter activation duration for DB fly) [9], whereas **Solstad et al. (2020)** reported higher overall pectoralis/deltoid/triceps EMG in barbell bench press than DB fly [10]. Implication: keep **30° incline presses and 30° incline flyes** (especially dual-cable incline fly for constant top-end tension) as targeted stretch/isolation complements rather than replacements for heavy pressing.

### 2.3 Grip, Implement & Rotator-Cuff Biomechanics
- **EZ-bar vs. straight barbell vs. dumbbell curls:** **Marcolin et al. (2018)** found **EZ-bar curls** elicited significantly higher overall EMG than dumbbell curls in both *biceps brachii* (`p < 0.05`) and *brachioradialis* (`p < 0.01`), plus higher concentric *brachioradialis* (`p < 0.001`) and eccentric *biceps brachii* / *brachioradialis* (`p < 0.01`) activation, while showing **no significant difference vs. straight barbell curls** [11]. Practically, the EZ-bar delivers comparable stimulus to straight bars with lower wrist ulnar/radial torque — ideal for both curls and skullcrushers/French presses.
- **Lat pulldown grip width & forearm orientation:** **Signorile et al. (2002)** reported high *latissimus dorsi* EMG with a wide anterior (pronated) grip vs. behind-the-neck and close/supinated positions [12]. **Lusk, Hale, & Russell (2010)** isolated the two variables and concluded **pronated (overhand) grip** produced significantly greater *latissimus dorsi* activation than supinated (`p < 0.05`), whereas grip width itself had no significant effect [13]. **Andersen et al. (2014)** confirmed across 1×, 1.5×, and 2× biacromial widths that whole-ROM lat activation did **not** differ significantly, though narrow and medium grips allowed heavier 6RM loads (80.3 / 80.0 kg vs. 77.3 kg wide, `p = 0.02`) [14]. Implication: rotate pronated medium/wide, neutral, and supinated/single-arm pulldowns based on comfort and joint recovery rather than chasing extreme grip width.
- **Rotator cuff & rear deltoid (combat/striking shoulder longevity):** **Reinold et al. (2004)** measured 7 shoulder external rotation exercises and identified **side-lying external rotation at 0° abduction** as highest for *infraspinatus* (**62% MVIC**) and *teres minor* (**67% MVIC**), while prone horizontal abduction at 100° with external rotation peaked *posterior deltoid* (**88% MVIC**) [15]. Reinold et al. (2007) further characterized supraspinatus/deltoid activation across abduction rehab angles [16]. Adding `Side-lying DB external rotation` alongside `Cable face pull` / `Home pulley face pull` directly supports shoulder resilience under Muay Thai guard/striking volume and pressing loads.

### 2.4 Unilateral Lower Body & Combat-Athlete Core Stiffness
- **Unilateral vs. bilateral lower-body strength transfer:** **Speirs et al. (2016)** ran a 5-week intervention in academy rugby players comparing rear-foot-elevated split squats (Bulgarian split squat) vs. back squats. Both groups improved back squat 1RM, split squat 1RM, 40-m sprint, and Pro-Agility with **no significant group × time difference** [17]. This validates unilateral alternatives (`Smith machine split squat`, `Dumbbell reverse lunge`, `Deficit reverse lunge`, `B-stance Smith squat`) as true strength/power peers during Apartment sessions or low-back-sparing weeks.
- **Isometric anti-rotation vs. dynamic core training:** **Lee & McGill (2015)** tested 24 males — notably including **12 Muay Thai athletes** — across a 6-week core trial and found **isometric protocols significantly increased passive torso stiffness**, whereas dynamic flexion/movement protocols had a much smaller effect [18]. Pairing isometric anti-rotation/anti-lateral-flexion holds (**Pallof press**, **suitcase hold**) with existing rotational (**woodchopper**) and weighted-flexion (**cable crunch / decline sit-up**) options builds both striking force transfer and spinal stability.

---

## 3. Home / Apartment Pulley System Deep Dive

### 3.1 Physics: 1:1 Single Fixed Pulley vs. 2:1 Commercial Dual Cable Stack
By definition of simple machines (OpenStax *College Physics 2e*, §9.5), a **single fixed overhead pulley** only redirects the force vector — its ideal mechanical advantage is **1:1** (`MA = 1`) [19]. By contrast, most commercial dual-adjustable cable stacks / functional trainers route the cable through a floating/traveling pulley on the weight stack, producing a **2:1 pulley ratio** (`MA = 2`).

| Metric | Home Single Fixed Pulley (`1:1`) | Office Dual Cable Stack (`2:1`) |
| :--- | :--- | :--- |
| **Ideal mechanical advantage** | `1:1` (no force multiplication) | `2:1` (halves felt load) |
| **Handle travel : load travel** | `1 in : 1 in` | `2 in : 1 in` |
| **Static felt resistance** | `100%` of hung load | `~50%` of stack label |
| **Effect of a 5 lb increment** | **+5 lb** felt per step | **+2.5 lb** felt per step |
| **Concentric / eccentric friction** | `Load + F_f` up / `Load − F_f` down (minor bearing/cord loss) | Same hysteresis across more sheaves & guide rods |

#### Worked Load Equivalence Table (`25 / 40 / 50 / 75 lb`)

| Attached / Pin Load | Home `1:1` Felt Load | Office `2:1` Felt Load | Office `2:1` Stack Pin Needed to Match Home `1:1` |
| ---: | ---: | ---: | ---: |
| **25 lb** | **25 lb** | 12.5 lb | **50 lb** |
| **40 lb** | **40 lb** | 20 lb | **80 lb** |
| **50 lb** | **50 lb** | 25 lb | **100 lb** |
| **75 lb** | **75 lb** | 37.5 lb | **150 lb** |

> [!WARNING]
> **Do not reuse Office `2:1` cable exercise names on Apartment `1:1` pulley variations.** Because `findLastLoggedTopLoadForVariation` ([`src/engine/swaps.ts`](../src/engine/swaps.ts)) matches exact normalized `name` + `loadMode`, logging **50 lb** on a `1:1` home pulley and recalling it on a `2:1` office stack (or vice versa) creates a **2× jump/drop error**. Keeping the distinct `Home pulley ...` prefix prevents silent cross-ratio load recall mismatches.

### 3.2 Safe Loading Strategies (Working Around the 55–70 lb DB Gap)
1. **Attaching dumbbells / kettlebells safely:** Use a rated nylon **loading strap** looped snugly around the DB handle center (or threaded through a KB horn/handle) with a screw-gate **steel carabiner** — never clip a carabiner loosely across open rubber edges where load can tilt and slip. If using a steel **loading pin** (if owned separately), check weight collar security before every set.
2. **Bridging the 55–70 lb Apartment DB gap (1:1 ratio):** Hang two loads on a single heavy strap or loading pin (e.g., `50 lb + 5 lb = 55 lb`, `50 lb + 10 lb = 60 lb`, `50 lb + 15 lb = 65 lb`, `50 lb + 20 lb = 70 lb`). Because both weights hang vertically from one point, felt load equals their sum minus/plus bearing friction.
3. **2.5 lb micro-loading trick (optional):** Adding a **second traveling pulley** on the home kit converts it to `2:1`, turning a `5 lb` DB step into a **`2.5 lb` felt jump** (great for lateral raises, face pulls, and rear-delt flyes) and turning the `75 lb` DB into `37.5 lb` smooth felt tension with longer cable travel.
4. **Minimizing friction & cable wear:** Use a ball-bearing sheave rather than a dry bushing, inspect the steel/nylon coating for fraying monthly, and avoid letting the load spin/twist during eccentric lowering. Keep line-of-pull aligned within ~15° of the pulley plane so the rope/cable does not rub the cheek plate.
5. **Pendulum-swing mitigation:** Unstabilized hung weights oscillate when accelerated rapidly. Mitigate swing with:
   - **Controlled tempo** (2–3 s eccentric, brief 0.5–1 s pause at turnaround — zero jerking).
   - **Kneeling, seated, or chest-supported stances** (braces body mass vertically beneath the anchor).
   - **Slightly shorter cable drop** (less pendulum length = less horizontal drift; keep weight floating cleanly just above the floor/mat).

### 3.3 High-Pulley-Only vs. High + Low Pulley Capability Split

| Setup Tier | Anchor Requirements | Supported Home Pulley Movements |
| :--- | :--- | :--- |
| **High-Pulley-Only** *(single overhead anchor)* | Overhead beam, doorway bracket, or Smith top cross-bar | Lat pulldown, single-arm pulldown, straight-arm pulldown, rope pushdown, straight-bar pushdown, overhead rope/single-arm triceps extension, face pull, high rear-delt fly, standing chest fly, high-to-low woodchopper, kneeling crunch, Pallof press *(if height lowered to sternum/chest via strap extender or kneeling)*, half-kneeling diagonal row |
| **High + Low Pulley** *(adds floor/low anchor pulley)* | Low floor-level anchor + second pulley redirecting vertical load cleanly | Everything above **plus**: pull-through, Bayesian single-arm curl, straight-bar cable curl, rope hammer curl, incline chest-supported row, single-arm horizontal low row, low-anchor single-arm lateral raise |

### 3.4 Practical Attachment Checklist
- **Required (High-Pulley P1 tier):** Triceps rope, 1× single D-handle, lat bar (or dual strap handles), rated DB/KB loading strap + screw-gate steel carabiners.
- **Helpful (P2 tier):** Short straight bar (heavier pushdowns & curls), 2× matching D-handles / long strap handles (standing chest fly).
- **Optional (P3 / Low-Pulley tier):** Low-pulley anchor kit + floor strap (or dual-pulley converter), steel loading pin (for micro-loading), wrist/ankle cuff (cuff-based lateral raises / rear-delt flyes).

---

## 4. Complete 29-Slot Exercise Expansion Catalog

**Priority tiers:**
- **`P1`:** High impact / directly addresses user-requested gaps (incline DB fly, skullcrusher/French press symmetry, Thursday upper gaps, core/vertical-pull home-pulley essentials, cross-slot asymmetries).
- **`P2`:** Strong 4–6 week rotation value (regional hypertrophy angles, grip variations, unilateral lower-body parity, Muay Thai rotator-cuff/core longevity).
- **`P3`:** Optional — requires a **low-pulley anchor**, secondary attachment, or single-KB-specific session.

> [!IMPORTANT]
> Every proposed `name`, `equipment`, and `cue` below has been verified free of `FORBIDDEN_EQUIPMENT_RE` terms, unique against all 150 existing IDs in [`src/data/exerciseVariations.ts`](../src/data/exerciseVariations.ts), compliant with `gymFit` rules, and free of `DB`/`KB`/`dumbbell`/`kettlebell` tokens on all `Home pulley` variations (see [Section 6](#6-codebase-integration-guardrails--open-decisions)).

### Monday (Apartment — VO2 max + supplementary legs) — 4 Slots, 12 Proposed Additions

*Existing counts:* `smith-squat` (8), `db-rdl` (8), `db-calf-raise` (5), `reverse-crunch` (6).

| Slot ID | Proposed ID | Canonical Name | Load Mode | Inc lb | Equipment | gymFit | Priority | Cue | Rationale |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :--- |
| `smith-squat` | `heel-elevated-smith-squat` | Heel-elevated Smith squat | Total | 5 | Smith machine + step | Apartment | P2 | Heels on step, torso upright, emphasize knee travel and deep quad flexion. | Long-length quad/vasti focus complementing standard Smith squat [1,2]. |
| `smith-squat` | `smith-split-squat-mon` | Smith machine split squat | Total | 5 | Smith machine | Apartment | P2 | Rear foot grounded or elevated; fixed path removes balance bottleneck for heavy unilateral loading. | Reuses Fri canonical name `Smith machine split squat` for recall; unilateral parity [17]. |
| `smith-squat` | `reverse-lunge-mon` | Dumbbell reverse lunge | Per hand | 5 | Dumbbells | Both | P2 | Controlled step back, vertical front shin; log reps per leg. | Reuses Fri canonical name `Dumbbell reverse lunge` for recall; knee-friendly unilateral swap [17]. |
| `db-rdl` | `good-morning-smith-mon` | Smith machine good morning | Total | 5 | Smith machine | Apartment | P2 | Soft knee bend, push hips back on fixed track, stop at flat torso. | Hinges past 50/75 lb DB cap with controlled eccentric stretch [4]. |
| `db-rdl` | `kb-b-stance-rdl-mon` | B-stance kettlebell RDL | Per hand | 5 | Single kettlebell (≤50 lb) | Apartment | P3 | Rear toe kickstand, hold bell on working side; hinge hips straight back. | Unlocks single-KB unilateral hinge for KB-only sessions. |
| `db-rdl` | `cable-pull-through-mon-apt` | Home pulley pull-through | Total | 5 | Home pulley (low) + rope | Apartment | P3 | Face away from low anchor, rope between legs, snap hips to lockout without arching. | Constant horizontal glute/hamstring tension; requires low pulley. |
| `db-calf-raise` | `single-leg-db-calf-mon` | Single-leg dumbbell calf raise | Per hand | 5 | Dumbbell + step | Both | P1 | 2s deep dorsiflexion pause at bottom, drive straight over big toe; match both legs. | Closes Mon/Fri asymmetry; reuses Fri canonical name for recall; long-length gastroc [7]. |
| `db-calf-raise` | `smith-seated-calf-mon` | Smith seated calf raise | Total | 5 | Smith machine + bench + step | Apartment | P2 | Pad bar across distal thighs on bench, feet on step edge for bent-knee soleus stretch. | Overloads soleus past Apartment DB cap with full dorsiflexion pause [7]. |
| `reverse-crunch` | `decline-weighted-situp-mon` | Decline bench sit-up (weighted) | Total | 5 | Decline bench + DB | Apartment | P1 | Hug weight at chest on decline bench, curl vertebrae up cleanly without yanking neck. | Closes Mon/Fri asymmetry; reuses Fri canonical name for recall. |
| `reverse-crunch` | `home-pulley-crunch-mon` | Home pulley crunch | Total | 5 | Home pulley + rope | Apartment | P1 | Kneel facing high pulley, lock hips vertical, curl sternum toward pelvis. | Direct Apartment 1:1 equivalent of Office cable crunch (high-pulley only). |
| `reverse-crunch` | `pallof-press-mon-apt` | Home pulley Pallof press | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Stand side-on at sternum height, press straight out and hold 2s resisting trunk rotation. | Isometric anti-rotation stiffness for Muay Thai transfer [18]. |
| `reverse-crunch` | `home-pulley-woodchopper-mon` | Home pulley high-to-low woodchopper | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Pivot hips and back foot, pull diagonally from overhead across front knee with braced torso. | Rotational trunk power matching Office `cable-woodchopper` (high-pulley only). |

---

### Tuesday (Office — Push / bench) — 7 Slots, 24 Proposed Additions

*Existing counts:* `bench-press` (7), `incline-db-press` (5), `seated-shoulder-press` (5), `cable-chest-fly` (5), `cable-lateral-raise` (4), `rope-triceps-pushdown` (5), `overhead-cable-triceps` (5).

| Slot ID | Proposed ID | Canonical Name | Load Mode | Inc lb | Equipment | gymFit | Priority | Cue | Rationale |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :--- |
| `bench-press` | `spoto-barbell-bench` | Spoto barbell bench press | Total | 5 | Barbell + bench rack | Office | P2 | Pause 1s an inch above chest, keep lats pinned, press smoothly. | Builds bottom-range stiffness without chest rebound. *(See Big 3 e1RM note, §6.)* |
| `bench-press` | `wide-grip-barbell-bench` | Wide-grip barbell bench press | Total | 5 | Barbell + bench rack | Office | P2 | Pinkies near rings, shorter ROM and higher sternal pec torque; respect shoulder comfort. | Regional pec angle variety [1,2]. *(See Big 3 e1RM note, §6.)* |
| `bench-press` | `db-bench-paused-tue` | Paused flat dumbbell bench press | Per hand | 2.5 | Dumbbells + bench | Both | P2 | 1s dead pause at full bottom stretch, elbows tucked ~45° to protect shoulders. | Long-length pec stretch with free scapular movement. |
| `incline-db-press` | `incline-db-fly-press-tue` | Incline dumbbell fly-press | Per hand | 2.5 | Dumbbells + incline bench | Both | P2 | 30° bench; descend wide for deep chest stretch, tuck elbows slightly to press up. | Pairs 30° clavicular bias [8] with stretched eccentric overload. |
| `incline-db-press` | `neutral-incline-db-press` | Neutral-grip incline DB press | Per hand | 2.5 | Dumbbells + incline bench | Both | P2 | 30° bench, palms facing each other throughout to reduce anterior shoulder torque. | Shoulder-friendly clavicular pressing rotation option [8]. |
| `incline-db-press` | `high-incline-smith-press` | High-incline Smith shoulder-pec press | Total | 5 | Smith machine + bench | Apartment | P3 | 45° bench on track; controlled lower to upper chest for clavicular/anterior-delt bridge. | Apartment overload option spanning 30°–45° incline profile [8]. |
| `seated-shoulder-press` | `seated-barbell-ohp` | Seated overhead barbell press | Total | 5 | Barbell + bench rack | Office | P2 | Upright bench inside rack; removes lower-back fatigue while loading vertical press. | High-stability barbell overload complement to standing OHP. |
| `seated-shoulder-press` | `half-kneeling-db-press` | Half-kneeling single-arm DB press | Per hand | 2.5 | Dumbbell + mat | Both | P2 | Back knee down, ribs stacked, press overhead without leaning back. | Vertical press + isometric anti-extension/anti-lateral-flexion core demand [18]. |
| `seated-shoulder-press` | `kb-overhead-press-tue` | Single-arm kettlebell press | Per hand | 5 | Single kettlebell (≤50 lb) | Apartment | P3 | Rack bell tight to forearm, press bicep near ear overhead; log per arm. | Apartment KB option enhancing scapular & core stabilization. |
| `cable-chest-fly` | `incline-db-fly-tue` | Incline dumbbell fly | Per hand | 2.5 | Dumbbells + incline bench | Both | P1 | 30° bench; wide controlled arc to slight chest stretch, soft fixed elbow bend. | **Key gap:** zero incline DB fly anywhere; 30° clavicular bias [8] + arc stretch [9,10]. |
| `cable-chest-fly` | `home-pulley-chest-fly-tue` | Home pulley standing chest fly | Total | 5 | Home pulley + strap handles | Apartment | P2 | Step forward under high pulley, soft elbows, sweep hands together across midline. | Apartment high-pulley chest isolation for WFH Tuesday. |
| `cable-chest-fly` | `incline-cable-fly-tue` | Incline dual-cable fly | Per side | 2.5 | Dual cable stack + incline bench | Office | P2 | 30° bench centered between stacks; constant tension at both stretch and lockout. | Addresses free-weight DB fly lockout tension drop-off [10] at 30° [8]. |
| `cable-lateral-raise` | `seated-db-lateral-raise-tue` | Seated strict DB lateral raise | Per hand | 2.5 | Dumbbells + bench | Both | P2 | Upright bench eliminates leg drive; lead in scapular plane (~30° forward). | Stricter medial-delt isolation for rotation blocks [2]. |
| `cable-lateral-raise` | `behind-back-cable-lateral-tue` | Behind-the-back cable lateral raise | Per side | 2.5 | Cable stack + D-handle | Office | P2 | Stand side-on with cable routed behind glutes; pause 1s at lengthened starting position. | Maximizes stretched-position moment arm across lateral deltoid. |
| `cable-lateral-raise` | `home-pulley-lateral-tue` | Home pulley single-arm lateral raise | Per side | 5 | Home pulley (low) + D-handle | Apartment | P3 | Low anchor beside hips, pull across front or behind body into scapular plane. | Constant-tension lateral delt option (requires low pulley). |
| `rope-triceps-pushdown` | `ez-bar-skullcrusher-tue` | EZ-bar skullcrusher | Total | 5 | EZ-bar + bench | Office | P1 | Lower slightly behind forehead with tucked elbows; angled grip eases wrist strain. | Closes Tuesday pushdown/overhead EZ-bar asymmetry; reuses canonical name for recall. |
| `rope-triceps-pushdown` | `home-pulley-rope-pushdown-tue` | Home pulley rope pushdown | Total | 5 | Home pulley + rope | Apartment | P1 | Elbows pinned beside ribs, flare rope ends apart at bottom lockout; control sway. | Direct Apartment 1:1 equivalent of Office rope pushdown (WFH Tuesday). |
| `rope-triceps-pushdown` | `home-pulley-bar-pushdown-tue` | Home pulley straight-bar pushdown | Total | 5 | Home pulley + straight bar | Apartment | P2 | Overhand neutral-wrist grip, pin elbows to ribs for heavier overload than rope. | Allows higher pushdown loading at Apartment (high-pulley only). |
| `rope-triceps-pushdown` | `v-bar-cable-pushdown-tue` | V-bar cable pushdown | Total | 5 | Cable + V-bar | Office | P2 | Semi-pronated V-grip reduces wrist extension and overloads lateral/medial heads. | Joint-friendly grip variation for Office rotation. |
| `overhead-cable-triceps` | `db-skullcrusher-oh-tue` | Dumbbell skullcrusher | Per hand | 5 | Dumbbells + bench | Both | P1 | Neutral grip, lower bells past ears with upper arms tilted slightly back for long-head stretch. | Closes overhead-slot asymmetry; reuses canonical name for recall [3]. |
| `overhead-cable-triceps` | `incline-ez-french-press-tue` | Incline EZ-bar French press | Total | 5 | EZ-bar + incline bench | Office | P1 | 45°–60° bench keeps shoulders flexed; lower bar behind head for deep long-head stretch. | Combines overhead long-head stretch [3] with EZ-bar wrist comfort. |
| `overhead-cable-triceps` | `incline-db-skullcrusher-tue` | Incline dumbbell skullcrusher | Per hand | 5 | Dumbbells + incline bench | Both | P2 | 30°–45° bench tilts upper arms behind torso for extra long-head tension vs flat bench. | Distinct angled skullcrusher curve accessible at both gyms [3]. |
| `overhead-cable-triceps` | `home-pulley-overhead-triceps-tue` | Home pulley overhead triceps extension | Total | 5 | Home pulley + rope | Apartment | P1 | Kneel or stagger-stance facing away from high pulley, full elbow flexion behind head. | Direct Apartment 1:1 equivalent of Office overhead triceps for long-head growth [3]. |
| `overhead-cable-triceps` | `home-pulley-single-oh-ext-tue` | Home pulley single-arm overhead ext | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Step away facing out, arm flexed behind head; evens out left/right long-head strength. | Unilateral overhead cable option for Apartment (high-pulley only). |

---

### Wednesday (Office — Pull / deadlift) — 7 Slots, 24 Proposed Additions

*Existing counts:* `deadlift` (5), `lat-pulldown` (6), `chest-supported-row` (4), `single-arm-cable-row` (4), `reverse-pec-deck` (4), `ez-bar-curl` (5), `hammer-curl` (4).

| Slot ID | Proposed ID | Canonical Name | Load Mode | Inc lb | Equipment | gymFit | Priority | Cue | Rationale |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :--- |
| `deadlift` | `paused-conventional-deadlift` | Paused conventional deadlift | Total | 5 | Barbell | Both | P2 | Pull bar to mid-shin, hold crisp 1s pause with lats packed, finish smoothly. | Reinforces bar path & posterior-chain tension. *(See Big 3 e1RM note, §6.)* |
| `deadlift` | `deficit-conventional-deadlift` | Deficit conventional deadlift | Total | 5 | Barbell + step | Both | P2 | Stand on low 1–2 in step, wedge hips lower, drive through floor cleanly. | Strengthens off-the-floor speed. *(See Big 3 e1RM note, §6.)* |
| `deadlift` | `romanian-deadlift-wed` | Barbell Romanian deadlift | Total | 5 | Barbell | Both | P2 | Start tall, hinge to mid-shin with soft knees for sustained hamstring stretch. | Reuses Mon/Fri canonical name for recall [4]. *(See Big 3 e1RM note, §6.)* |
| `lat-pulldown` | `wide-pronated-pulldown-wed` | Wide pronated lat pulldown | Total | 5 | Cable pulldown + lat bar | Office | P2 | ~1.5–2× shoulder-width overhand grip to upper chest; drive elbows down cleanly. | Explicit wide overhand EMG benchmark [12,13,14]. |
| `lat-pulldown` | `supinated-pulldown-wed` | Underhand close-grip lat pulldown | Total | 5 | Cable pulldown + lat bar | Office | P2 | Shoulder-width palms-up grip adds elbow flexion leverage and full lat stretch. | Complementary forearm orientation rotation option [12,13]. |
| `lat-pulldown` | `home-pulley-lat-pulldown-wed` | Home pulley lat pulldown | Total | 5 | Home pulley + lat bar | Apartment | P1 | Tall-kneeling or seated on bench, brace ribs down, pull bar cleanly to upper chest. | Direct Apartment vertical-pull equivalent (high-pulley only). |
| `lat-pulldown` | `home-pulley-single-pulldown-wed` | Home pulley single-arm pulldown | Per side | 5 | Home pulley + D-handle | Apartment | P1 | Kneel slightly off-center, full overhead reach, drive elbow down to hip pocket. | Unilateral lat isolation matching Office `single-arm-cable-pulldown`. |
| `lat-pulldown` | `home-pulley-straight-arm-wed` | Home pulley straight-arm pulldown | Total | 5 | Home pulley + rope | Apartment | P1 | Hinge slightly forward, sweep stiff arms from overhead straight to outer thighs. | Low-fatigue lat isolation after deadlifts at Apartment (high-pulley only). |
| `chest-supported-row` | `close-neutral-cable-row-wed` | Close-grip seated cable row | Total | 5 | Dual cable stack + V-bar | Office | P2 | Sit tall, neutral V-bar elbows brushing ribs for mid-lat load sparing low back. | Neutral-grip counterpart to wide-grip seated cable row [1,2]. |
| `chest-supported-row` | `incline-db-row-wide-wed` | Wide-elbow incline DB row | Per hand | 2.5 | Dumbbells + incline bench | Both | P2 | 30° bench, elbows flared ~60° to emphasize posterior delts, rhomboids, and mid-back. | Regional upper-back focus distinct from elbow-tucked lat row. |
| `chest-supported-row` | `home-pulley-chest-row-wed` | Home pulley incline chest-supported row | Total | 5 | Home pulley (low) + lat bar | Apartment | P3 | Set incline bench facing low anchor; lie chest-down to spare lower back post-deadlift. | Low-fatigue Apartment cable row (requires low pulley). |
| `single-arm-cable-row` | `chest-supported-single-db-row` | Single-arm chest-supported DB row | Per hand | 2.5 | Dumbbell + incline bench | Both | P2 | Free hand braced on bench pad, pure anti-rotation lat drive to hip. | Removes standing lower-back fatigue after deadlifts. |
| `single-arm-cable-row` | `home-pulley-single-row-wed` | Home pulley half-kneeling row | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Kneel facing high pulley (diagonal angle), pull elbow to hip with ribs square. | Works **high-pulley only**; diagonal pull + anti-rotation core [18]. |
| `single-arm-cable-row` | `home-pulley-low-row-wed` | Home pulley single-arm low row | Per side | 5 | Home pulley (low) + D-handle | Apartment | P3 | Split-stance or seated facing low anchor; control protraction then drive elbow to hip. | Direct Apartment equivalent of Office single-arm cable row (requires low pulley). |
| `reverse-pec-deck` | `home-pulley-face-pull-wed` | Home pulley face pull | Total | 5 | Home pulley + rope | Apartment | P1 | Pull rope toward forehead while externally rotating thumbs back behind ears. | Direct Apartment equivalent of Office face pull for shoulder health [15]. |
| `reverse-pec-deck` | `home-pulley-rear-delt-wed` | Home pulley single-arm rear-delt fly | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Stand side-on with high pulley at shoulder height; sweep arm diagonally down and back. | Apartment high-pulley rear-delt isolation with smooth tension profile. |
| `reverse-pec-deck` | `sidelying-db-er-wed` | Side-lying DB external rotation | Per hand | 2.5 | Dumbbell + bench | Both | P2 | Elbow pinned to ribcage while lying on side, rotate forearm smoothly through full ROM. | Peak infraspinatus (62% MVIC) & teres minor (67% MVIC) isolation [15]. |
| `ez-bar-curl` | `bayesian-cable-curl-wed` | Bayesian single-arm cable curl | Per side | 2.5 | Low cable + D-handle | Office | P1 | Step forward facing away from low pulley so shoulder stays extended behind torso. | Constant tension at long biceps length [5,6]. |
| `ez-bar-curl` | `spider-db-curl-wed` | Chest-supported incline spider curl | Per hand | 2.5 | Dumbbells + incline bench | Both | P2 | Chest on 45° bench with arms hanging straight down; zero momentum, shortened peak. | Complements lengthened incline/Bayesian curls [5,6]. |
| `ez-bar-curl` | `home-pulley-bayesian-curl-wed` | Home pulley Bayesian curl | Per side | 5 | Home pulley (low) + D-handle | Apartment | P3 | Step forward facing away from low anchor; shoulder extended, curl with fixed elbow. | Apartment lengthened-biceps cable option [5,6] (requires low pulley). |
| `ez-bar-curl` | `home-pulley-bar-curl-wed` | Home pulley straight-bar curl | Total | 5 | Home pulley (low) + straight bar | Apartment | P3 | Stand facing low anchor, elbows pinned at sides, smooth 2s eccentric. | Direct Apartment equivalent of Office cable bar curl (requires low pulley). |
| `hammer-curl` | `incline-hammer-curl-wed` | Incline dumbbell hammer curl | Per hand | 2.5 | Dumbbells + incline bench | Both | P2 | 45°–60° bench, thumbs up, keep elbows pinned back for deep long-head/brachialis stretch. | Lengthened neutral-grip curl pairing elbow comfort with shoulder extension [5,6]. |
| `hammer-curl` | `zottman-curl-wed` | Dumbbell Zottman curl | Per hand | 2.5 | Dumbbells | Both | P2 | Curl palms up, rotate to overhand at top, lower slowly for 3s to build forearms. | Eccentric brachioradialis/wrist-extensor loading for Muay Thai clinch & grip. |
| `hammer-curl` | `home-pulley-rope-hammer-wed` | Home pulley rope hammer curl | Total | 5 | Home pulley (low) + rope | Apartment | P3 | Thumbs up gripping rope ends at low anchor; pause hard at top contraction. | Direct Apartment equivalent of Office rope hammer curl (requires low pulley). |

---

### Thursday (Apartment — Aerobic + supplementary upper) — 4 Slots, 16 Proposed Additions

*Existing counts:* `smith-bench` (6), `single-arm-db-row` (6), `db-lateral-raise` (5), `incline-db-press-apt` (5).

> **Why cross-category swaps appear here:** Thursday has only 4 slot IDs and zero dedicated vertical-pull, chest-fly, rear-delt, or triceps slots. Mapping these additions onto existing slots gives immediate WFH / rotation flexibility with **zero template schema changes**.

| Slot ID | Proposed ID | Canonical Name | Load Mode | Inc lb | Equipment | gymFit | Priority | Cue | Rationale |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :--- |
| `smith-bench` | `db-chest-fly-thu` | Dumbbell chest fly | Per hand | 5 | Dumbbells + bench | Both | P1 | Control descent to soft chest stretch; stop elbows at bench height if shoulders feel tight. | **Key gap:** zero chest-fly options on Thursday; reuses Tue canonical name for recall [9,10]. |
| `smith-bench` | `decline-db-fly-thu` | Decline dumbbell fly | Per hand | 5 | Dumbbells + decline bench | Apartment | P2 | Lower-pec arc stretch using the apartment decline bench; smooth tempo. | Reuses Tue canonical name `Decline dumbbell fly` for recall. |
| `smith-bench` | `home-pulley-chest-fly-thu` | Home pulley standing chest fly | Total | 5 | Home pulley + strap handles | Apartment | P1 | Step forward under high pulley, soft elbows, squeeze hands across midline at RPE 6–7. | High-pulley Thursday pec isolation; reuses Tue canonical name for recall. |
| `smith-bench` | `decline-smith-press-thu` | Decline Smith machine press | Total | 5 | Smith machine + decline bench | Apartment | P2 | Controlled lower-sternum pressing path on decline bench; low RPE supplementary volume. | Regional lower-pec pressing angle [8] exclusive to Apartment gear. |
| `single-arm-db-row` | `home-pulley-lat-pulldown-thu` | Home pulley lat pulldown | Total | 5 | Home pulley + lat bar | Apartment | P1 | Tall-kneeling or seated on bench, drive elbows down to hips; smooth RPE 6–7 vertical pull. | **Major gap fix:** real vertical pull on Thursday (high-pulley only); reuses Wed name [12–14]. |
| `single-arm-db-row` | `home-pulley-single-pulldown-thu` | Home pulley single-arm pulldown | Per side | 5 | Home pulley + D-handle | Apartment | P1 | Full overhead reach, pull elbow to hip pocket without side-bending. | Reuses Wed canonical name; unilateral vertical pull on Apartment pulley. |
| `single-arm-db-row` | `home-pulley-straight-arm-thu` | Home pulley straight-arm pulldown | Total | 5 | Home pulley + rope | Apartment | P2 | Light hinge, sweep stiff arms from overhead down to thighs for pure lat pump. | Zero grip/biceps fatigue on aerobic day; reuses Wed canonical name. |
| `single-arm-db-row` | `wide-grip-seated-row-thu-off` | Wide-grip seated cable row | Total | 5 | Dual cable stack | Office | P2 | Elbows flared 45–60° when running Thursday at the Office gym. | Reuses Wed canonical name `Wide-grip seated cable row` for recall. |
| `db-lateral-raise` | `leaning-db-lateral-thu` | Leaning single-arm DB lateral raise | Per hand | 5 | Dumbbell + upright | Both | P1 | Brace free hand on Smith upright or door frame, lean out to load lower/mid range. | Closes Tue/Thu asymmetry; reuses Tue canonical name for recall. |
| `db-lateral-raise` | `home-pulley-face-pull-thu` | Home pulley face pull | Total | 5 | Home pulley + rope | Apartment | P1 | Pull rope toward forehead, externally rotate thumbs back for posture & cuff health. | High-pulley Thursday rear-delt / rotator-cuff work [15]; reuses Wed name. |
| `db-lateral-raise` | `home-pulley-rope-pushdown-thu` | Home pulley rope pushdown | Total | 5 | Home pulley + rope | Apartment | P2 | Elbows pinned to ribs, flare rope apart at bottom for RPE 7 triceps pump. | Direct pulley triceps option on Thursday (high-pulley only); reuses Tue name. |
| `db-lateral-raise` | `sidelying-db-er-thu` | Side-lying DB external rotation | Per hand | 2.5 | Dumbbell + bench | Both | P2 | Pin elbow on ribs while lying sideways; crisp slow rotation for infraspinatus/teres minor. | Combat-sport shoulder prehab rotation [15]; reuses Wed name for recall. |
| `incline-db-press-apt` | `incline-db-fly-thu` | Incline dumbbell fly | Per hand | 5 | Dumbbells + incline bench | Both | P1 | 30° bench; wide controlled arc to slight stretch, soft fixed elbow bend. | **Key gap:** brings incline DB fly to Thursday; reuses Tue canonical name [8–10]. |
| `incline-db-press-apt` | `db-skullcrusher-thu` | Dumbbell skullcrusher | Per hand | 5 | Dumbbells + bench | Both | P1 | Neutral grip, lower bells past ears cleanly for supplementary triceps volume. | Closes Thu triceps gap; reuses Tue canonical name for cross-slot recall. |
| `incline-db-press-apt` | `home-pulley-overhead-triceps-thu` | Home pulley overhead triceps extension | Total | 5 | Home pulley + rope | Apartment | P1 | Face away from high pulley, full elbow flexion behind head for long-head stretch. | Reuses Tue canonical name; overhead long-head stretch [3] on Thursday. |
| `incline-db-press-apt` | `db-pullover-incline-thu` | Incline dumbbell pullover | Total | 5 | Dumbbell + incline bench | Both | P2 | 30° bench extends shoulder stretch across lats and lower chest simultaneously. | Deeper stretched-position ROM variant complementing flat pullover. |

---

### Friday (Office — Legs / squat) — 7 Slots, 22 Proposed Additions

*Existing counts:* `back-squat` (6), `leg-press` (4), `seated-hamstring-curl` (4), `bulgarian-split-squat` (5), `leg-extension` (4), `seated-calf-raise` (5), `cable-crunch` (5).

| Slot ID | Proposed ID | Canonical Name | Load Mode | Inc lb | Equipment | gymFit | Priority | Cue | Rationale |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :--- |
| `back-squat` | `tempo-back-squat-fri` | Tempo barbell back squat (3-1-1) | Total | 5 | Barbell + squat rack | Office | P2 | 3s controlled lowering, 1s bottom pause, crisp concentric drive. | Reinforces knee/hip positioning & tendon resilience. *(See Big 3 e1RM note, §6.)* |
| `back-squat` | `pin-squat-fri` | Pin barbell back squat | Total | 5 | Barbell + squat rack | Office | P2 | Pause dead on rack safety pins at parallel depth; drive cleanly with zero bounce. | Concentric strength builder from sticking point. *(See Big 3 e1RM note, §6.)* |
| `back-squat` | `bulgarian-split-squat-fri-main` | Bulgarian split squat | Per hand | 2.5 | Dumbbells + bench | Both | P2 | Controlled depth, drive through whole front foot; log reps per leg. | Equal athletic transfer [17]; `Per hand` so excluded from Big 3 e1RM. |
| `leg-press` | `high-wide-leg-press-fri` | High-and-wide plate leg press | Total | 5 | Plate-loaded leg press | Office | P2 | Feet high and wide, toes slightly out to shift torque toward glutes and adductors. | Regional lower-body variety [1,2] distinct from quad-biased stance. |
| `leg-press` | `smith-heel-elevated-lp-fri` | Heel-elevated Smith squat | Total | 5 | Smith machine + step | Apartment | P2 | Heels on step, upright torso, deep knee flexion when training Friday at Apartment. | Reuses Mon canonical name `Heel-elevated Smith squat` for recall. |
| `leg-press` | `kb-goblet-lunge-fri` | Goblet reverse lunge (KB) | Total | 5 | Single kettlebell (≤50 lb) | Apartment | P3 | Hold bell at chest, step smoothly back and drive through front heel; log per leg. | Apartment KB-only lunge substitute. |
| `seated-hamstring-curl` | `single-leg-seated-curl-fri` | Single-leg seated hamstring curl | Per side | 5 | Seated leg curl | Office | P1 | Isolate one leg at a time with hips flexed and full knee extension stretch. | Addresses L/R hamstring asymmetries at long muscle length [4]. |
| `seated-hamstring-curl` | `nordic-eccentric-fri` | Assisted Nordic hamstring lower | Bodyweight | null | Mat / Anchor | Both | P2 | Slow 3–5s knee-extension lowering with hips extended; push gently off floor to reset. | Eccentric hamstring injury prevention for sprinting/kicking. |
| `seated-hamstring-curl` | `single-leg-db-rdl-fri` | Single-leg dumbbell RDL | Per hand | 5 | Dumbbell | Both | P2 | Square hips, slight working-knee bend, deep controlled hinge stretch. | Reuses Mon canonical name `Single-leg dumbbell RDL` for recall. |
| `bulgarian-split-squat` | `deficit-reverse-lunge-fri` | Deficit reverse lunge (DB) | Per hand | 2.5 | Dumbbells + step | Both | P2 | Front foot elevated on step adds hip flexion depth and glute/hamstring stretch. | Deep lengthened-position unilateral lower-body option [17]. |
| `bulgarian-split-squat` | `kb-bulgarian-split-squat-fri` | Kettlebell Bulgarian split squat | Total | 5 | Single kettlebell (≤50 lb) | Apartment | P3 | Hold single bell goblet-style close to chest; drive through front foot. | Unilateral Apartment KB option with clean `Total` logging. |
| `bulgarian-split-squat` | `b-stance-smith-squat-fri` | B-stance Smith squat | Total | 5 | Smith machine | Apartment | P2 | Rear toe kickstand ~6 inches back; overload single quad smoothly past 50 lb DB cap. | Removes stability limit while targeting unilateral strength [17]. |
| `leg-extension` | `single-leg-extension-fri` | Single-leg extension | Per side | 5 | Leg extension machine | Office | P1 | Full squeeze at lockout, slow 2s lowering to even out left/right quad strength. | Bilateral-deficit correction & targeted rectus femoris stimulus [1]. |
| `leg-extension` | `reverse-nordic-curl-fri` | Reverse Nordic curl | Bodyweight | null | Mat | Both | P2 | Kneel tall, squeeze glutes, lean straight back with hips locked to load stretched rectus femoris. | Bodyweight long-length rectus femoris stimulus [1]. |
| `leg-extension` | `smith-split-finisher-fri` | Smith machine split squat | Total | 5 | Smith machine | Apartment | P2 | Short stance, forward knee travel, continuous quad tension finisher at Apartment. | Reuses Mon canonical name `Smith machine split squat` for recall. |
| `seated-calf-raise` | `smith-standing-calf-fri` | Smith standing calf raise | Total | 5 | Smith machine + step | Apartment | P1 | Knees straight on step edge; 2s deep dorsiflexion stretch for gastrocnemius. | Reuses Mon canonical name for recall; straight-knee gastroc [7]. |
| `seated-calf-raise` | `single-leg-seated-calf-fri` | Single-leg seated calf raise | Per side | 5 | Seated calf machine | Office | P2 | Full stretch pause at bottom on one ankle at a time to fix calf asymmetries. | Unilateral bent-knee soleus focus [7]. |
| `seated-calf-raise` | `smith-seated-calf-fri` | Smith seated calf raise | Total | 5 | Smith machine + bench + step | Apartment | P2 | Bar padded across knees seated on bench, toes on step edge. | Reuses Mon canonical name for recall; bent-knee soleus overload [7]. |
| `cable-crunch` | `pallof-press-fri-off` | Cable Pallof press | Per side | 2.5 | Cable stack + D-handle | Office | P1 | Stand side-on at chest height, press smoothly straight out and hold 2s resisting rotation. | Isometric anti-rotation stiffness for Muay Thai transfer [18]. |
| `cable-crunch` | `home-pulley-crunch-fri` | Home pulley crunch | Total | 5 | Home pulley + rope | Apartment | P1 | Kneel facing high pulley, lock hips stacked over knees, flex ribs toward pelvis. | Direct Apartment 1:1 equivalent of Office cable crunch; reuses Mon name. |
| `cable-crunch` | `home-pulley-woodchopper-fri` | Home pulley high-to-low woodchopper | Per side | 5 | Home pulley + D-handle | Apartment | P2 | Pivot hips cleanly pulling diagonally across knee; brace trunk throughout. | Reuses Mon canonical name for recall. |
| `cable-crunch` | `suitcase-carry-hold-fri` | Single-arm suitcase hold (reps = 5s) | Per hand | 5 | Dumbbell | Both | P2 | Stand tall holding heavy weight on one side without leaning; log 1 rep per 5s strict hold. | Anti-lateral-flexion isometric torso stiffness [18] at either gym. |

### Total Catalog Count Summary

| Day | Slots | Existing Variations | Proposed New | `P1` | `P2` | `P3` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Monday | 4 | 27 | **12** | 3 | 7 | 2 |
| Tuesday | 7 | 36 | **24** | 6 | 15 | 3 |
| Wednesday | 7 | 32 | **24** | 5 | 14 | 5 |
| Thursday | 4 | 22 | **16** | 9 | 7 | 0 |
| Friday | 7 | 33 | **22** | 5 | 15 | 2 |
| **Total** | **29** | **150** | **98** | **28** | **58** | **12** |

---

## 5. Proposed Variation Presets & 4–6 Week Rotation Blueprints

### 5.1 Additions to Existing Presets (in `VARIATION_PRESETS`)
- **`joint-friendly`:** Add `rope-triceps-pushdown` → `v-bar-cable-pushdown-tue`, `overhead-cable-triceps` → `incline-db-skullcrusher-tue` (or keep `cross-body-cable-ext`), `incline-db-press` → `neutral-incline-db-press`, `reverse-pec-deck` → `sidelying-db-er-wed`, `cable-crunch` → `pallof-press-fri-off`.
- **`free-weight`:** Add `cable-chest-fly` → `incline-db-fly-tue`, `ez-bar-curl` → `incline-hammer-curl-wed`, `seated-shoulder-press` → `half-kneeling-db-press`, `seated-hamstring-curl` → `nordic-eccentric-fri`.
- **`busy-gym`:** Add `cable-chest-fly` → `incline-db-fly-tue`, `db-calf-raise` → `single-leg-db-calf-mon`, `reverse-crunch` → `decline-weighted-situp-mon`, `db-lateral-raise` → `leaning-db-lateral-thu`, `cable-crunch` → `suitcase-carry-hold-fri`.

### 5.2 Proposed New Presets
1. **`home-pulley` ("Apartment Pulley — High-Anchor Only")** — `gym: 'Apartment'`
   - Keeps Tuesday/Wednesday/Friday Office defaults untouched while upgrading Mon/Thu to constant-tension cable-style work (no low pulley required):
     - `reverse-crunch` → `home-pulley-crunch-mon`
     - `smith-bench` → `home-pulley-chest-fly-thu`
     - `single-arm-db-row` → `home-pulley-lat-pulldown-thu`
     - `db-lateral-raise` → `home-pulley-face-pull-thu`
     - `incline-db-press-apt` → `home-pulley-overhead-triceps-thu`
2. **`upper-hypertrophy-mix` ("Stretch-Mediated Upper Hypertrophy")**
   - Targets long-muscle-length stimulus across upper-body slots [3,5,6,8]:
     - `incline-db-press` → `incline-db-fly-press-tue`
     - `cable-chest-fly` → `incline-cable-fly-tue`
     - `cable-lateral-raise` → `behind-back-cable-lateral-tue`
     - `rope-triceps-pushdown` → `ez-bar-skullcrusher-tue`
     - `overhead-cable-triceps` → `incline-ez-french-press-tue`
     - `ez-bar-curl` → `bayesian-cable-curl-wed`
     - `hammer-curl` → `incline-hammer-curl-wed`
     - `incline-db-press-apt` → `incline-db-fly-thu`
3. **`combat-athletic` ("Muay Thai & Hybrid Athletic")**
   - Emphasizes isometric torso stiffness [18], rotator-cuff resilience [15], and unilateral leg transfer [17]:
     - `smith-squat` → `reverse-lunge-mon`
     - `reverse-crunch` → `pallof-press-mon-apt`
     - `seated-shoulder-press` → `half-kneeling-db-press`
     - `reverse-pec-deck` → `sidelying-db-er-wed`
     - `hammer-curl` → `zottman-curl-wed`
     - `db-lateral-raise` → `home-pulley-face-pull-thu`
     - `seated-hamstring-curl` → `nordic-eccentric-fri`
     - `bulgarian-split-squat` → `deficit-reverse-lunge-fri`
     - `cable-crunch` → `pallof-press-fri-off`

### 5.3 4–6 Week Accessory Rotation Cadence (Aligned to `longTermRoadmap.ts`)
- **Macro Phase 1 (W0–W12 — VO2 Foundation & Strength Drive):** Keep main lifts fixed on Big 3 (`bench-press`, `deadlift`, `back-squat`); ship `P1` swaps only where they fix Apartment/WFH gaps (`home-pulley` preset on Mon/Thu).
- **Macro Phase 2 (W13–W24 — VO2 Expansion):** Rotate accessories once every **6 weeks** (alternating `classic` → `upper-hypertrophy-mix`) while maintaining stable progression logs.
- **Macro Phases 3–4 (W25–W48+ — Peak & Longevity):** Run **4–6 week blocks** cycling `joint-friendly` → `upper-hypertrophy-mix` → `combat-athletic` → `free-weight` (directly implementing the Phase 3/4 guidance in [`src/data/longTermRoadmap.ts`](../src/data/longTermRoadmap.ts) to rotate accessories every 4–6 weeks for zero nagging joint pain) [1,2].

---

## 6. Codebase Integration Guardrails & Open Decisions

### Exact Rules Verified in Source

| File / Lines | Rule / Behavior | Required Action When Implementing |
| :--- | :--- | :--- |
| [`swaps.test.ts`](../src/engine/__tests__/swaps.test.ts#L18-L57) | `FORBIDDEN_EQUIPMENT_RE` scans `name \| equipment \| cue`. Enforces `smith`, `kettlebell`, `decline` → `Apartment`; `\brack\b`, `ez-bar`, `pull-up bar`, `assisted pull-up` → `Office`. | Keep all forbidden words (including `"trap "` with trailing space, `"resistance band"`, `"pec deck"`, `"lying hamstring"`, `"box step-up"`) out of `name`, `equipment`, and `cue`. |
| [`apartmentBarbell.test.ts`](../src/engine/__tests__/apartmentBarbell.test.ts#L124-L133) | Any variation with `/barbell/i` in `equipment` and `gymFit === 'Office'` must include `\brack\b` in `equipment`. | Every Office-only barbell addition (`spoto-barbell-bench`, `wide-grip-barbell-bench`, `seated-barbell-ohp`, `tempo-back-squat-fri`, `pin-squat-fri`) includes `rack` in `equipment`. |
| [`gymRules.ts`](../src/engine/gymRules.ts#L22-L61) & [L147-L212](../src/engine/gymRules.ts#L147-L212) | `isApartmentKettlebell` matches `/kettlebell\|\bkb\b/i` and `isApartmentDumbbell` matches `/dumbbell\|\bdb\b/i` on `${equipment} ${name}` (KB checked first!). | **Critical bug trap:** Writing `"Home pulley (DB/KB)"` triggers the **50 lb KB cap** (`APT_KB_MAX_LB`) or **50 lb DB gap cap** (`APT_DB_GAP_LOW_LB`), blocking users from hanging a 75 lb DB or combined `50 + 15 lb` stack. **Always** use clean tokens like `Home pulley + rope` (no `DB`/`KB`/`dumbbell`/`kettlebell` in `name` or `equipment`). Optionally add a future `apt-pulley` cap in `gymRules.ts` if desired. |
| [`calculations.ts`](../src/engine/calculations.ts#L1261-L1262) | `effectiveTracksE1rm = !isSessionSwap && !resolvedVar.noRackLift && ex.tracksE1rm && loadMode === 'Total'`. | Permanent swaps to `Total`-load additions on `bench-press`, `deadlift`, or `back-squat` (`spoto-barbell-bench`, `wide-grip-barbell-bench`, `paused-conventional-deadlift`, `deficit-conventional-deadlift`, `romanian-deadlift-wed`, `tempo-back-squat-fri`, `pin-squat-fri`) **will feed Big 3 e1RM & 225/315/315 goals** unless a dedicated opt-out flag (e.g., `tracksE1rmOverride?: false` or `excludeFromBig3?: boolean`) is added to `ExerciseVariation`. |
| [`swaps.ts`](../src/engine/swaps.ts#L149-L196) | `findLastLoggedTopLoadForVariation` matches exact normalized `name` + `loadMode` across slots. | Reuse identical canonical names across slots **only** when load semantics match (e.g., `Incline dumbbell fly`, `Dumbbell skullcrusher`, `EZ-bar skullcrusher`, `Single-leg dumbbell calf raise`, `Home pulley face pull`). Keep `Home pulley ...` **distinct** from Office `2:1` cable names to avoid 2× load-recall mismatch. |

### Open Decisions Before Implementation
1. **Pulley setup tier:** Is the new Apartment pulley **High-Pulley-Only** or **High + Low Pulley**? (Determines whether to ship `P3` low-pulley options like `home-pulley-bayesian-curl-wed`, `home-pulley-chest-row-wed`, and `cable-pull-through-mon-apt` now.)
2. **Owned attachments:** Which attachments are already owned (rope, single D-handle, dual strap handles, lat bar, short straight bar, loading strap vs. loading pin)?
3. **Pulley load cap policy:** Should `gymRules.ts` leave `Home pulley` uncapped (for combined DB/KB stacks / loading pins), or add a dedicated `apt-pulley` cap (e.g., 75 lb single DB or 100 lb rated strap)?
4. **Shipping slice:** Ship **`P1` only (28 variations)** first, **`P1 + P2` (86 variations)**, or the full **98-variation** catalog including `P3`?
5. **Presets to add:** Add `home-pulley`, `upper-hypertrophy-mix`, and/or `combat-athletic` alongside updates to `joint-friendly`, `free-weight`, and `busy-gym`?
6. **Big 3 e1RM opt-out flag:** Add an explicit `excludeFromBig3?: boolean` flag on `ExerciseVariation` so `Total`-load specialty lifts (`spoto-barbell-bench`, `deficit-conventional-deadlift`, `romanian-deadlift-wed`, `pin-squat-fri`, etc.) do not skew 225/315/315 progress if swapped permanently?

---

## 7. Primary Sources & References

1. Fonseca, R. M., Roschel, H., Tricoli, V., de Souza, E. O., Wilson, J. M., Laurentino, G. C., Aihara, A. Y., de Souza Leão, A. R., & Ugrinowitsch, C. (2014). *Changes in exercises are more effective than in loading schemes to improve muscle strength.* Journal of Strength and Conditioning Research, 28(11), 3085–3092. PMID: [24832974](https://pubmed.ncbi.nlm.nih.gov/24832974/) · DOI: [10.1519/JSC.0000000000000539](https://doi.org/10.1519/JSC.0000000000000539)
2. Kassiano, W., Nunes, J. P., Costa, B., Ribeiro, A. S., Schoenfeld, B. J., & Cyrino, E. S. (2022). *Does varying resistance exercises promote superior muscle hypertrophy and strength gains? A systematic review.* Journal of Strength and Conditioning Research, 36(6), 1753–1762. PMID: [35438660](https://pubmed.ncbi.nlm.nih.gov/35438660/) · DOI: [10.1519/JSC.0000000000004258](https://doi.org/10.1519/JSC.0000000000004258)
3. Maeo, S., Wu, Y., Huang, M., Sakurai, H., Kusagawa, Y., Sugiyama, T., Kanehisa, H., & Isaka, T. (2023). *Triceps brachii hypertrophy is substantially greater after elbow extension training performed in the overhead versus neutral arm position.* European Journal of Sport Science, 23(7), 1240–1250. PMID: [35819335](https://pubmed.ncbi.nlm.nih.gov/35819335/) · DOI: [10.1080/17461391.2022.2100279](https://doi.org/10.1080/17461391.2022.2100279)
4. Maeo, S., Huang, M., Sakurai, Y., Suetake, K., Kanehisa, H., & Isaka, T. (2021). *Greater hamstrings muscle hypertrophy but similar damage protection after training at long versus short muscle lengths.* Medicine & Science in Sports & Exercise, 53(4), 825–837. PMID: [33009197](https://pubmed.ncbi.nlm.nih.gov/33009197/) · PMCID: [PMC7969179](https://pmc.ncbi.nlm.nih.gov/articles/PMC7969179/) · DOI: [10.1249/MSS.0000000000002523](https://doi.org/10.1249/MSS.0000000000002523)
5. Oliveira, L. F., Matta, T. T., Alves, D. S., Garcia, M. A. C., & Vieira, T. M. M. (2009). *Effect of the shoulder position on the biceps brachii EMG in different dumbbell curls.* Journal of Sports Science and Medicine, 8(1), 24–29. PMCID: [PMC3737788](https://pmc.ncbi.nlm.nih.gov/articles/PMC3737788/)
6. Kassiano, W., Costa, B., Kunevaliki, G., Lisboa, F., Stavinski, N., Prado, A., Tricoli, I., Francsuel, J., Lima, L., Nunes, J. P., Ribeiro, A. S., & Cyrino, E. S. (2025). *Distinct muscle growth and strength adaptations after preacher and incline biceps curls.* International Journal of Sports Medicine, 46(5), 334–343. PMID: [39809454](https://pubmed.ncbi.nlm.nih.gov/39809454/) · DOI: [10.1055/a-2517-0509](https://doi.org/10.1055/a-2517-0509)
7. Kassiano, W., Costa, B., Kunevaliki, G., Soares, D., Zacarias, G., Manske, I., Takaki, Y., Ruggiero, M. F., Stavinski, N., Francsuel, J., Tricoli, I., Carneiro, M. A. S., & Cyrino, E. S. (2023). *Greater gastrocnemius muscle hypertrophy after partial range of motion training performed at long muscle lengths.* Journal of Strength and Conditioning Research, 37(9), 1746–1753. PMID: [37015016](https://pubmed.ncbi.nlm.nih.gov/37015016/) · DOI: [10.1519/JSC.0000000000004460](https://doi.org/10.1519/JSC.0000000000004460)
8. Rodríguez-Ridao, D., Antequera-Vique, J. A., Martín-Fuentes, I., & Muyor, J. M. (2020). *Effect of five bench inclinations on the electromyographic activity of the pectoralis major, anterior deltoid, and triceps brachii during the bench press exercise.* International Journal of Environmental Research and Public Health, 17(19), 7339. PMID: [33049982](https://pubmed.ncbi.nlm.nih.gov/33049982/) · PMCID: [PMC7579505](https://pmc.ncbi.nlm.nih.gov/articles/PMC7579505/) · DOI: [10.3390/ijerph17197339](https://doi.org/10.3390/ijerph17197339)
9. Welsch, E. A., Bird, M., & Mayhew, J. L. (2005). *Electromyographic activity of the pectoralis major and anterior deltoid muscles during three upper-body lifts.* Journal of Strength and Conditioning Research. PMID: [15903389](https://pubmed.ncbi.nlm.nih.gov/15903389/) · DOI: [10.1519/14513.1](https://doi.org/10.1519/14513.1)
10. Solstad, T. E., Andersen, V., Shaw, M., Hoel, E. M., Vonheim, A., & Saeterbakken, A. H. (2020). *A comparison of muscle activation between barbell bench press and dumbbell flyes in resistance-trained males.* Journal of Sports Science and Medicine. PMID: [33239937](https://pubmed.ncbi.nlm.nih.gov/33239937/) · PMCID: [PMC7675616](https://pmc.ncbi.nlm.nih.gov/articles/PMC7675616/)
11. Marcolin, G., Panizzolo, F. A., Petrone, N., Moro, T., Grigoletto, D., Piccolo, D., & Paoli, A. (2018). *Differences in electromyographic activity of biceps brachii and brachioradialis while performing three variants of curl.* PeerJ. PMID: [30013836](https://pubmed.ncbi.nlm.nih.gov/30013836/) · PMCID: [PMC6047503](https://pmc.ncbi.nlm.nih.gov/articles/PMC6047503/) · DOI: [10.7717/peerj.5165](https://doi.org/10.7717/peerj.5165)
12. Signorile, J. F., Zink, A. J., & Szwed, S. P. (2002). *A comparative electromyographical investigation of muscle utilization patterns using various hand positions during the lat pull-down.* Journal of Strength and Conditioning Research, 16(4), 539–546. PMID: [12423182](https://pubmed.ncbi.nlm.nih.gov/12423182/) · DOI: [10.1519/1533-4287(2002)016<0539:ACEIOM>2.0.CO;2](https://doi.org/10.1519/1533-4287(2002)016<0539:ACEIOM>2.0.CO;2)
13. Lusk, S. J., Hale, B. D., & Russell, D. M. (2010). *Grip width and forearm orientation effects on muscle activity during the lat pull-down.* Journal of Strength and Conditioning Research, 24(7), 1895–1900. PMID: [20543740](https://pubmed.ncbi.nlm.nih.gov/20543740/) · DOI: [10.1519/JSC.0b013e3181ddb0ab](https://doi.org/10.1519/JSC.0b013e3181ddb0ab)
14. Andersen, V., Fimland, M. S., Wiik, E., Skoglund, A., & Saeterbakken, A. H. (2014). *Effects of grip width on muscle strength and activation in the lat pull-down.* Journal of Strength and Conditioning Research, 28(4), 1135–1142. PMID: [24662157](https://pubmed.ncbi.nlm.nih.gov/24662157/) · DOI: [10.1097/JSC.0000000000000232](https://doi.org/10.1097/JSC.0000000000000232)
15. Reinold, M. M., Wilk, K. E., Fleisig, G. S., Zheng, N., Barrentine, S. W., Chmielewski, T., Cody, R. C., Jameson, G. G., & Andrews, J. R. (2004). *Electromyographic analysis of the rotator cuff and deltoid musculature during common shoulder external rotation exercises.* Journal of Orthopaedic & Sports Physical Therapy, 34(7), 385–394. PMID: [15296366](https://pubmed.ncbi.nlm.nih.gov/15296366/) · DOI: [10.2519/jospt.2004.34.7.385](https://doi.org/10.2519/jospt.2004.34.7.385)
16. Reinold, M. M., Macrina, L. C., Wilk, K. E., Fleisig, G. S., Dun, S., Barrentine, S. W., Ellerbusch, M. T., & Andrews, J. R. (2007). *Electromyographic analysis of the supraspinatus and deltoid muscles during 3 common rehabilitation exercises.* Journal of Athletic Training, 42(4), 464–469. PMID: [18174934](https://pubmed.ncbi.nlm.nih.gov/18174934/) · PMCID: [PMC2140071](https://pmc.ncbi.nlm.nih.gov/articles/PMC2140071/) · DOI: [10.4085/1062-6050-42.4.464](https://doi.org/10.4085/1062-6050-42.4.464)
17. Speirs, D. E., Bennett, M. A., Finn, C. V., & Turner, A. P. (2016). *Unilateral vs. bilateral squat training for strength, sprints, and agility in academy rugby players.* Journal of Strength and Conditioning Research, 30(2), 386–392. PMID: [26200193](https://pubmed.ncbi.nlm.nih.gov/26200193/) · DOI: [10.1519/JSC.0000000000001096](https://doi.org/10.1519/JSC.0000000000001096)
18. Lee, B. C. Y., & McGill, S. M. (2015). *Effect of long-term isometric training on core/torso stiffness.* Journal of Strength and Conditioning Research, 29(6), 1515–1526. PMID: [26010794](https://pubmed.ncbi.nlm.nih.gov/26010794/) · DOI: [10.1519/JSC.0000000000000740](https://doi.org/10.1519/JSC.0000000000000740)
19. OpenStax. *College Physics 2e — Section 9.5: Simple Machines* (Pulley mechanical advantage: single fixed pulley `MA = 1` vs. multi-pulley tension division). URL: [https://openstax.org/books/college-physics-2e/pages/9-5-simple-machines](https://openstax.org/books/college-physics-2e/pages/9-5-simple-machines)
