import type { ProductKey } from "./types";

/**
 * Long-tail English guides that answer what shoppers search before buying on
 * Amazon. Rules: cosmetic language only ("brighter-looking"), no competitor
 * names, product facts only from the US labels / official UNI&CORE pages.
 * Each guide renders at /guides/<slug> with Article + FAQPage + Breadcrumb JSON-LD.
 */
export interface Guide {
  slug: string;
  /** <title>, ≤ 60 chars, includes UNI&CORE. */
  title: string;
  /** Meta description, ≤ 155 chars. */
  description: string;
  h1: string;
  intro: string;
  keywords: string[];
  sections: { heading: string; paragraphs: string[]; product?: ProductKey }[];
  faqs: { q: string; a: string }[];
  /** Products featured with Amazon buttons, in order. */
  products: ProductKey[];
  published: string;
  updated: string;
}

export const GUIDES: Guide[] = [
  {
    slug: "vitamin-c-ampoule-vs-serum",
    title: "Vitamin C Ampoule vs Serum: The Difference | UNI&CORE USA",
    description:
      "Ampoule or serum? How Korean vitamin C ampoules differ from serums, what the percentage means, and where an ampoule fits in your routine.",
    h1: "Vitamin C Ampoule vs Serum: What's the Difference?",
    intro:
      "If you shop Korean skincare you'll see vitamin C sold as both \"serums\" and \"ampoules.\" Here is what the words actually mean, what to look for on the label, and how to use either one.",
    keywords: ["vitamin C ampoule vs serum", "what is an ampoule", "Korean ampoule", "vitamin C serum percentage", "13.5% vitamin C serum"],
    sections: [
      {
        heading: "What is an ampoule?",
        paragraphs: [
          "\"Ampoule\" is a Korean-skincare term for a concentrated serum. It is not a regulated category: it signals a product built around a higher dose of one hero ingredient for a specific concern, such as dullness. A serum is the broader name for a light, water-based treatment step.",
          "In practice you use both the same way: after cleansing (and toner or a sheet mask), before moisturizer and, in the morning, sunscreen.",
        ],
      },
      {
        heading: "What the vitamin C percentage tells you",
        paragraphs: [
          "Look for the form of vitamin C and its percentage. Ascorbic acid is the pure form of vitamin C and the most studied in skincare. Higher percentages are more intense, so they suit people who want a focused brightening step; beginners or sensitive skin often start slowly.",
          "Because pure ascorbic acid breaks down with water and air, the formula and packaging matter as much as the number. A stabilized formula and a pump bottle help keep the vitamin C fresh.",
        ],
      },
      {
        heading: "An example: the UNI&CORE Vita C 13.5 ampoule",
        product: "ampoule",
        paragraphs: [
          "The UNI&CORE Vita C 13.5 Super Brightening Ampoule contains 13.5% pure vitamin C (ascorbic acid), stabilized in a dual-layer formula with a high hydration level, plus glutathione, camu camu, hyaluronic acid and panthenol. It comes in a 1.06 oz (30 g) pump bottle; the brand recommends 2 pumps after cleansing.",
          "In a 7-day human application test with 21 adults aged 20–60 (SKINMED Co., Ltd. Clinical Trial Centre), skin glow improved by 35.6% and elasticity by 14.3%. Individual results may vary.",
        ],
      },
      {
        heading: "Can you use an ampoule and a serum together?",
        paragraphs: [
          "Yes. Apply the thinnest, most concentrated product first and layer the rest from thin to thick. If you are introducing a new vitamin C product, start with it once a day and see how your skin responds before adding more steps.",
        ],
      },
    ],
    faqs: [
      { q: "Is an ampoule stronger than a serum?", a: "Usually an ampoule is positioned as the more concentrated, targeted step, but the label is what counts: compare the ingredient, its form (for vitamin C, ascorbic acid) and its percentage." },
      { q: "Do I need both an ampoule and a serum?", a: "No. One well-formulated vitamin C step is enough for most routines. Add other serums only if they target a different need, such as hydration." },
      { q: "When should I apply a vitamin C ampoule?", a: "After cleansing and toner (or a sheet mask), before moisturizer. In the morning, finish with sunscreen." },
      { q: "What is the difference between an essence and an ampoule?", a: "An essence is usually the thinnest, most watery layer and goes on first after toner. An ampoule is a more concentrated serum-type step that follows. The general rule is thin to thick, but follow each product's directions." },
      // Search research 2026-12-05: "ampoule vs essence vs serum difference order".
      { q: "What order do I apply essence, serum and ampoule?", a: "Go from thinnest to thickest texture, after cleansing and before moisturizer. The names are not regulated, so judge by how runny each product is rather than by its label. The UNI&CORE Vita C 13.5 ampoule goes on clean skin as 2 pumps, followed by cream and mist." },
      { q: "Where can I buy the UNI&CORE vitamin C ampoule?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["ampoule"],
    published: "2026-11-05",
    updated: "2026-12-05",
  },
  {
    slug: "how-to-use-enzyme-powder-cleanser",
    title: "How to Use an Enzyme Powder Cleanser: 5 Steps | UNI&CORE",
    description:
      "How to use a Korean enzyme powder face wash: how much powder, how to whip it into foam, if it's gentle enough to use daily, and how it differs from scrubs.",
    h1: "How to Use an Enzyme Powder Cleanser",
    intro:
      "Enzyme powder washes are a Korean favorite for smooth, clear-looking skin without harsh scrubbing. Here is how to use one, step by step.",
    keywords: ["how to use enzyme powder cleanser", "enzyme powder wash", "powder face wash", "Korean enzyme cleanser", "papain bromelain cleanser"],
    sections: [
      {
        heading: "What an enzyme powder cleanser does",
        paragraphs: [
          "Enzymes such as papain (from papaya) and bromelain (from pineapple) loosen dead skin cells and buildup on the surface of the skin, so the cleanser exfoliates gently while it washes. Because the formula is a dry powder, the enzymes stay fresh until water activates them.",
        ],
      },
      {
        heading: "Step by step",
        paragraphs: [
          "1. Wet your face and hands. 2. Pour the powder into your palm — one single-use packet if your cleanser comes in packets. 3. Add a few drops of lukewarm water and rub your hands together until it turns into a creamy foam. 4. Massage gently over the face with soft circular motions, avoiding the eye area. 5. Rinse thoroughly with lukewarm water and follow with the rest of your routine.",
          "If you wear heavy or waterproof makeup, remove it first with a cleansing oil or balm, then use the powder wash as your second cleanse.",
        ],
      },
      {
        heading: "An example: UNI&CORE Vita C Enzyme Powder Wash",
        product: "wash",
        paragraphs: [
          "The UNI&CORE Vita C Enzyme Powder Wash combines papain, bromelain and lipase enzymes with vitamin C (ascorbic acid) and curcumin, plus fine wild strawberry seeds and orange peel powder. Mild coconut- and amino-acid-derived cleansers make a rich foam that leaves skin soft rather than tight, and the formula is mildly acidic at pH 5–5.5.",
          "It comes as 30 single-use 1 g pouches (1.06 oz / 30 g), so the dose is always right and the powder stays dry. The brand describes it as gentle enough for daily use.",
        ],
      },
      {
        heading: "How often should you use it?",
        paragraphs: [
          "It depends on the formula. Gentle, low-pH enzyme washes made for everyday cleansing can be used daily; stronger exfoliating powders are often used a few times a week. Follow the instructions on your product, and cut back if your skin feels sensitive.",
        ],
      },
    ],
    faqs: [
      { q: "Is an enzyme powder cleanser the same as a scrub?", a: "No. A scrub exfoliates with particles; an enzyme cleanser relies mainly on enzymes to loosen dead skin cells, which is typically gentler for frequent use." },
      // Search research 2026-11-18: "enzyme powder cleanser vs foam cleanser".
      { q: "How is an enzyme powder cleanser different from a foam cleanser?", a: "A foam cleanser is ready to use. An enzyme powder stays dry until you add water, then lathers into foam with enzymes that help loosen dead skin cells. The UNI&CORE powder wash whips into a creamy foam with coconut- and amino-acid-derived cleansers." },
      { q: "How much powder should I use?", a: "About a small coin-sized amount, or one single-use packet. The UNI&CORE powder wash comes pre-portioned in 1 g pouches." },
      { q: "Can I use an enzyme powder wash every day?", a: "Gentle, low-pH formulas made for daily use can be. The UNI&CORE Vita C Enzyme Powder Wash is mildly acidic (pH 5–5.5) and designed for everyday cleansing." },
      { q: "Is an enzyme powder cleanser OK for sensitive skin?", a: "It depends on the formula and your skin. If your skin is reactive, patch test first and start with a few washes a week before moving to daily use. The UNI&CORE Vita C Enzyme Powder Wash uses low-irritation enzymes at a mildly acidic pH of 5–5.5." },
      { q: "Can I double cleanse with an enzyme powder cleanser?", a: "Yes. Use an oil or balm cleanser first to remove makeup and sunscreen, then the enzyme powder as the second, water-based cleanse. On makeup-free mornings the powder cleanser alone is enough." },
      // Search research 2026-11-24: "enzyme powder cleanser how often to use".
      { q: "Should I use an enzyme powder cleanser in the morning or at night?", a: "Either works. A gentle, low-pH wash made for daily use can be your morning or evening cleanse. At night, use it after an oil cleanser if you wear makeup or sunscreen; in the morning, follow with your serum and finish with sunscreen." },
      // Search research 2026-12-02: "enzyme cleanser for dry skin in winter".
      { q: "Can I use an enzyme powder cleanser on dry skin in winter?", a: "Yes, if the formula is gentle. The UNI&CORE Vita C Enzyme Powder Wash lists dry skin on the box and is mildly acidic (pH 5–5.5). Rinse with lukewarm water, not hot, and moisturize right after. If skin feels tight after washing, use it less often." },
      { q: "Is an enzyme powder cleanser good for oily skin?", a: "It can be a gentle daily option. The UNI&CORE Vita C Enzyme Powder Wash lists oily, normal, combination and dry skin on the box, and its lipase enzyme helps break down excess sebum. It is a cleanser, not an acne product; for persistent breakouts, see a dermatologist." },
      { q: "Where can I buy the UNI&CORE enzyme powder wash?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["wash"],
    published: "2026-11-05",
    updated: "2026-12-02",
  },
  {
    slug: "vitamin-c-and-glutathione",
    title: "Vitamin C and Glutathione in Skincare | UNI&CORE USA",
    description:
      "Why vitamin C and glutathione are paired in brightening skincare, how to use them in a routine, and what to expect.",
    h1: "Vitamin C and Glutathione: Why They're Paired in Skincare",
    intro:
      "More brightening formulas now list glutathione next to vitamin C. Here is why the two are paired, and how to use them in a simple routine.",
    keywords: ["vitamin C and glutathione", "glutathione vitamin C serum", "glutathione skincare", "brightening serum ingredients"],
    sections: [
      {
        heading: "Two antioxidants that work well together",
        paragraphs: [
          "Vitamin C (ascorbic acid) and glutathione are both antioxidants. In skincare they are paired for a brighter, more even-looking and radiant complexion, and to help skin handle everyday stress from pollution and sunlight. Formulators often describe them as complementary: each helps the other stay in its active form.",
          "Evidence for specific synergy claims is still limited, so judge a product by its full formula, its vitamin C percentage and stability, and any published test results.",
        ],
      },
      {
        heading: "Where you'll find the pair",
        paragraphs: [
          "Both UNI&CORE vitamin C treatments list glutathione on the US label. The Vita C 13.5 ampoule pairs it with 13.5% pure vitamin C; the Vita C Super Brightening Mask pairs it with 2% pure vitamin C and Inula britannica flower extract in a sheet-mask essence.",
        ],
        product: "ampoule",
      },
      {
        heading: "How to use vitamin C and glutathione",
        paragraphs: [
          "Use them after cleansing, before moisturizer. A sheet mask is a good occasional boost; a serum or ampoule is the daily step. In the morning always finish with a broad-spectrum sunscreen — without daily sun protection, no brightening routine can show its best.",
        ],
        product: "mask",
      },
    ],
    faqs: [
      // Search research 2026-11-21: "topical glutathione skincare", "glutathione with vitamin c".
      { q: "What is glutathione in skincare?", a: "Glutathione is an antioxidant the body makes on its own. In skincare it is often paired with vitamin C for a brighter-looking complexion. The UNI&CORE Vita C 13.5 ampoule combines 13.5% pure vitamin C with glutathione and camu camu." },
      { q: "Can I use vitamin C and glutathione together?", a: "Yes. They are commonly combined in one formula, and both UNI&CORE vitamin C products contain glutathione alongside pure vitamin C." },
      { q: "Should I use them in the morning or at night?", a: "Either works. Many people prefer vitamin C in the morning under sunscreen. Follow your product's directions." },
      { q: "How long until I see results?", a: "It varies. In UNI&CORE's 7-day human application test of the Vita C 13.5 ampoule, skin glow improved by 35.6% (21 adults; individual results may vary)." },
      { q: "Where does a glutathione product go in my routine?", a: "Like other serums: on clean skin after cleansing and toner, before moisturizer. In the morning, finish with a broad-spectrum sunscreen." },
      { q: "Where can I buy UNI&CORE vitamin C with glutathione?", a: "On Amazon.com through the official UNI&CORE listings. Use the Shop on Amazon buttons in this guide." },
    ],
    products: ["ampoule", "mask"],
    published: "2026-11-05",
    updated: "2026-11-12",
  },
  {
    slug: "vitamin-c-sheet-mask-guide",
    title: "Vitamin C Sheet Mask: How to Use It, Step by Step | UNI&CORE",
    description:
      "Vitamin C sheet mask, step by step: how long to leave it on (10–20 minutes), which side faces out, what to do with leftover essence, and how often to mask.",
    h1: "How to Use a Vitamin C Sheet Mask",
    intro:
      "A sheet mask is the quickest Korean-skincare way to give skin a concentrated dose of essence. Here is how to get the most from a vitamin C mask.",
    keywords: ["how to use a vitamin C sheet mask", "vitamin C face mask", "Korean sheet mask how to use", "how long to leave a sheet mask on"],
    sections: [
      {
        heading: "When to use a sheet mask",
        paragraphs: [
          "Use it after cleansing, when skin is clean and ready to absorb the essence — before a big day, after travel, or as a weekly ritual. Morning or evening both work.",
        ],
      },
      {
        heading: "Step by step",
        paragraphs: [
          "1. Cleanse your skin thoroughly. 2. Unfold the sheet and place it on your face, lining up the eyes and mouth. With the UNI&CORE mask, the darker side faces out. 3. Leave it on for 10–20 minutes — not longer, as a drying sheet can pull moisture back out. 4. Remove it and gently pat the remaining essence into your skin. 5. Finish with a mist, then your vitamin C serum and cream.",
        ],
      },
      {
        heading: "An example: UNI&CORE Vita C Super Brightening Mask",
        product: "mask",
        paragraphs: [
          "Each sheet carries an essence with 2% pure vitamin C, glutathione and Inula britannica flower extract, with a calming complex of ash tree and lotus seed extracts, beta-glucan and panthenol. The premium high-adherence sheet is made from 100% TENCEL™ with water-save technology: its front keeps the essence from evaporating, its back pushes the essence toward the skin. Five sheets per box, 0.56 oz (16 g) each.",
        ],
      },
    ],
    faqs: [
      { q: "How long should I leave a vitamin C sheet mask on?", a: "10–20 minutes. Remove it before it starts to dry." },
      { q: "Do I rinse after a sheet mask?", a: "No. Pat the remaining essence into your skin, then continue with the rest of your routine." },
      { q: "How often can I use a vitamin C sheet mask?", a: "Whenever your skin needs a boost — many people mask once or twice a week, or before an event." },
      { q: "Should I use a serum before or after a sheet mask?", a: "Either order is used. A simple approach is to mask after cleansing and toner, pat in the remaining essence, then apply your serum or ampoule and finish with moisturizer. In the morning, end with sunscreen." },
      // Search research 2026-11-25: "how often should you use a sheet mask per week".
      { q: "Is it better to use a sheet mask in the morning or at night?", a: "Either time works. In the morning, a 10–20 minute mask can prep skin before makeup; at night, it fits after cleansing as a calm wind-down step. Either way, pat in the remaining essence and finish with a mist and cream, plus sunscreen in the morning." },
      // Search research 2026-12-06: "vitamin C sheet mask and vitamin C serum same day".
      { q: "Is it too much to use a vitamin C mask and a vitamin C serum on the same day?", a: "For most people it is fine: the mask goes on after cleansing, then the serum or ampoule. If you are new to vitamin C or your skin is sensitive, add one product at a time, or use the mask on a day you skip the serum. Stop if you notice redness or stinging." },
      { q: "Can I sleep in a sheet mask?", a: "No. A regular sheet mask is a short treatment: take it off after 10–20 minutes, before it dries, and pat in the remaining essence. Only products made as overnight or sleeping masks are meant to stay on all night." },
      // Search research 2026-11-19: "how often should you use a sheet mask", "reuse sheet mask", "sheet mask before makeup".
      { q: "Can I reuse a sheet mask?", a: "No. A sheet mask is made for one use. The UNI&CORE mask comes as 5 individually sealed sheets, so open a fresh one each time." },
      { q: "Can I use a sheet mask before makeup?", a: "Yes. Leave it on for 10–20 minutes, pat in the remaining essence and let it absorb before makeup. It leaves skin smooth and comfortable, a good base before a night out." },
      // Search research 2026-11-29: "TENCEL sheet mask vs cotton sheet mask".
      { q: "What is a TENCEL sheet mask?", a: "TENCEL™ is a brand of lyocell, a fiber made from wood pulp, used for soft sheet masks that sit close to the skin. The UNI&CORE Vita C Super Brightening Mask uses a 100% TENCEL™ high-adherence sheet: its front keeps the essence from evaporating, while the back pushes it toward the skin so the mask follows every contour." },
      { q: "Where can I buy the UNI&CORE vitamin C sheet mask?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["mask"],
    published: "2026-11-05",
    updated: "2026-12-06",
  },
  {
    slug: "how-to-use-vitamin-c-serum",
    title: "How to Use Vitamin C Serum: Morning or Night? | UNI&CORE USA",
    description:
      "How to use a vitamin C serum: morning or night, where it goes in your routine, how to layer it with other products, and tips for sensitive skin.",
    h1: "How to Use Vitamin C Serum",
    intro:
      "Vitamin C is one of the most popular skincare ingredients — and one of the most asked-about. Here is when to apply it, in what order, how much to use, how to fit it in with the rest of your routine, and the small mistakes that keep a good serum from showing what it can do.",
    keywords: ["how to use vitamin C serum", "vitamin C serum morning or night", "vitamin C serum routine order", "how to layer vitamin C serum", "vitamin C serum for beginners", "how much vitamin C serum to use", "vitamin C serum mistakes"],
    sections: [
      {
        heading: "What a vitamin C serum does in a routine",
        paragraphs: [
          "Vitamin C is an antioxidant, and in skincare it is used mainly to help skin look brighter, more even and more radiant. A serum is simply a light, concentrated formula that sits close to the skin, so it usually goes on early in a routine, before heavier creams.",
          "\"Pure\" vitamin C on a label usually means ascorbic acid, the form most studied in skincare. Other forms, called derivatives, are often gentler but behave differently. Whatever the form, a serum works best as a steady daily habit rather than a once-in-a-while treat, and it works alongside sunscreen, not instead of it.",
        ],
      },
      {
        heading: "Morning or night?",
        paragraphs: [
          "Both work. Many people prefer the morning, because vitamin C is an antioxidant that pairs well with sunscreen in your daytime routine. If you use it in the morning, always finish with a broad-spectrum sunscreen. You can also use it at night, or morning and night, as your product's directions allow.",
        ],
      },
      {
        heading: "Where it goes in your routine",
        paragraphs: [
          "Apply vitamin C on clean skin, after cleansing and toner (or a sheet mask), and before moisturizer. The general rule is thinnest to thickest: cleanser → toner or essence → vitamin C serum → other serums → moisturizer → sunscreen in the morning.",
          "Use a small amount and spread it evenly over the face, avoiding the eye area. Let it absorb for a moment before the next step.",
        ],
      },
      {
        heading: "A morning routine with vitamin C, step by step",
        paragraphs: [
          "1. Cleanse with a gentle cleanser and pat skin dry. 2. Apply toner or essence if you use one. 3. Apply your vitamin C serum to the whole face and neck, avoiding the eyes. 4. Wait about a minute, until it no longer feels wet. 5. Apply moisturizer. 6. Finish with a broad-spectrum sunscreen, every morning, including cloudy days.",
          "If your routine is short, the minimum is cleanser, vitamin C, moisturizer and sunscreen. Everything else is optional.",
        ],
      },
      {
        heading: "An evening routine with vitamin C",
        paragraphs: [
          "At night, remove sunscreen and makeup first, then cleanse. Apply vitamin C on clean skin, let it settle, and follow with moisturizer. A sheet mask fits between cleansing and serum on the nights you use one.",
          "If you use retinol or exfoliating acids in the evening, those nights are a good time to skip vitamin C and keep it for the morning instead. Giving each strong active its own time of day keeps the routine simple and easier on the skin.",
        ],
      },
      {
        heading: "How much to use, and how often",
        paragraphs: [
          "Use the amount your product's directions give, which is usually enough to cover the face in a thin, even layer. Using more does not make a serum work faster, and an extra-thick layer can feel sticky or pill under the next step.",
          "Most people can use vitamin C once a day, and many use it twice. If you are new to it, start with once a day, or every other day if your skin is sensitive, and build up as your skin stays comfortable. A brief tingle can happen with pure vitamin C; lasting redness, stinging or itching is a sign to stop and rinse.",
        ],
      },
      {
        heading: "What to expect, and when",
        paragraphs: [
          "Skin can feel smoother and look fresher soon after you start, because a serum also hydrates. Changes in how bright and even the skin looks build up with regular use, so give a new serum several weeks of steady use before judging it, and keep using sunscreen throughout.",
          "Results vary from person to person. Be wary of any product that promises to remove spots or change your skin overnight: cosmetics can help skin look brighter, but they are not treatments for skin conditions. If you have a persistent skin concern, ask a dermatologist.",
        ],
      },
      {
        heading: "Layering with other products",
        paragraphs: [
          "Vitamin C layers well with hydrating ingredients such as hyaluronic acid and panthenol. If you also use stronger actives, such as retinol or exfoliating acids, many people keep vitamin C for the morning and use the other active at night, so each has its own slot. Introduce one new product at a time and patch test.",
          "Niacinamide and vitamin C are often used in the same routine. Apply the thinner product first and let it absorb before the next. If the combination makes your skin feel warm or tight, use them at different times of day.",
        ],
      },
      {
        heading: "Common mistakes to avoid",
        paragraphs: [
          "Skipping sunscreen. Vitamin C belongs in a daytime routine, but it is not sun protection. Without sunscreen, any brightening effort is working against daily sun exposure.",
          "Applying it on top of heavy cream. A serum should go on before moisturizer, while skin is clean, so it can sit close to the skin. Over a rich cream it mostly sits on top.",
          "Starting too many new products at once. If you add vitamin C, a new exfoliant and a retinol in the same week and your skin reacts, you won't know which one caused it. Add one product, wait a week or two, then add the next.",
          "Leaving the bottle open or in a warm bathroom. Close the cap right after use and keep the bottle in a cool, dry place away from direct sunlight, and use it within the period printed on the package.",
          "Giving up too early. A serum works through steady daily use. Changing products every few days makes it hard to tell what works for your skin.",
        ],
      },
      {
        heading: "An example: the UNI&CORE Vita C 13.5 ampoule",
        product: "ampoule",
        paragraphs: [
          "The UNI&CORE Vita C 13.5 Super Brightening Ampoule is a Korean vitamin C serum with 13.5% pure vitamin C (ascorbic acid), stabilized in a dual-layer formula, with glutathione, hyaluronic acid and panthenol. The brand recommends 2 pumps after cleansing, spread evenly over the face, a little extra on areas of concern, then cream and mist.",
          "Sensitive skin? UNI&CORE suggests prepping with a toner before the ampoule for the first two weeks, then trying it directly after cleansing. The ampoule is naturally yellow, so let it absorb before bed to avoid transfer to pillowcases.",
        ],
      },
    ],
    faqs: [
      { q: "Should I apply vitamin C serum before or after moisturizer?", a: "Before. Apply vitamin C on clean skin after toner, then moisturizer on top, and sunscreen last in the morning." },
      { q: "Can I use vitamin C serum every day?", a: "Most people can use it daily. If you're new to vitamin C or have sensitive skin, start once a day and build up." },
      { q: "Can I use vitamin C serum with retinol?", a: "Many people use vitamin C in the morning and retinol at night, so each product has its own step. Patch test new combinations." },
      { q: "How much vitamin C serum should I use?", a: "Follow your product's directions. For the UNI&CORE Vita C 13.5 ampoule, the brand recommends 2 pumps for the whole face." },
      { q: "How should I store vitamin C serum?", a: "Close it after every use and keep it in a cool, dry place away from heat and direct sunlight. Use it within the period printed on the package. Color alone can mislead: the UNI&CORE Vita C 13.5 ampoule is naturally yellow from turmeric root extract and beta-carotene." },
      { q: "Can I use vitamin C serum with niacinamide?", a: "Yes, many routines use both. Apply the thinner product first and let it absorb before the next. If your skin is sensitive, you can also use them at different times of day." },
      { q: "Can I wear vitamin C serum under makeup?", a: "Yes. Let it absorb for a few minutes, then apply moisturizer and sunscreen, and give your skincare time to settle before foundation. If products pill, try fewer layers or a longer wait." },
      // Search research 2026-11-20: "vitamin c serum before or after sunscreen".
      { q: "Do I apply vitamin C serum before or after sunscreen?", a: "Before. In the morning, apply vitamin C serum after cleansing, then moisturizer, and finish with sunscreen as the last step. Vitamin C works alongside sunscreen; it does not replace it." },
      // Search research 2026-11-28: "is vitamin C serum good for oily acne-prone skin".
      // Search research 2026-12-07: "vitamin C serum before or after hyaluronic acid".
      { q: "Do I apply vitamin C serum before or after hyaluronic acid?", a: "Most routines put vitamin C first on clean, dry skin, let it absorb for a minute or two, then add a hyaluronic acid serum before moisturizer. The UNI&CORE Vita C 13.5 ampoule already includes hyaluronic acid and panthenol in its formula, so many people go straight to cream." },
      // Search research 2026-12-08: "how long does it take for vitamin C serum to show results".
      { q: "How long does vitamin C serum take to work?", a: "It varies by formula and skin, and steady daily use matters most. Many people look for a brighter-looking complexion over several weeks. In UNI&CORE's 7-day human application test of the Vita C 13.5 ampoule, skin glow improved by 35.6% (21 adults; individual results may vary). Use sunscreen every morning." },
      { q: "Is vitamin C serum good for oily skin?", a: "It can be. Many people with oily skin use a lightweight vitamin C serum, let it absorb, then follow with a light moisturizer. If you also use salicylic acid or other exfoliating acids, try vitamin C in the morning and acids at night. Patch test first, and see a dermatologist for persistent breakouts." },
      { q: "Where can I buy the UNI&CORE vitamin C serum?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["ampoule"],
    published: "2026-11-10",
    updated: "2026-12-08",
  },
  {
    slug: "vitamin-c-for-sensitive-skin",
    title: "Vitamin C for Sensitive Skin: How to Start | UNI&CORE USA",
    description:
      "New to vitamin C or easily irritated? How to patch test, how often to start, what to pair it with, and a gentle cleanse-to-serum routine.",
    h1: "Vitamin C for Sensitive Skin: How to Start",
    intro:
      "Vitamin C can fit into a sensitive-skin routine, but how you introduce it matters. Start slowly, change one thing at a time, and let your skin set the pace.",
    keywords: ["vitamin C for sensitive skin", "vitamin C serum sensitive skin", "how to start vitamin C serum", "patch test vitamin C serum", "gentle vitamin C routine"],
    sections: [
      {
        heading: "Patch test before the first full use",
        paragraphs: [
          "Apply a small amount to a discreet area, such as the inner forearm or behind the ear, and wait a day. If the area stays comfortable, move on to your face. Skip any new product on skin that is already irritated or broken.",
        ],
      },
      {
        heading: "Start slowly and build up",
        paragraphs: [
          "Begin with a few applications a week rather than every day, and add days as your skin stays comfortable. A brief tingle can happen with pure vitamin C (ascorbic acid); lasting redness, stinging or itching is a sign to stop and rinse.",
          "Introduce one new product at a time. If you start vitamin C the same week as a new exfoliant or retinol, you won't know which one your skin is reacting to.",
        ],
      },
      {
        heading: "Keep the rest of the routine gentle",
        paragraphs: [
          "Use a mild cleanser, a simple moisturizer and, in the morning, a broad-spectrum sunscreen. Many people keep vitamin C for the morning and stronger actives such as retinol or exfoliating acids for the evening, so each has its own slot.",
          "A buffer step can help: applying a hydrating toner first puts a light layer between your skin and the serum while you get used to it.",
        ],
      },
      {
        heading: "A gentle first step: a low-pH enzyme cleanser",
        product: "wash",
        paragraphs: [
          "The UNI&CORE Vita C Enzyme Powder Wash uses low-irritation enzymes at a mildly acidic pH of 5–5.5, close to the skin's own barrier, and comes in single-use 1 g pouches. If your skin is reactive, patch test first.",
        ],
      },
      {
        heading: "How UNI&CORE suggests starting the Vita C 13.5 ampoule",
        product: "ampoule",
        paragraphs: [
          "The UNI&CORE Vita C 13.5 Super Brightening Ampoule contains 13.5% pure vitamin C (ascorbic acid) with glutathione, hyaluronic acid, panthenol and a calming complex. For sensitive skin, the brand suggests prepping with a toner before the ampoule for the first two weeks, then trying it directly after cleansing.",
          "Use 2 pumps for the whole face, avoid the eye area, and follow with your cream. Patch test first and stop if irritation occurs.",
        ],
      },
    ],
    faqs: [
      { q: "Can sensitive skin use vitamin C?", a: "Often yes, with a slow start. Patch test, begin with a few uses a week, and stop if you notice lasting redness, stinging or itching. If you have a skin condition, ask a dermatologist first." },
      { q: "How do I patch test a vitamin C serum?", a: "Apply a small amount to the inner forearm or behind the ear and wait a day. If the area stays comfortable, try it on your face." },
      { q: "How often should I use vitamin C when starting out?", a: "Start with a few times a week and build toward daily use as your skin stays comfortable. Follow your product's directions." },
      { q: "Should I use a toner before vitamin C?", a: "It can help while your skin adjusts. For the Vita C 13.5 ampoule, UNI&CORE suggests a toner first for the first two weeks if your skin is sensitive." },
      // Search research 2026-12-15: "vitamin C serum sensitive skin stinging normal".
      { q: "Is it normal for vitamin C serum to sting?", a: "A brief tingle can happen, but stinging, burning or redness that lasts means the product is not suiting your skin right now. Rinse it off, pause, and restart more slowly, for example a few times a week or after a toner. If the reaction continues, stop and see a dermatologist." },
      { q: "Where can I buy the UNI&CORE vitamin C ampoule?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["wash", "ampoule"],
    published: "2026-11-11",
    updated: "2026-12-15",
  },
  {
    slug: "skincare-routine-for-dull-skin",
    title: "Skincare Routine for Dull Skin: Vitamin C Steps | UNI&CORE",
    description:
      "Why skin looks dull and a simple routine to bring back the glow: gentle exfoliating cleanse, hydration, a vitamin C serum and daily sunscreen.",
    h1: "A Skincare Routine for Dull, Tired-Looking Skin",
    intro:
      "Dull skin usually comes down to a few everyday things: buildup on the surface, low hydration and sun exposure. A short, consistent routine addresses all three without overdoing it.",
    keywords: ["skincare routine for dull skin", "how to brighten dull skin", "dull skin vitamin C", "exfoliating cleanser for dull skin", "glowing skin routine"],
    sections: [
      {
        heading: "Why skin looks dull",
        paragraphs: [
          "When dead skin cells build up, the surface reflects light less evenly and looks flat. Dehydration makes it worse, and so does daily sun exposure without protection. Late nights and stress don't help either, but your routine can take care of the surface, the moisture and the protection.",
        ],
      },
      {
        heading: "Step 1: Cleanse with gentle exfoliation",
        product: "wash",
        paragraphs: [
          "Gentle, regular exfoliation clears the buildup that makes skin look flat. Moderation matters: over-exfoliating can leave skin dry and tight, which looks dull too.",
          "The UNI&CORE Vita C Enzyme Powder Wash uses papain, bromelain and lipase enzymes with vitamin C at a mildly acidic pH of 5–5.5, so it cleanses and gently exfoliates in one step. Each wash is a single 1 g pouch.",
        ],
      },
      {
        heading: "Step 2: Add hydration",
        product: "mask",
        paragraphs: [
          "Well-hydrated skin looks smoother and reflects light better. A sheet mask is an easy way to give skin a concentrated dose of moisture a few times a week.",
          "The UNI&CORE Vita C Super Brightening Mask carries an essence with 2% pure vitamin C and glutathione on a 100% TENCEL™ sheet. Leave it on for 10–20 minutes, then pat the remaining essence in.",
        ],
      },
      {
        heading: "Step 3: A vitamin C serum, then sunscreen",
        product: "ampoule",
        paragraphs: [
          "Vitamin C is a go-to ingredient for brighter-looking skin. Apply it on clean skin before moisturizer, and in the morning finish with a broad-spectrum sunscreen.",
          "The UNI&CORE Vita C 13.5 Super Brightening Ampoule contains 13.5% pure vitamin C (ascorbic acid) with glutathione. In a 7-day human application test with 21 adults (SKINMED Co., Ltd. Clinical Trial Centre), skin glow improved by 35.6%. Individual results may vary.",
        ],
      },
      {
        heading: "Give it time",
        paragraphs: [
          "Change one thing at a time and stay consistent. Tone and glow tend to build over several weeks, and if your skin feels irritated, scale back before adding anything new.",
        ],
      },
    ],
    faqs: [
      { q: "What causes dull skin?", a: "Common causes include a buildup of dead skin cells, dehydration and sun exposure. Lack of sleep and stress can also make skin look tired." },
      { q: "How often should I exfoliate dull skin?", a: "Gently and in moderation. A mild enzyme cleanser made for everyday use can be enough; stronger exfoliants are usually used a few times a week. Scale back if skin feels tight or irritated." },
      { q: "Does vitamin C help dull skin?", a: "Vitamin C is widely used for brighter-looking skin. Apply it after cleansing and before moisturizer, and use sunscreen in the morning." },
      { q: "Where can I buy UNI&CORE vitamin C skincare?", a: "On Amazon.com through the official UNI&CORE listings. Use the Shop on Amazon buttons in this guide." },
    ],
    products: ["wash", "mask", "ampoule"],
    published: "2026-11-12",
    updated: "2026-11-12",
  },
  {
    slug: "how-to-use-face-mist",
    title: "How to Use a Face Mist in Your Routine | UNI&CORE USA",
    description:
      "When to use a face mist, before or after moisturizer, over makeup and through the day, plus how to spray it for even, comfortable hydration.",
    h1: "How to Use a Face Mist: When and Where It Fits",
    intro:
      "A face mist is the quickest step in a routine, but where you use it matters. Here is how to place it around your serum and moisturizer, and how to use it through the day.",
    keywords: ["how to use face mist", "face mist before or after moisturizer", "serum mist", "hydrating face mist", "face mist over makeup"],
    sections: [
      {
        heading: "Right after cleansing",
        paragraphs: [
          "The most common place for a mist is straight after cleansing, while skin still feels slightly damp. Mist evenly, let it settle for a moment, then go on with your serum and moisturizer.",
        ],
      },
      {
        heading: "Before or after moisturizer?",
        paragraphs: [
          "Mostly before. A mist is water-based, so a moisturizer on top helps hold that hydration in place. You can also mist again after moisturizer for an extra boost, but a mist works alongside your moisturizer, not instead of it.",
        ],
      },
      {
        heading: "Over makeup and through the day",
        paragraphs: [
          "A fine mist is a quick reset when skin feels dry in air conditioning, heat or on a long day. Hold the bottle at arm's length so the spray lands as a light veil rather than droplets, and let it dry on its own or pat gently.",
        ],
      },
      {
        heading: "An example: the UNI&CORE serum mist",
        product: "mist",
        paragraphs: [
          "The UNI&CORE Hydrating Skin Barrier Serum Mist is a serum-type mist with copper tripeptide-1 and a CICA mild complex in an ultra-fine spray, made in Korea. It comes in a 1.76 fl oz (50 ml) bottle.",
          "Hold the bottle 20–30 cm from your face and spray evenly, then pat gently if you like. Use it after cleansing, before the rest of your skincare, over makeup or whenever skin feels dry.",
        ],
      },
    ],
    faqs: [
      { q: "Should I use face mist before or after moisturizer?", a: "Usually before, so your moisturizer can hold the hydration in. A second mist after moisturizer is optional." },
      { q: "Can I use a face mist over makeup?", a: "Yes, if the mist is fine enough. Hold it at arm's length, spray a light veil, and let it dry without rubbing." },
      { q: "How far should I hold a face mist from my face?", a: "Follow the product directions. For the UNI&CORE serum mist, hold the bottle 20–30 cm away and spray evenly." },
      // Search research 2026-11-17: "face mist vs setting spray", "copper peptide face mist".
      // Search research 2026-11-22: "face mist vs toner".
      { q: "Is a face mist the same as a toner?", a: "Not quite. A toner is a step right after cleansing, while a face mist is a light spray you can use any time: after cleansing, before skincare, over makeup or midday. The UNI&CORE serum mist gives serum-level hydration in an ultra-fine spray." },
      { q: "Is a face mist the same as a setting spray?", a: "No. A face mist is skincare that adds hydration and a fresh finish, while a setting spray is a makeup product made to help makeup last. Over makeup, a mist refreshes the finish rather than extending wear." },
      { q: "What is copper tripeptide-1 in a face mist?", a: "Copper tripeptide-1, also called GHK-Cu, is a peptide used in skincare. In the UNI&CORE serum mist it is paired with a mild CICA complex in nano liposomes, for skin that looks and feels revitalized." },
      // Search research 2026-11-27: "copper peptide face mist benefits how to use".
      { q: "Can I use a copper peptide mist with exfoliating acids?", a: "Many people keep copper peptides and strong exfoliating acids apart, for example acids at night and the mist in the morning. In the UNI&CORE routine, the serum mist is the finishing step after the ampoule and cream. Patch test new combinations and stop if irritation occurs." },
      // Search research 2026-12-04: "does face mist dry out your skin".
      { q: "Can a face mist dry out your skin?", a: "It can if it is mostly water and left to evaporate on its own, especially in dry air. Choose a mist made for skincare, not just water, and follow it with your serum or moisturizer while skin is still slightly damp. The UNI&CORE serum mist is a serum-type mist with copper tripeptide-1 and CICA in nano liposomes." },
      { q: "Where can I buy the UNI&CORE serum mist?", a: "On TikTok Shop. Use the Shop on TikTok Shop button in this guide." },
    ],
    products: ["mist"],
    published: "2026-11-16",
    updated: "2026-12-04",
  },
  {
    slug: "skin-barrier-care-routine",
    title: "Skin Barrier Care: A Gentle Daily Routine | UNI&CORE USA",
    description:
      "Signs your skin barrier needs care and a simple routine to support it: a gentle low-pH cleanse, steady hydration, moisturizer and daily sunscreen.",
    h1: "Skin Barrier Care: A Gentle Routine for Comfortable Skin",
    intro:
      "When skin feels tight, stings with products it used to tolerate or looks red and flaky, the outer barrier often needs a break. The fix is usually less, not more: a short, gentle routine done consistently.",
    keywords: ["skin barrier care", "how to support skin barrier", "damaged skin barrier signs", "gentle cleanser for skin barrier", "barrier hydrating mist"],
    sections: [
      {
        heading: "Signs your barrier needs attention",
        paragraphs: [
          "Common signs include tightness after washing, dry or flaky patches, redness, and stinging from products that used to feel fine. These can overlap with skin conditions, so if they persist or worsen, see a dermatologist.",
        ],
      },
      {
        heading: "Simplify first",
        paragraphs: [
          "Pare the routine back to the basics: a gentle cleanser, moisturizer and, in the morning, a broad-spectrum sunscreen. Pause strong exfoliants and other actives until skin feels comfortable again, then bring them back one at a time.",
          "Wash with lukewarm rather than hot water, and pat skin dry instead of rubbing.",
        ],
      },
      {
        heading: "Cleanse gently, at a skin-friendly pH",
        product: "wash",
        paragraphs: [
          "A cleanser that leaves skin squeaky or tight is working against the barrier. Look for a mild formula that rinses clean and leaves skin comfortable.",
          "The UNI&CORE Vita C Enzyme Powder Wash is mildly acidic, at pH 5–5.5, close to the skin's own barrier, with mild cleansers so skin doesn't feel tight. If your skin is reactive, patch test first and start with a few washes a week.",
        ],
      },
      {
        heading: "Keep hydration steady",
        product: "mist",
        paragraphs: [
          "Dehydrated skin feels tight and uncomfortable. Hydrate right after cleansing, then seal it in with a moisturizer; a mist during the day helps when air conditioning or heat leaves skin feeling dry.",
          "The UNI&CORE Hydrating Skin Barrier Serum Mist pairs copper tripeptide-1 with a CICA mild complex that helps calm skin and support barrier comfort after cleansing. Spray it from 20–30 cm away, then follow with your moisturizer.",
        ],
      },
    ],
    faqs: [
      { q: "What are signs of a damaged skin barrier?", a: "Tightness, dry or flaky patches, redness and stinging from products that used to feel fine are common signs. If they persist, see a dermatologist." },
      { q: "Should I stop exfoliating if my skin barrier feels damaged?", a: "Pause strong exfoliants and actives, keep to a gentle cleanser, moisturizer and sunscreen, and reintroduce products one at a time once skin feels comfortable." },
      { q: "What kind of cleanser is best for the skin barrier?", a: "A mild cleanser that leaves skin comfortable rather than tight. A mildly acidic formula, close to the skin's own pH, is a good sign." },
      // Search research 2026-12-01: "winter skincare routine dry skin".
      { q: "How should I change my routine for winter?", a: "Keep it simple and adjust rather than replace. Use a mild cleanser, switch to a richer moisturizer if skin feels tight, and add hydration in light layers. The UNI&CORE serum mist can be used morning, evening or throughout the day whenever skin feels dry, including over makeup. Keep using sunscreen in the morning." },
      { q: "Where can I buy UNI&CORE products?", a: "The enzyme powder wash is on Amazon.com and the serum mist is on TikTok Shop. Use the shop buttons in this guide." },
    ],
    products: ["wash", "mist"],
    published: "2026-11-16",
    updated: "2026-12-01",
  },
  {
    slug: "glass-skin-routine",
    title: "Glass Skin Routine: 4 Simple Korean Steps | UNI&CORE USA",
    description:
      "A simple Korean glass skin routine: a gentle enzyme cleanse, a weekly vitamin C sheet mask, a vitamin C ampoule and a hydrating serum mist, then SPF.",
    h1: "Glass Skin Routine: 4 Simple Korean Steps for Dewy-Looking Skin",
    intro:
      "Glass skin is the Korean beauty look of skin so smooth and hydrated it seems to reflect light. It is less about the number of steps and more about steady hydration, gentle care and daily sunscreen. Here is a short routine built around four steps.",
    keywords: ["glass skin routine", "how to get glass skin", "korean glass skin steps", "glass skin products", "dewy skin routine"],
    sections: [
      {
        heading: "What glass skin really means",
        paragraphs: [
          "The goal is skin that looks smooth, even and dewy, not oily. That comes from a clean, comfortable surface, layers of hydration and protection from the sun. You don't need ten products; you need a few you will use every day.",
        ],
      },
      {
        heading: "Step 1: Cleanse gently",
        product: "wash",
        paragraphs: [
          "A rough, dull surface scatters light, so start with a gentle cleanse that also clears away dead skin. Harsh scrubs can leave skin irritated, which works against the look.",
          "The UNI&CORE Vita C Enzyme Powder Wash uses papain, bromelain and lipase enzymes at a mildly acidic pH of 5–5.5. Add water to one pouch, lather it into a creamy foam and rinse; skin is left soft, not tight.",
        ],
      },
      {
        heading: "Step 2: Mask for a quick boost",
        product: "mask",
        paragraphs: [
          "A sheet mask floods freshly cleansed skin with essence in one sitting, which makes it a good weekly step or a pick-me-up before an event.",
          "The UNI&CORE Vita C Super Brightening Mask holds 2% pure vitamin C and glutathione on a 100% TENCEL™ sheet. Leave it on for 10–20 minutes, then pat the remaining essence in.",
        ],
      },
      {
        heading: "Step 3: Add a vitamin C ampoule",
        product: "ampoule",
        paragraphs: [
          "An ampoule is a concentrated serum. Vitamin C is a favorite for a brighter-looking, more even complexion, which is a big part of the glass skin look.",
          "The UNI&CORE Vita C 13.5 ampoule combines 13.5% pure vitamin C with glutathione and camu camu in a dual-layer stabilized formula. Apply 2 pumps after cleansing, avoiding the eye area.",
        ],
      },
      {
        heading: "Step 4: Keep hydration going with a mist",
        product: "mist",
        paragraphs: [
          "Dewy skin depends on hydration that lasts through the day. A fine mist adds moisture after cleansing, before the rest of your skincare, over makeup or midday.",
          "The UNI&CORE Hydrating Skin Barrier Serum Mist pairs copper tripeptide-1 with CICA in nano liposomes for serum-level hydration in an ultra-fine spray. It is sold on TikTok Shop.",
        ],
      },
      {
        heading: "Finish with moisturizer and sunscreen",
        paragraphs: [
          "Seal everything in with a moisturizer, and in the morning always finish with a broad-spectrum sunscreen. Sun-damaged skin looks dull, so sunscreen is the step glass skin depends on most.",
        ],
      },
    ],
    faqs: [
      { q: "What is glass skin?", a: "A Korean beauty term for skin that looks so smooth, even and hydrated it seems to reflect light, like glass. It describes a dewy finish, not an oily one." },
      { q: "How many steps do I need for glass skin?", a: "Fewer than you might think. A gentle cleanse, hydration, a serum such as vitamin C, moisturizer and daily sunscreen cover the essentials. Consistency matters more than the number of products." },
      { q: "How often should I use a sheet mask for glass skin?", a: "Follow the product directions. Many people use a sheet mask once or twice a week, or before an event. The UNI&CORE mask comes as 5 individually sealed sheets." },
      { q: "Can I use a face mist over makeup to keep a dewy look?", a: "Yes. Spray a light veil from 20–30 cm away and let it dry without rubbing. The UNI&CORE serum mist is fine enough to use over makeup." },
      { q: "Where can I buy UNI&CORE glass skin products?", a: "The enzyme powder wash, sheet mask and vitamin C ampoule are on Amazon.com, and the serum mist is on TikTok Shop. Use the shop buttons in this guide." },
    ],
    products: ["wash", "mask", "ampoule", "mist"],
    published: "2026-11-23",
    updated: "2026-11-23",
  },
  {
    slug: "how-to-choose-vitamin-c-serum",
    title: "How to Choose a Vitamin C Serum: 5 Checks | UNI&CORE USA",
    description:
      "Before buying a vitamin C serum, check five things: the form of vitamin C, its strength, how it stays stable, what it is paired with and your skin type.",
    h1: "How to Choose a Vitamin C Serum: 5 Things to Check on the Label",
    intro:
      "Vitamin C serums look alike on the shelf but differ a lot inside. Five quick checks on the label tell you what you are buying: the form of vitamin C, how much is in it, how it is kept stable, what it is paired with and whether it suits your skin.",
    keywords: ["how to choose vitamin c serum", "what to look for in vitamin c serum", "best form of vitamin c serum", "vitamin c serum percentage", "stable vitamin c serum"],
    sections: [
      {
        heading: "1. The form of vitamin C",
        paragraphs: [
          "Pure vitamin C is listed on the label as ascorbic acid (also called L-ascorbic acid). Many serums use gentler derivatives instead, which behave differently. If you want pure vitamin C, look for ascorbic acid in the ingredient list.",
          "The UNI&CORE Vita C 13.5 ampoule uses ascorbic acid, listed second on its US label right after water.",
        ],
        product: "ampoule",
      },
      {
        heading: "2. How much vitamin C it contains",
        paragraphs: [
          "Brands that state a percentage make it easy to compare. Higher is not automatically better: a strength your skin tolerates and that you will use every day matters more than the biggest number.",
          "The UNI&CORE ampoule states its strength clearly: 13.5% pure vitamin C.",
        ],
      },
      {
        heading: "3. How it is kept stable",
        paragraphs: [
          "Pure ascorbic acid is easily degraded by water, air and light, so formulation and packaging matter. Look for a closed pump or dropper bottle, and keep the serum in a cool, dry place away from direct sunlight.",
          "The UNI&CORE ampoule uses a dual-layer formulation to keep its vitamin C stable, in a 1.06 oz (30 g) pump bottle.",
        ],
      },
      {
        heading: "4. What it is paired with",
        paragraphs: [
          "Vitamin C is often combined with other ingredients that support a brighter-looking, comfortable complexion. Read the next few names on the ingredient list to see what you are getting alongside it.",
          "The UNI&CORE ampoule pairs its vitamin C with glutathione and camu camu. Its natural yellow color comes from turmeric root extract and beta-carotene.",
        ],
      },
      {
        heading: "5. Whether it suits your skin",
        paragraphs: [
          "Check the texture you prefer, whether the brand lists your skin type, and the usage directions. If your skin is sensitive, patch test first and introduce the serum gradually.",
          "The UNI&CORE ampoule absorbs quickly and leaves skin fresh rather than tacky. Apply 2 pumps after cleansing, avoiding the eye area, and finish with sunscreen in the morning.",
        ],
      },
    ],
    faqs: [
      { q: "What is the best form of vitamin C in a serum?", a: "Ascorbic acid (L-ascorbic acid) is pure vitamin C. Derivatives can be gentler but work differently. Check the ingredient list to see which one a serum uses." },
      { q: "Is a higher percentage of vitamin C always better?", a: "No. A strength your skin tolerates and that you use consistently matters more. Choose a product that states its percentage so you know what you are using." },
      { q: "How can I tell if a vitamin C serum is stable?", a: "Look for how the brand protects the vitamin C, such as a stabilized formula, and for packaging that limits air and light, like a pump bottle. Store it in a cool, dry place and use it within the period on the package." },
      { q: "Should I patch test a vitamin C serum?", a: "Yes, especially if your skin is sensitive. Apply a small amount to one area for a few days before using it on your whole face, and stop if irritation occurs." },
      // Search research 2026-11-30: "vitamin C serum turned yellow orange is it still good".
      { q: "Is a yellow vitamin C serum bad?", a: "Not always. Some formulas are yellow from their ingredients: the UNI&CORE ampoule is naturally yellow from turmeric root extract and beta-carotene. What to watch for is a change over time, such as a serum that darkens to orange or brown or smells off, which usually means the vitamin C has oxidized. Keep it closed, cool and out of direct light." },
      { q: "Where can I buy the UNI&CORE vitamin C serum?", a: "On Amazon.com through the official UNI&CORE listing. Use the Shop on Amazon button in this guide." },
    ],
    products: ["ampoule"],
    published: "2026-11-23",
    updated: "2026-11-30",
  },
  {
    // Search research 2026-12-03: "Korean winter skincare routine steps dry dull skin". New guide, week of 11/30.
    slug: "korean-winter-skincare-routine",
    title: "Korean Winter Skincare Routine: 5 Steps | UNI&CORE USA",
    description:
      "A simple Korean winter skincare routine for dry, dull-looking skin: a gentle cleanse, a vitamin C ampoule, a weekly sheet mask, a mist and moisturizer.",
    h1: "Korean Winter Skincare Routine: 5 Steps for Dry, Dull-Looking Skin",
    intro:
      "Cold air outside and heated air inside both pull moisture from skin, so winter often brings tightness and a dull look. A Korean winter routine does not mean more products. It means a gentler cleanse, hydration in light layers and a richer finish. Here is a five-step routine.",
    keywords: ["korean winter skincare routine", "winter skincare routine for dry skin", "dull skin in winter", "winter k-beauty routine", "how to change skincare for winter"],
    sections: [
      {
        heading: "Why skin looks dull and dry in winter",
        paragraphs: [
          "Low humidity and indoor heating dry out the outer layer of skin. Dry skin reflects less light, so it can look dull even when nothing else has changed. The fix is mostly about keeping moisture in and avoiding anything that strips it out.",
        ],
      },
      {
        heading: "Step 1: Cleanse gently",
        product: "wash",
        paragraphs: [
          "Harsh cleansers make winter dryness worse. Choose one that leaves skin comfortable, and rinse with lukewarm water rather than hot.",
          "The UNI&CORE Vita C Enzyme Powder Wash is mildly acidic (pH 5–5.5) and lists dry skin on the box. Its papain, bromelain and lipase enzymes clear away the dead skin that adds to a dull look. If skin feels tight afterward, use it less often.",
        ],
      },
      {
        heading: "Step 2: Add a vitamin C ampoule",
        product: "ampoule",
        paragraphs: [
          "Vitamin C is a favorite for a brighter-looking complexion, which helps when winter skin looks flat. Apply it on clean skin before heavier layers.",
          "The UNI&CORE Vita C 13.5 ampoule combines 13.5% pure vitamin C with glutathione and camu camu, plus hyaluronic acid and panthenol in the formula. Apply 2 pumps after cleansing, avoiding the eye area. If your skin is sensitive, start with a toner first for two weeks, as the brand recommends.",
        ],
      },
      {
        heading: "Step 3: Mask once or twice a week",
        product: "mask",
        paragraphs: [
          "A sheet mask gives dry skin a concentrated dose of essence in one sitting, which makes it an easy weekly step through the colder months.",
          "The UNI&CORE Vita C Super Brightening Mask holds 2% pure vitamin C on a 100% TENCEL™ sheet. Leave it on for 10–20 minutes, then pat the remaining essence in. There is no need to rinse.",
        ],
      },
      {
        heading: "Step 4: Mist when skin feels dry",
        product: "mist",
        paragraphs: [
          "Heated rooms dry skin out through the day. A fine mist adds hydration after cleansing, before the rest of your skincare, over makeup or midday.",
          "The UNI&CORE Hydrating Skin Barrier Serum Mist pairs copper tripeptide-1 with CICA in nano liposomes in an ultra-fine spray. It is sold on TikTok Shop.",
        ],
      },
      {
        heading: "Step 5: Finish with a richer moisturizer, and sunscreen in the morning",
        paragraphs: [
          "Seal the layers in with a moisturizer that feels richer than the one you use in summer. In the morning, finish with a broad-spectrum sunscreen: winter sun still reaches skin, especially near snow.",
        ],
      },
    ],
    faqs: [
      { q: "Should I change my skincare routine in winter?", a: "Adjust it rather than replace it. Keep the products that work, switch to a gentler cleanse and a richer moisturizer, and add hydration in light layers." },
      { q: "Can I use vitamin C in winter?", a: "Yes. Vitamin C fits a winter routine on clean skin before moisturizer. Use it in the morning with sunscreen, and patch test if your skin is feeling sensitive." },
      { q: "Should I exfoliate dry skin in winter?", a: "Gently and less often. A mild enzyme cleanser is enough for most people; pause stronger exfoliants if skin feels tight, flaky or stings." },
      { q: "How often should I use a sheet mask in winter?", a: "Once or twice a week works well for most people, or whenever skin feels dry. Follow the product directions and leave the UNI&CORE mask on for 10–20 minutes." },
      { q: "Where can I buy UNI&CORE winter skincare?", a: "The enzyme powder wash, vitamin C ampoule and sheet mask are on Amazon.com, and the serum mist is on TikTok Shop. Use the shop buttons in this guide." },
    ],
    products: ["wash", "ampoule", "mask", "mist"],
    published: "2026-12-03",
    updated: "2026-12-03",
  },
];

export const ROUTINE_GUIDE = {
  slug: "korean-vitamin-c-skincare-routine",
  h1: "Korean Vitamin C Skincare Routine: Cleanse, Mask, Brighten",
  description: "A three-step Korean vitamin C routine: enzyme cleanse, vitamin C sheet mask, then a 13.5% vitamin C serum ampoule.",
};
