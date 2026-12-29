// Medically grounded reference data (WHO / Indian NBTC blood donation guidelines)
const DONOR_CARE_DATA = {
  minimumHemoglobin: {
    standardValue: '12.5 g/dL',
    note: 'Minimum hemoglobin required by WHO / Indian NBTC guidelines for whole blood donation is 12.5 g/dL for both men and women (some regions such as US FDA use 12.5 g/dL for women and 13.0 g/dL for men). Always verified via a clinical pre-donation finger-prick or venous test at the blood bank.',
    intervalDays: {
      wholeBloodMaleIndia: 90,
      wholeBloodFemaleIndia: 120,
      plateletsNote: 'Platelet apheresis may be permitted every 2–4 weeks where clinically approved.'
    }
  },
  hemoglobinByAge: [
    { group: 'Infants (6–59 months)', normalRange: '11.0 – 14.0 g/dL', minPct: 55, maxPct: 70, donationEligible: false, note: 'WHO anemia threshold < 11.0 g/dL' },
    { group: 'Children (5–11 years)', normalRange: '11.5 – 14.5 g/dL', minPct: 57, maxPct: 73, donationEligible: false, note: 'WHO anemia threshold < 11.5 g/dL' },
    { group: 'Young Adolescents (12–14 yrs)', normalRange: '12.0 – 15.5 g/dL', minPct: 60, maxPct: 78, donationEligible: false, note: 'Growing phase; not eligible to donate' },
    { group: 'Adult Women (18–65 yrs)', normalRange: '12.0 – 15.5 g/dL', minPct: 60, maxPct: 78, donationEligible: true, note: 'Must reach ≥ 12.5 g/dL on donation day' },
    { group: 'Adult Men (18–65 yrs)', normalRange: '13.0 – 17.5 g/dL', minPct: 65, maxPct: 88, donationEligible: true, note: 'Must reach ≥ 12.5 g/dL (≥ 13.0 in some regions)' },
    { group: 'Pregnant Individuals', normalRange: '11.0 – 13.5 g/dL', minPct: 55, maxPct: 68, donationEligible: false, note: 'Deferred during pregnancy & postpartum recovery' },
    { group: 'Older Adults (65+ yrs)', normalRange: '12.0 – 16.0 g/dL', minPct: 60, maxPct: 80, donationEligible: false, note: 'Varies by physician approval & local upper age limit' }
  ],
  postDonationFoods: [
    {
      title: 'Iron-Rich Power Foods',
      examples: 'Spinach, beetroot, dates, figs, raisins, pomegranate, lentils (dal), chickpeas, kidney beans, tofu, lean meat, eggs, jaggery (gur).',
      why: 'Helps your bone marrow rebuild hemoglobin and replenish iron stores lost during donation.'
    },
    {
      title: 'Vitamin C Boosters',
      examples: 'Oranges, sweet lime (mosambi), amla, guava, kiwi, strawberries, lemon water, bell peppers.',
      why: 'Dramatically increases absorption of plant-based (non-heme) iron when eaten with your meal.'
    },
    {
      title: 'Hydration & Electrolytes',
      examples: 'Plain water, coconut water, ORS, fresh lime soda (light salt & sugar), buttermilk (chaas), clear soups.',
      why: 'Restores blood plasma volume within 24 hours and prevents post-donation dizziness.'
    },
    {
      title: 'Complex Carbs & Protein',
      examples: 'Oats, whole-wheat roti, brown rice, bananas, yogurt, paneer, nuts (almonds, walnuts), roasted chana.',
      why: 'Stabilizes blood sugar and sustains energy for the rest of the day.'
    }
  ],
  avoidList: [
    { item: 'Alcohol', window: 'For 24 hours after donation', reason: 'Causes dehydration and slows plasma recovery.' },
    { item: 'Tea & Coffee with Iron Meals', window: 'For 1–2 hours around iron-rich meals', reason: 'Tannins & polyphenols reduce iron absorption.' },
    { item: 'Heavy Fatty / Fried Foods', window: 'Before & immediately after donation', reason: 'Can elevate blood lipids and slow digestion.' },
    { item: 'Smoking / Nicotine', window: 'At least 2–3 hours after donation', reason: 'Increases risk of lightheadedness and blood vessel constriction.' },
    { item: 'Strenuous Workouts / Heavy Lifting', window: 'For 24 hours after donation', reason: 'Avoid straining the donation arm or dropping blood pressure.' }
  ],
  safetyGuidelines: [
    { title: 'General Eligibility Basics', detail: 'Age 18–65 years, minimum weight 45–50 kg (depending on volume drawn), pulse 50–100 BPM (regular), normal blood pressure, and feeling healthy with no fever.' },
    { title: 'Never Donate on an Empty Stomach', detail: 'Eat a balanced, low-fat meal 2–3 hours before donating and drink at least 500 ml of water beforehand.' },
    { title: 'Rest & Bandage Care', detail: 'Rest for 10–15 minutes at the donor lounge with refreshments. Keep the bandage dry for 4–6 hours to prevent bruising.' },
    { title: 'If You Feel Dizzy', detail: 'Sit or lie down immediately with your legs elevated. Loosen tight clothing, sip water, and alert medical staff or call a companion.' },
    { title: 'Temporary Deferrals', detail: 'Wait after fever/infection, recent antibiotics, major surgery, tattoo/piercing (typically 6–12 months), pregnancy, or certain travel exposures. Always answer donor screening honestly.' }
  ],
  disclaimer: 'Educational guidance only. Final blood donation eligibility is always determined by a licensed physician or authorized blood bank medical officer following physical screening and laboratory hemoglobin testing.'
};

module.exports = { DONOR_CARE_DATA };
